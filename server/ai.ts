import { GoogleGenerativeAI } from "@google/generative-ai";
import OpenAI from "openai";
import pRetry, { AbortError } from "p-retry";

export type AIAnalysis = {
  aiSummary: string;
  aiTags: string[];
  aiPriorityReason: string;
  priority: number; // 1..10
  /**
   * Optional routing output (UI/backend can read from aiTags).
   * Example: "Sanitation Department"
   */
  department?: string;
};

export type ImageValidation = { valid: boolean; reason: string };
export type ImageTriage = {
  isValid: boolean;
  reason: string;
  title?: string;
  description?: string;
  category?: "road" | "waste" | "water" | "electricity" | "drainage" | "public_safety" | "other";
  priority_score?: number; // 1..10
  aiUnavailable?: boolean;
};

type Provider = "mock" | "gemini" | "openai" | "azure_openai";

export function getAIProvider(): Provider {
  const p = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (p === "gemini") return "gemini";
  if (p === "openai") return "openai";
  if (p === "azure_openai" || p === "azure-openai" || p === "azure") return "azure_openai";
  return "mock";
}

export function getAIStatus(): {
  provider: Provider;
  configured: boolean;
  missing?: string[];
} {
  const provider = getAIProvider();
  if (provider === "mock") {
    return { provider, configured: true };
  }

  const missing: string[] = [];

  if (provider === "gemini") {
    if (!process.env.GEMINI_API_KEY?.trim()) missing.push("GEMINI_API_KEY");
  } else if (provider === "openai") {
    if (!process.env.OPENAI_API_KEY?.trim()) missing.push("OPENAI_API_KEY");
  } else if (provider === "azure_openai") {
    if (!process.env.AZURE_OPENAI_API_KEY?.trim()) missing.push("AZURE_OPENAI_API_KEY");
    if (!process.env.AZURE_OPENAI_ENDPOINT?.trim() && !process.env.AZURE_RESOURCE_NAME?.trim()) {
      missing.push("AZURE_OPENAI_ENDPOINT");
    }
    if (
      !process.env.AZURE_OPENAI_DEPLOYMENT?.trim() &&
      !process.env.AZURE_OPENAI_DEPLOYMENT_TEXT?.trim() &&
      !process.env.AZURE_OPENAI_DEPLOYMENT_VISION?.trim()
    ) {
      missing.push("AZURE_OPENAI_DEPLOYMENT");
    }
  }

  return { provider, configured: missing.length === 0, ...(missing.length ? { missing } : {}) };
}

function clampPriority(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return 5;
  return Math.min(10, Math.max(1, Math.round(v)));
}

function clamp1to10(n: unknown, fallback = 5): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(10, Math.max(1, Math.round(v)));
}

function pickJsonObject(text: string): string {
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  return s >= 0 && e > s ? text.slice(s, e + 1) : text;
}

