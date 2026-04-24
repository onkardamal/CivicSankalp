import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "node:http";
import { randomUUID, createHmac, timingSafeEqual } from "crypto";
import rateLimit from "express-rate-limit";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import multer from "multer";
import OpenAI from "openai";
import * as SpeechSDK from "microsoft-cognitiveservices-speech-sdk";
import { storage } from "./storage";
import { db } from "./storage";
import { reports, reportVotes, type Report } from "../shared/schema";
import { eq, and } from "drizzle-orm";
import { analyzeIssueWithAI, getAIStatus, triageImageWithAI, validateImageWithAI as validateImageWithProviderAI } from "./ai";
import { writeOfficialComplaintPdfToStream } from "./pdf/official-complaint";

const UPLOADS_DIR = path.resolve(process.cwd(), "uploads", "public");
const OBJECT_BUCKET = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID || "";
const PUBLIC_OBJECT_PATH = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
const PRIVATE_OBJECT_DIR = process.env.PRIVATE_OBJECT_DIR || "";

// Ensure uploads directory exists at import time
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (PRIVATE_OBJECT_DIR) {
  fs.mkdirSync(path.join(PRIVATE_OBJECT_DIR, "public"), { recursive: true });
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
  const secret = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32) {
      console.error(
        "[CivicSankalp] Admin auth disabled: set SESSION_SECRET (32+ random bytes) in production.",
      );
      return null;
    }
  }
  const key = secret || "dev-only-civicsankalp-secret-not-for-production";
  return createHmac("sha256", key).update(pw).digest("hex");
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Admin authentication required" });
    return;
  }
  const token = auth.slice(7);
  const expected = getAdminToken();
  if (!expected) {
    res.status(503).json({ error: "Admin panel not configured. Set ADMIN_PASSWORD environment variable." });
    return;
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
    res.status(401).json({ error: "Invalid admin token" });
    return;
  }
  next();
}

// ─── Citizen Ownership Check ──────────────────────────────────────────────────

function normalizeCitizenId(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const t = raw.trim();
  if (!t || t === "undefined" || t === "null" || t.length > 120) return undefined;
  return t;
}

/** Never use String(req.headers["x-user-id"]) — String(undefined) is the truthy string\"undefined\". */
function parseViewerUserId(req: Request): string | undefined {
  const raw = req.headers["x-user-id"];
  if (raw == null) return undefined;
  if (Array.isArray(raw)) return normalizeCitizenId(raw[0]);
  return normalizeCitizenId(raw);
}

/**
 * Public / citizen API: hide anonymous reporter identity from other users; strip voter id list when anonymous.
 */
function sanitizeReportForViewer(report: Report, viewerId: string | undefined): Report & { viewerHasUpvoted?: boolean } {
  const v = viewerId?.trim();
  const ub = report.upvotedBy ?? [];
  const viewerHasUpvoted = v ? ub.includes(v) : false;

  const normalizedImageUris = Array.isArray((report as any).imageUris)
    ? ((report as any).imageUris as string[])
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .map((u) => {
          // Normalize leaked object-store mount paths into our canonical served route.
          const m = u.match(/\/public\/([a-f0-9-]+\.(?:jpg|jpeg|png|gif))$/i);
          if (m?.[1]) return `/api/images/${m[1]}`;
          return u;
        })
        .filter(Boolean)
    : [];

  const normalizedResolutionImageUrl = (() => {
    const raw = (report as any)?.resolutionImageUrl;
    const u = typeof raw === "string" ? raw.trim() : "";
    if (!u) return null;
    // Normalize leaked object-store mount paths into our canonical served route.
    const m = u.match(/\/public\/([a-f0-9-]+\.(?:jpg|jpeg|png|gif))$/i);
    if (m?.[1]) return `/api/images/${m[1]}`;
    return u;
  })();

  if (report.isAnonymous && v !== report.reporterId) {
    const { upvotedBy: _ub, ...rest } = report;
    return {
      ...rest,
      // Keep the field present for type safety, but do not leak voter ids for anonymous reports.
      upvotedBy: [],
      imageUris: normalizedImageUris,
      resolutionImageUrl: normalizedResolutionImageUrl,
      reporterId: "",
      reporterName: "Anonymous Citizen",
      viewerHasUpvoted,
    };
  }

  return { ...report, imageUris: normalizedImageUris, resolutionImageUrl: normalizedResolutionImageUrl, viewerHasUpvoted };
}

function requireCitizenOwnership(req: Request, res: Response, next: NextFunction): void {
  const userId = parseViewerUserId(req);
  if (!userId || userId !== String(req.params.id).trim()) {
    res.status(403).json({ error: "You can only modify your own profile" });
    return;
  }
  next();
}

// ─── AI (Provider-backed) ─────────────────────────────────────────────────────

async function sendExpoPushNotification(params: {
  expoPushToken: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<void> {
  const { expoPushToken, title, body, data } = params;
  if (!expoPushToken || !expoPushToken.startsWith("ExponentPushToken[")) return;
  try {
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: expoPushToken,
        sound: "default",
        title,
        body,
        data: data || {},
      }),
    });
  } catch {
    // Best-effort notifications; do not block status updates.
  }
}

