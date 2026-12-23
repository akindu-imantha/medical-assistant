import * as pdfjs from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

const MAX_IMAGE_DATA_LENGTH = 2_400_000;
const MAX_REPORT_TEXT_LENGTH = 16_000;
const MAX_SCAN_PAGES = 3;

function canvasToSmallJpeg(canvas) {
  let width = canvas.width;
  let height = canvas.height;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const resized = document.createElement("canvas");
    resized.width = width;
    resized.height = height;
    const context = resized.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the report image. Try another browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(canvas, 0, 0, width, height);

    const image = resized.toDataURL("image/jpeg", 0.76);
    if (image.length <= MAX_IMAGE_DATA_LENGTH) return image;

    width = Math.round(width * 0.75);
    height = Math.round(height * 0.75);
  }

  throw new Error("A report page is too large to send. Choose a smaller or clearer file.");
}

function loadImageElement(file) {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("The report image could not be read. Choose another JPG or PNG file."));
    };
    image.src = objectUrl;
  });
}

async function prepareImage(file) {
  const source = typeof createImageBitmap === "function"
    ? await createImageBitmap(file)
    : await loadImageElement(file);
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;

  try {
    if (!width || !height) throw new Error("The report image has no readable dimensions. Choose another JPG or PNG file.");
    const scale = Math.min(1, 1600 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the report image. Try another browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);

    return { reportText: "", images: [canvasToSmallJpeg(canvas)], truncated: false };
  } finally {
    source.close?.();
  }
}

async function renderScannedPdf(pdf) {
  if (pdf.numPages > MAX_SCAN_PAGES) {
    throw new Error("This scanned PDF has more than 3 pages. Choose a PDF with up to 3 scanned pages or upload individual pages.");
  }

  const images = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const initialViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(1.6, 1800 / Math.max(initialViewport.width, initialViewport.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
    images.push(canvasToSmallJpeg(canvas));
  }

  return { reportText: "", images, truncated: false };
}

async function preparePdf(file) {
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const pdf = await loadingTask.promise;
    if (!pdf.numPages) throw new Error("This PDF has no readable pages. Choose another report file.");
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str || "").filter(Boolean).join(" ");
      if (pageText.trim()) pages.push(`Page ${pageNumber}: ${pageText.trim()}`);
    }

    const reportText = pages.join("\n\n").trim();
    if (reportText.length >= 80) {
      return {
        reportText: reportText.slice(0, MAX_REPORT_TEXT_LENGTH),
        images: [],
        truncated: reportText.length > MAX_REPORT_TEXT_LENGTH,
      };
    }

    return await renderScannedPdf(pdf);
  } finally {
    await loadingTask.destroy();
  }
}

export async function prepareReportForAnalysis(file) {
  if (file.type === "application/pdf") return preparePdf(file);
  return prepareImage(file);
}
