const MAX_FILE_BYTES = 10_000_000;
const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 65_536;
const MIME_BY_EXTENSION = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

function uploadError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

function validateDeclaredType(file) {
  const extension = file.originalname.split(".").pop().toLowerCase();
  if (!file.originalname.includes(".") || !Object.hasOwn(MIME_BY_EXTENSION, extension)) {
    throw uploadError(415, "INVALID_FILE_TYPE", "Choose a PDF, JPG, JPEG, or PNG demonstration file.");
  }
  if (file.mimetype !== MIME_BY_EXTENSION[extension]) {
    throw uploadError(415, "TYPE_MISMATCH", "The filename extension and declared file type must match.");
  }
  return extension;
}

function detectType(buffer) {
  if (buffer.length >= 8 && /^%PDF-(1\.[0-7]|2\.0)/.test(buffer.subarray(0, 8).toString("latin1"))) {
    return "application/pdf";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngSignature)) return "image/png";
  return null;
}

function safeFilename(originalname, extension) {
  const basename = originalname.replaceAll("\\", "/").split("/").pop();
  const stem = basename.slice(0, basename.lastIndexOf("."))
    .replace(/[^a-zA-Z0-9_-]/g, "_").replace(/^_+|_+$/g, "").slice(0, 80);
  return `${stem || "demo-report"}.${extension}`;
}

function validateReport(file) {
  if (!file) throw uploadError(400, "MISSING_FILE", "Attach exactly one file in the report field.");
  if (!file.size) throw uploadError(400, "EMPTY_FILE", "The demonstration file must not be empty.");
  if (file.size > MAX_FILE_BYTES) throw uploadError(413, "FILE_TOO_LARGE", "The file must be at most 10,000,000 bytes.");
  const extension = validateDeclaredType(file);
  const detectedType = detectType(file.buffer);
  if (!detectedType || detectedType !== file.mimetype) {
    throw uploadError(415, "SIGNATURE_MISMATCH", "The file signature must match its extension and declared type.");
  }
  // Signature checks are not full decoding, malware scanning, or proof of safety.
  return { filename: safeFilename(file.originalname, extension), size: file.size, detectedType };
}

module.exports = { MAX_FILE_BYTES, MAX_REQUEST_BYTES, uploadError, validateDeclaredType, validateReport };
