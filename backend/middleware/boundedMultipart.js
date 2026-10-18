const { MAX_REQUEST_BYTES, uploadError } = require("../lib/reportFiles");

// Stage a strictly bounded body before parsing it. A single fixed buffer also
// bounds allocation overhead when a client sends millions of very small chunks.
function boundedMultipart({ maxBytes = MAX_REQUEST_BYTES, timeoutMs = 15_000 } = {}) {
  return (req, res, next) => {
    const contentType = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "multipart/form-data") {
      return next(uploadError(415, "MULTIPART_REQUIRED", "Use multipart/form-data with one report file."));
    }
    if (req.headers["content-encoding"] && req.headers["content-encoding"] !== "identity") {
      return next(uploadError(415, "ENCODING_NOT_SUPPORTED", "Compressed request bodies are not supported."));
    }
    if (Number(req.headers["content-length"]) > maxBytes) {
      return next(uploadError(413, "REQUEST_TOO_LARGE", `The complete multipart body must be at most ${maxBytes} bytes.`));
    }

    let buffer = null;
    let size = 0;
    let finished = false;
    const timer = setTimeout(() => fail(uploadError(408, "UPLOAD_TIMEOUT", "The upload did not complete in time.")), timeoutMs);
    timer.unref();

    function detach() {
      clearTimeout(timer);
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("aborted", onAborted);
      res.off("close", onClosed);
    }

    function fail(error) {
      if (finished) return;
      finished = true;
      detach();
      req.pause();
      if (buffer) buffer.fill(0);
      buffer = null;
      next(error);
    }

    function onData(chunk) {
      if (size + chunk.length > maxBytes) {
        return fail(uploadError(413, "REQUEST_TOO_LARGE", `The complete multipart body must be at most ${maxBytes} bytes.`));
      }
      if (!buffer) buffer = Buffer.alloc(maxBytes);
      chunk.copy(buffer, size);
      size += chunk.length;
    }

    function onEnd() {
      if (finished) return;
      finished = true;
      detach();
      req.uploadBody = buffer ? buffer.subarray(0, size) : Buffer.alloc(0);
      buffer = null;
      next();
    }

    function onAborted() { fail(uploadError(400, "MALFORMED_MULTIPART", "The multipart upload was incomplete or malformed.")); }
    function onClosed() { if (!req.complete) onAborted(); }
    req.on("data", onData);
    req.once("end", onEnd);
    req.once("aborted", onAborted);
    // Retain the guarded error listener until the request is collected by GC.
    req.on("error", onAborted);
    res.once("close", onClosed);
  };
}

module.exports = boundedMultipart;
