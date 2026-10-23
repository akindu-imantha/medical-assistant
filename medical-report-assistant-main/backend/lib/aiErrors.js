function describeAIError(error, provider) {
  const label = provider === "gemini" ? "Gemini" : "Groq";
  const networkCode = error.cause?.code || error.code;
  if (error.code === "AI_OUTPUT_TRUNCATED" || error.code === "AI_INVALID_RESPONSE") {
    return { status: 502, code: error.code, message: `${label} returned an incomplete or incorrectly formatted report explanation. Please try again or use a shorter report.` };
  }
  if (error.name === "TimeoutError" || error.cause?.name === "TimeoutError" || networkCode === "UND_ERR_HEADERS_TIMEOUT" || networkCode === "UND_ERR_BODY_TIMEOUT") {
    return { status: 504, code: "AI_TIMEOUT", message: `${label} took too long to analyze the report. Try again or use a shorter report. Your API key is configured.` };
  }
  if (["SELF_SIGNED_CERT_IN_CHAIN", "DEPTH_ZERO_SELF_SIGNED_CERT", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "CERT_HAS_EXPIRED"].includes(networkCode)) {
    return { status: 502, code: "AI_TLS_ERROR", message: `The backend could not verify ${label}'s HTTPS certificate. Check your network proxy or trusted certificates on the backend computer.` };
  }
  if (error.status === 401 || error.status === 403) {
    return { status: 503, code: "AI_ACCESS_DENIED", message: `${label} rejected access. Check that the API key is valid and has permission to use the configured model.` };
  }
  if (error.status === 429) {
    return { status: 503, code: "AI_RATE_LIMIT", message: `${label}'s rate limit or quota was reached. Check your provider usage limits and try again later.` };
  }
  if (error.status === 404) {
    return { status: 503, code: "AI_MODEL_UNAVAILABLE", message: `The configured ${label} model was not found. Check the model name in backend/.env.` };
  }
  if (error.status === 400 || error.status === 422) {
    return { status: 502, code: "AI_REQUEST_REJECTED", message: `${label} rejected the report request. The configured model may not support its images or response format.` };
  }
  if (error.status >= 500) {
    return { status: 503, code: "AI_PROVIDER_UNAVAILABLE", message: `${label} is temporarily unavailable. Please try again later.` };
  }
  return { status: 502, code: "AI_CONNECTION_FAILED", message: `Could not connect to ${label}. Check the backend internet connection and try again.` };
}

module.exports = { describeAIError };
