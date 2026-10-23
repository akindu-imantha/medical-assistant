const { setTimeout: delay } = require("node:timers/promises");

// Both attempts share one deadline. Never retry rejected keys, quota errors,
// or timeouts; retry only an explicit temporary server failure.
async function fetchAIResponse(url, options, timeoutMs, { fetchImpl = fetch, sleep = delay } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetchImpl(url, { ...options, signal });
    if (attempt === 1 || ![500, 502, 503, 504].includes(response.status)) return response;
    await response.body?.cancel();
    await sleep(1000, undefined, { signal });
    signal.throwIfAborted();
  }
}

function parseReportSections(result) {
  if (["MAX_TOKENS", "length"].includes(result.finishReason)) {
    throw Object.assign(new Error("Report output was truncated"), { code: "AI_OUTPUT_TRUNCATED" });
  }
  // Accept an enclosing Markdown fence, but never extract fragments from
  // prose or attempt to repair truncated medical findings.
  const text = result.text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, "$1");
  try {
    const sections = JSON.parse(text);
    if (!sections || typeof sections !== "object" || Array.isArray(sections)) throw new Error();
    return sections;
  } catch {
    throw Object.assign(new Error("Invalid report response"), { code: "AI_INVALID_RESPONSE" });
  }
}

module.exports = { fetchAIResponse, parseReportSections };
