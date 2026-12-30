
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const { createApp } = require("./app");
const app = createApp({ serveFrontend: require.main === module });

const PORT = process.env.PORT || 5000;
const GROQ_API_URL = "https://api.groq.com/openai/v1";
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta";
const { createGeminiKeyPool, parseGeminiApiKeys } = require("./lib/geminiKeyPool");
const {
  buildAnswerHistory, MAX_ANSWER_LENGTH, translationInstructions, translatedHistorySchema,
  indexHistory, readTranslations, translationBudget,
} = require("./lib/reportFollowUp");
const { checkLanguage, translateTime } = require("./lib/answerTranslation");
const { isReportType, REPORT_TYPES } = require("./lib/reportTypes");
const geminiKeyPool = createGeminiKeyPool(parseGeminiApiKeys(process.env));
const GEMINI_API_KEYS = geminiKeyPool.keys;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const AI_PROVIDER_SETTING = process.env.AI_PROVIDER || "auto";
// Leave room for upload and transport before the browser's 70-second deadline.
const AI_REQUEST_MS = 55_000;
const GEMINI_WITH_FALLBACK_MS = 12_000;

function getActiveProvider() {
  if (AI_PROVIDER_SETTING === "gemini" || AI_PROVIDER_SETTING === "groq") return AI_PROVIDER_SETTING;
  return GEMINI_API_KEYS.length ? "gemini" : "groq";
}

function getProviderModel(provider = getActiveProvider()) {
  return provider === "gemini" ? GEMINI_MODEL : GROQ_MODEL;
}

function isProviderConfigured(provider = getActiveProvider()) {
  return provider === "gemini" ? GEMINI_API_KEYS.length > 0 : Boolean(GROQ_API_KEY);
}

const languageInstructions = {
  auto: "First detect whether the user is writing Sinhala script, English, or Singlish (Sinhala written with Latin letters). Reply in that same language and script. For mixed messages, use the dominant style. Never answer in English just because the topic is medical.",
  si: "Write only natural Sri Lankan Sinhala in Sinhala script. Use short, familiar spoken words and correct Sinhala spelling. Avoid formal, literary, or word-for-word translated phrases. Keep test names, units, and common abbreviations in English when clearer, then explain each in simple Sinhala. Use Sinhala headings too. Prefer these phrases: high = 'ඉහළයි'; low = 'පහළයි'; normal range = 'සාමාන්‍ය සීමාව'; does not confirm = 'තහවුරු වෙන්නේ නැහැ'; possible cause = 'විය හැකි හේතුව'. Preserve every report value and unit exactly.",
  en: "Reply in clear, everyday English.",
  singlish: "Reply in natural Sri Lankan Singlish: Sinhala written using Latin letters. Do not switch to formal English. Keep standard medical terms in English and explain them simply in Singlish.",
};

const assistantInstructions = `You are an educational health-information assistant. Explain general medical words and help users understand possible explanations for report findings, but do not claim to diagnose, determine a person's health status, prescribe treatment or medicine, or replace a clinician. Clearly state uncertainty and that report values alone may not establish a condition. Encourage appropriate review by a qualified clinician. Do not ask for names, IDs, contact details, or other identifiers. Keep concise and state when unsure.`;
const reportAnalysisInstructions = `You explain report findings for clinician review; you do not diagnose, claim certainty, or suggest treatment or medicine. Use only findings that can be read in the supplied report. Never infer a disease from one high/low flag alone. Keep printed values, units, and reference ranges exact; if a value or unit is unclear, say so instead of guessing. Possible causes are unconfirmed possibilities only, and should be omitted when evidence is weak. Explain what report evidence supports each possibility and what information is missing. Ask up to three focused questions that could change the interpretation; ask about symptoms, timing, age band, or relevant history, never identity. Update the explanation when answers are provided, clearly saying whether they add or do not add support. Keep each item short and in the selected language. Use everyday Sri Lankan Sinhala when Sinhala is selected. Include at most two short exact source excerpts. A clinician must review the report.`;

const reportSectionsSchema = {
  type: "json_schema",
  json_schema: {
    name: "report_explanation_sections",
    strict: true,
    schema: {
      type: "object",
      properties: {
        summary: { type: "array", items: { type: "string" } },
        terms: { type: "array", items: { type: "string" } },
        printed_flags: { type: "array", items: { type: "string" } },
        unclear: { type: "array", items: { type: "string" } },
        questions_for_doctor: { type: "array", items: { type: "string" } },
        possible_causes: { type: "array", items: { type: "object", properties: { name: { type: "string" }, reason: { type: "string" }, uncertainty: { type: "string" } }, required: ["name", "reason", "uncertainty"], additionalProperties: false } },
        follow_up_questions: { type: "array", items: { type: "string" } },
        specialty_options: { type: "array", items: { type: "string" } },
        source_quotes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              quote: { type: "string" },
              page: { type: "integer" },
              context: { type: "string" },
            },
            required: ["quote", "page", "context"],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "terms", "printed_flags", "unclear", "questions_for_doctor", "possible_causes", "follow_up_questions", "specialty_options", "source_quotes"],
      additionalProperties: false,
    },
  },
};

