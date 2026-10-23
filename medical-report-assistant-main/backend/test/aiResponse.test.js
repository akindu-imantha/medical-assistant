const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fetchAIResponse, parseReportSections } = require("../lib/aiResponse");

test("retries one temporary provider failure within the same deadline", async () => {
  const signals = [];
  let cancelled = false;
  let slept = false;
  const response = await fetchAIResponse("https://example.invalid", {}, 120000, {
    fetchImpl: async (_, { signal }) => {
      signals.push(signal);
      return signals.length === 1
        ? { status: 503, body: { cancel: async () => { cancelled = true; } } }
        : { status: 200 };
    },
    sleep: async () => { slept = true; },
  });
  assert.equal(response.status, 200);
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1]);
  assert.ok(cancelled && slept);
});

for (const status of [200, 400, 401, 403, 404, 429, 503]) {
  test(`provider status ${status} has bounded attempts`, async () => {
    let attempts = 0;
    const result = await fetchAIResponse("https://example.invalid", {}, 120000, {
      fetchImpl: async () => { attempts++; return { status }; }, sleep: async () => {},
    });
    assert.equal(result.status, status);
    assert.equal(attempts, status === 503 ? 2 : 1);
  });
}

test("does not retry an expired request", async () => {
  let attempts = 0;
  await assert.rejects(fetchAIResponse("https://example.invalid", {}, 1, {
    fetchImpl: async (_, { signal }) => {
      attempts++;
      await new Promise(resolve => setTimeout(resolve, 10));
      signal.throwIfAborted();
    },
  }), { name: "TimeoutError" });
  assert.equal(attempts, 1);
});

test("accepts complete JSON and an enclosing JSON fence", () => {
  const text = '{"summary":["Synthetic finding."]}';
  for (const value of [text, '```json\n' + text + '\n```']) {
    assert.deepEqual(parseReportSections({ text: value }), { summary: ["Synthetic finding."] });
  }
});

test("rejects truncated output even when its JSON parses", () => {
  for (const finishReason of ["MAX_TOKENS", "length"]) {
    assert.throws(() => parseReportSections({ text: '{}', finishReason }), { code: "AI_OUTPUT_TRUNCATED" });
  }
});

test("never repairs partial JSON or accepts prose, null, or arrays", () => {
  for (const text of ['{"summary":', 'Here is a report: {}', 'null', '[]']) {
    assert.throws(() => parseReportSections({ text }), { code: "AI_INVALID_RESPONSE" });
  }
});
