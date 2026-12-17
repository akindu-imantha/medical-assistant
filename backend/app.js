const express = require("express");
const cors = require("cors");
const path = require("node:path");
const { createReportsRouter } = require("./routes/reports");

function createApp({ frontendUrl = process.env.FRONTEND_URL, uploadOptions, serveFrontend = false } = {}) {
  const app = express();
  app.use(cors({ origin: frontendUrl }));
  // Check the upload content type before the general JSON parser runs.
  app.use("/api/reports", createReportsRouter(uploadOptions));
  app.use(express.json({ limit: "9mb" }));

  if (serveFrontend) {
    const frontendDirectory = path.resolve(__dirname, "../frontend/dist");
    const indexFile = path.join(frontendDirectory, "index.html");
    app.use(express.static(frontendDirectory));
    app.get(/.*/, (req, res, next) => {
      if (req.path === "/api" || req.path.startsWith("/api/")) return next();
      return res.sendFile(indexFile, (error) => {
        if (error) next(error);
      });
    });
  }

  app.get("/", (req, res) => res.send("AI Medical Report Assistant API"));
  app.get("/api/health", (req, res) => res.json({
    status: "success",
    message: "Backend is running successfully!",
  }));
  return app;
}

module.exports = { createApp };