function normalizeEvidence(text) {
  return text.toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

function verifyReportQuotes(quotes, reportText) {
  if (!reportText) {
    return quotes.map((item) => ({ ...item, matches_extracted_text: false }));
  }

  return quotes.filter((item) => {
    if (!item.quote.trim()) return false;
    const pagePattern = new RegExp(`(?:^|\\n\\n)Page ${item.page}:([\\s\\S]*?)(?=\\n\\nPage \\d+:|$)`, "i");
    const pageMatch = reportText.match(pagePattern);
    const hasPageMarkers = /(?:^|\n\n)Page \d+:/i.test(reportText);
    if (hasPageMarkers && !pageMatch) return false;
    const source = pageMatch ? pageMatch[1] : reportText;
    return normalizeEvidence(source).includes(normalizeEvidence(item.quote));
  }).map((item) => ({ ...item, matches_extracted_text: true }));
}

async function getGroqErrorDetails(response) {
  const payload = await response.json().catch(() => ({}));
  const providerError = payload.error || payload;
  const code = typeof providerError.code === "string" ? providerError.code : "";
  const message = typeof providerError.message === "string" ? providerError.message : "";
  const safeMessage = message
    .replaceAll(GROQ_API_KEY || "\u0000", "[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 300);

  console.error("Groq report analysis request failed", {
    status: response.status,
    code,
    message: safeMessage || "No provider error message was returned.",
  });

  return { code, message: safeMessage };
}

function languagePrompt(language) {
  return languageInstructions[language] || languageInstructions.auto;
}

function normalizePoints(value, fallback) {
  const points = Array.isArray(value)
    ? value.filter((point) => typeof point === "string").map((point) => point.trim()).filter(Boolean)
    : typeof value === "string"
      ? value.split(/\n+|(?<=[.!?])\s+(?=[A-Z\u0D80-\u0DFF])/u).map((point) => point.replace(/^[-\u2022*\s]+/u, "").trim()).filter(Boolean)
      : [];
  return points.length ? points.slice(0, 8) : [fallback];
}

function emptySectionPoint(key, language) {
  const points = {
    en: {
      summary: "No clear summary points could be extracted. Check the original report.",
      terms: "No additional test terms could be explained from the readable text.",
      printed_flags: "No report flags could be confirmed from the readable text. Check the original report.",
      unclear: "No additional unclear sections were reported.",
      questions_for_doctor: "No specific questions were generated. Ask your clinician about any part you do not understand.",
    },
    si: {
      summary: "වාර්තාවේ සාරාංශයක් පැහැදිලිව ලබාගත නොහැකි වුණා. මුල් වාර්තාව බලන්න.",
      terms: "කියවිය හැකි කොටසෙන් අමතර පරීක්ෂණ වචන හඳුනාගත නොහැකි වුණා.",
      printed_flags: "කියවිය හැකි කොටසෙන් සලකුණු කළ අගයන් තහවුරු කළ නොහැකි වුණා. මුල් වාර්තාව බලන්න.",
      unclear: "පැහැදිලි නොවන අමතර තොරතුරක් හඳුනාගත්තේ නැහැ.",
      questions_for_doctor: "විශේෂ ප්‍රශ්නයක් සකස් වුණේ නැහැ. නොතේරෙන දෙයක් වෛද්‍යවරයාගෙන් අහන්න.",
    },
    singlish: {
      summary: "Report eke saranshayak pahadiliwa ganna bari una. Original report eka balanna.",
      terms: "Kiyawanna puluwan kotasin thawath test wachana handunaganna bari una.",
      printed_flags: "Kiyawanna puluwan kotasin mark karapu agayan confirm karanna bari una. Original eka balanna.",
      unclear: "Therum ganna amarui thawath kotasak handunagaththe naha.",
      questions_for_doctor: "Vishesha prashnayak hadune naha. Therum ganna bari de doctor gen ahanna.",
    },
  };
  return (points[language] || points.en)[key];
}

function toGeminiSchema(schema) {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).filter(([key]) => key !== "additionalProperties").map(([key, value]) => [key, key === "type" && typeof value === "string" ? value.toUpperCase() : toGeminiSchema(value)]));
}

function getGeminiImageParts(images) {
  return images.map((image) => { const match = image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/); return { inlineData: { mimeType: match[1], data: match[2] } }; });
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function fetchAI(url, options) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await globalThis.fetch(url, options);
      if (![502, 503, 504].includes(response.status) || attempt === 1) return response;
      await response.body?.cancel();
    } catch (error) {
      if (attempt === 1 || error.name === "TimeoutError" || error.name === "AbortError" || !(error instanceof TypeError)) throw error;
    }
    await wait(300);
  }
  throw new Error("AI request failed after retry.");
}

async function fetchGemini(url, options) {
  if (!GEMINI_API_KEYS.length) throw new Error("AI_NOT_CONFIGURED:gemini");
  let lastResponse;
  let lastKeySlot;
  const keyAttempts = [];
  const retryableStatuses = [401, 403, 429, 500, 502, 503, 504];
  const temporaryStatuses = [500, 502, 503, 504];

  // Reserve before awaiting so concurrent requests also rotate through the pool.
  for (let round = 0; round < 2; round += 1) {
    const startingKeyIndex = geminiKeyPool.reserveStartIndex();
    for (let offset = 0; offset < GEMINI_API_KEYS.length; offset += 1) {
      const keyIndex = (startingKeyIndex + offset) % GEMINI_API_KEYS.length;
      const response = await globalThis.fetch(url, {
        ...options,
        headers: { ...options.headers, "x-goog-api-key": GEMINI_API_KEYS[keyIndex] },
      });
      lastResponse = response;
      lastKeySlot = keyIndex + 1;
      keyAttempts.push({ slot: keyIndex + 1, status: response.status });
      if (response.ok) {
        if (keyAttempts.length > 1) console.warn("Gemini switched API key after a failed request", { attempts: keyAttempts });
        return { response, keySlot: lastKeySlot };
      }
      if (!retryableStatuses.includes(response.status)) return { response, keySlot: lastKeySlot };
      if (offset < GEMINI_API_KEYS.length - 1 || round === 0) await response.body?.cancel();
      if (offset < GEMINI_API_KEYS.length - 1 && [429, ...temporaryStatuses].includes(response.status)) await wait(200);
    }

    if (!temporaryStatuses.includes(lastResponse.status) || round === 1) {
      if (keyAttempts.length > 1) console.warn("Gemini API key failover exhausted", { attempts: keyAttempts });
      return { response: lastResponse, keySlot: lastKeySlot };
    }
    await wait(750);
  }
  return { response: lastResponse, keySlot: lastKeySlot };
}