function mockAnalyze(category: string): AIAnalysis {
  return {
    aiSummary: `Local issue reported regarding ${category} requiring municipal attention.`,
    aiTags: [category, "citizen-report", "pending-review"],
    aiPriorityReason: "Standard priority assigned pending manual administrative review.",
    priority: 5,
    department: undefined,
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

function getAzureOpenAIConfig(): { endpoint: string; apiKey: string; apiVersion: string } | null {
  const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim() || "";
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim() || "";
  const resourceName = process.env.AZURE_RESOURCE_NAME?.trim() || "";
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION?.trim() || "2025-01-01-preview";

  const base = endpoint || (resourceName ? `https://${resourceName}.openai.azure.com` : "");
  if (!apiKey || !base) return null;

  return { endpoint: base.replace(/\/+$/, ""), apiKey, apiVersion };
}

function openAIClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}

async function openAIChatWithRetry(params: {
  client: OpenAI;
  model: string;
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  maxTokens: number;
  responseFormat?: any;
}): Promise<string> {
  const { client, model, messages, maxTokens, responseFormat } = params;
  return await pRetry(
    async () => {
      try {
        const resp = await client.chat.completions.create({
          model,
          messages,
          max_tokens: maxTokens,
          temperature: 0.2,
          ...(responseFormat ? { response_format: responseFormat } : {}),
        });
        return (resp.choices?.[0]?.message?.content ?? "").trim();
      } catch (e) {
        if (isRetryableOpenAIError(e)) throw e;
        throw new AbortError(e as any);
      }
    },
    { retries: 2, minTimeout: 600, maxTimeout: 2500, factor: 2, randomize: true },
  );
}

function isRetryableOpenAIError(e: unknown): boolean {
  const anyErr = e as any;
  const status = anyErr?.status ?? anyErr?.response?.status;
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function isAzureVisionImageParseError(e: unknown): boolean {
  const anyErr = e as any;
  const msg = String(anyErr?.message ?? "");
  const code = anyErr?.code ?? anyErr?.error?.code;
  return code === "image_parse_error" || /image_parse_error|unsupported image/i.test(msg);
}

async function azureChatWithRetry(params: {
  deployment: string;
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  maxTokens: number;
  responseFormat?: any;
}): Promise<string> {
  const { deployment, messages, maxTokens, responseFormat } = params;
  const cfg = getAzureOpenAIConfig();
  if (!cfg) throw new AbortError(new Error("Azure OpenAI not configured"));

  return await pRetry(
    async () => {
      try {
        const url = new URL(
          `${cfg.endpoint}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions`,
        );
        url.searchParams.set("api-version", cfg.apiVersion);

        const res = await fetch(url.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-key": cfg.apiKey,
          },
          body: JSON.stringify({
            messages,
            max_tokens: maxTokens,
            temperature: 0.2,
            ...(responseFormat ? { response_format: responseFormat } : {}),
          }),
        });

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          const err: any = new Error(text || `Azure OpenAI error (${res.status})`);
          err.status = res.status;
          throw err;
        }

        const data: any = await res.json();
        return String(data?.choices?.[0]?.message?.content ?? "").trim();
      } catch (e) {
        if (isRetryableOpenAIError(e)) throw e;
        throw new AbortError(e as any);
      }
    },
    { retries: 2, minTimeout: 600, maxTimeout: 2500, factor: 2, randomize: true },
  );
}

function isRetryableGeminiError(e: unknown): boolean {
  const anyErr = e as any;
  const status = anyErr?.status ?? anyErr?.response?.status;
  // Common transient errors: rate limiting / overload.
  return status === 429 || status === 503;
}

async function geminiGenerateTextWithRetry(params: {
  client: GoogleGenerativeAI;
  modelName: string;
  prompt: string | any[];
}): Promise<string> {
  const { client, modelName, prompt } = params;
  const model = client.getGenerativeModel({ model: modelName });

  const r = await pRetry(
    async () => {
      try {
        const resp = await model.generateContent(prompt as any);
        return resp.response.text().trim();
      } catch (e) {
        if (isRetryableGeminiError(e)) throw e;
        // Non-retryable: abort immediately.
        throw new AbortError(e as any);
      }
    },
    {
      retries: 2,
      minTimeout: 600,
      maxTimeout: 2500,
      factor: 2,
      randomize: true,
    },
  );

  return r;
}

