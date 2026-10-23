
// Resolve the file relative to this server, regardless of the launch directory.
require("dotenv").config({ path: require("node:path").join(__dirname, ".env"), quiet: true });

const express = require("express");
const cors = require("cors");
const { createApp } = require("./app");
const { describeAIError } = require("./lib/aiErrors");
const { fetchAIResponse, parseReportSections } = require("./lib/aiResponse");
const app = createApp();

const PORT = process.env.PORT || 5000;
const GROQ_API_URL = "https://api.groq.com/openai/v1";
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
const AI_PROVIDER_SETTING = process.env.AI_PROVIDER || "auto";

function getActiveProvider() {
  if (AI_PROVIDER_SETTING === "gemini" || AI_PROVIDER_SETTING === "groq") return AI_PROVIDER_SETTING;
  return GEMINI_API_KEY ? "gemini" : "groq";
}

function getProviderModel(provider = getActiveProvider()) {
  return provider === "gemini" ? GEMINI_MODEL : GROQ_MODEL;
}

function isProviderConfigured(provider = getActiveProvider()) {
  return provider === "gemini" ? Boolean(GEMINI_API_KEY) : Boolean(GROQ_API_KEY);
}

const languageInstructions = {
  auto: "First detect whether the user is writing Sinhala script, English, or Singlish (Sinhala written with Latin letters). Reply in that same language and script. For mixed messages, use the dominant style. Never answer in English just because the topic is medical.",
  si: "Reply entirely in natural, clear Sri Lankan Sinhala written in Sinhala script. Do not transliterate Sinhala into Latin letters. Keep only standard medical terms or abbreviations in English, and immediately explain each in simple Sinhala. Use short sentences, familiar everyday Sinhala, and a respectful tone. Do not use awkward machine-translated wording. Keep headings and examples in Sinhala too.",
  en: "Reply in clear, everyday English.",
  singlish: "Reply in natural Sri Lankan Singlish: Sinhala written using Latin letters. Do not switch to formal English. Keep standard medical terms in English and explain them simply in Singlish.",
};

const assistantInstructions = `You are an educational health-information assistant. Explain general medical words and help users understand possible explanations for report findings, but do not claim to diagnose, determine a person's health status, prescribe treatment or medicine, or replace a clinician. Clearly state uncertainty and that report values alone may not establish a condition. Encourage appropriate review by a qualified clinician. Do not ask for names, IDs, contact details, or other identifiers. Keep concise and state when unsure.`;
const reportAnalysisInstructions = `You are a clinical decision-support assistant that explains a medical report and suggests up to three possible causes for clinician review. Do not present a diagnosis as established, give treatment/medicine instructions, or claim certainty. Use only clearly visible/extracted report findings; distinguish reported findings from interpretation. A low/high flag alone is not enough to determine a disease: mention possible causes only when medically plausible from the actual test/value/context and clearly label them unconfirmed; if evidence is insufficient, say so and create 2-5 focused follow-up questions about relevant symptoms, duration, age band, history, or context. Never ask identifying information. For each possible cause provide a short name, reason tied to evidence, and uncertainty label; no percentages. Use only specialties plausibly relevant to possible causes. Explain test names, abbreviations, units and reference labels simply. Keep every text item short: one simple sentence, preferably under 15 words. Put each idea in a separate array item so the interface can show bullets; do not write paragraphs or combine unrelated ideas. Use familiar everyday Sri Lankan Sinhala, avoid formal/technical wording, and explain necessary medical terms in simple Sinhala. In printed_flags reproduce only explicitly printed values and flags and say a flag is not a diagnosis. In source_quotes include at most three short exact excerpts. In unclear identify illegible or missing information. Do not recommend treatments. This is not a clinician.`;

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
      ? value.split(/\n+|(?<=[.!?])\s+(?=[A-Z\u0D80-\u0DFF])/u).map((point) => point.replace(/^[-•*\s]+/, "").trim()).filter(Boolean)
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
      summary: "වාර්තාවේ සාරාංශයක් පැහැදිලිව ලබාගන්න බැරි වුණා. මුල් වාර්තාව බලන්න.",
      terms: "පැහැදිලිව කියවිය හැකි කොටසින් අමතර පරීක්ෂණ වචන හඳුනාගන්න බැරි වුණා.",
      printed_flags: "කියවිය හැකි කොටසින් සලකුණු කළ අගයන් තහවුරු කරන්න බැරි වුණා. මුල් වාර්තාව බලන්න.",
      unclear: "පැහැදිලි නොවන අමතර කොටසක් හඳුනාගත්තේ නැහැ.",
      questions_for_doctor: "විශේෂ ප්‍රශ්නයක් සකස් වුණේ නැහැ. නොතේරෙන කොටස් වෛද්‍යවරයාගෙන් අහන්න.",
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