async function fetchGeminiWithNetworkRetry(url, options) {
  // Both attempts and all key rotations share one deadline. A timeout has
  // already consumed the provider's budget, so only retry fast network errors.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    options.signal.throwIfAborted();
    try {
      return await fetchGemini(url, options);
    } catch (error) {
      options.signal.throwIfAborted();
      if (!(error instanceof TypeError) || attempt === 1) throw error;
      await wait(800);
    }
  }
  throw new Error("Gemini request failed after network retry.");
}

function aiErrorMessage(error, action) {
  if (error?.status === 429) {
    const providerMessage = String(error.message || "").toLowerCase();
    if (providerMessage.includes("quota") || providerMessage.includes("billing details")) return "The AI provider project quota is exhausted. Check the provider usage and billing, then wait for the quota reset or request more quota.";
    return "The AI request rate limit was reached. Wait briefly before trying again.";
  }
  if (error?.status === 401 || error?.status === 403) {
    return error?.provider === "groq"
      ? "Groq rejected its API key or denied access. Check GROQ_API_KEY and the model access in backend/.env."
      : "Gemini rejected this key or denied Generate Content access. Check that the key is active and allowed to use the Gemini API in Google AI Studio, then update backend/.env and restart the backend.";
  }
  if (error?.status === 404) return "The configured AI model is unavailable. Check the model name in backend/.env.";
  if (error?.status === 413) return "This report is too large to send. Choose a smaller file or fewer scanned pages.";
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "The AI service took too long to respond. Please try again.";
  if (error instanceof TypeError) return "The backend could not connect to the AI provider. Check internet, DNS, firewall, and provider availability.";
  if (String(error?.message || "").startsWith("AI_NOT_CONFIGURED:")) return "Cloud AI is not configured. Add the selected provider API key to backend/.env and restart the backend.";
  if (error?.status >= 500) return "The AI provider is temporarily unavailable. Please try again shortly.";
  return "Could not complete " + action + ". Check the backend terminal for the provider error.";
}

function logAIRequestError(action, error) {
  const safeMessage = String(error?.message || "Unknown error")
    .replaceAll(GROQ_API_KEY || "\u0000", "[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 240);
  const redactedMessage = GEMINI_API_KEYS.reduce((message, key) => message.replaceAll(key, "[redacted]"), safeMessage);
  console.error("AI request failed", { action, provider: error?.provider || getActiveProvider(), keySlot: error?.keySlot || null, status: error?.status || null, providerStatus: error?.providerStatus || null, providerReason: error?.providerReason || null, code: error?.code || null, name: error?.name || "Error", message: redactedMessage });
}

function shouldUseGroqFallback(error) {
  return error instanceof TypeError
    || error?.name === "TimeoutError"
    || error?.name === "AbortError"
    || [401, 403, 404, 408, 429, 500, 502, 503, 504].includes(error?.status);
}

async function runGroqAI({ system, user, images, schema, maxTokens, temperature, signal }) {
  const content = [{ type: "text", text: user }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))];
  try {
    signal.throwIfAborted();
    const response = await fetchAI(`${GROQ_API_URL}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` }, body: JSON.stringify({ model: GROQ_MODEL, messages: [{ role: "system", content: system }, { role: "user", content: images.length ? content : user }], ...(schema ? { response_format: schema } : {}), temperature, max_completion_tokens: maxTokens }), signal });
    const data = await response.json().catch(() => ({}));
    signal.throwIfAborted();
    if (!response.ok) { const error = new Error(data.error?.message || "Groq request failed"); error.status = response.status; error.code = data.error?.code; throw error; }
    return { text: data.choices?.[0]?.message?.content?.trim() || "", model: GROQ_MODEL, provider: "groq" };
  } catch (error) {
    error.provider = "groq";
    throw error;
  }
}

