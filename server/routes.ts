import type { Express } from "express";
import { createServer, type Server } from "node:http";
import { randomUUID } from "crypto";
import { storage } from "./storage";

const POINTS_FOR_REPORT = 5;
const POINTS_FOR_VERIFIED = 10;
const POINTS_FOR_RESOLVED = 25;

const STATUS_SEQUENCE = ["pending", "verified", "in_progress", "resolved", "rejected"];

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
    return { valid: true, reason: "Could not validate" }; // fail open so network errors don't block submissions
  }
}

export async function registerRoutes(app: Express): Promise<Server> {
  // ─── Citizen Profile ───────────────────────────────────────────────────────

  app.get("/api/citizens/:id", async (req, res) => {
    try {
      const profile = await storage.getCitizenProfile(req.params.id);
      if (!profile) return res.status(404).json({ error: "Profile not found" });
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/citizens", async (req, res) => {
    try {
      const { id, fullName, phone } = req.body;
      if (!id || !fullName) return res.status(400).json({ error: "id and fullName required" });
      const profile = await storage.upsertCitizenProfile({ id, fullName: fullName.trim(), phone: phone || "" });
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/citizens/:id", async (req, res) => {
    try {
      const updates = req.body;
      delete updates.id;
      const profile = await storage.updateCitizenProfile(req.params.id, updates);
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Image Validation ──────────────────────────────────────────────────────

  app.post("/api/validate-image", async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64) return res.status(400).json({ error: "imageBase64 required" });
      const result = await validateImageWithAI(imageBase64, mimeType || "image/jpeg");
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Reports ───────────────────────────────────────────────────────────────

  app.get("/api/reports", async (req, res) => {
    try {
      const all = await storage.getAllReports();
      res.json(all);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/reports/mine", async (req, res) => {
    try {
      const reporterId = req.query.reporterId as string;
      if (!reporterId) return res.status(400).json({ error: "reporterId required" });
      const mine = await storage.getMyReports(reporterId);
      res.json(mine);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/reports/:id", async (req, res) => {
    try {
      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });
      res.json(report);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/reports", async (req, res) => {
    try {
      const { title, description, category, latitude, longitude, address, imageUris, reporterId } = req.body;
      if (!title || !description || !category || latitude == null || longitude == null || !reporterId) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const citizenProfile = await storage.getCitizenProfile(reporterId);
      if (!citizenProfile) return res.status(404).json({ error: "Citizen profile not found" });

      const id = randomUUID();
      const report = await storage.createReport({
        id,
        title: title.trim(),
        description: description.trim(),
        category,
        priority: 5,
        latitude,
        longitude,
        address: address || "Unknown location",
        imageUris: imageUris || [],
        reporterId,
        reporterName: citizenProfile.fullName,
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

  app.delete("/api/reports/:id", async (req, res) => {
    try {
      await storage.deleteReport(req.params.id);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Status Updates ────────────────────────────────────────────────────────

  app.get("/api/reports/:id/updates", async (req, res) => {
    try {
      const updates = await storage.getStatusUpdates(req.params.id);
      res.json(updates);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin: update report status
  app.patch("/api/reports/:id/status", async (req, res) => {
    try {
      const { status, note, authorName } = req.body;
      if (!status) return res.status(400).json({ error: "status required" });

      const report = await storage.getReportById(req.params.id);
      if (!report) return res.status(404).json({ error: "Report not found" });

      const resolvedAt = status === "resolved" ? new Date() : undefined;
      const updated = await storage.updateReportStatus(req.params.id, status, resolvedAt);

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: req.params.id,
        oldStatus: report.status,
        newStatus: status,
        note: note || `Status updated to ${status}`,
        authorName: authorName || "Municipal Admin",
        isAdminUpdate: true,
      });

      // Award additional points for status changes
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

  app.get("/api/leaderboard", async (req, res) => {
    try {
      const leaders = await storage.getLeaderboard();
      const withRanks = leaders.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
      res.json(withRanks);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Stats (admin dashboard) ───────────────────────────────────────────────

  app.get("/api/stats", async (req, res) => {
    try {
      const all = await storage.getAllReports();
      const stats = {
        total: all.length,
        pending: all.filter(r => r.status === "pending").length,
        verified: all.filter(r => r.status === "verified").length,
        in_progress: all.filter(r => r.status === "in_progress").length,
        resolved: all.filter(r => r.status === "resolved").length,
        rejected: all.filter(r => r.status === "rejected").length,
      };
      res.json(stats);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Admin Panel ────────────────────────────────────────────────────────────

  app.get("/admin", (req, res) => {
    res.sendFile("admin.html", { root: "./server/templates" });
  });

  const httpServer = createServer(app);
  return httpServer;
}