export async function analyzeIssueWithAI(params: {
  title: string;
  description: string;
  category: string;
}): Promise<AIAnalysis | null> {
  const provider = getAIProvider();
  if (provider === "mock") return mockAnalyze(params.category);

  if (provider === "openai") {
    const client = openAIClient();
    if (!client) return mockAnalyze(params.category);

    const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
    const departments = [
      "Public Works (Roads)",
      "Sanitation Department",
      "Water Supply Department",
      "Electricity Department",
      "Storm Water / Drainage Department",
      "Civic Safety Department",
      "Municipal General Department",
    ];

    const prompt =
      "You are assisting a civic issue reporting app in India.\n" +
      "Given the report, return a STRICT JSON object with keys:\n" +
      `- aiSummary: string (<= 180 chars)\n` +
      "- aiTags: string[] (1..6 tags, lowercase, snake_case)\n" +
      "- aiPriorityReason: string (<= 140 chars)\n" +
      "- priority: number (1..10)\n" +
      `- department: string (must be one of: ${departments.map((d) => `"${d}"`).join(", ")})\n` +
      "No markdown, no extra text.\n\n" +
      `title: ${params.title}\n` +
      `category: ${params.category}\n` +
      `description: ${params.description}\n`;

    try {
      const text = await openAIChatWithRetry({
        client,
        model,
        messages: [{ role: "user", content: prompt }],
        maxTokens: 400,
      });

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

      const dept = typeof parsed.department === "string" ? parsed.department.trim() : "";
      const department = departments.includes(dept) ? dept : undefined;

      return {
        aiSummary:
          typeof parsed.aiSummary === "string"
            ? parsed.aiSummary.trim().slice(0, 180)
            : mockAnalyze(params.category).aiSummary,
        aiTags: tags.length > 0 ? tags : mockAnalyze(params.category).aiTags,
        aiPriorityReason:
          typeof parsed.aiPriorityReason === "string"
            ? parsed.aiPriorityReason.trim().slice(0, 140)
            : mockAnalyze(params.category).aiPriorityReason,
        priority: clampPriority(parsed.priority),
        department,
      };
    } catch (e: any) {
      if (process.env.NODE_ENV !== "test") {
        const msg = e?.message ?? String(e);
        console.warn("[CivicSankalp][AI] OpenAI analyze failed; falling back to mock:", msg);
      }
      return mockAnalyze(params.category);
    }
  }

  if (provider === "azure_openai") {
    const cfg = getAzureOpenAIConfig();
    if (!cfg) return mockAnalyze(params.category);

    const deployment =
      process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ||
      process.env.AZURE_OPENAI_DEPLOYMENT_TEXT?.trim() ||
      "gpt-4o-deployment";

    const departments = [
      "Public Works (Roads)",
      "Sanitation Department",
      "Water Supply Department",
      "Electricity Department",
      "Storm Water / Drainage Department",
      "Civic Safety Department",
      "Municipal General Department",
    ];

    const prompt =
      "You are assisting a civic issue reporting app in India.\n" +
      "Given the report, return a STRICT JSON object with keys:\n" +
      `- aiSummary: string (<= 180 chars)\n` +
      "- aiTags: string[] (1..6 tags, lowercase, snake_case)\n" +
      "- aiPriorityReason: string (<= 140 chars)\n" +
      "- priority: number (1..10)\n" +
      `- department: string (must be one of: ${departments.map((d) => `"${d}"`).join(", ")})\n` +
      "No markdown, no extra text.\n\n" +
      `title: ${params.title}\n` +
      `category: ${params.category}\n` +
      `description: ${params.description}\n`;

    try {
      const text = await azureChatWithRetry({
        deployment,
        messages: [{ role: "user", content: prompt }],
        maxTokens: 400,
      });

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

      const dept = typeof parsed.department === "string" ? parsed.department.trim() : "";
      const department = departments.includes(dept) ? dept : undefined;

      return {
        aiSummary:
          typeof parsed.aiSummary === "string"
            ? parsed.aiSummary.trim().slice(0, 180)
            : mockAnalyze(params.category).aiSummary,
        aiTags: tags.length > 0 ? tags : mockAnalyze(params.category).aiTags,
        aiPriorityReason:
          typeof parsed.aiPriorityReason === "string"
            ? parsed.aiPriorityReason.trim().slice(0, 140)
            : mockAnalyze(params.category).aiPriorityReason,
        priority: clampPriority(parsed.priority),
        department,
      };
    } catch (e: any) {
      if (process.env.NODE_ENV !== "test") {
        const msg = e?.message ?? String(e);
        console.warn("[CivicSankalp][AI] Azure OpenAI analyze failed; falling back to mock:", msg);
      }
      return mockAnalyze(params.category);
    }
  }

  const client = geminiClient();
  if (!client) return mockAnalyze(params.category);

  try {
    // Prefer modern default model names; older 1.5 identifiers are frequently unavailable for new keys/projects.
    const modelName = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-2.5-flash";
    const fallbackModel = process.env.GEMINI_TEXT_MODEL_FALLBACK?.trim() || "gemini-2.0-flash";

    const departments = [
      "Public Works (Roads)",
      "Sanitation Department",
      "Water Supply Department",
      "Electricity Department",
      "Storm Water / Drainage Department",
      "Civic Safety Department",
      "Municipal General Department",
    ];

    const prompt =
      "You are assisting a civic issue reporting app in India.\n" +
      "Given the report, return a STRICT JSON object with keys:\n" +
      `- aiSummary: string (<= 180 chars)\n` +
      "- aiTags: string[] (1..6 tags, lowercase, snake_case)\n" +
      "- aiPriorityReason: string (<= 140 chars)\n" +
      "- priority: number (1..10)\n" +
      `- department: string (must be one of: ${departments.map((d) => `"${d}"`).join(", ")})\n` +
      "No markdown, no extra text.\n\n" +
      `title: ${params.title}\n` +
      `category: ${params.category}\n` +
      `description: ${params.description}\n`;

    let text: string;
    try {
      text = await geminiGenerateTextWithRetry({ client, modelName, prompt });
    } catch (e) {
      // If the primary model is overloaded/not available, attempt a single fallback model.
      text = await geminiGenerateTextWithRetry({ client, modelName: fallbackModel, prompt });
    }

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

    const dept = typeof parsed.department === "string" ? parsed.department.trim() : "";
    const department = departments.includes(dept) ? dept : undefined;

    return {
      aiSummary: typeof parsed.aiSummary === "string" ? parsed.aiSummary.trim().slice(0, 180) : mockAnalyze(params.category).aiSummary,
      aiTags: tags.length > 0 ? tags : mockAnalyze(params.category).aiTags,
      aiPriorityReason:
        typeof parsed.aiPriorityReason === "string"
          ? parsed.aiPriorityReason.trim().slice(0, 140)
          : mockAnalyze(params.category).aiPriorityReason,
      priority: clampPriority(parsed.priority),
      department,
    };
  } catch (e: any) {
    // Don't break report creation; fall back to mock but emit a diagnostic for local debugging.
    if (process.env.NODE_ENV !== "test") {
      const msg = e?.message ?? String(e);
      console.warn("[CivicSankalp][AI] Gemini analyze failed; falling back to mock:", msg);
    }
    return mockAnalyze(params.category);
  }
}