async function runAI({ system, user, images = [], schema, maxTokens = 2500, temperature = 0.2, tools = [], timeoutMs = 60000, thinkingLevel }) {
  const provider = getActiveProvider();
  if (!isProviderConfigured(provider)) throw new Error(`AI_NOT_CONFIGURED:${provider}`);
  if (provider === "gemini") {
    // Gemini 3 uses its default sampling settings; low thinking reduces report latency.
    const isGemini3 = /^gemini-3(?:[.-]|$)/.test(GEMINI_MODEL);
    const generationSettings = isGemini3
      ? (thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {})
      : { temperature };
    const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }, ...getGeminiImageParts(images)] }], generationConfig: { ...generationSettings, maxOutputTokens: maxTokens, ...(schema ? { responseMimeType: "application/json", responseSchema: toGeminiSchema(schema.json_schema.schema) } : {}) }, ...(tools.length ? { tools } : {}) };
    const response = await fetchAIResponse(`${GEMINI_API_URL}/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY }, body: JSON.stringify(body), }, timeoutMs, { fetchImpl: fetch });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const message = String(data.error?.message || "Gemini request failed").replaceAll(GEMINI_API_KEY, "[redacted]").replace(/[\r\n\t]+/g, " ").slice(0, 250); const error = new Error(message); error.status = response.status; throw error; }
    return { text: (data.candidates?.[0]?.content?.parts || []).filter((part) => !part.thought).map((part) => part.text || "").join("").trim(), model: GEMINI_MODEL, provider, finishReason: data.candidates?.[0]?.finishReason, grounding: data.candidates?.[0]?.groundingMetadata };
  }
  const content = [{ type: "text", text: user }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))];
  const response = await fetchAIResponse(`${GROQ_API_URL}/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` }, body: JSON.stringify({ model: GROQ_MODEL, messages: [{ role: "system", content: system }, { role: "user", content: images.length ? content : user }], ...(schema ? { response_format: schema } : {}), temperature, max_completion_tokens: maxTokens }), }, timeoutMs, { fetchImpl: fetch });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.error?.message || "Groq request failed"); error.status = response.status; error.code = data.error?.code; throw error; }
  return { text: data.choices?.[0]?.message?.content?.trim() || "", model: GROQ_MODEL, provider, finishReason: data.choices?.[0]?.finish_reason };
}

app.use(cors({
  origin: process.env.FRONTEND_URL
}));

app.use(express.json({ limit: "8mb" }));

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
  const provider = getActiveProvider();
  const model = getProviderModel(provider);
  if (!isProviderConfigured(provider)) return res.json({ available: false, provider, model, message: `Cloud AI is not configured. Add a ${provider === "gemini" ? "Gemini" : "Groq"} API key to backend/.env and restart the backend.` });
  try {
    const url = provider === "gemini" ? `${GEMINI_API_URL}/models/${encodeURIComponent(model)}` : `${GROQ_API_URL}/models`;
    const headers = provider === "gemini" ? { "x-goog-api-key": GEMINI_API_KEY } : { Authorization: `Bearer ${GROQ_API_KEY}` };
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    const data = await response.json().catch(() => ({}));
    const modelAvailable = response.ok && (provider === "gemini" || (data.data || []).some((item) => item.id === model));
    return res.json({ available: modelAvailable, provider, model, message: modelAvailable ? `The ${provider} assistant is ready.` : `The configured ${provider} model is not available. Check the API key and model name.` });
  } catch { return res.json({ available: false, provider, model, message: `Could not connect to ${provider}. Check the API key and backend internet connection.` }); }
  /*
  if (!GROQ_API_KEY) {
    return res.json({
      available: false,
      model: GROQ_MODEL,
      message: "Cloud AI is not configured yet. Add a Groq API key to the backend environment and restart the backend.",
    });
  }

  try {
    const response = await fetch(`${GROQ_API_URL}/models`, {
      headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) throw new Error("Groq is unavailable");

    const data = await response.json();
    const models = Array.isArray(data.data) ? data.data : [];
    const modelAvailable = models.some((item) => item.id === GROQ_MODEL);

    res.json({
      available: modelAvailable,
      model: GROQ_MODEL,
      message: modelAvailable
        ? "The cloud AI assistant is ready."
        : `The configured model ${GROQ_MODEL} is not available for this API key.`,
    });
  } catch {
    res.json({
      available: false,
      model: GROQ_MODEL,
      message: "Could not connect to Groq. Check the API key and backend internet connection.",
    });
  }
  */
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

  const provider = getActiveProvider();
  if (!isProviderConfigured(provider)) {
    return res.status(503).json({
      message: `Cloud AI is not configured. Add a ${provider === "gemini" ? "Gemini" : "Groq"} API key to backend/.env and restart the backend.`,
    });
  }

  try {
    const result = await runAI({ system: `${assistantInstructions} ${languagePrompt(language)}`, user: message, maxTokens: 500 });
    if (!result.text) {
      return res.status(503).json({ message: "The cloud AI returned an empty answer. Try again." });
    }
    return res.json({ answer: result.text, model: result.model, provider: result.provider });
  } catch (error) {
    return res.status(503).json({
      message: error.status === 429 ? "The AI service is busy or its usage limit was reached. Please try again later." : "Could not reach the cloud AI service. Check the backend internet connection and provider settings.",
    });
  }
});

app.post("/api/ai/analyze-report", async (req, res) => {
  const reportText = typeof req.body?.reportText === "string" ? req.body.reportText.trim() : "";
  const images = Array.isArray(req.body?.images) ? req.body.images : [];
  const language = typeof req.body?.language === "string" ? req.body.language : "auto";

  if (req.body?.consent !== true) {
    return res.status(400).json({ message: "Confirm that this report may be sent to the AI service before analysis." });
  }
  if (!reportText && images.length === 0) {
    return res.status(400).json({ message: "The selected report did not contain readable text or pages." });
  }
  if (reportText.length > 16000) {
    return res.status(400).json({ message: "This report contains too much text. Choose a shorter report." });
  }
  if (images.length > 3 || images.some((image) => typeof image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 2500000)) {
    return res.status(400).json({ message: "Use up to 3 clear report pages, each under 2 MB." });
  }
  if (!Object.hasOwn(languageInstructions, language)) {
    return res.status(400).json({ message: "Choose a supported reply language." });
  }
  const provider = getActiveProvider();
  if (!isProviderConfigured(provider)) {
    return res.status(503).json({ message: `Cloud AI is not configured. Add a ${provider === "gemini" ? "Gemini" : "Groq"} API key to backend/.env and restart the backend.` });
  }

  const reportContent = [
    {
      type: "text",
      text: `Analyze the report into every required JSON field from the system instructions. Write every text value in the selected reply language and script. Return at most three possible causes; return an empty array if none are adequately supported. Return 2-5 focused follow-up questions when context is missing, otherwise an empty array. Do not leave required text fields empty; say if information is unavailable. Do not add extra fields.\n\nReport text (may be empty when pages are attached):\n${reportText || "No selectable text was extracted; read only the attached page images."}`,
    },
    ...images.map((image) => ({ type: "image_url", image_url: { url: image } })),
  ];

  try {
    const result = await runAI({ system: `${reportAnalysisInstructions} ${languagePrompt(language)} Return only an object matching the required report explanation schema.`, user: reportContent[0].text, images, schema: reportSectionsSchema, temperature: 0.1, maxTokens: 6000, timeoutMs: 120000, thinkingLevel: "low" });
    if (!result.text) return res.status(503).json({ message: "The cloud AI returned an empty explanation. Try again." });

    const sections = parseReportSections(result);
    const sectionKeys = ["summary", "terms", "printed_flags", "unclear", "questions_for_doctor"];
    for (const key of sectionKeys) sections[key] = normalizePoints(sections[key], emptySectionPoint(key, language));
    sections.source_quotes = Array.isArray(sections.source_quotes)
      ? verifyReportQuotes(sections.source_quotes.filter((item) => item && typeof item.quote === "string" && Number.isInteger(item.page) && typeof item.context === "string"), reportText)
      : [];
    sections.possible_causes = Array.isArray(sections.possible_causes) ? sections.possible_causes.filter((cause) => cause && typeof cause.name === "string" && typeof cause.reason === "string" && typeof cause.uncertainty === "string").slice(0, 3) : [];
    sections.follow_up_questions = normalizePoints(sections.follow_up_questions, "").filter(Boolean).slice(0, 5);
    sections.specialty_options = normalizePoints(sections.specialty_options, "").filter(Boolean).slice(0, 5);
    return res.json({ sections, model: result.model, provider: result.provider });
  } catch (error) {
    // Log only failure metadata, never report content or provider response text.
    const failure = describeAIError(error, provider);
    console.error("Report analysis failed", { provider, status: error.status || null, code: failure.code });
    return res.status(failure.status).json({ code: failure.code, message: failure.message });
  }
});

app.post("/api/ai/report-follow-up", async (req, res) => {
  const answers = req.body?.answers;
  const sections = req.body?.sections;
  const language = typeof req.body?.language === "string" ? req.body.language : "auto";
  if (!Array.isArray(answers) || answers.length > 5 || answers.some((answer) => typeof answer !== "string" || answer.length > 500) || !sections || typeof sections !== "object") return res.status(400).json({ message: "Provide the report analysis and up to five short answers." });
  if (!Object.hasOwn(languageInstructions, language)) return res.status(400).json({ message: "Choose a supported reply language." });
  const schema = { type: "json_schema", json_schema: { name: "report_follow_up", strict: true, schema: { type: "object", properties: { possible_causes: reportSectionsSchema.json_schema.schema.properties.possible_causes, follow_up_questions: reportSectionsSchema.json_schema.schema.properties.follow_up_questions, specialty_options: reportSectionsSchema.json_schema.schema.properties.specialty_options, summary: { type: "array", items: { type: "string" } } }, required: ["possible_causes", "follow_up_questions", "specialty_options", "summary"], additionalProperties: false } } };
  try {
    const result = await runAI({ system: `${reportAnalysisInstructions} Update the possible causes only from the supplied report findings and patient answers. ${languagePrompt(language)}`, user: `Existing report analysis: ${JSON.stringify({ summary: sections.summary, printed_flags: sections.printed_flags, unclear: sections.unclear, possible_causes: sections.possible_causes })}\nPatient answers: ${JSON.stringify(answers)}\nReturn updated summary, possible causes, remaining questions, and specialty options.`, schema, maxTokens: 2500, temperature: 0.1 });
    const updated = JSON.parse(result.text);
    if (!Array.isArray(updated.possible_causes) || !Array.isArray(updated.follow_up_questions) || !Array.isArray(updated.specialty_options) || !Array.isArray(updated.summary)) throw new Error("Incomplete response");
    return res.json({ sections: { ...updated, possible_causes: updated.possible_causes.slice(0, 3), follow_up_questions: updated.follow_up_questions.slice(0, 5), specialty_options: updated.specialty_options.slice(0, 5) }, model: result.model, provider: result.provider });
  } catch (error) {
    console.error("Report follow-up failed", { provider: getActiveProvider(), status: error.status || null, message: String(error.message || "Unknown error").replaceAll(GROQ_API_KEY || "\u0000", "[redacted]").replaceAll(GEMINI_API_KEY || "\u0000", "[redacted]").slice(0, 240) });
    return res.status(503).json({ message: error.status === 429 ? "The AI service limit was reached. Try again later." : error.status ? `${getActiveProvider()} follow-up request failed (${error.status}). Check the backend terminal for details.` : "The AI returned an incomplete follow-up result. Check the backend terminal for details and try again." });
  }
});

app.post("/api/ai/providers", async (req, res) => {
  const { specialty, district } = req.body || {};
  const districts = ["Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya"];
  if (typeof specialty !== "string" || !specialty.trim() || specialty.length > 100 || (district && !districts.includes(district))) return res.status(400).json({ message: "Choose a specialty and valid Sri Lankan district." });
  if (getActiveProvider() !== "gemini" || !GEMINI_API_KEY) {
    const query = `${specialty} doctors hospitals ${district || "Sri Lanka"}`;
    return res.json({ source: "Google Maps search", searchUrl: `https://www.google.com/maps/search/${encodeURIComponent(query)}`, message: "Gemini Maps grounding is not active. Open this current Google Maps search instead." });
  }
  try {
    const result = await runAI({ system: "Find currently listed healthcare facilities and doctors relevant to the requested specialty and Sri Lankan district. Use Google Maps grounding only. Never invent people or facilities. Treat results as unverified listings, not endorsements. Do not make medical recommendations.", user: `Find ${specialty} doctors and government/private hospitals in ${district || "Sri Lanka"}.`, maxTokens: 1200, tools: [{ googleMaps: {} }] });
    const places = (result.grounding?.groundingChunks || []).map((chunk) => chunk.maps).filter((place) => place?.title && place?.uri).slice(0, 10).map(({ title, uri, placeId }) => ({ title, uri, placeId }));
    return res.json({ summary: result.text, places, source: "Google Maps", model: result.model });
  } catch { return res.status(503).json({ message: "Could not search Google Maps. Check Gemini access and Maps grounding availability." }); }
});

