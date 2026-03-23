import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "node:http";
import { randomUUID, createHmac, timingSafeEqual } from "crypto";
import rateLimit from "express-rate-limit";
import { Client as ObjectStorageClient } from "@replit/object-storage";
import { storage } from "./storage";
import { db } from "./storage";
import { reports, reportVotes } from "../shared/schema";
import { eq, and } from "drizzle-orm";

const BUCKET_ID = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID || "";

function getObjectStorageClient() {
  return new ObjectStorageClient({ bucketId: BUCKET_ID });
}

function getRequestBaseUrl(req: Request): string {
  const proto = (req.headers["x-forwarded-proto"] as string | undefined) ?? req.protocol ?? "https";
  const host = (req.headers["x-forwarded-host"] as string | undefined) ?? req.get("host") ?? "";
  return `${proto}://${host}`;
}

const POINTS_FOR_REPORT = 5;
const POINTS_FOR_VERIFIED = 10;
const POINTS_FOR_RESOLVED = 25;

// ─── Rate Limiters ─────────────────────────────────────────────────────────────

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later." },
});

const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many reports submitted. Please try again in an hour." },
});

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many AI requests. Please try again shortly." },
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please try again later." },
});

// ─── Admin Auth ───────────────────────────────────────────────────────────────

function getAdminToken(): string | null {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return null;
  return createHmac("sha256", process.env.SESSION_SECRET || "civicsankalp-secret-key")
    .update(pw)
    .digest("hex");
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Admin authentication required" });
  }
  const token = auth.slice(7);
  const expected = getAdminToken();
  if (!expected) {
    return res.status(503).json({ error: "Admin panel not configured. Set ADMIN_PASSWORD environment variable." });
  }
  let match = false;
  try {
    const tokenBuf = Buffer.from(token);
    const expectedBuf = Buffer.from(expected);
    if (tokenBuf.length === expectedBuf.length) {
      match = timingSafeEqual(tokenBuf, expectedBuf);
    }
  } catch {
    match = false;
  }
  if (!match) {
    return res.status(401).json({ error: "Invalid admin token" });
  }
  next();
}

// ─── Citizen Ownership Check ──────────────────────────────────────────────────

function requireCitizenOwnership(req: Request, res: Response, next: NextFunction) {
  const userId = req.headers["x-user-id"] as string;
  if (!userId || userId.trim() !== req.params.id) {
    return res.status(403).json({ error: "You can only modify your own profile" });
  }
  next();
}

// ─── AI Functions ─────────────────────────────────────────────────────────────

async function analyzeWithAI(title: string, description: string, category: string): Promise<{
  aiSummary: string;
  aiTags: string[];
  aiPriorityReason: string;
  priority: number;
} | null> {
  try {
    const OpenAI = (await import("openai")).default;
    const client = new OpenAI({
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
    });

    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: `You are an AI assistant for CivicSankalp, a civic issue reporting platform for Indian cities.
Analyze civic issue reports and provide:
1. A concise 1-2 sentence summary of the issue
2. 2-4 relevant tags (lowercase, specific)
3. A brief priority reasoning
4. A priority score from 1-10 (10 = most urgent)

Consider urgency factors: safety risks, public health, infrastructure damage, number of people affected.

Respond ONLY with valid JSON in this exact format:
{
  "summary": "...",
  "tags": ["tag1", "tag2"],
  "priorityReason": "...",
  "priority": 7
}`
        },
        {
          role: "user",
          content: `Category: ${category}\nTitle: ${title}\nDescription: ${description}`
        }
      ],
      response_format: { type: "json_object" },
      max_tokens: 300,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content);
    return {
      aiSummary: parsed.summary || "",
      aiTags: Array.isArray(parsed.tags) ? parsed.tags : [],
      aiPriorityReason: parsed.priorityReason || "",
      priority: typeof parsed.priority === "number" ? Math.min(10, Math.max(1, parsed.priority)) : 5,
    };
  } catch {
    return null;
  }
}

