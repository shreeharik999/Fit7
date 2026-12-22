require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { rateLimit } = require("express-rate-limit");

const app = express();
app.set("trust proxy", 1); // needed when hosted (Render)
app.use(cors({ origin: process.env.FRONTEND_URL || "*" }));
app.use(express.json());

// max 60 requests per IP per 15 minutes (protects the free AI quota)
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 60 }));

app.get("/", (req, res) => res.json({ message: "Gym API running" }));
app.use("/api/users", require("./routes/users"));

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");
    app.listen(process.env.PORT || 5000, () => console.log("Server running"));
  })
  .catch((err) => console.log("DB error:", err.message));