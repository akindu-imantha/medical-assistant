// Decimal megabytes: the maximum is exactly 10,000,000 bytes.
export const MAX_FILE_SIZE = 10_000_000;
export const REPORT_FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

const mimeTypesByExtension = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

// This checks browser-provided metadata for usability, not file contents or safety.
// A future upload service must independently validate files on the server.
export function getReportFileError(file) {
  const extension = file.name.split(".").pop().toLowerCase();

  if (!file.name.includes(".") || !Object.hasOwn(mimeTypesByExtension, extension)) {
    return "Choose a PDF, JPG, JPEG, or PNG file.";
  }

  if (!file.type) {
    return "Your browser could not identify this file’s type. Try another PDF, JPG, JPEG, or PNG file.";
  }

  if (file.type.toLowerCase() !== mimeTypesByExtension[extension]) {
    return "This file’s type does not match its extension. Choose a matching PDF or image file; renaming a file does not convert it.";
  }

  if (file.size === 0) {
    return "This file is empty. Choose a report that contains data.";
  }

  if (file.size > MAX_FILE_SIZE) {
    return "This file is larger than 10 MB. Choose a smaller demonstration report.";
  }

  return "";
}

export function formatFileSize(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}