export async function validateImageWithAI(params: {
  imageBase64: string;
  mimeType?: string;
  /**
   * If true, validation failures/unavailability should reject (fail-closed).
   * If false/omitted, validation is best-effort (fail-open).
   */
  strict?: boolean;
}): Promise<ImageValidation> {
  const provider = getAIProvider();
  const strict = params.strict === true;
  if (provider === "mock") {
    return strict
      ? { valid: false, reason: "AI validation not configured. Please try again later." }
      : mockValidate();
  }

  if (provider === "openai") {
    const client = openAIClient();
    if (!client) {
      return strict
        ? { valid: false, reason: "AI validation is unavailable. Please try again." }
        : mockValidate();
    }

    const model = process.env.OPENAI_VISION_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
    const prompt =
      "You are validating whether an image shows a REAL civic/infrastructure issue in India.\n" +
      "Approve if it likely shows potholes, garbage, broken streetlights, drainage leaks, unsafe conditions, etc.\n" +
      "Reject if it's selfies, food, memes, unrelated screenshots, or blank.\n" +
      "Return STRICT JSON: {\"valid\": boolean, \"reason\": string (<=120 chars)}. No extra text.";

    const raw = params.imageBase64.replace(/^data:[^;]+;base64,/i, "").trim();
    const mime = (params.mimeType || "image/jpeg").trim() || "image/jpeg";
    const dataUrl = `data:${mime};base64,${raw}`;

    try {
      const text = await openAIChatWithRetry({
        client,
        model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } },
            ] as any,
          },
        ],
        maxTokens: 200,
      });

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
    } catch (e: any) {
      if (process.env.NODE_ENV !== "test") {
        const msg = e?.message ?? String(e);
        console.warn("[CivicSankalp][AI] OpenAI image validation failed; falling back to mock:", msg);
      }
      return strict
        ? { valid: false, reason: "AI validation failed. Please retry in a moment." }
        : mockValidate();
    }
  }

  if (provider === "azure_openai") {
    const cfg = getAzureOpenAIConfig();
    if (!cfg) {
      return strict
        ? { valid: false, reason: "AI validation is unavailable. Please try again." }
        : mockValidate();
    }

    const deployment =
      process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ||
      process.env.AZURE_OPENAI_DEPLOYMENT_VISION?.trim() ||
      "gpt-4o-deployment";

    const prompt =
      "You are validating whether an image shows a REAL civic/infrastructure issue in India.\n" +
      "Approve if it likely shows potholes, garbage, broken streetlights, drainage leaks, unsafe conditions, etc.\n" +
      "Reject if it's selfies, food, memes, unrelated screenshots, or blank.\n" +
      "Reject if it appears AI-generated, heavily edited, stock imagery, a screenshot from social media, or unrelated.\n" +
      "Return STRICT JSON: {\"valid\": boolean, \"reason\": string (<=120 chars)}. No extra text.";

    // Strip any existing prefix and reconstruct it perfectly
    const cleanBase64 = params.imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const azureImagePayload = `data:image/jpeg;base64,${cleanBase64}`;

    try {
      const text = await azureChatWithRetry({
        deployment,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: azureImagePayload } },
            ] as any,
          },
        ],
        maxTokens: 200,
      });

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
    } catch (e: any) {
      if (process.env.NODE_ENV !== "test") {
        const msg = e?.message ?? String(e);
        console.warn("[CivicSankalp][AI] Azure OpenAI image validation failed; falling back to mock:", msg);
      }
      // Some Azure deployments/accounts reject image payloads. Fall back to standard OpenAI if configured.
      if (isAzureVisionImageParseError(e)) {
        try {
          const client = openAIClient();
          if (client) {
            const model = process.env.OPENAI_VISION_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
            const text = await openAIChatWithRetry({
              client,
              model,
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: prompt },
                    { type: "image_url", image_url: { url: azureImagePayload } },
                  ] as any,
                },
              ],
              maxTokens: 200,
            });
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
          }
        } catch (fallbackErr: any) {
          if (process.env.NODE_ENV !== "test") {
            const msg = fallbackErr?.message ?? String(fallbackErr);
            console.warn("[CivicSankalp][AI] OpenAI fallback image validation failed:", msg);
          }
        }
      }
      return strict
        ? { valid: false, reason: "AI validation failed. Please retry in a moment." }
        : mockValidate();
    }
  }

  const client = geminiClient();
  if (!client) {
    return strict
      ? { valid: false, reason: "AI validation is unavailable. Please try again." }
      : mockValidate();
  }

  // Vision is optional; keep conservative: if anything fails, allow upload rather than block.
  try {
    const modelName = process.env.GEMINI_VISION_MODEL?.trim() || "gemini-2.5-flash";
    const fallbackModel = process.env.GEMINI_VISION_MODEL_FALLBACK?.trim() || "gemini-2.0-flash";

    const prompt =
      "You are validating whether an image shows a REAL civic/infrastructure issue in India.\n" +
      "Approve if it likely shows potholes, garbage, broken streetlights, drainage leaks, unsafe conditions, etc.\n" +
      "Reject if it's selfies, food, memes, unrelated screenshots, or blank.\n" +
      "Reject if it appears AI-generated, heavily edited, stock imagery, a screenshot from social media, or unrelated.\n" +
      "Return STRICT JSON: {\"valid\": boolean, \"reason\": string (<=120 chars)}. No extra text.";

    const raw = params.imageBase64.replace(/^data:[^;]+;base64,/i, "").trim();
    const mime = (params.mimeType || "image/jpeg").trim() || "image/jpeg";

    const content = [
      prompt,
      {
        inlineData: {
          data: raw,
          mimeType: mime,
        },
      },
    ];

    let text: string;
    try {
      text = await geminiGenerateTextWithRetry({ client, modelName, prompt: content as any });
    } catch (e) {
      text = await geminiGenerateTextWithRetry({ client, modelName: fallbackModel, prompt: content as any });
    }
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
  } catch (e: any) {
    if (process.env.NODE_ENV !== "test") {
      const msg = e?.message ?? String(e);
      console.warn("[CivicSankalp][AI] Gemini image validation failed; falling back to mock:", msg);
    }
    return strict
      ? { valid: false, reason: "AI validation failed. Please retry in a moment." }
      : mockValidate();
  }
}

