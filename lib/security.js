// lib/security.js — access control for a demo that is exposed through a public URL (ngrok, a domain).
//
// Two separate protections:
//   1. Browser routes (token, start/stop agent, SSE events)  → a shared access code (DEMO_ACCESS_CODE).
//   2. The custom LLM endpoint that Agora's cloud calls       → a bearer token (LLM_AUTH_TOKEN) that we
//      also hand to Agora in the agent's llm.headers, so only the Agora agent we started can reach it.
//
// Without these, anyone who finds your public URL could mint Agora tokens, start agents on your account,
// and spend your OpenAI / ElevenLabs quota.

const crypto = require("crypto");

const {
  DEMO_ACCESS_CODE,
  LLM_AUTH_TOKEN,
  PUBLIC_BASE_URL,
  USE_CUSTOM_LLM = "false",
  NODE_ENV,
  MAX_AGENTS = "5",
} = process.env;

const CHANNEL_RE = /^nagham-\d{1,10}$/;
const AGENT_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

// Constant-time comparison (hashing first makes the buffers equal length).
function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a || "")).digest();
  const hb = crypto.createHash("sha256").update(String(b || "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Fail closed: refuse to start in a configuration that would be exposed without protection.
function assertConfig() {
  const problems = [];
  const exposed = Boolean(PUBLIC_BASE_URL) || NODE_ENV === "production";

  if (exposed && !DEMO_ACCESS_CODE) {
    problems.push("DEMO_ACCESS_CODE is required when PUBLIC_BASE_URL is set or NODE_ENV=production.");
  }
  if (DEMO_ACCESS_CODE && DEMO_ACCESS_CODE.length < 8) {
    problems.push("DEMO_ACCESS_CODE must be at least 8 characters.");
  }
  if (USE_CUSTOM_LLM === "true") {
    if (!PUBLIC_BASE_URL) problems.push("PUBLIC_BASE_URL is required when USE_CUSTOM_LLM=true.");
    if (!LLM_AUTH_TOKEN || LLM_AUTH_TOKEN.length < 24) {
      problems.push("LLM_AUTH_TOKEN (at least 24 characters) is required when USE_CUSTOM_LLM=true.");
    }
  }
  if (problems.length) {
    console.error("\n[security] Refusing to start:\n - " + problems.join("\n - "));
    console.error("[security] Generate secrets with:  openssl rand -hex 24\n");
    process.exit(1);
  }
  if (!DEMO_ACCESS_CODE) {
    console.warn("[security] DEMO_ACCESS_CODE is not set → listening on 127.0.0.1 only (not reachable from other machines).");
  }
}

// With no access code the server only listens on loopback, so it can't be reached from the network.
function listenHost() {
  return DEMO_ACCESS_CODE ? undefined : "127.0.0.1";
}

// Browser routes: require the access code (header, query string, or JSON body).
// EventSource and navigator.sendBeacon can't set headers, so ?key= and body.key are accepted too.
function requireAccess(req, res, next) {
  if (!DEMO_ACCESS_CODE) return next();
  const supplied = req.get("x-demo-key") || req.query.key || (req.body && req.body.key);
  if (supplied && safeEqual(supplied, DEMO_ACCESS_CODE)) return next();
  return res.status(401).json({ error: "A valid access code is required." });
}

// Custom LLM endpoint: only Agora's agent (which we gave the token in llm.api_key) may call it.
// Agora sends api_key as "Authorization: Bearer <token>"; X-Nagham-Token (set in llm.headers) is accepted too.
function requireLlmAuth(req, res, next) {
  if (!LLM_AUTH_TOKEN) return res.status(503).json({ error: "LLM endpoint is not configured." });
  const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
  const supplied = (m && m[1]) || req.get("x-nagham-token");
  if (supplied && safeEqual(supplied, LLM_AUTH_TOKEN)) return next();
  return res.status(401).json({ error: "Unauthorized." });
}

// Small in-memory rate limiter (per client IP). Fine for a single-process demo; use a shared store at scale.
function rateLimit({ windowMs, max }) {
  const hits = new Map(); // ip -> { count, resetAt }
  setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.resetAt <= now) hits.delete(ip);
  }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || "unknown";
    let h = hits.get(key);
    if (!h || h.resetAt <= now) { h = { count: 0, resetAt: now + windowMs }; hits.set(key, h); }
    if (++h.count > max) {
      res.setHeader("Retry-After", Math.ceil((h.resetAt - now) / 1000));
      return res.status(429).json({ error: "Too many requests. Please slow down." });
    }
    next();
  };
}

// Track agents started by this server: stop only our own agents, and cap how many run at once.
const agents = new Map(); // agentId -> startedAt
const AGENT_TTL_MS = 60 * 60 * 1000;
function pruneAgents() {
  const cutoff = Date.now() - AGENT_TTL_MS;
  for (const [id, t] of agents) if (t < cutoff) agents.delete(id);
}
function canStartAgent() { pruneAgents(); return agents.size < parseInt(MAX_AGENTS, 10); }
function rememberAgent(id) { if (id) agents.set(id, Date.now()); }
function ownsAgent(id) { return agents.has(id); }
function forgetAgent(id) { agents.delete(id); }

module.exports = {
  CHANNEL_RE, AGENT_ID_RE,
  assertConfig, listenHost,
  requireAccess, requireLlmAuth, rateLimit,
  canStartAgent, rememberAgent, ownsAgent, forgetAgent,
};