// ─── Validation Helpers ───────────────────────────────────────────────────────

function sanitizeString(s: unknown, maxLen = 500): string {
  if (typeof s !== "string") return "";
  return s.trim().slice(0, maxLen);
}

/** Max decoded image size (bytes) — enforced before processing or writing to disk */
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function clampPriorityScore(n: unknown, fallback = 1): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(10, Math.max(1, Math.round(v)));
}

function validateIndiaPhoneOptional(phone: string): { ok: true } | { ok: false; error: string } {
  const t = phone.trim();
  if (!t) return { ok: true };
  const digits = t.replace(/\s/g, "");
  let n = digits;
  if (n.startsWith("+91")) n = n.slice(3);
  else if (n.length === 12 && n.startsWith("91")) n = n.slice(2);
  if (!/^[6-9]\d{9}$/.test(n)) {
    return { ok: false, error: "Invalid phone number (10-digit Indian mobile expected)" };
  }
  return { ok: true };
}

function requirePhoneConsent(req: Request, res: Response, next: NextFunction): void {
  const phone = req.body?.phone;
  if (typeof phone === "string" && phone.trim().length > 0) {
    const c = req.headers["x-phone-consent"];
    if (c !== "true" && c !== "1") {
      res.status(400).json({
        error: "Explicit consent is required to store a phone number. Send header X-Phone-Consent: true.",
      });
      return;
    }
  }
  next();
}

function decodeBase64ImagePayload(imageBase64: string): Buffer {
  const raw = imageBase64.replace(/^data:[^;]+;base64,/i, "").trim();
  return Buffer.from(raw, "base64");
}

