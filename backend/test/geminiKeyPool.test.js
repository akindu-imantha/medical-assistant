const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createGeminiKeyPool, parseGeminiApiKeys } = require("../lib/geminiKeyPool");

test("parses Gemini key slots in numeric order and removes duplicates", () => {
  const keys = parseGeminiApiKeys({
    GEMINI_API_KEY_10: "tenth",
    GEMINI_API_KEY_2: '"second"',
    GEMINI_API_KEYS: "first, second",
    GEMINI_API_KEY: "legacy",
  });

  assert.deepEqual(keys, ["legacy", "first", "second", "tenth"]);
});

test("reserves each configured key in round-robin order", () => {
  const pool = createGeminiKeyPool(["first", "second", "third"]);

  assert.equal(pool.size, 3);
  assert.equal(pool.reserveStartIndex(), 0);
  assert.equal(pool.nextSlot, 2);
  assert.equal(pool.reserveStartIndex(), 1);
  assert.equal(pool.reserveStartIndex(), 2);
  assert.equal(pool.reserveStartIndex(), 0);
});

test("reports no upcoming key when the pool is empty", () => {
  const pool = createGeminiKeyPool([]);

  assert.equal(pool.size, 0);
  assert.equal(pool.nextSlot, null);
  assert.throws(() => pool.reserveStartIndex(), /No Gemini API keys are configured/);
});