async function validateImageWithAI(imageBase64: string, mimeType = "image/jpeg"): Promise<{ valid: boolean; reason: string }> {
  try {
    const OpenAI = (await import("openai")).default;
    const client = new OpenAI({
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
    });
    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 150,
      messages: [
        {
          role: "system",
          content: `You are an image validator for CivicSankalp, a civic issue reporting app for Indian cities.
Your job is to decide if an image is relevant to a civic issue report.
VALID images show: roads/potholes/damage, garbage/waste/litter, broken infrastructure (streetlights, drains, pipes, footpaths), waterlogging/flooding, construction hazards, public property damage, or anything that looks like a civic problem in a city.
INVALID images show: food/drinks, people's faces/selfies, animals, interiors of homes, nature scenery unrelated to civic issues, or anything clearly unrelated to civic infrastructure.
Respond ONLY with JSON: {"valid": true/false, "reason": "one short sentence"}`
        },
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: { url: `data:${mimeType};base64,${imageBase64}`, detail: "low" },
            },
            { type: "text", text: "Is this image relevant to a civic issue report?" },
          ],
        },
      ],
    });
    const content = response.choices[0]?.message?.content?.trim() || "";
    const parsed = JSON.parse(content);
    return { valid: !!parsed.valid, reason: parsed.reason || "Image validation failed" };
  } catch {
    return { valid: true, reason: "Could not validate" };
  }
}

// ─── Validation Helpers ───────────────────────────────────────────────────────

