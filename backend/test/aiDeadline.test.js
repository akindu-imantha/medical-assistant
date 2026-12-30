const { test, before, after } = require("node:test");
const { once } = require("node:events");
const assert = require("node:assert/strict");

process.env.AI_PROVIDER = "auto";
process.env.GEMINI_API_KEY = "test-only";
process.env.GROQ_API_KEY = "test-only";
const app = require("../server");
const localFetch = globalThis.fetch;
let server;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => server.close());

async function analyze() {
  return localFetch(`http://127.0.0.1:${server.address().port}/api/ai/analyze-report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ consent: true, reportText: "Synthetic demonstration report", language: "en" }),
  });
}

test("a stalled Gemini request releases time for Groq without a second timeout", async (t) => {
  const deadlines = [];
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, "timeout", (ms) => {
    deadlines.push(ms);
    return timeout(ms === 12000 ? 10 : ms);
  });
  const providers = [];
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    providers.push(new URL(url).hostname);
    if (url.includes("googleapis.com")) {
      await once(signal, "abort");
      throw signal.reason;
    }
    assert.equal(signal.aborted, false);
    const content = JSON.stringify({ summary: ["Synthetic example"], source_quotes: [] });
    return Response.json({ choices: [{ message: { content } }] });
  });
  const response = await analyze();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).provider, "groq");
  assert.deepEqual(providers, ["generativelanguage.googleapis.com", "api.groq.com"]);
  assert.deepEqual(deadlines, [55000, 12000]);
});

test("the overall deadline also stops a stalled fallback", async (t) => {
  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, "timeout", (ms) => timeout(ms === 55000 ? 50 : 10));
  const providers = [];
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    providers.push(new URL(url).hostname);
    signal.throwIfAborted();
    await once(signal, "abort");
    throw signal.reason;
  });
  const response = await analyze();
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /too long/);
  assert.equal(providers.length, 2);
});
