
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const app = express();

const PORT = process.env.PORT || 5000;

app.use(cors({
  origin: process.env.FRONTEND_URL
}));

app.use(express.json());

app.get("/", (req, res) => {
  res.send("AI Medical Report Assistant API");
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "success",
    message: "Backend is running successfully!"
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