function sanitizeString(s: unknown, maxLen = 500): string {
  if (typeof s !== "string") return "";
  return s.trim().slice(0, maxLen);
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Apply general rate limiting to all API routes
  app.use("/api", generalLimiter);

  // ─── Admin Auth Endpoint ────────────────────────────────────────────────────

  app.post("/api/admin/login", adminLoginLimiter, (req: Request, res: Response) => {
    const { password } = req.body;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminPassword) {
      return res.status(503).json({ error: "Admin panel not configured. Contact your system administrator." });
    }
    if (!password || typeof password !== "string") {
      return res.status(400).json({ error: "Password required" });
    }

    const provided = password.trim();
    const isMatch = provided === adminPassword;
    if (!isMatch) {
      return res.status(401).json({ error: "Incorrect password" });
    }

    const token = getAdminToken()!;
    return res.json({ token });
  });

  // ─── Citizen Profile ───────────────────────────────────────────────────────

  app.get("/api/citizens/:id", async (req: Request, res: Response) => {
    try {
      const profile = await storage.getCitizenProfile(req.params.id);
      if (!profile) return res.status(404).json({ error: "Profile not found" });
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/citizens", async (req: Request, res: Response) => {
    try {
      const { id, fullName, phone, wardNumber } = req.body;
      if (!id || !fullName) return res.status(400).json({ error: "id and fullName required" });
      if (typeof id !== "string" || id.length > 100) return res.status(400).json({ error: "Invalid id" });
      const profile = await storage.upsertCitizenProfile({
        id: id.trim(),
        fullName: sanitizeString(fullName, 100),
        phone: sanitizeString(phone, 20),
        wardNumber: wardNumber ? sanitizeString(wardNumber, 50) : undefined,
      });
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/citizens/:id", requireCitizenOwnership, async (req: Request, res: Response) => {
    try {
      const updates = { ...req.body };
      delete updates.id;
      delete updates.impactPoints;
      delete updates.totalReports;
      delete updates.resolvedReports;
      if (updates.fullName) updates.fullName = sanitizeString(updates.fullName, 100);
      if (updates.phone) updates.phone = sanitizeString(updates.phone, 20);
      if (updates.wardNumber) updates.wardNumber = sanitizeString(updates.wardNumber, 50);
      const profile = await storage.updateCitizenProfile(req.params.id, updates);
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/citizens/:id", requireCitizenOwnership, async (req: Request, res: Response) => {
    try {
      await storage.deleteCitizenProfile(req.params.id);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Image Upload & Serving ─────────────────────────────────────────────────

  app.post("/api/upload-image", aiLimiter, async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64 || typeof imageBase64 !== "string") {
        return res.status(400).json({ error: "imageBase64 required" });
      }
      if (imageBase64.length > 5_000_000) {
        return res.status(400).json({ error: "Image too large" });
      }
      const ext = mimeType === "image/png" ? "png" : mimeType === "image/gif" ? "gif" : "jpg";
      const filename = `${randomUUID()}.${ext}`;
      const objectKey = `public/${filename}`;
      const buffer = Buffer.from(imageBase64, "base64");
      const client = getObjectStorageClient();
      const result = await client.uploadFromBytes(objectKey, buffer);
      if (!result.ok) {
        return res.status(500).json({ error: "Failed to upload image to storage" });
      }
      const publicUrl = `${getRequestBaseUrl(req)}/api/images/${filename}`;
      return res.json({ url: publicUrl });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/images/:filename", async (req: Request, res: Response) => {
    try {
      const { filename } = req.params;
      if (!/^[a-f0-9-]+\.(jpg|jpeg|png|gif)$/i.test(filename)) {
        return res.status(400).json({ error: "Invalid filename" });
      }
      const objectKey = `public/${filename}`;
      const client = getObjectStorageClient();
      const result = await client.downloadAsBytes(objectKey);
      if (!result.ok) {
        return res.status(404).json({ error: "Image not found" });
      }
      const ext = filename.split(".").pop()?.toLowerCase();
      const contentType = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : "image/jpeg";
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.send(Buffer.from(result.value as Uint8Array));
    } catch {
      return res.status(404).json({ error: "Image not found" });
    }
  });

  // ─── Image Validation ──────────────────────────────────────────────────────

  app.post("/api/validate-image", aiLimiter, async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64) return res.status(400).json({ error: "imageBase64 required" });
      if (typeof imageBase64 !== "string" || imageBase64.length > 5_000_000) {
        return res.status(400).json({ error: "Image too large or invalid" });
      }
      const result = await validateImageWithAI(imageBase64, mimeType || "image/jpeg");
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Reports ───────────────────────────────────────────────────────────────

  app.get("/api/reports", async (req: Request, res: Response) => {
    try {
      const all = await storage.getAllReports();
      res.json(all);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/reports/mine", async (req: Request, res: Response) => {
    try {
      const reporterId = req.query.reporterId as string;
      if (!reporterId) return res.status(400).json({ error: "reporterId required" });
      const mine = await storage.getMyReports(reporterId);
      res.json(mine);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/reports/:id", async (req: Request, res: Response) => {
    try {
      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });
      res.json(report);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/reports", submitLimiter, async (req: Request, res: Response) => {
    try {
      const { title, description, category, latitude, longitude, address, imageUris, reporterId, isEmergency } = req.body;

      // Validation
      if (!title || !description || !category || latitude == null || longitude == null || !reporterId) {
        return res.status(400).json({ error: "Missing required fields: title, description, category, latitude, longitude, reporterId" });
      }
      if (typeof title !== "string" || title.trim().length < 5) {
        return res.status(400).json({ error: "Title must be at least 5 characters" });
      }
      if (typeof description !== "string" || description.trim().length < 10) {
        return res.status(400).json({ error: "Description must be at least 10 characters" });
      }
      const validCategories = ["road", "waste", "water", "electricity", "drainage", "public_safety", "other"];
      if (!validCategories.includes(category)) {
        return res.status(400).json({ error: "Invalid category" });
      }
      if (typeof latitude !== "number" || typeof longitude !== "number") {
        return res.status(400).json({ error: "latitude and longitude must be numbers" });
      }
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return res.status(400).json({ error: "Invalid coordinates" });
      }

      const citizenProfile = await storage.getCitizenProfile(reporterId);
      if (!citizenProfile) return res.status(404).json({ error: "Citizen profile not found" });

      const id = randomUUID();
      const report = await storage.createReport({
        id,
        title: sanitizeString(title, 200),
        description: sanitizeString(description, 2000),
        category,
        priority: 5,
        latitude,
        longitude,
        address: sanitizeString(address || "Unknown location", 500),
        imageUris: Array.isArray(imageUris) ? imageUris.slice(0, 5) : [],
        reporterId,
        reporterName: citizenProfile.fullName,
        isEmergency: isEmergency === true,
      });

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: id,
        oldStatus: null,
        newStatus: "pending",
        note: "Report submitted successfully. Under review by municipal authorities.",
        authorName: "System",
        isAdminUpdate: false,
      });

      await storage.updateCitizenProfile(reporterId, {
        impactPoints: citizenProfile.impactPoints + POINTS_FOR_REPORT,
        totalReports: citizenProfile.totalReports + 1,
      });

      // Run AI analysis in the background (non-blocking)
      analyzeWithAI(title, description, category).then(async (aiResult) => {
        if (aiResult && report.id) {
          await storage.updateReportAI(report.id, aiResult.aiSummary, aiResult.aiTags, aiResult.aiPriorityReason, aiResult.priority);
        }
      }).catch(() => {});

      const updatedProfile = await storage.getCitizenProfile(reporterId);
      res.json({ report, citizen: updatedProfile });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Citizen withdraw: delete own pending report within 24h
  app.delete("/api/reports/:id/withdraw", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });
      if (report.reporterId !== userId) {
        return res.status(403).json({ error: "You can only withdraw your own reports" });
      }
      if (report.status !== "pending") {
        return res.status(400).json({ error: "Only pending reports can be withdrawn" });
      }
      const ageMs = Date.now() - new Date(report.createdAt).getTime();
      if (ageMs > 24 * 60 * 60 * 1000) {
        return res.status(400).json({ error: "Reports can only be withdrawn within 24 hours of submission" });
      }

      // Reverse the points awarded on submission
      const citizen = await storage.getCitizenProfile(userId);
      if (citizen) {
        await storage.updateCitizenProfile(userId, {
          impactPoints: Math.max(0, citizen.impactPoints - POINTS_FOR_REPORT),
          totalReports: Math.max(0, citizen.totalReports - 1),
        });
      }

      await storage.deleteReport(req.params.id);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Community upvote: toggle "me too" for a report
  app.post("/api/reports/:id/upvote", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      const currentUpvotedBy: string[] = report.upvotedBy ?? [];
      const alreadyUpvoted = currentUpvotedBy.includes(userId);
      const newUpvotedBy = alreadyUpvoted
        ? currentUpvotedBy.filter((id) => id !== userId)
        : [...currentUpvotedBy, userId];

      await db.update(reports).set({
        upvotedBy: newUpvotedBy,
        upvoteCount: newUpvotedBy.length,
        updatedAt: new Date(),
      } as object).where(eq(reports.id, req.params.id));

      res.json({
        upvoteCount: newUpvotedBy.length,
        upvoted: !alreadyUpvoted,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // GET vote status for a report (is citizen voted?)
  app.get("/api/reports/:id/vote-status", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.json({ voted: false, voteCount: 0 });

      const [vote] = await db
        .select()
        .from(reportVotes)
        .where(and(eq(reportVotes.reportId, req.params.id), eq(reportVotes.citizenId, userId)));

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      res.json({ voted: !!vote, voteCount: report.upvoteCount });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // POST vote (me too)
  app.post("/api/reports/:id/vote", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      const [existing] = await db
        .select()
        .from(reportVotes)
        .where(and(eq(reportVotes.reportId, req.params.id), eq(reportVotes.citizenId, userId)));

      if (existing) {
        return res.json({ upvoteCount: report.upvoteCount, upvoted: true });
      }

      await db.insert(reportVotes).values({
        reportId: req.params.id,
        citizenId: userId,
      });

      const newCount = (report.upvoteCount ?? 0) + 1;
      const newUpvotedBy = [...(report.upvotedBy ?? [])];
      if (!newUpvotedBy.includes(userId)) newUpvotedBy.push(userId);

      await db.update(reports).set({
        upvoteCount: newCount,
        upvotedBy: newUpvotedBy,
        updatedAt: new Date(),
      } as object).where(eq(reports.id, req.params.id));

      res.json({ upvoteCount: newCount, upvoted: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // DELETE vote (withdraw me too)
  app.delete("/api/reports/:id/vote", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      await db
        .delete(reportVotes)
        .where(and(eq(reportVotes.reportId, req.params.id), eq(reportVotes.citizenId, userId)));

      const newUpvotedBy = (report.upvotedBy ?? []).filter((id) => id !== userId);
      const newCount = Math.max(0, newUpvotedBy.length);

      await db.update(reports).set({
        upvoteCount: newCount,
        upvotedBy: newUpvotedBy,
        updatedAt: new Date(),
      } as object).where(eq(reports.id, req.params.id));

      res.json({ upvoteCount: newCount, upvoted: false });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Citizen feedback on resolved report (confirm/dispute)
  app.post("/api/reports/:id/feedback", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });
      if (report.reporterId !== userId) {
        return res.status(403).json({ error: "Only the reporter can provide feedback" });
      }
      if (report.status !== "resolved") {
        return res.status(400).json({ error: "Feedback can only be given on resolved reports" });
      }

      const { feedback, note } = req.body as { feedback: "confirmed" | "disputed"; note?: string };
      if (feedback !== "confirmed" && feedback !== "disputed") {
        return res.status(400).json({ error: "feedback must be 'confirmed' or 'disputed'" });
      }

      await db.update(reports).set({
        citizenFeedback: feedback,
        citizenFeedbackNote: note?.trim() || null,
        citizenFeedbackAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(reports.id, req.params.id));

      const updated = await storage.getReportById(req.params.id);
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Get comments for a report
  app.get("/api/reports/:id/comments", async (req: Request, res: Response) => {
    try {
      const { reportComments } = await import("../shared/schema");
      const { asc } = await import("drizzle-orm");
      const comments = await db
        .select()
        .from(reportComments)
        .where(eq(reportComments.reportId, req.params.id))
        .orderBy(asc(reportComments.createdAt));
      res.json(comments);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Post a comment on a report
  app.post("/api/reports/:id/comments", async (req: Request, res: Response) => {
    try {
      const userId = req.headers["x-user-id"] as string;
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      const { body } = req.body as { body?: string };
      if (!body || !body.trim()) return res.status(400).json({ error: "Comment body is required" });
      if (body.trim().length > 500) return res.status(400).json({ error: "Comment must be under 500 characters" });

      const citizen = await storage.getCitizenProfile(userId);
      const authorName = citizen?.fullName || "Citizen";

      const { reportComments } = await import("../shared/schema");
      const [comment] = await db.insert(reportComments).values({
        reportId: req.params.id,
        authorId: userId,
        authorName,
        body: body.trim(),
      }).returning();

      res.status(201).json(comment);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin delete report
  app.delete("/api/reports/:id", requireAdmin, async (req: Request, res: Response) => {
    try {
      await storage.deleteReport(req.params.id);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Status Updates ────────────────────────────────────────────────────────

  app.get("/api/reports/:id/updates", async (req: Request, res: Response) => {
    try {
      const updates = await storage.getStatusUpdates(req.params.id);
      res.json(updates);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin: update report status
  app.patch("/api/reports/:id/status", requireAdmin, async (req: Request, res: Response) => {
    try {
      const { status, note, authorName } = req.body;
      if (!status) return res.status(400).json({ error: "status required" });
      const validStatuses = ["pending", "verified", "in_progress", "resolved", "rejected"];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: "Invalid status" });
      }

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      const resolvedAt = status === "resolved" ? new Date() : undefined;
      const updated = await storage.updateReportStatus(req.params.id, status, resolvedAt);

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: req.params.id,
        oldStatus: report.status,
        newStatus: status,
        note: sanitizeString(note || `Status updated to ${status}`, 1000),
        authorName: sanitizeString(authorName || "Municipal Admin", 100),
        isAdminUpdate: true,
      });

      const citizen = await storage.getCitizenProfile(report.reporterId);
      if (citizen) {
        let bonusPoints = 0;
        if (status === "verified" && report.status === "pending") bonusPoints = POINTS_FOR_VERIFIED;
        if (status === "resolved") bonusPoints = POINTS_FOR_RESOLVED;
        if (bonusPoints > 0) {
          await storage.updateCitizenProfile(report.reporterId, {
            impactPoints: citizen.impactPoints + bonusPoints,
            resolvedReports: status === "resolved" ? citizen.resolvedReports + 1 : citizen.resolvedReports,
          });
        }
      }

      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Leaderboard ───────────────────────────────────────────────────────────

  app.get("/api/leaderboard", async (req: Request, res: Response) => {
    try {
      const leaders = await storage.getLeaderboard();
      const withRanks = leaders.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
      res.json(withRanks);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Stats ─────────────────────────────────────────────────────────────────

  app.get("/api/stats", async (req: Request, res: Response) => {
    try {
      const all = await storage.getAllReports();
      const resolved = all.filter(r => r.status === "resolved");
      const resolutionTimes = resolved
        .filter(r => r.resolvedAt && r.createdAt)
        .map(r => new Date(r.resolvedAt!).getTime() - new Date(r.createdAt).getTime());
      const avgResolutionDays = resolutionTimes.length > 0
        ? Math.round(resolutionTimes.reduce((a, b) => a + b, 0) / resolutionTimes.length / (1000 * 60 * 60 * 24))
        : null;
      const actionedCount = all.filter(r => r.status !== "pending").length;
      const responseRate = all.length > 0 ? Math.round((actionedCount / all.length) * 100) : 0;

      res.json({
        total: all.length,
        pending: all.filter(r => r.status === "pending").length,
        verified: all.filter(r => r.status === "verified").length,
        in_progress: all.filter(r => r.status === "in_progress").length,
        resolved: resolved.length,
        rejected: all.filter(r => r.status === "rejected").length,
        avgResolutionDays,
        responseRate,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Admin Panel ────────────────────────────────────────────────────────────

  app.get("/admin", (req: Request, res: Response) => {
    res.sendFile("admin.html", { root: "./server/templates" });
  });

  const httpServer = createServer(app);
  return httpServer;
}
