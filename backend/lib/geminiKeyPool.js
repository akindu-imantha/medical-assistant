function parseGeminiApiKeys(environment) {
  const entries = Object.entries(environment)
    .filter(([name]) => name === "GEMINI_API_KEY" || name === "GEMINI_API_KEYS" || /^GEMINI_API_KEY_\d+$/.test(name))
    .sort(([left], [right]) => {
      const getOrder = (name) => {
        if (name === "GEMINI_API_KEY") return -2;
        if (name === "GEMINI_API_KEYS") return -1;
        return Number(name.match(/\d+$/)[0]);
      };
      return getOrder(left) - getOrder(right);
    });

  return [...new Set(entries
    .flatMap(([, value]) => (value || "").split(","))
    .map((key) => key.trim().replace(/^(["'])(.*)\1$/, "$2"))
    .filter(Boolean))];
}

function createGeminiKeyPool(keys) {
  let nextIndex = 0;
  const values = [...keys];

  return {
    keys: values,
    get size() {
      return values.length;
    },
    get nextSlot() {
      return values.length ? nextIndex + 1 : null;
    },
    reserveStartIndex() {
      if (!values.length) throw new Error("No Gemini API keys are configured.");
      const startIndex = nextIndex;
      nextIndex = (nextIndex + 1) % values.length;
      return startIndex;
    },
  };
}

module.exports = { createGeminiKeyPool, parseGeminiApiKeys };