app.post("/api/providers/search", async (req, res) => {
  const { service, specialty, district } = req.body || {};
  const districts = ["Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya"];
  if (!["government", "private", "doctor"].includes(service) || !districts.includes(district) || typeof specialty !== "string" || specialty.length > 80) {
    return res.status(400).json({ message: "Choose a valid service, district, and search term." });
  }
  if (!GOOGLE_MAPS_API_KEY) return res.status(503).json({ message: "Google Maps Places API is not configured. Add GOOGLE_MAPS_API_KEY to backend/.env and restart the backend." });

  const serviceLabel = service === "government" ? "government hospital" : service === "private" ? "private hospital" : "doctor";
  const query = [specialty.trim(), serviceLabel, district, "Sri Lanka"].filter(Boolean).join(" ");
  try {
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.googleMapsUri,places.rating,places.userRatingCount",
      },
      body: JSON.stringify({ textQuery: query, pageSize: 10, languageCode: "en", regionCode: "LK" }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Google Places search failed", { status: response.status, message: String(data.error?.message || "Unknown error").slice(0, 200) });
      return res.status(502).json({ message: "Google Maps could not complete this search. Check that Places API (New) is enabled, billing is active, and this key permits server-side Places requests." });
    }
    const places = (data.places || []).map((place) => ({
      id: place.id,
      name: place.displayName?.text || "Unnamed place",
      address: place.formattedAddress || "Address not listed",
      mapUrl: place.googleMapsUri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.displayName?.text || query)}`,
      rating: place.rating ?? null,
      ratingCount: place.userRatingCount ?? null,
    }));
    return res.json({ query, places, source: "Google Places" });
  } catch {
    return res.status(503).json({ message: "Could not connect to Google Maps. Check the backend internet connection and try again." });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
