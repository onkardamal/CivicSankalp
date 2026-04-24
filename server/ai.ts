import { GoogleGenerativeAI } from "@google/generative-ai";

export type AIAnalysis = {
  aiSummary: string;
  aiTags: string[];
  aiPriorityReason: string;
  priority: number; // 1..10
};

export type ImageValidation = { valid: boolean; reason: string };

type Provider = "mock" | "gemini";

function getProvider(): Provider {
  const p = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (p === "gemini") return "gemini";
  return "mock";
}

function clampPriority(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return 5;
  return Math.min(10, Math.max(1, Math.round(v)));
}

function mockAnalyze(category: string): AIAnalysis {
  return {
    aiSummary: `Local issue reported regarding ${category} requiring municipal attention.`,
    aiTags: [category, "citizen-report", "pending-review"],
    aiPriorityReason: "Standard priority assigned pending manual administrative review.",
    priority: 5,
  };
}

function mockValidate(): ImageValidation {
  return { valid: true, reason: "Image appears valid (auto-approved by local system)." };
}

function geminiClient(): GoogleGenerativeAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GoogleGenerativeAI(key);
}

export async function analyzeIssueWithAI(params: {
  title: string;
  description: string;
  category: string;
}): Promise<AIAnalysis | null> {
  const provider = getProvider();
  if (provider === "mock") return mockAnalyze(params.category);

  const client = geminiClient();
  if (!client) return mockAnalyze(params.category);

  try {
    const modelName = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-1.5-flash";
    const model = client.getGenerativeModel({ model: modelName });

    const prompt =
      "You are assisting a civic issue reporting app in India.\n" +
      "Given the report, return a STRICT JSON object with keys:\n" +
      `- aiSummary: string (<= 180 chars)\n` +
      "- aiTags: string[] (1..6 tags, lowercase, snake_case)\n" +
      "- aiPriorityReason: string (<= 140 chars)\n" +
      "- priority: number (1..10)\n" +
      "No markdown, no extra text.\n\n" +
      `title: ${params.title}\n` +
      `category: ${params.category}\n` +
      `description: ${params.description}\n`;

    const r = await model.generateContent(prompt);
    const text = r.response.text().trim();

    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    const jsonStr = jsonStart >= 0 && jsonEnd > jsonStart ? text.slice(jsonStart, jsonEnd + 1) : text;
    const parsed = JSON.parse(jsonStr) as Partial<AIAnalysis>;

    const tags = Array.isArray(parsed.aiTags)
      ? parsed.aiTags
          .map((t) => (typeof t === "string" ? t.trim().toLowerCase() : ""))
          .filter(Boolean)
          .slice(0, 6)
      : [];

    return {
      aiSummary: typeof parsed.aiSummary === "string" ? parsed.aiSummary.trim().slice(0, 180) : mockAnalyze(params.category).aiSummary,
      aiTags: tags.length > 0 ? tags : mockAnalyze(params.category).aiTags,
      aiPriorityReason:
        typeof parsed.aiPriorityReason === "string"
          ? parsed.aiPriorityReason.trim().slice(0, 140)
          : mockAnalyze(params.category).aiPriorityReason,
      priority: clampPriority(parsed.priority),
    };
  } catch {
    return mockAnalyze(params.category);
  }
}

export async function validateImageWithAI(params: {
  imageBase64: string;
  mimeType?: string;
}): Promise<ImageValidation> {
  const provider = getProvider();
  if (provider === "mock") return mockValidate();

  const client = geminiClient();
  if (!client) return mockValidate();

  // Vision is optional; keep conservative: if anything fails, allow upload rather than block.
  try {
    const modelName = process.env.GEMINI_VISION_MODEL?.trim() || "gemini-1.5-flash";
    const model = client.getGenerativeModel({ model: modelName });

    const prompt =
      "You are validating whether an image shows a REAL civic/infrastructure issue in India.\n" +
      "Approve if it likely shows potholes, garbage, broken streetlights, drainage leaks, unsafe conditions, etc.\n" +
      "Reject if it's selfies, food, memes, unrelated screenshots, or blank.\n" +
      "Return STRICT JSON: {\"valid\": boolean, \"reason\": string (<=120 chars)}. No extra text.";

    const raw = params.imageBase64.replace(/^data:[^;]+;base64,/i, "").trim();
    const mime = (params.mimeType || "image/jpeg").trim() || "image/jpeg";

    const r = await model.generateContent([
      prompt,
      {
        inlineData: {
          data: raw,
          mimeType: mime,
        },
      },
    ]);

    const text = r.response.text().trim();
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    const jsonStr = jsonStart >= 0 && jsonEnd > jsonStart ? text.slice(jsonStart, jsonEnd + 1) : text;
    const parsed = JSON.parse(jsonStr) as Partial<ImageValidation>;

    const valid = parsed.valid === true;
    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 120)
        : valid
          ? "Image appears relevant to a civic issue."
          : "Image does not appear to show a civic issue.";

    return { valid, reason };
  } catch {
    return mockValidate();
  }
}