async function runAI({ system, user, images = [], schema, maxTokens = 2500, temperature = 0.2, tools = [], allowGroqFallback = false, providerOverride, signal = AbortSignal.timeout(AI_REQUEST_MS) }) {
  const provider = providerOverride || getActiveProvider();
  signal.throwIfAborted();
  if (!isProviderConfigured(provider)) throw new Error(`AI_NOT_CONFIGURED:${provider}`);
  if (provider === "gemini") {
    const canFallback = AI_PROVIDER_SETTING === "auto" && allowGroqFallback && GROQ_API_KEY && tools.length === 0;
    const geminiSignal = canFallback
      ? AbortSignal.any([signal, AbortSignal.timeout(GEMINI_WITH_FALLBACK_MS)])
      : signal;
    try {
      const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }, ...getGeminiImageParts(images)] }], generationConfig: { temperature, maxOutputTokens: maxTokens, ...(schema ? { responseMimeType: "application/json", responseSchema: toGeminiSchema(schema.json_schema.schema) } : {}) }, ...(tools.length ? { tools } : {}) };
      const { response, keySlot } = await fetchGeminiWithNetworkRetry(`${GEMINI_API_URL}/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: geminiSignal });
      const responseBody = await response.text();
      geminiSignal.throwIfAborted();
      let data = {};
      try { data = responseBody ? JSON.parse(responseBody) : {}; } catch { data = {}; }
      if (!response.ok) {
        const providerError = data.error || {};
        const details = Array.isArray(providerError.details) ? providerError.details : [];
        const providerReason = details.find((detail) => detail?.reason)?.reason || null;
        const message = GEMINI_API_KEYS.reduce((safe, key) => safe.replaceAll(key, "[redacted]"), String(providerError.message || data.message || (responseBody ? responseBody.slice(0, 250) : `Gemini returned HTTP ${response.status}`))).replace(/[\r\n\t]+/g, " ").slice(0, 250);
        const error = new Error(message);
        error.status = response.status;
        error.providerStatus = providerError.status || null;
        error.providerReason = providerReason;
        error.keySlot = keySlot;
        throw error;
      }
      return { text: (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("").trim(), model: GEMINI_MODEL, provider: "gemini", keySlot, keySlotCount: geminiKeyPool.size, grounding: data.candidates?.[0]?.groundingMetadata };
    } catch (error) {
      error.provider ||= "gemini";
      if (canFallback && !signal.aborted && shouldUseGroqFallback(error)) {
        console.warn("Gemini unavailable; trying the configured Groq fallback", { status: error.status || null, name: error.name || "Error", model: GROQ_MODEL });
        return runGroqAI({ system, user, images, schema, maxTokens, temperature, signal });
      }
      throw error;
    }
  }
  return runGroqAI({ system, user, images, schema, maxTokens, temperature, signal });
}

// Validate before publishing a new summary or clearing a draft. A correction
// gets only the time left from the first attempt, using the responding provider.
async function runTranslatedAI(options, history, language) {
  const signal = AbortSignal.timeout(AI_REQUEST_MS);
  const translateQuestions = options.schema.json_schema.name !== "visit_translations";
  const system = options.system + " " + translationInstructions(language, translateQuestions);
  let correction = "";
  let providerOverride;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await runAI({ ...options, system: system + correction, providerOverride, signal });
    try {
      const output = JSON.parse(result.text);
      output.translated_history = readTranslations(output.translated_history, history, language, translateQuestions);
      for (const key of ["summary", "answer_assessment", "follow_up_questions"]) {
        if (!Object.hasOwn(options.schema.json_schema.schema.properties, key)) continue;
        if (!Array.isArray(output[key])) throw new Error("Return all required arrays.");
        for (const point of output[key]) {
          if (typeof point !== "string") throw new Error("Use text for every point.");
          checkLanguage(point, language);
        }
      }
      return { result, output };
    } catch (error) {
      if (attempt === 1) {
        const invalid = new Error("The translation could not be verified.");
        invalid.code = "INVALID_TRANSLATION";
        invalid.provider = result.provider;
        throw invalid;
      }
      const reason = error instanceof SyntaxError ? "Return complete JSON." : error.message;
      correction = " Correct the previous translation error. " + reason;
      providerOverride = result.provider;
    }
  }
}

app.use(cors({
  origin: process.env.FRONTEND_URL
}));

app.use(express.json({ limit: "9mb" }));

app.get("/", (req, res) => {
  res.send("AI Medical Report Assistant API");
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "success",
    message: "Backend is running successfully!"
  });
});

app.get("/api/ai/status", async (req, res) => {
  const primaryProvider = req.query.for === "assistant" ? "gemini" : getActiveProvider();
  const providersToCheck = [primaryProvider];

  for (const provider of providersToCheck) {
    const model = getProviderModel(provider);
    if (!isProviderConfigured(provider)) continue;

    try {
      const url = provider === "gemini" ? `${GEMINI_API_URL}/models/${encodeURIComponent(model)}` : `${GROQ_API_URL}/models`;
      const headers = provider === "gemini" ? {} : { Authorization: `Bearer ${GROQ_API_KEY}` };
      const request = provider === "gemini"
        ? await fetchGemini(url, { headers, signal: AbortSignal.timeout(8000) })
        : { response: await fetchAI(url, { headers, signal: AbortSignal.timeout(8000) }) };
      const { response, keySlot } = request;
      const data = await response.json().catch(() => ({}));
      const modelAvailable = response.ok && (
        provider === "gemini"
          ? Array.isArray(data.supportedGenerationMethods) && data.supportedGenerationMethods.includes("generateContent")
          : (data.data || []).some((item) => item.id === model)
      );
      if (modelAvailable) {
        return res.json({
          available: true,
          provider,
          model,
          ...(keySlot ? { keySlot, keySlotCount: geminiKeyPool.size } : {}),
          message: `The ${provider} assistant is ready.`,
        });
      }
    } catch {
      // Check the next configured provider in auto mode.
    }
  }

  const provider = primaryProvider;
  const model = getProviderModel(provider);
  const anyConfigured = providersToCheck.some(isProviderConfigured);
  return res.json({
    available: false,
    provider,
    model,
    message: anyConfigured
      ? `Could not reach an available AI model. Check the ${provider === "gemini" ? "Gemini" : "Groq"} API key, model access, quota, and backend internet connection.`
      : "Cloud AI is not configured. Add a Gemini or Groq API key to backend/.env and restart the backend.",
  });
});
app.post("/api/ai/chat", async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const language = typeof req.body?.language === "string" ? req.body.language : "auto";

  if (!message) {
    return res.status(400).json({ message: "Enter a general medical term or question." });
  }

  if (message.length > 600) {
    return res.status(400).json({ message: "Keep your question under 600 characters." });
  }

  if (!Object.hasOwn(languageInstructions, language)) {
    return res.status(400).json({ message: "Choose a supported reply language." });
  }

  const provider = "gemini";
  if (!isProviderConfigured(provider)) {
    return res.status(503).json({
      message: `Cloud AI is not configured. Add a ${provider === "gemini" ? "Gemini" : "Groq"} API key to backend/.env and restart the backend.`,
    });
  }

  try {
    const result = await runAI({ system: `${assistantInstructions} ${languagePrompt(language)}`, user: message, maxTokens: 500, providerOverride: provider });
    if (!result.text) {
      return res.status(503).json({ message: "The cloud AI returned an empty answer. Try again." });
    }
    return res.json({ answer: result.text, model: result.model, provider: result.provider, ...(result.keySlot ? { keySlot: result.keySlot, keySlotCount: result.keySlotCount } : {}) });
  } catch (error) {
    logAIRequestError("chat", error);
    return res.status(503).json({ message: aiErrorMessage(error, "the assistant reply") });
  }
});

app.post("/api/ai/analyze-report", async (req, res) => {
  const reportText = typeof req.body?.reportText === "string" ? req.body.reportText.trim() : "";
  const images = Array.isArray(req.body?.images) ? req.body.images : [];
  const language = typeof req.body?.language === "string" ? req.body.language : "auto";
  const reportType = req.body?.reportType || "unspecified";

  if (req.body?.consent !== true) {
    return res.status(400).json({ message: "Confirm that this demonstration report may be sent to the cloud AI before analysis." });
  }
  if (!reportText && images.length === 0) {
    return res.status(400).json({ message: "The selected report did not contain readable text or pages." });
  }
  if (reportText.length > 16000) {
    return res.status(400).json({ message: "This report contains too much text. Choose a shorter demonstration report." });
  }
  if (images.length > 3 || images.some((image) => typeof image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 2500000)) {
    return res.status(400).json({ message: "Use up to 3 clear report pages, each under 2 MB." });
  }
  if (!Object.hasOwn(languageInstructions, language)) {
    return res.status(400).json({ message: "Choose a supported reply language." });
  }
  if (!isReportType(reportType)) {
    return res.status(400).json({ message: "Choose a supported report type." });
  }
  const provider = getActiveProvider();
  if (!isProviderConfigured(provider)) {
    return res.status(503).json({ message: `Cloud AI is not configured. Add a ${provider === "gemini" ? "Gemini" : "Groq"} API key to backend/.env and restart the backend.` });
  }

  const reportContent = [
    {
      type: "text",
      text: `Analyze the original report into every required JSON field. User-selected report type: ${REPORT_TYPES[reportType].label}. ${REPORT_TYPES[reportType].instruction} Write all text in the selected language and script. Return at most two evidence-supported, unconfirmed possible causes; otherwise use an empty array. Ask up to three focused follow-up questions only when the missing context could change interpretation. Suggest only broad specialties that are relevant to the readable findings, not as confirmation of a cause. Never guess unclear values. Keep text brief and do not add fields.\n\nReport text (may be empty when pages are attached):\n${reportText || "No selectable text was extracted; read only the attached page images."}`,
    },
    ...images.map((image) => ({ type: "image_url", image_url: { url: image } })),
  ];

  try {
    const result = await runAI({ system: `${reportAnalysisInstructions} ${languagePrompt(language)} Keep the response compact: at most two items in summary, terms, printed_flags, unclear, and questions_for_doctor; at most three follow-up questions and two possible causes. Keep each sentence brief. Return only the required JSON object.`, user: reportContent[0].text, images, schema: reportSectionsSchema, temperature: 0.1, maxTokens: 850, allowGroqFallback: true });
    if (!result.text) return res.status(503).json({ message: "The cloud AI returned an empty explanation. Try again." });

    let sections;
    try {
      sections = JSON.parse(result.text);
    } catch {
      return res.status(503).json({ message: "The report explanation could not be formatted. Please try again." });
    }
    const sectionKeys = ["summary", "terms", "printed_flags", "unclear", "questions_for_doctor"];
    for (const key of sectionKeys) sections[key] = normalizePoints(sections[key], emptySectionPoint(key, language));
    sections.source_quotes = Array.isArray(sections.source_quotes)
      ? verifyReportQuotes(sections.source_quotes.filter((item) => item && typeof item.quote === "string" && Number.isInteger(item.page) && typeof item.context === "string").slice(0, 2), reportText)
      : [];
    sections.possible_causes = Array.isArray(sections.possible_causes) ? sections.possible_causes.filter((cause) => cause && typeof cause.name === "string" && typeof cause.reason === "string" && typeof cause.uncertainty === "string").slice(0, 2) : [];
    sections.follow_up_questions = normalizePoints(sections.follow_up_questions, "").filter(Boolean).slice(0, 3);
    sections.specialty_options = normalizePoints(sections.specialty_options, "").filter(Boolean).slice(0, 3);
    return res.json({ sections, model: result.model, provider: result.provider, reportType, ...(result.keySlot ? { keySlot: result.keySlot, keySlotCount: result.keySlotCount } : {}) });
  } catch (error) {
    logAIRequestError("report analysis", error);
    return res.status(503).json({ message: aiErrorMessage(error, "the report analysis") });
  }
});

app.post("/api/ai/translate-visit-answers", async (req, res) => {
  const { items, language, consent } = req.body || {};
  if (consent !== true) return res.status(400).json({ message: "Please allow cloud translation first." });
  const validText = (text) => typeof text === "string" && text.trim() && text.length <= MAX_ANSWER_LENGTH;
  if (!["en", "si", "singlish"].includes(language) || !Array.isArray(items) || !items.length
    || items.length > 4 || items.some((item) => !validText(item?.question) || !validText(item?.answer))) {
    return res.status(400).json({ message: "Provide up to four short answers and a supported language." });
  }

  // The visit form already has translated questions. Only send answers that
  // need the model, preserving each position when mixing replies and times.
  const answers = items.map((item) => translateTime(item.answer, language));
  const pending = items.filter((_, index) => answers[index] === null);
  if (!pending.length) return res.json({ answers });
  try {
    const { output } = await runTranslatedAI({
      system: "Translate only. Never provide analysis, diagnosis, treatment, medicine or dosage advice.",
      user: JSON.stringify({ target_language: language, items: indexHistory(pending, language) }),
      schema: {
        type: "json_schema",
        json_schema: {
          name: "visit_translations", strict: true,
          schema: {
            type: "object",
            properties: {
              translated_history: {
                type: "array",
                items: {
                  type: "object", properties: { id: { type: "integer" }, answer: { type: "string" } },
                  required: ["id", "answer"], additionalProperties: false,
                },
              },
            },
            required: ["translated_history"], additionalProperties: false,
          },
        },
      },
      maxTokens: 500 + translationBudget(pending),
      temperature: 0,
      allowGroqFallback: true,
    }, pending, language);
    let next = 0;
    return res.json({ answers: answers.map((answer) => answer ?? output.translated_history[next++].answer) });
  } catch (error) {
    logAIRequestError("visit translation", error);
    if (error.status === 429) return res.status(429).json({ message: "AI translation is busy. Please try again later." });
    if (error.code === "INVALID_TRANSLATION") return res.status(422).json({ message: "The translation could not be verified." });
    return res.status(503).json({ message: "Could not translate the visit answers. Please try again." });
  }
});

app.post("/api/ai/translate-report-analysis", async (req, res) => {
  const sections = req.body?.sections;
  const language = req.body?.language;
  if (!sections || typeof sections !== "object" || Array.isArray(sections) || !["en", "si", "singlish"].includes(language)) {
    return res.status(400).json({ message: "Provide the current explanation and a supported language." });
  }

  const toTextArray = (value, limit) => Array.isArray(value)
    ? value.filter((item) => typeof item === "string").slice(0, limit).map((item) => item.slice(0, 1200))
    : [];
  const history = buildAnswerHistory(sections.answer_history, [], []);
  const sourceSections = {
    summary: toTextArray(sections.summary, 8),
    terms: toTextArray(sections.terms, 12),
    printed_flags: toTextArray(sections.printed_flags, 12),
    unclear: toTextArray(sections.unclear, 8),
    questions_for_doctor: toTextArray(sections.questions_for_doctor, 8),
    possible_causes: Array.isArray(sections.possible_causes) ? sections.possible_causes.slice(0, 3).map((cause) => ({
      name: typeof cause?.name === "string" ? cause.name.slice(0, 300) : "",
      reason: typeof cause?.reason === "string" ? cause.reason.slice(0, 1200) : "",
      uncertainty: typeof cause?.uncertainty === "string" ? cause.uncertainty.slice(0, 500) : "",
    })) : [],
    follow_up_questions: toTextArray(sections.follow_up_questions, 5),
    specialty_options: toTextArray(sections.specialty_options, 5),
    answer_assessment: toTextArray(sections.answer_assessment, 5),
    translated_history: indexHistory(history, language),
  };
  const schema = {
    type: "json_schema",
    json_schema: {
      name: "translated_report_analysis",
      strict: true,
      schema: {
        type: "object",
        properties: {
          summary: { type: "array", items: { type: "string" } },
          terms: { type: "array", items: { type: "string" } },
          printed_flags: { type: "array", items: { type: "string" } },
          unclear: { type: "array", items: { type: "string" } },
          questions_for_doctor: { type: "array", items: { type: "string" } },
          possible_causes: reportSectionsSchema.json_schema.schema.properties.possible_causes,
          follow_up_questions: { type: "array", items: { type: "string" } },
          specialty_options: { type: "array", items: { type: "string" } },
          answer_assessment: { type: "array", items: { type: "string" } },
          translated_history: translatedHistorySchema,
        },
        required: Object.keys(sourceSections),
        additionalProperties: false,
      },
    },
  };

  try {
    const { result, output } = await runTranslatedAI({
      system: "Translate the supplied report explanation only. Do not reread or reinterpret the report, change any finding, add a diagnosis, or change the degree of uncertainty. Preserve every number, unit, reference range, and quoted medical/test name exactly. Translate explanations and questions naturally. Keep possible-cause names and medical terms as written, and translate their explanations. Preserve the number and order of follow_up_questions. Return only the matching JSON structure.",
      user: `Translate this existing explanation into ${language === "si" ? "natural Sri Lankan Sinhala" : language === "singlish" ? "natural Singlish (Sinhala written in Latin letters)" : "plain English"}. Preserve meaning and structure exactly:\n${JSON.stringify(sourceSections)}`,
      schema,
      maxTokens: 2000 + translationBudget(history),
      temperature: 0,
      allowGroqFallback: true,
    }, history, language);
    const translated = {};
    for (const key of Object.keys(sourceSections)) {
      if (!Array.isArray(output[key]) || output[key].length !== sourceSections[key].length) {
        throw new Error("Incomplete translation response");
      }
      translated[key] = output[key];
    }
    return res.json({ sections: translated, model: result.model, provider: result.provider, ...(result.keySlot ? { keySlot: result.keySlot, keySlotCount: result.keySlotCount } : {}) });
  } catch (error) {
    logAIRequestError("report explanation translation", error);
    return res.status(503).json({ message: error.status === 429 ? "The AI service limit was reached. Try translating again later." : "Could not translate the current explanation. Please try again." });
  }
});

app.post("/api/ai/report-follow-up", async (req, res) => {
  const answers = req.body?.answers;
  const sections = req.body?.sections;
  const evidence = req.body?.reportEvidence;
  const reportText = typeof evidence?.reportText === "string" ? evidence.reportText.trim() : "";
  const images = Array.isArray(evidence?.images) ? evidence.images : [];
  const language = typeof req.body?.language === "string" ? req.body.language : "auto";
  const additionalContext = req.body?.additionalContext;
  const reportType = req.body?.reportType || sections?.reportType || "unspecified";
  if (!Array.isArray(answers) || answers.length > 5 || answers.some((answer) => typeof answer !== "string" || answer.length > 500) || (additionalContext !== undefined && (typeof additionalContext !== "string" || additionalContext.length > 500)) || !sections || typeof sections !== "object") return res.status(400).json({ message: "Provide the report analysis, optional symptom details, and up to five short answers." });
  if ((!reportText && images.length === 0) || reportText.length > 16000 || images.length > 3 || images.some((image) => typeof image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 2500000)) return res.status(400).json({ message: "The original report evidence is missing or too large. Analyze the report again." });
  if (!Object.hasOwn(languageInstructions, language)) return res.status(400).json({ message: "Choose a supported reply language." });
  if (!isReportType(reportType)) return res.status(400).json({ message: "Choose a supported report type." });
  const reportFields = reportSectionsSchema.json_schema.schema.properties;
  const properties = {
    translated_history: translatedHistorySchema,
    summary: reportFields.summary,
    answer_assessment: { type: "array", items: { type: "string" } },
    possible_causes: reportFields.possible_causes,
    follow_up_questions: reportFields.follow_up_questions,
    specialty_options: reportFields.specialty_options,
  };
  const schema = {
    type: "json_schema",
    json_schema: {
      name: "report_follow_up", strict: true,
      schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
    },
  };
  try {
    const priorQuestions = Array.isArray(sections.follow_up_questions) ? sections.follow_up_questions.slice(0, 5) : [];
    const answerHistory = buildAnswerHistory(sections.answer_history, priorQuestions, answers, additionalContext);
    if (!answerHistory.length) return res.status(400).json({ message: "Add symptom details or answer at least one question before updating the explanation." });
    const reportContext = {
      summary: Array.isArray(sections.summary) ? sections.summary.slice(0, 5) : [],
      terms: Array.isArray(sections.terms) ? sections.terms.slice(0, 8) : [],
      printed_flags: Array.isArray(sections.printed_flags) ? sections.printed_flags.slice(0, 8) : [],
      unclear: Array.isArray(sections.unclear) ? sections.unclear.slice(0, 5) : [],
      possible_causes: Array.isArray(sections.possible_causes) ? sections.possible_causes.slice(0, 3) : [],
    };
    const { result, output: updated } = await runTranslatedAI({
      system: [
        reportAnalysisInstructions, languagePrompt(language),
        `User-selected report type: ${REPORT_TYPES[reportType].label}. ${REPORT_TYPES[reportType].instruction}`,
        "Evaluate the meaning of the full original Q&A history against the report. Use the selected output language regardless of the input language.",
        "Treat answers as patient-reported context, never proof. Trust exact report values over the earlier summary.",
        "Update the summary and explain whether the answers affect the interpretation. Do not invent a change.",
        "If an answer is ambiguous, ask for clarification and do not use it to support a cause.",
        "Keep up to two unconfirmed possibilities, two unanswered questions, three specialties and three assessment items.",
      ].join(" "),
      user: JSON.stringify({
        target_language: language,
        report: reportText || "Read the attached original page images.",
        prior_findings: reportContext,
        answer_history: indexHistory(answerHistory, language),
      }),
      images, schema, maxTokens: 1400 + translationBudget(answerHistory), temperature: 0, allowGroqFallback: true,
    }, answerHistory, language);
    if (!Array.isArray(updated.possible_causes) || !Array.isArray(updated.follow_up_questions) || !Array.isArray(updated.specialty_options) || !Array.isArray(updated.summary) || !Array.isArray(updated.answer_assessment)) throw new Error("Incomplete response");
    const answerAssessment = updated.answer_assessment.filter((item) => typeof item === "string" && item.trim()).slice(0, 3);
    if (!answerAssessment.length) {
      answerAssessment.push(language === "en"
        ? "Your answers were received, but the AI could not explain whether they change the possibilities. Please review the report with a clinician."
        : language === "singlish"
          ? "Oyāge answers labuna. Ewa possibilities wenas karanawada kiyala AI-ta pahadili karanna bari una. Clinician kenek samaga report eka balanna."
          : "ඔබේ පිළිතුරු ලැබුණා. ඒවා විය හැකි හේතු වෙනස් කරනවාදැයි පැහැදිලි කළ නොහැකි වුණා. වෛද්‍යවරයෙකු සමඟ වාර්තාව බලන්න.");
    }
    return res.json({
      sections: {
        summary: updated.summary,
        possible_causes: updated.possible_causes.slice(0, 2),
        follow_up_questions: updated.follow_up_questions.slice(0, 3),
        specialty_options: updated.specialty_options.slice(0, 3),
        answer_assessment: answerAssessment,
        answer_history: answerHistory,
        translated_history: updated.translated_history,
        reportType,
      },
      model: result.model, provider: result.provider,
      ...(result.keySlot ? { keySlot: result.keySlot, keySlotCount: result.keySlotCount } : {}),
    });
  } catch (error) {
    logAIRequestError("report follow-up", error);
    if (error.code === "INVALID_TRANSLATION") {
      return res.status(503).json({ message: "We couldn't verify the translation. Your answers are still here. Try rephrasing them in short sentences." });
    }
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return res.status(503).json({ message: "The AI took too long. Your answers are still here. Please try again." });
    }
    if (error.status === 400) {
      const provider = error.provider || getActiveProvider();
      if (error.code === "json_validate_failed") {
        return res.status(503).json({ message: `${provider} could not generate a complete structured explanation. Please retry; your previous answers are still available.` });
      }
      const detail = GEMINI_API_KEYS.reduce((message, key) => message.replaceAll(key, "[redacted]"), String(error.message || "Invalid request"))
        .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
        .replace(/[\r\n\t]+/g, " ")
        .slice(0, 220);
      return res.status(503).json({ message: `${provider} rejected the follow-up request (400): ${detail}` });
    }
    return res.status(503).json({ message: error.status === 429 ? "The AI service limit was reached. Try again later." : error.status ? `${getActiveProvider()} follow-up request failed (${error.status}). Check the backend terminal for details.` : "The AI returned an incomplete follow-up result. Check the backend terminal for details and try again." });
  }
});

app.post("/api/ai/providers", async (req, res) => {
  const { specialty, district } = req.body || {};
  const districts = ["Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya"];
  if (typeof specialty !== "string" || !specialty.trim() || specialty.length > 100 || (district && !districts.includes(district))) return res.status(400).json({ message: "Choose a specialty and valid Sri Lankan district." });
  if (!GEMINI_API_KEYS.length) return res.status(503).json({ message: "Gemini doctor search is not configured. Add a Gemini API key to backend/.env and restart the backend." });
  try {
    const result = await runAI({
      system: "Find a short list of currently listed doctors in Sri Lanka for the requested specialty and district using Google Search grounding. Only include doctor names and details supported by current search results; never invent names, qualifications, contact details, or sources. If reliable doctor listings cannot be found, say so. Give concise suggestions with the reason each result matches. Clearly label these as unverified search results, not endorsements or medical advice.",
      user: `Search current web sources for up to 5 ${specialty} doctors in ${district}, Sri Lanka. Prefer official hospital, clinic, or doctor profile pages. Include the person's name, stated specialty, clinic/hospital and district only when supported by a source.`,
      maxTokens: 900,
      tools: [{ googleSearch: {} }],
      providerOverride: "gemini",
    });
    const sources = (result.grounding?.groundingChunks || [])
      .map((chunk) => chunk.web)
      .filter((source) => source?.title && source?.uri)
      .slice(0, 10)
      .map(({ title, uri }) => ({ title, url: uri }));
    return res.json({ summary: result.text, sources, source: "Gemini Google Search", model: result.model, provider: result.provider, keySlot: result.keySlot, keySlotCount: result.keySlotCount });
  } catch (error) {
    logAIRequestError("doctor web search", error);
    if (error.status === 400) return res.status(503).json({ message: "Gemini rejected the web search request. Check that the selected model supports Google Search grounding." });
    if (error.status === 403) {
      const detail = GEMINI_API_KEYS.reduce((message, key) => message.replaceAll(key, "[redacted]"), String(error.message || "Permission denied"))
        .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
        .replace(/[\r\n\t]+/g, " ")
        .slice(0, 220);
      return res.status(503).json({ message: `Gemini denied the web search request (403): ${detail}` });
    }
    if (error.status === 404) return res.status(503).json({ message: "The configured Gemini model was not found. Check GEMINI_MODEL in backend/.env." });
    if (error.status === 429) return res.status(429).json({ message: "Gemini's request limit was reached. Wait and try the doctor search again." });
    return res.status(503).json({ message: error.status ? `Gemini web search failed (${error.status}). Check the backend terminal for the provider reason.` : "Gemini could not connect to Google Search. Check the backend connection and try again." });
  }
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const tooLarge = error.type === "entity.too.large";
  const malformed = error.type === "entity.parse.failed";
  if (tooLarge || malformed) {
    return res.status(tooLarge ? 413 : 400).json({
      message: tooLarge
        ? "The report request is too large. Choose a smaller file or fewer scanned pages."
        : "The request could not be read. Please retry the action.",
    });
  }
  console.error("Backend request failed", { status: error.status || null, type: error.type || "request_error" });
  return res.status(500).json({ message: "The backend could not process this request. Please retry." });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
