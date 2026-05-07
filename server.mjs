import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const DIST = path.join(ROOT, "dist");
const HAS_DIST = fs.existsSync(path.join(DIST, "index.html"));
const STATIC_ROOT = HAS_DIST ? DIST : ROOT;
const API_ONLY = process.env.API_ONLY === "1";

const PORT = Number(process.env.PORT) || 3333;
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL =
  process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514";
const ANTHROPIC_VERSION = "2023-06-01";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function resolveStaticUrl(urlPath) {
  const raw = decodeURIComponent(urlPath.split("?")[0] || "/");
  let rel = raw === "/" ? "index.html" : raw.replace(/^\/+/, "");
  rel = path.normalize(rel);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }
  const full = path.join(STATIC_ROOT, rel);
  if (!full.startsWith(STATIC_ROOT)) {
    return null;
  }
  return full;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let buf = "";
    let len = 0;
    req.on("data", (chunk) => {
      len += chunk.length;
      if (len > limit) {
        reject(new Error("payload_too_large"));
        req.destroy();
        return;
      }
      buf += chunk;
    });
    req.on("end", () => resolve(buf));
    req.on("error", reject);
  });
}

async function handleClaudeProxy(req, res) {
  if (!API_KEY) {
    send(
      res,
      503,
      JSON.stringify({
        error:
          "Server is missing ANTHROPIC_API_KEY. Set it and restart: export ANTHROPIC_API_KEY=sk-ant-...",
      }),
      { "Content-Type": "application/json; charset=utf-8" },
    );
    return;
  }

  let payload;
  try {
    const raw = await readBody(req);
    payload = JSON.parse(raw || "{}");
  } catch {
    send(res, 400, JSON.stringify({ error: "Invalid JSON body" }), {
      "Content-Type": "application/json; charset=utf-8",
    });
    return;
  }

  const messages = payload.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    send(
      res,
      400,
      JSON.stringify({ error: "Expected non-empty messages array" }),
      { "Content-Type": "application/json; charset=utf-8" },
    );
    return;
  }

  const cleaned = [];
  for (const m of messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) {
      continue;
    }
    const content =
      typeof m.content === "string" ? m.content : String(m.content ?? "");
    if (!content.trim()) {
      continue;
    }
    cleaned.push({ role: m.role, content });
  }
  if (cleaned.length === 0) {
    send(
      res,
      400,
      JSON.stringify({ error: "No valid user/assistant messages" }),
      { "Content-Type": "application/json; charset=utf-8" },
    );
    return;
  }

  const maxTokens = Math.min(
    8192,
    Math.max(256, Number(payload.max_tokens) || 4096),
  );
  const system =
    typeof payload.system === "string"
      ? payload.system
      : "You are a concise, accurate assistant. The user may ask about genomics, variants, and the Mutation Explorer interface.";

  const anthropicBody = {
    model: typeof payload.model === "string" ? payload.model : MODEL,
    max_tokens: maxTokens,
    system,
    messages: cleaned,
  };

  let anthRes;
  try {
    anthRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify(anthropicBody),
    });
  } catch (err) {
    send(
      res,
      502,
      JSON.stringify({
        error: "Failed to reach Anthropic API",
        detail: err instanceof Error ? err.message : String(err),
      }),
      { "Content-Type": "application/json; charset=utf-8" },
    );
    return;
  }

  const text = await anthRes.text();
  if (!anthRes.ok) {
    let detail = text;
    try {
      const j = JSON.parse(text);
      detail =
        j.error && typeof j.error.message === "string"
          ? j.error.message
          : text;
    } catch {
      /* keep text */
    }
    send(
      res,
      anthRes.status >= 400 && anthRes.status < 600 ? anthRes.status : 502,
      JSON.stringify({
        error: "Anthropic API error",
        detail: detail.slice(0, 4000),
      }),
      { "Content-Type": "application/json; charset=utf-8" },
    );
    return;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    send(res, 502, JSON.stringify({ error: "Invalid JSON from Anthropic" }), {
      "Content-Type": "application/json; charset=utf-8",
    });
    return;
  }

  const blocks = Array.isArray(data.content) ? data.content : [];
  const reply = blocks
    .filter((b) => b && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");

  send(
    res,
    200,
    JSON.stringify({ text: reply, id: data.id, model: data.model }),
    { "Content-Type": "application/json; charset=utf-8" },
  );
}

const server = http.createServer(async (req, res) => {
  const u = req.url || "/";

  if (req.method === "POST" && u.startsWith("/api/claude")) {
    res.setHeader("Cache-Control", "no-store");
    await handleClaudeProxy(req, res);
    return;
  }

  if (API_ONLY) {
    send(res, 404, JSON.stringify({ error: "API-only mode (no static)" }), {
      "Content-Type": "application/json; charset=utf-8",
    });
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "Method Not Allowed");
    return;
  }

  let filePath = resolveStaticUrl(u);

  if (HAS_DIST && filePath && !fs.existsSync(filePath)) {
    filePath = path.join(DIST, "index.html");
  }

  if (!filePath) {
    send(res, 404, "Not found");
    return;
  }

  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      send(res, 404, "Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": HAS_DIST ? "public, max-age=3600" : "no-store",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  const mode = API_ONLY
    ? "API only"
    : HAS_DIST
      ? "dist + API"
      : "static + API";
  console.log(
    `Genome Mutation Explorer (${mode}) at http://localhost:${PORT}` +
      (API_KEY ? " — Agent proxy enabled" : " — set ANTHROPIC_API_KEY for chat"),
  );
});
