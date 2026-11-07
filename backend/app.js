const express = require("express");
const cors = require("cors");
const { createReportsRouter } = require("./routes/reports");

function createApp({ frontendUrl = process.env.FRONTEND_URL, uploadOptions } = {}) {
  const app = express();
  app.use(cors({ origin: frontendUrl }));
  // Check the upload content type before the general JSON parser runs.
  app.use("/api/reports", createReportsRouter(uploadOptions));
  app.use(express.json({ limit: "9mb" }));
  app.get("/", (req, res) => res.send("AI Medical Report Assistant API"));
  app.get("/api/health", (req, res) => res.json({
    status: "success",
    message: "Backend is running successfully!",
  }));
  return app;
}

module.exports = { createApp };
