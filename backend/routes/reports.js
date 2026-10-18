const express = require("express");
const multer = require("multer");
const boundedMultipart = require("../middleware/boundedMultipart");
const { MAX_FILE_BYTES, uploadError, validateDeclaredType, validateReport } = require("../lib/reportFiles");

function discardBuffers(req) {
  if (req.file?.buffer) req.file.buffer.fill(0);
  if (req.uploadBody) req.uploadBody.fill(0);
  delete req.file;
  delete req.uploadBody;
  delete req.body;
}

function createReportsRouter({ timeoutMs = 15_000, maxConcurrent = 2 } = {}) {
  const router = express.Router();
  let activeUploads = 0;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0, parts: 1, fieldNameSize: 30, fieldSize: 0 },
    fileFilter(req, file, callback) {
      try { validateDeclaredType(file); callback(null, true); }
      catch (error) { callback(error); }
    },
    // Multer 2.4 supports parsing an already-consumed, bounded body.
    streamHandler(req, parser) { parser.end(req.uploadBody); },
  }).single("report");

  router.post("/upload", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (activeUploads >= maxConcurrent) {
      return next(uploadError(503, "UPLOAD_BUSY", "The demo upload service is busy. Try again shortly."));
    }
    activeUploads += 1;
    let released = false;
    function release() {
      if (released) return;
      released = true;
      activeUploads -= 1;
    }
    res.once("finish", release);
    res.once("close", release);
    next();
  }, boundedMultipart({ timeoutMs }), (req, res, next) => {
    upload(req, res, (error) => {
      try {
        if (error) throw error;
        const metadata = validateReport(req.file);
        discardBuffers(req);
        res.status(200).json({
          status: "success",
          message: "Demo-only file validated and discarded. No report processing or analysis was performed.",
          file: metadata,
        });
      } catch (validationError) {
        discardBuffers(req);
        next(validationError);
      }
    });
  });

  router.use((error, req, res, next) => {
    discardBuffers(req);
    if (res.headersSent) return next(error);
    let responseError = error;
    if (error instanceof multer.MulterError) {
      responseError = error.code === "LIMIT_FILE_SIZE"
        ? uploadError(413, "FILE_TOO_LARGE", "The file must be at most 10,000,000 bytes.")
        : uploadError(400, "UNEXPECTED_FIELD", "Send exactly one report file and no other fields.");
    } else if (!error.status || !error.code) {
      responseError = uploadError(400, "MALFORMED_MULTIPART", "The multipart upload was incomplete or malformed.");
    }
    // Stop unfinished senders instead of draining arbitrary amounts of data.
    if (!req.complete) {
      res.set("Connection", "close");
      req.pause();
      res.once("finish", () => req.destroy());
    }
    if (!res.destroyed) {
      res.status(responseError.status).json({ status: "error", error: { code: responseError.code, message: responseError.message } });
    }
  });
  return router;
}

module.exports = { createReportsRouter, discardBuffers };
