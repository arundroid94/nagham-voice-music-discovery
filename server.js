// server.js — Nagham (نغم) AI backend

require("dotenv").config();
const express = require("express");
const path = require("path");
const security = require("./lib/security");

// Refuse to start in an exposed configuration without access control (see lib/security.js).
security.assertConfig();

const catalogRouter = require("./routes/catalog");
const intentRouter = require("./routes/intent");
const agoraRouter = require("./routes/agora");

const app = express();
const PORT = process.env.PORT || 3000;

// One reverse proxy in front (ngrok locally, Caddy in production) → trust its X-Forwarded-For for rate limiting.
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(express.json({ limit: "1mb" }));
app.use("/images", express.static(path.join(__dirname, "public", "images"), { maxAge: "30d", immutable: true }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/catalog", catalogRouter);
app.use("/api/intent", intentRouter);
app.use("/api/agora", agoraRouter);

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "Nagham AI backend is alive 🎵" });
});

// Without DEMO_ACCESS_CODE the server binds to 127.0.0.1 only.
const host = security.listenHost();
const onListen = () => console.log(`✅ Server running at http://localhost:${PORT}${host ? " (localhost only)" : ""}`);
if (host) app.listen(PORT, host, onListen); else app.listen(PORT, onListen);