export async function triageImageWithAI(params: {
  imageBase64: string;
  mimeType?: string;
  /**
   * If true, triage failures/unavailability should reject (fail-closed).
   * If false/omitted, triage is best-effort (fail-open).
   */
  strict?: boolean;
}): Promise<ImageTriage> {
  const provider = getAIProvider();
  const strict = params.strict === true;

  // Strip any existing prefix and reconstruct it perfectly
  const cleanBase64 = params.imageBase64.replace(/^data:image\/\w+;base64,/, "");
  const azureImagePayload = `data:image/jpeg;base64,${cleanBase64}`;

  const failOpen: ImageTriage = {
    isValid: true,
    reason: "AI triage unavailable; allowing upload.",
    aiUnavailable: true,
    title: "Civic issue report",
    description: "Issue reported via photo. Please add details if needed.",
    category: "other",
    priority_score: 5,
  };

  if (provider === "mock") {
    return strict
      ? { isValid: false, reason: "AI triage not configured. Please try again later." }
      : failOpen;
  }

  const system =
    "You are an expert municipal infrastructure AI. Analyze the uploaded image.\n" +
    "First, determine if it is a valid civic issue (pothole, garbage, broken street light, drainage leak, unsafe condition, etc.).\n" +
    "If it is NOT a valid civic issue (e.g., a selfie, a laptop, a pet, food, meme, random object, blank), set isValid=false.\n" +
    "If it IS valid, set isValid=true and generate:\n" +
    "- title: concise (<= 70 chars)\n" +
    "- description: detailed (<= 350 chars)\n" +
    "- category: one of [road, waste, water, electricity, drainage, public_safety, other]\n" +
    "- priority_score: 1-10\n" +
    "To determine the 'priority_score' (1 to 10), you MUST analyze these 3 parameters: 1. Safety Hazard (Does this pose immediate physical danger to citizens?), 2. Public Health (Is there a risk of disease or sanitation issues?), 3. Infrastructure Disruption (Does this block major traffic or utility lines?). Weigh these parameters and output an integer from 1 (lowest) to 10 (highest emergency).\n" +
    "Reject if it appears AI-generated, heavily edited, stock imagery, or a screenshot.\n" +
    "Return STRICT JSON only with keys: isValid, reason, title, description, category, priority_score.";

  const responseFormat = { type: "json_object" };

  try {
    if (provider === "azure_openai") {
      const cfg = getAzureOpenAIConfig();
      if (!cfg) return strict ? { isValid: false, reason: "AI triage is unavailable. Please try again." } : failOpen;

      const deployment =
        process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ||
        process.env.AZURE_OPENAI_DEPLOYMENT_VISION?.trim() ||
        "gpt-4o-deployment";

      const payloadSizeKB = Math.round((cleanBase64.length * 3) / 4 / 1024);
      console.log(`[CivicSankalp][AI] triageImageWithAI: provider=${provider}, deployment=${deployment}, imagePayloadKB=${payloadSizeKB}`);

      let text = "";
      try {
        text = await azureChatWithRetry({
          deployment,
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: [
                { type: "text", text: "Analyze this image and produce the JSON response." },
                { type: "image_url", image_url: { url: azureImagePayload } },
              ] as any,
            },
          ],
          maxTokens: 500,
          responseFormat,
        });
      } catch (firstErr: any) {
        console.warn("[CivicSankalp][AI] Azure triage first attempt failed:", firstErr?.message?.slice?.(0, 300) ?? String(firstErr).slice(0, 300));
        // Some Azure setups may not support response_format; retry without it.
        try {
          text = await azureChatWithRetry({
            deployment,
            messages: [
              { role: "system", content: system },
              {
                role: "user",
                content: [
                  { type: "text", text: "Analyze this image and produce the JSON response." },
                  { type: "image_url", image_url: { url: azureImagePayload } },
                ] as any,
              },
            ],
            maxTokens: 500,
          });
        } catch (e: any) {
          // If Azure rejects image payloads, fall back to standard OpenAI if available.
          if (isAzureVisionImageParseError(e)) {
            const client = openAIClient();
            if (client) {
              const model =
                process.env.OPENAI_VISION_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
              text = await openAIChatWithRetry({
                client,
                model,
                messages: [
                  { role: "system", content: system },
                  {
                    role: "user",
                    content: [
                      { type: "text", text: "Analyze this image and produce the JSON response." },
                      { type: "image_url", image_url: { url: azureImagePayload } },
                    ] as any,
                  },
                ],
                maxTokens: 500,
                responseFormat,
              });
            } else {
              throw e;
            }
          } else {
            throw e;
          }
        }
      }

      const parsed = JSON.parse(pickJsonObject(text)) as Partial<ImageTriage>;
      const isValid = parsed.isValid === true;
      const reason =
        typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 120)
          : isValid
            ? "Valid civic issue."
            : "Invalid or unrelated image.";

      if (!isValid) return { isValid: false, reason };

      const allowed = ["road", "waste", "water", "electricity", "drainage", "public_safety", "other"] as const;
      const category =
        typeof parsed.category === "string" && (allowed as readonly string[]).includes(parsed.category)
          ? (parsed.category as ImageTriage["category"])
          : "other";

      return {
        isValid: true,
        reason,
        title: typeof parsed.title === "string" ? parsed.title.trim().slice(0, 70) : "Civic Issue Report",
        description:
          typeof parsed.description === "string" ? parsed.description.trim().slice(0, 350) : "Issue reported via photo.",
        category,
        priority_score: clamp1to10(parsed.priority_score, 5),
      };
    }

    if (provider === "openai") {
      const client = openAIClient();
      if (!client) return strict ? { isValid: false, reason: "AI triage is unavailable. Please try again." } : failOpen;
      const model = process.env.OPENAI_VISION_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

      let text = "";
      try {
        text = await openAIChatWithRetry({
          client,
          model,
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: [
                { type: "text", text: "Analyze this image and produce the JSON response." },
                { type: "image_url", image_url: { url: azureImagePayload } },
              ] as any,
            },
          ],
          maxTokens: 500,
          responseFormat,
        });
      } catch {
        text = await openAIChatWithRetry({
          client,
          model,
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: [
                { type: "text", text: "Analyze this image and produce the JSON response." },
                { type: "image_url", image_url: { url: azureImagePayload } },
              ] as any,
            },
          ],
          maxTokens: 500,
        });
      }

      const parsed = JSON.parse(pickJsonObject(text)) as Partial<ImageTriage>;
      const isValid = parsed.isValid === true;
      const reason =
        typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim().slice(0, 120)
          : isValid
            ? "Valid civic issue."
            : "Invalid or unrelated image.";

      if (!isValid) return { isValid: false, reason };

      const allowed = ["road", "waste", "water", "electricity", "drainage", "public_safety", "other"] as const;
      const category =
        typeof parsed.category === "string" && (allowed as readonly string[]).includes(parsed.category)
          ? (parsed.category as ImageTriage["category"])
          : "other";

      return {
        isValid: true,
        reason,
        title: typeof parsed.title === "string" ? parsed.title.trim().slice(0, 70) : "Civic Issue Report",
        description:
          typeof parsed.description === "string" ? parsed.description.trim().slice(0, 350) : "Issue reported via photo.",
        category,
        priority_score: clamp1to10(parsed.priority_score, 5),
      };
    }

    // gemini: keep best-effort only (no structured triage yet); reuse validation.
    const v = await validateImageWithAI({ imageBase64: params.imageBase64, mimeType: params.mimeType, strict });
    if (!v.valid) return { isValid: false, reason: v.reason };
    return {
      isValid: true,
      reason: v.reason,
      title: "Civic issue report",
      description: "Issue reported via photo. Please add details if needed.",
      category: "other",
      priority_score: 5,
    };
  } catch (e: any) {
    if (process.env.NODE_ENV !== "test") {
      const msg = e?.message ?? String(e);
      console.warn("[CivicSankalp][AI] Image triage failed:", msg);
    }
    return strict ? { isValid: false, reason: "AI triage failed. Please retry in a moment." } : failOpen;
  }
}

