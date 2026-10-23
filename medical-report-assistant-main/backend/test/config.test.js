const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const dotenv = require("dotenv");
const serverRequire = require("node:module").createRequire(path.join(__dirname, "../server.js"));

const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");

function startServer(t, fileContents, inheritedEnv = {}, globals = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "report-config-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, ".env"), fileContents);
  const env = { ...inheritedEnv };
  // Run startup without opening a port or contacting a provider. The real
  // dotenv parser reads a synthetic file outside the working directory.
  const routes = new Map();
  const app = { use() {}, get() {}, post(route, handler) { routes.set(route, handler); }, listen() {} };
  const context = vm.createContext({
    __dirname: directory,
    process: { env },
    require(name) {
      if (name === "dotenv") return {
        config(options) { return dotenv.config({ ...options, processEnv: env }); },
      };
      if (name === "./app") return { createApp: () => app };
      if (name === "./lib/aiResponse") {
        const helpers = serverRequire(name);
        return { ...helpers, fetchAIResponse(url, options, timeoutMs, dependencies) {
          globals.onTimeout?.(timeoutMs);
          return helpers.fetchAIResponse(url, options, timeoutMs, dependencies);
        } };
      }
      return serverRequire(name);
    },
    ...globals,
  });
  vm.runInContext(source, context);
  return { env, context, routes };
}

test("startup loads both keys from the server directory outside cwd", (t) => {
  const { env, context } = startServer(t,
    "GROQ_API_KEY=synthetic-groq\nGEMINI_API_KEY=synthetic-gemini\nAI_PROVIDER=auto\n");
  assert.equal(env.GROQ_API_KEY, "synthetic-groq");
  assert.equal(env.GEMINI_API_KEY, "synthetic-gemini");
  assert.equal(vm.runInContext("getActiveProvider()", context), "gemini");
  assert.equal(vm.runInContext("isProviderConfigured()", context), true);
});

test("Groq-only configuration is recognized outside cwd", (t) => {
  const { context } = startServer(t, "GROQ_API_KEY=synthetic-groq\n");
  assert.equal(vm.runInContext("getActiveProvider()", context), "groq");
  assert.equal(vm.runInContext("isProviderConfigured()", context), true);
});

test("startup preserves externally supplied configuration", (t) => {
  const { env, context } = startServer(t,
    "GROQ_API_KEY=synthetic-file\nGEMINI_API_KEY=synthetic-gemini\nAI_PROVIDER=auto\n",
    { GROQ_API_KEY: "synthetic-external", AI_PROVIDER: "groq" });
  assert.equal(env.GROQ_API_KEY, "synthetic-external");
  assert.equal(vm.runInContext("getActiveProvider()", context), "groq");
  assert.equal(vm.runInContext("isProviderConfigured()", context), true);
});

async function analyze(routes) {
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await routes.get("/api/ai/analyze-report")({ body: {
    consent: true, language: "en", reportText: "Synthetic report: Hemoglobin 14 g/dL.",
  } }, response);
  return response;
}

for (const [error, code, status] of [
  [Object.assign(new Error("sensitive provider text"), { name: "TimeoutError" }), "AI_TIMEOUT", 504],
  [Object.assign(new Error("sensitive provider text"), { status: 401 }), "AI_ACCESS_DENIED", 503],
  [Object.assign(new Error("sensitive provider text"), { status: 403 }), "AI_ACCESS_DENIED", 503],
  [Object.assign(new Error("sensitive provider text"), { status: 429 }), "AI_RATE_LIMIT", 503],
  [Object.assign(new Error("sensitive provider text"), { status: 404 }), "AI_MODEL_UNAVAILABLE", 503],
  [Object.assign(new Error("sensitive provider text"), { status: 400 }), "AI_REQUEST_REJECTED", 502],
  [Object.assign(new Error("sensitive provider text"), { status: 503 }), "AI_PROVIDER_UNAVAILABLE", 503],
  [new Error("sensitive provider text", { cause: { code: "SELF_SIGNED_CERT_IN_CHAIN" } }), "AI_TLS_ERROR", 502],
  [new Error("sensitive provider text", { cause: { code: "ECONNRESET" } }), "AI_CONNECTION_FAILED", 502],
]) {
  test(`report analysis identifies ${code} (${error.status || error.name}) without leaking provider text`, async (t) => {
    const logs = [];
    const { routes } = startServer(t, "GEMINI_API_KEY=synthetic-key\n", {}, {
      AbortSignal,
      fetch: async () => { throw error; },
      console: { error: (...args) => logs.push(args) },
    });
    const response = await analyze(routes);
    assert.equal(response.statusCode, status);
    assert.equal(response.body.code, code);
    assert.doesNotMatch(JSON.stringify([response.body, logs]), /sensitive provider text|synthetic-key/);
  });
}

test("report analysis allows two minutes and returns structured results for both providers", async (t) => {
  for (const provider of ["gemini", "groq"]) {
    const timeouts = [];
    const sections = { summary: ["Synthetic report."], terms: [], printed_flags: [], unclear: [], questions_for_doctor: [], source_quotes: [], possible_causes: [], follow_up_questions: [], specialty_options: [] };
    const { routes } = startServer(t, `${provider.toUpperCase()}_API_KEY=synthetic-key\n`, {}, {
      onTimeout: (ms) => timeouts.push(ms),
      fetch: async () => ({ ok: true, json: async () => provider === "gemini"
        ? { candidates: [{ content: { parts: [{ text: JSON.stringify(sections) }] } }] }
        : { choices: [{ message: { content: JSON.stringify(sections) } }] } }),
    });
    const response = await analyze(routes);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.provider, provider);
    assert.equal(response.body.sections.summary[0], "Synthetic report.");
    assert.deepEqual(timeouts, [120000]);
  }
});

for (const model of ["gemini-3.8-flash", "gemini-2.5-flash"]) {
  test(`report generation uses compatible settings for ${model} and excludes thought parts`, async (t) => {
    let generationConfig;
    const { routes } = startServer(t, `GEMINI_API_KEY=synthetic-key\nGEMINI_MODEL=${model}\n`, {}, {
      fetch: async (_, options) => {
        generationConfig = JSON.parse(options.body).generationConfig;
        return { ok: true, status: 200, json: async () => ({ candidates: [{
          finishReason: "STOP",
          content: { parts: [
            { thought: true, text: "Internal thought text must not be parsed as the report." },
            { text: JSON.stringify({ summary: ["Synthetic result."] }) },
          ] },
        }] }) };
      },
    });
    const response = await analyze(routes);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.sections.summary[0], "Synthetic result.");
    assert.equal(generationConfig.responseMimeType, "application/json");
    if (model.startsWith("gemini-3")) {
      assert.equal(generationConfig.thinkingConfig.thinkingLevel, "low");
      assert.equal(Object.hasOwn(generationConfig, "temperature"), false);
    } else {
      assert.equal(Object.hasOwn(generationConfig, "thinkingConfig"), false);
      assert.equal(generationConfig.temperature, 0.1);
    }
  });
}
