const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const files = [
  "api/index.js",
  "scripts/dev.js",
  "scripts/build-frontend.js",
  "scripts/start-backend.js",
  "backend/server.js",
  "backend/app.js",
  "backend/lib/geminiKeyPool.js",
  "backend/lib/answerTranslation.js",
  "backend/lib/reportFollowUp.js",
  "backend/lib/reportTypes.js",
  "backend/lib/reportFiles.js",
  "backend/middleware/boundedMultipart.js",
  "backend/routes/reports.js",
];

for (const relativeFile of files) {
  const filename = path.join(root, relativeFile);
  try {
    new vm.Script(fs.readFileSync(filename, "utf8"), { filename });
  } catch (error) {
    console.error(`Syntax check failed for ${relativeFile}: ${error.message}`);
    process.exitCode = 1;
  }
}

if (!process.exitCode) console.log(`Syntax checks passed for ${files.length} files.`);