function buildObjectPublicUrl(filename: string): string | null {
  if (!PUBLIC_OBJECT_PATH) return null;
  const base = PUBLIC_OBJECT_PATH.replace(/\/+$/, "");
  // Only treat PUBLIC_OBJECT_PATH as a public URL when it's actually a URL.
  // Some platforms provide a filesystem-like mount path (e.g. "/replit-objstore-.../public"),
  // which should NOT be stored as an image URL in reports.
  if (!/^https?:\/\//i.test(base)) return null;
  return `${base}/${filename}`;
}

async function uploadToCloudStorageIfConfigured(
  filename: string,
  buffer: Buffer,
  mimeType: string,
): Promise<string | null> {
  // Option 1: Mounted object storage directory (useful in container/platform setups)
  if (PRIVATE_OBJECT_DIR) {
    try {
      const target = path.join(PRIVATE_OBJECT_DIR, "public", filename);
      fs.writeFileSync(target, buffer);
      // Serve via our own `/api/images/:filename` so mobile + web resolve correctly.
      return `/api/images/${filename}`;
    } catch {
      // fall through to next provider
    }
  }

  // Option 2: Google Cloud Storage when credentials are configured
  if (OBJECT_BUCKET) {
    try {
      const mod = await import("@google-cloud/storage");
      const StorageCtor = (mod as any).Storage;
      const storage = new StorageCtor();
      const file = storage.bucket(OBJECT_BUCKET).file(`public/${filename}`);
      await file.save(buffer, {
        resumable: false,
        contentType: mimeType || "application/octet-stream",
        public: true,
      });
      const explicit = buildObjectPublicUrl(filename);
      if (explicit) return explicit;
      return `https://storage.googleapis.com/${OBJECT_BUCKET}/public/${filename}`;
    } catch {
      // ignore and fallback
    }
  }

  return null;
}

function inferDepartmentFromCategory(category: string): string {
  const map: Record<string, string> = {
    road: "Public Works (Roads)",
    waste: "Sanitation Department",
    water: "Water Supply Department",
    electricity: "Electricity Department",
    drainage: "Storm Water / Drainage Department",
    public_safety: "Civic Safety Department",
    other: "Municipal General Department",
  };
  return map[category] || "Municipal General Department";
}

function departmentTag(dept: string): string {
  return `department:${dept.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}`;
}

function inferWardNumber(wardNumber: unknown, address: unknown): string | undefined {
  if (typeof wardNumber === "string" && wardNumber.trim()) return sanitizeString(wardNumber, 50);
  if (typeof address !== "string") return undefined;
  const text = address.trim();
  // Accept patterns like "Ward 12", "W-12", "Ward No. 45"
  const wardMatch = text.match(/\b(?:ward|w)[\s\-]*(?:no\.?\s*)?(\d{1,3})\b/i);
  if (wardMatch?.[1]) return wardMatch[1];
  const pinMatch = text.match(/\b\d{6}\b/);
  if (pinMatch) return `PIN-${pinMatch[0]}`;
  return undefined;
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Apply general rate limiting to all API routes
  app.use("/api", generalLimiter);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024 }, // 12MB
  });

  const VOICE_TMP_DIR = path.join(os.tmpdir(), "civicsankalp-voice");
  fs.mkdirSync(VOICE_TMP_DIR, { recursive: true });
  const voiceUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, VOICE_TMP_DIR),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || "").toLowerCase();
        // Force .wav to match Azure Speech AudioConfig.fromWavFileInput expectations.
        cb(null, `${randomUUID()}${ext === ".wav" ? ".wav" : ".wav"}`);
      },
    }),
    limits: { fileSize: 12 * 1024 * 1024 }, // 12MB
  });

  function getOpenAIClient(): OpenAI | null {
    const apiKey = process.env.OPENAI_API_KEY?.trim() || process.env.AI_INTEGRATIONS_OPENAI_API_KEY?.trim();
    if (!apiKey) return null;
    const baseURL = process.env.OPENAI_BASE_URL?.trim() || process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim();
    return new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
  }

  // For Whisper transcription, use a *standard* OpenAI client with the original key only.
  // This avoids any custom proxy/baseURL behavior that may not support audio endpoints.
  function getWhisperOpenAIClient(): OpenAI | null {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) return null;
    return new OpenAI({ apiKey });
  }

  // ─── AI Status ─────────────────────────────────────────────────────────────

  app.get("/api/ai/status", (_req: Request, res: Response) => {
    // Never return secrets; only report which provider is selected and whether it appears configured.
    res.json(getAIStatus());
  });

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
      const viewer = parseViewerUserId(req);
      const id = String(req.params.id).trim();
      const profile = await storage.getCitizenProfile(id);
      if (!profile) return res.status(404).json({ error: "Profile not found" });
      if (viewer === id) {
        res.json(profile);
        return;
      }
      res.json({
        id: profile.id,
        fullName: profile.fullName,
        impactPoints: profile.impactPoints,
        totalReports: profile.totalReports,
        resolvedReports: profile.resolvedReports,
        wardNumber: profile.wardNumber,
        createdAt: profile.createdAt,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/citizens", requirePhoneConsent, async (req: Request, res: Response) => {
    try {
      const { id, fullName, phone, wardNumber } = req.body;
      if (!id || !fullName) return res.status(400).json({ error: "id and fullName required" });
      if (typeof id !== "string" || id.length > 100) return res.status(400).json({ error: "Invalid id" });
      const phoneStr = typeof phone === "string" ? phone : "";
      const pv = validateIndiaPhoneOptional(phoneStr);
      if (!pv.ok) return res.status(400).json({ error: pv.error });
      const profile = await storage.upsertCitizenProfile({
        id: id.trim(),
        fullName: sanitizeString(fullName, 100),
        phone: sanitizeString(phoneStr, 20),
        wardNumber: wardNumber ? sanitizeString(wardNumber, 50) : undefined,
      });
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch("/api/citizens/:id", requireCitizenOwnership, requirePhoneConsent, async (req: Request, res: Response) => {
    try {
      const updates = { ...req.body };
      delete updates.id;
      delete updates.impactPoints;
      delete updates.totalReports;
      delete updates.resolvedReports;
      if (updates.fullName) updates.fullName = sanitizeString(updates.fullName, 100);
      if (updates.phone !== undefined) {
        const phoneStr = typeof updates.phone === "string" ? updates.phone : "";
        const pv = validateIndiaPhoneOptional(phoneStr);
        if (!pv.ok) return res.status(400).json({ error: pv.error });
        updates.phone = sanitizeString(phoneStr, 20);
      }
      if (updates.wardNumber) updates.wardNumber = sanitizeString(updates.wardNumber, 50);
      const profile = await storage.updateCitizenProfile(String(req.params.id), updates);
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/citizens/:id", requireCitizenOwnership, async (req: Request, res: Response) => {
    try {
      await storage.deleteCitizenAccount(String(req.params.id));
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
      if (imageBase64.length > 6_000_000) {
        return res.status(400).json({ error: "Image payload too large" });
      }
      let buffer: Buffer;
      try {
        buffer = decodeBase64ImagePayload(imageBase64);
      } catch {
        return res.status(400).json({ error: "Invalid base64 image data" });
      }
      if (buffer.length > MAX_IMAGE_BYTES) {
        return res.status(400).json({ error: `Image must be under ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB` });
      }

      // Enforce AI validation/triage (fail-closed if IMAGE_VALIDATION_STRICT=true)
      const strict = (process.env.IMAGE_VALIDATION_STRICT || "").trim().toLowerCase() === "true";
      const triage = await triageImageWithAI({
        imageBase64,
        mimeType: mimeType || "image/jpeg",
        strict,
      });
      if (!triage.isValid) {
        return res.status(400).json({ error: triage.reason || "Image rejected by validation." });
      }

      const ext = mimeType === "image/png" ? "png" : mimeType === "image/gif" ? "gif" : "jpg";
      const filename = `${randomUUID()}.${ext}`;
      const cloudUrl = await uploadToCloudStorageIfConfigured(filename, buffer, mimeType || "image/jpeg");
      if (cloudUrl) {
        return res.json({ url: cloudUrl, storage: "cloud" });
      }

      const filePath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(filePath, buffer);
      return res.json({ url: `/api/images/${filename}` });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/images/:filename", async (req: Request, res: Response) => {
    try {
      const filename = String(req.params.filename);
      if (!/^[a-f0-9-]+\.(jpg|jpeg|png|gif)$/i.test(filename)) {
        return res.status(400).json({ error: "Invalid filename" });
      }
      const filePath = path.join(UPLOADS_DIR, filename);
      const altPath = PRIVATE_OBJECT_DIR ? path.join(PRIVATE_OBJECT_DIR, "public", filename) : "";
      const existsPrimary = fs.existsSync(filePath);
      const existsAlt = !!altPath && fs.existsSync(altPath);
      if (!existsPrimary && !existsAlt) return res.status(404).json({ error: "Image not found" });
      const ext = filename.split(".").pop()?.toLowerCase();
      const contentType = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : "image/jpeg";
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      const fileBuffer = fs.readFileSync(existsPrimary ? filePath : altPath);
      return res.send(fileBuffer);
    } catch {
      return res.status(404).json({ error: "Image not found" });
    }
  });

  // ─── Image Validation ──────────────────────────────────────────────────────

  app.post("/api/validate-image", aiLimiter, async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64) return res.status(400).json({ error: "imageBase64 required" });
      if (typeof imageBase64 !== "string" || imageBase64.length > 6_000_000) {
        return res.status(400).json({ error: "Image too large or invalid" });
      }
      let buf: Buffer;
      try {
        buf = decodeBase64ImagePayload(imageBase64);
      } catch {
        return res.status(400).json({ error: "Invalid base64 image data" });
      }
      if (buf.length > MAX_IMAGE_BYTES) {
        return res.status(400).json({ error: `Image must be under ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB` });
      }

      const strict = (process.env.IMAGE_VALIDATION_STRICT || "").trim().toLowerCase() === "true";
      const triage = await triageImageWithAI({ imageBase64, mimeType: mimeType || "image/jpeg", strict });

      // Backwards compatible payload for older clients (valid/reason),
      // plus the structured fields for "Zero-Touch Reporting".
      res.json({
        valid: triage.isValid,
        reason: triage.reason,
        title: triage.title,
        description: triage.description,
        category: triage.category,
        priority_score: triage.priority_score,
        aiUnavailable: triage.aiUnavailable === true,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Voice Transcription (Whisper) ──────────────────────────────────────────
  app.post("/api/transcribe-audio", aiLimiter, upload.single("audio"), async (req: Request, res: Response) => {
    try {
      const client = getOpenAIClient();
      if (!client) return res.status(503).json({ error: "OpenAI is not configured. Set OPENAI_API_KEY." });

      const file = (req as any).file as { buffer: Buffer; originalname: string; mimetype: string } | undefined;
      if (!file?.buffer?.length) return res.status(400).json({ error: "audio file is required (field: audio)" });

      const filename = file.originalname || "recording.m4a";
      const mime = file.mimetype || "audio/m4a";

      // OpenAI JS SDK accepts File in Node 18+ (Node 22 in this workspace).
      const blob = new Blob([new Uint8Array(file.buffer)], { type: mime });
      const audio = new File([blob], filename, { type: mime });

      const result = await client.audio.transcriptions.create({
        file: audio,
        model: process.env.WHISPER_MODEL?.trim() || "whisper-1",
        language: "en",
      });

      const text = (result as any)?.text;
      if (typeof text !== "string" || !text.trim()) {
        return res.status(502).json({ error: "Transcription returned empty text" });
      }

      res.json({ text: text.trim() });
    } catch (e: any) {
      const msg = e?.message ?? String(e);
      res.status(500).json({ error: msg });
    }
  });

  // Voice transcription (Azure Speech) — expects a physical .wav file on disk.
  app.post("/api/voice/transcribe", aiLimiter, voiceUpload.single("audio"), async (req: Request, res: Response) => {
    const file = (req as any).file as { path?: string; originalname?: string } | undefined;
    try {
      const key = process.env.AZURE_SPEECH_KEY?.trim();
      const region = process.env.AZURE_SPEECH_REGION?.trim();
      if (!key || !region) {
        return res.status(503).json({ error: "Azure Speech not configured. Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION." });
      }
      if (!file?.path) return res.status(400).json({ error: "audio file is required (field: audio)" });

      const speechConfig = SpeechSDK.SpeechConfig.fromSubscription(key, region);
      speechConfig.speechRecognitionLanguage = "en-IN";
      // Azure Speech SDK AudioConfig is most reliable with a physical WAV buffer.
      const wavBuffer = fs.readFileSync(file.path);
      const audioConfig = SpeechSDK.AudioConfig.fromWavFileInput(wavBuffer);
      const recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);

      const result = await new Promise<any>((resolve, reject) => {
        recognizer.recognizeOnceAsync(
          (r: any) => resolve(r),
          (err: any) => reject(err),
        );
      });

      const reason = result?.reason;
      const recognized =
        reason === SpeechSDK.ResultReason.RecognizedSpeech ? String(result.text || "").trim() : "";

      if (!recognized) {
        const detail = result?.errorDetails ? ` ${String(result.errorDetails)}` : "";
        return res.status(502).json({ error: `Transcription failed.${detail}` });
      }

      res.json({ text: recognized });
    } catch (e: any) {
      const msg = e?.message ?? String(e);
      res.status(500).json({ error: msg });
    } finally {
      try {
        if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {
        // best effort cleanup
      }
    }
  });

  // ─── Reports ───────────────────────────────────────────────────────────────

  app.get("/api/reports", async (req: Request, res: Response) => {
    try {
      const limit = Math.min(Math.max(parseInt(req.query.limit as string, 10) || 50, 1), 100);
      const offset = Math.max(parseInt(req.query.offset as string, 10) || 0, 0);
      const viewer = parseViewerUserId(req);
      const all = await storage.getAllReports(limit, offset);
      res.json(all.map((r) => sanitizeReportForViewer(r, viewer)));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/reports/mine", async (req: Request, res: Response) => {
    try {
      const viewer = parseViewerUserId(req);
      const reporterId = normalizeCitizenId(req.query.reporterId as string);
      if (!reporterId) return res.status(400).json({ error: "reporterId required" });
      if (!viewer || viewer !== reporterId) {
        return res.status(403).json({ error: "X-User-Id must match reporterId to list your reports" });
      }
      const mine = await storage.getMyReports(reporterId);
      res.json(mine.map((r) => sanitizeReportForViewer(r, viewer)));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/reports/:id", async (req: Request, res: Response) => {
    try {
      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });
      const viewer = parseViewerUserId(req);
      res.json(sanitizeReportForViewer(report, viewer));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Download: Official Action Kit complaint PDF (citizen-generated)
  app.get("/api/reports/:id/official-complaint.pdf", async (req: Request, res: Response) => {
    try {
      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      const filename = `civicsankalp-complaint-${report.id}.pdf`;
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Cache-Control", "no-store");

      writeOfficialComplaintPdfToStream({ report, stream: res });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? String(e) });
    }
  });

  // Download: Official Action Kit complaint PDF (citizen-generated)
  app.get("/api/reports/:id/official-complaint.pdf", async (req: Request, res: Response) => {
    try {
      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      const filename = `civicsankalp-complaint-${report.id}.pdf`;
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      // Avoid caching; report status/priority can change.
      res.setHeader("Cache-Control", "no-store");

      writeOfficialComplaintPdfToStream({ report, stream: res });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? String(e) });
    }
  });

  app.post("/api/reports", submitLimiter, async (req: Request, res: Response) => {
    try {
      const { title, description, category, latitude, longitude, address, imageUris, reporterId, isEmergency, isAnonymous, wardNumber } = req.body;

      // Validation
      if (!title || !description || !category || latitude == null || longitude == null || !reporterId) {
        return res.status(400).json({ error: "Missing required fields: title, description, category, latitude, longitude, reporterId" });
      }
      if (typeof title !== "string" || title.trim().length < 5 || title.trim().length > 100) {
        return res.status(400).json({ error: "Title must be between 5 and 100 characters" });
      }
      if (typeof description !== "string" || description.trim().length < 10 || description.trim().length > 1000) {
        return res.status(400).json({ error: "Description must be between 10 and 1000 characters" });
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

      const authenticatedReporterId = normalizeCitizenId(typeof reporterId === "string" ? reporterId : "");
      if (!authenticatedReporterId) {
        return res.status(400).json({ error: "Invalid reporterId" });
      }
      const submitter = parseViewerUserId(req);
      if (!submitter || submitter !== authenticatedReporterId) {
        return res.status(403).json({ error: "X-User-Id header must match reporterId" });
      }

      // Duplicate detection (within ~500m and 48 hours)
      const radiusDeg = 0.005;
      const recentReports = await storage.findNearbyRecentReports(latitude, longitude, radiusDeg);
      const duplicates = recentReports.filter(r => r.category === category);

      if (duplicates.length > 0 && String(req.query.ignoreDuplicate) !== 'true') {
        return res.status(409).json({ 
          duplicateId: duplicates[0].id, 
          message: "A similar report exists nearby. Consider upvoting it instead." 
        });
      }

      const citizenProfile = await storage.getCitizenProfile(authenticatedReporterId);
      if (!citizenProfile) return res.status(404).json({ error: "Citizen profile not found" });

      const id = randomUUID();
      const routedDepartment = inferDepartmentFromCategory(category);
      const normalizedWard = inferWardNumber(wardNumber, address);
      const priorityScore = clampPriorityScore((req.body as any)?.priorityScore ?? (req.body as any)?.priority_score, 1);

      const report = await storage.createReport({
        id,
        title: sanitizeString(title, 200),
        description: sanitizeString(description, 2000),
        category,
        priority: 5,
        priorityScore,
        latitude,
        longitude,
        address: sanitizeString(address || "Unknown location", 500),
        wardNumber: normalizedWard,
        imageUris: Array.isArray(imageUris) ? imageUris.slice(0, 5) : [],
        reporterId: authenticatedReporterId,
        reporterName: citizenProfile.fullName,
        isAnonymous: isAnonymous === true,
        isEmergency: isEmergency === true,
      });

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: id,
        oldStatus: null,
        newStatus: "pending",
        note: `Report submitted successfully. Routed to ${routedDepartment} for review.`,
        authorName: "System",
        isAdminUpdate: false,
      });

      await storage.updateCitizenProfile(authenticatedReporterId, {
        impactPoints: citizenProfile.impactPoints + POINTS_FOR_REPORT,
        totalReports: citizenProfile.totalReports + 1,
      });

      // Run AI analysis in the background (non-blocking)
      analyzeIssueWithAI({ title, description, category }).then(async (aiResult) => {
        if (aiResult && report.id) {
          const aiDept = aiResult.department?.trim();
          const finalDept = aiDept || routedDepartment;
          const routedTag = departmentTag(finalDept);

          // If AI suggests a different department than the category mapping, record it transparently.
          if (aiDept && aiDept !== routedDepartment) {
            await storage.createStatusUpdate({
              id: randomUUID(),
              reportId: report.id,
              oldStatus: report.status,
              newStatus: report.status,
              note: `Auto-routed to ${aiDept} based on report details.`,
              authorName: "System",
              isAdminUpdate: false,
            });
          }

          await storage.updateReportAI(
            report.id,
            aiResult.aiSummary,
            [...(aiResult.aiTags || []), routedTag],
            aiResult.aiPriorityReason,
            aiResult.priority,
          );
        }
      }).catch(() => {});

      const updatedProfile = await storage.getCitizenProfile(authenticatedReporterId);
      res.json({
        report: sanitizeReportForViewer(report, submitter),
        citizen: updatedProfile,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Citizen withdraw: delete own pending report within 24h
  app.delete("/api/reports/:id/withdraw", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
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

      await storage.deleteReport(String(req.params.id));
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Community upvote: toggle "me too" for a report
  app.post("/api/reports/:id/upvote", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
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
      } as object).where(eq(reports.id, String(req.params.id)));

      // Keep report_votes in sync with upvoted_by (POST /vote used same table; avoids split-brain state)
      const rid = String(req.params.id);
      if (alreadyUpvoted) {
        await db
          .delete(reportVotes)
          .where(and(eq(reportVotes.reportId, rid), eq(reportVotes.citizenId, userId)));
      } else {
        try {
          await db.insert(reportVotes).values({ reportId: rid, citizenId: userId });
        } catch {
          /* duplicate row or race; upvoted_by is still authoritative */
        }
      }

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
      const userId = parseViewerUserId(req);
      if (!userId) return res.json({ voted: false, voteCount: 0 });

      const [vote] = await db
        .select()
        .from(reportVotes)
        .where(and(eq(reportVotes.reportId, String(req.params.id)), eq(reportVotes.citizenId, userId)));

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      res.json({ voted: !!vote, voteCount: report.upvoteCount });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // POST vote (me too)
  app.post("/api/reports/:id/vote", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      const [existing] = await db
        .select()
        .from(reportVotes)
        .where(and(eq(reportVotes.reportId, String(req.params.id)), eq(reportVotes.citizenId, userId)));

      if (existing) {
        return res.json({ upvoteCount: report.upvoteCount, upvoted: true });
      }

      await db.insert(reportVotes).values({
        reportId: String(req.params.id) as string,
        citizenId: userId,
      });

      const newCount = (report.upvoteCount ?? 0) + 1;
      const newUpvotedBy = [...(report.upvotedBy ?? [])];
      if (!newUpvotedBy.includes(userId)) newUpvotedBy.push(userId);

      await db.update(reports).set({
        upvoteCount: newCount,
        upvotedBy: newUpvotedBy,
        updatedAt: new Date(),
      } as object).where(eq(reports.id, String(req.params.id)));

      res.json({ upvoteCount: newCount, upvoted: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // DELETE vote (withdraw me too)
  app.delete("/api/reports/:id/vote", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      await db
        .delete(reportVotes)
        .where(and(eq(reportVotes.reportId, String(req.params.id)), eq(reportVotes.citizenId, userId)));

      const newUpvotedBy = (report.upvotedBy ?? []).filter((id) => id !== userId);
      const newCount = Math.max(0, newUpvotedBy.length);

      await db.update(reports).set({
        upvoteCount: newCount,
        upvotedBy: newUpvotedBy,
        updatedAt: new Date(),
      } as object).where(eq(reports.id, String(req.params.id)));

      res.json({ upvoteCount: newCount, upvoted: false });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Citizen feedback on resolved report (confirm/dispute)
  app.post("/api/reports/:id/feedback", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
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
      }).where(eq(reports.id, String(req.params.id)));

      const updated = await storage.getReportById(String(req.params.id));
      res.json(updated ? sanitizeReportForViewer(updated, userId) : updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Reopen a resolved report
  app.post("/api/reports/:id/reopen", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });
      if (report.reporterId !== userId) {
        return res.status(403).json({ error: "Only the reporter can reopen this report" });
      }
      if (report.status !== "resolved") {
        return res.status(400).json({ error: "Only resolved reports can be reopened" });
      }

      const { note } = req.body as { note?: string };

      await db.update(reports).set({
        status: "in_progress",
        resolvedAt: null,
        citizenFeedback: "disputed",
        citizenFeedbackNote: note?.trim() || null,
        citizenFeedbackAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(reports.id, String(req.params.id)));

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: String(req.params.id),
        oldStatus: "resolved",
        newStatus: "in_progress",
        note: note || "Citizen reopened the report: Issue persists.",
        authorName: report.isAnonymous ? "Anonymous Citizen" : report.reporterName,
        isAdminUpdate: false,
      });

      const updated = await storage.getReportById(String(req.params.id));
      res.json(updated ? sanitizeReportForViewer(updated, userId) : updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Confirm a resolved report
  app.post("/api/reports/:id/confirm-resolved", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });
      if (report.reporterId !== userId) {
        return res.status(403).json({ error: "Only the reporter can confirm this report" });
      }
      if (report.status !== "resolved") {
        return res.status(400).json({ error: "Only resolved reports can be confirmed" });
      }

      const { note } = req.body as { note?: string };

      await db.update(reports).set({
        citizenFeedback: "confirmed",
        citizenFeedbackNote: note?.trim() || null,
        citizenFeedbackAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(reports.id, String(req.params.id)));

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: String(req.params.id),
        oldStatus: "resolved",
        newStatus: "resolved",
        note: note || "Citizen confirmed the issue is resolved.",
        authorName: report.isAnonymous ? "Anonymous Citizen" : report.reporterName,
        isAdminUpdate: false,
      });

      const updated = await storage.getReportById(String(req.params.id));
      res.json(updated ? sanitizeReportForViewer(updated, userId) : updated);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Get comments for a report
  app.get("/api/reports/:id/comments", async (req: Request, res: Response) => {
    try {
      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });
      const viewer = parseViewerUserId(req);
      const { reportComments } = await import("../shared/schema");
      const { asc } = await import("drizzle-orm");
      const rows = await db
        .select()
        .from(reportComments)
        .where(eq(reportComments.reportId, String(req.params.id)))
        .orderBy(asc(reportComments.createdAt));
      const comments = rows.map((c) => {
        if (report.isAnonymous && c.authorId === report.reporterId && viewer !== report.reporterId) {
          return { ...c, authorId: "" };
        }
        return c;
      });
      res.json(comments);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Post a comment on a report
  app.post("/api/reports/:id/comments", async (req: Request, res: Response) => {
    try {
      const userId = parseViewerUserId(req);
      if (!userId) return res.status(403).json({ error: "X-User-Id header required" });

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      const { body } = req.body as { body?: string };
      if (!body || !body.trim()) return res.status(400).json({ error: "Comment body is required" });
      if (body.trim().length > 500) return res.status(400).json({ error: "Comment must be under 500 characters" });

      const citizen = await storage.getCitizenProfile(userId);
      const authorName =
        report.isAnonymous && report.reporterId === userId
          ? "Anonymous Citizen"
          : (citizen?.fullName || "Citizen");

      const { reportComments } = await import("../shared/schema");
      const [comment] = await db.insert(reportComments).values({
        reportId: String(req.params.id) as string,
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
      await storage.deleteReport(String(req.params.id));
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Status Updates ────────────────────────────────────────────────────────

  app.get("/api/reports/:id/updates", async (req: Request, res: Response) => {
    try {
      const updates = await storage.getStatusUpdates(String(req.params.id));
      res.json(updates);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin: update report status
  app.patch("/api/reports/:id/status", requireAdmin, async (req: Request, res: Response) => {
    try {
      const { status, note, authorName, resolutionImageUrl, resolutionImageBase64, resolutionImageMimeType } = req.body;
      if (!status) return res.status(400).json({ error: "status required" });
      const validStatuses = ["pending", "verified", "in_progress", "resolved", "rejected"];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: "Invalid status" });
      }

      const report = await storage.getReportById(String(req.params.id));
      if (!report) return res.status(404).json({ error: "Report not found" });

      let finalResolutionUrl: string | null | undefined = undefined;
      if (status === "resolved") {
        if (typeof resolutionImageUrl === "string" && resolutionImageUrl.trim()) {
          finalResolutionUrl = sanitizeString(resolutionImageUrl, 2000);
        } else if (typeof resolutionImageBase64 === "string" && resolutionImageBase64.trim()) {
          const mt = typeof resolutionImageMimeType === "string" ? resolutionImageMimeType : "image/jpeg";
          if (resolutionImageBase64.length > 6_000_000) {
            return res.status(400).json({ error: "Resolution image payload too large" });
          }
          let buffer: Buffer;
          try {
            buffer = decodeBase64ImagePayload(resolutionImageBase64);
          } catch {
            return res.status(400).json({ error: "Invalid base64 resolution image" });
          }
          if (buffer.length > MAX_IMAGE_BYTES) {
            return res
              .status(400)
              .json({ error: `Resolution image must be under ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB` });
          }
          const ext = mt === "image/png" ? "png" : mt === "image/gif" ? "gif" : "jpg";
          const filename = `${randomUUID()}.${ext}`;
          const cloudUrl = await uploadToCloudStorageIfConfigured(filename, buffer, mt || "image/jpeg");
          if (cloudUrl) {
            finalResolutionUrl = cloudUrl;
          } else {
            const filePath = path.join(UPLOADS_DIR, filename);
            fs.writeFileSync(filePath, buffer);
            finalResolutionUrl = `/api/images/${filename}`;
          }
        } else {
          return res.status(400).json({ error: "resolutionImageUrl or resolutionImageBase64 is required when resolving a report" });
        }
      } else if (status !== "resolved" && report.status === "resolved") {
        // If moving away from resolved, clear proof-of-fix + resolvedAt (caller already clears resolvedAt below).
        finalResolutionUrl = null;
      }

      const resolvedAt =
        status === "resolved"
          ? new Date()
          : report.resolvedAt
            ? null
            : undefined;
      const updated = await storage.updateReportStatus(String(req.params.id), status, {
        resolvedAt,
        ...(finalResolutionUrl === undefined ? {} : { resolutionImageUrl: finalResolutionUrl }),
      });

      await storage.createStatusUpdate({
        id: randomUUID(),
        reportId: String(req.params.id),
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

        if (citizen.expoPushToken) {
          const prettyStatus = status === "in_progress" ? "In Progress" : status[0].toUpperCase() + status.slice(1);
          const body =
            status === "resolved"
              ? `Action taken: "${report.title}" was resolved. Tap to see proof.`
              : `"${report.title}" is now ${prettyStatus}.`;
          void sendExpoPushNotification({
            expoPushToken: citizen.expoPushToken,
            title: "CivicSankalp: Report Status Updated",
            body,
            data: {
              reportId: report.id,
              status,
              ...(finalResolutionUrl ? { resolutionImageUrl: finalResolutionUrl } : {}),
            },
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
      console.error("Leaderboard error:", e);
      res.status(500).json({ error: e?.message ?? String(e) });
    }
  });

  // ─── Stats ─────────────────────────────────────────────────────────────────

  app.get("/api/stats", async (req: Request, res: Response) => {
    try {
      const REPORT_CATEGORIES = [
        "road",
        "waste",
        "water",
        "electricity",
        "drainage",
        "public_safety",
        "other",
      ] as const;

      // Fetch all reports (high limit to cover real-world scale)
      const all = await storage.getAllReports(100000, 0);
      const resolved = all.filter(r => r.status === "resolved");
      const resolutionTimes = resolved
        .filter(r => r.resolvedAt && r.createdAt)
        .map(r => new Date(r.resolvedAt!).getTime() - new Date(r.createdAt).getTime());
      const avgResolutionDays = resolutionTimes.length > 0
        ? Math.round(resolutionTimes.reduce((a, b) => a + b, 0) / resolutionTimes.length / (1000 * 60 * 60 * 24))
        : null;
      const actionedCount = all.filter(r => r.status !== "pending").length;
      const responseRate = all.length > 0 ? Math.round((actionedCount / all.length) * 100) : 0;

      const byCategory: Record<
        string,
        { total: number; pending: number; verified: number; in_progress: number; resolved: number; rejected: number }
      > = {};
      const avgResolutionDaysByCategory: Record<string, number | null> = {};

      for (const cat of REPORT_CATEGORIES) {
        const subset = all.filter(r => r.category === cat);
        byCategory[cat] = {
          total: subset.length,
          pending: subset.filter(r => r.status === "pending").length,
          verified: subset.filter(r => r.status === "verified").length,
          in_progress: subset.filter(r => r.status === "in_progress").length,
          resolved: subset.filter(r => r.status === "resolved").length,
          rejected: subset.filter(r => r.status === "rejected").length,
        };
        const resolvedCat = subset.filter(
          r => r.status === "resolved" && r.resolvedAt && r.createdAt,
        );
        const catTimes = resolvedCat.map(
          r => new Date(r.resolvedAt!).getTime() - new Date(r.createdAt).getTime(),
        );
        avgResolutionDaysByCategory[cat] =
          catTimes.length > 0
            ? Math.round(catTimes.reduce((a, b) => a + b, 0) / catTimes.length / (1000 * 60 * 60 * 24))
            : null;
      }

      res.json({
        total: all.length,
        pending: all.filter(r => r.status === "pending").length,
        verified: all.filter(r => r.status === "verified").length,
        in_progress: all.filter(r => r.status === "in_progress").length,
        resolved: resolved.length,
        rejected: all.filter(r => r.status === "rejected").length,
        avgResolutionDays,
        responseRate,
        byCategory,
        avgResolutionDaysByCategory,
      });
    } catch (e: any) {
      console.error("Stats error:", e);
      res.status(500).json({ error: e?.message ?? String(e) });
    }
  });

  // ─── Admin Panel ────────────────────────────────────────────────────────────

  app.get("/admin", (req: Request, res: Response) => {
    res.sendFile("admin.html", { root: "./server/templates" });
  });

  const httpServer = createServer(app);
  return httpServer;
}
