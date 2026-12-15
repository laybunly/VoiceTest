// Vercel serverless function: POST /api/chat
// Body: { messages: [{ role: "user" | "assistant", content: string }, ...] }
// Streams the answer back as plain text. Needs ANTHROPIC_API_KEY in the project's
// environment variables (Vercel → Settings → Environment Variables).
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./_knowledge.js";

const MODEL = "claude-haiku-5-5";
const MAX_MESSAGES = 12;          // conversation turns sent to the model
const MAX_CHARS = 600;            // per visitor message
const RATE_LIMIT = { max: 20, windowMs: 10 * 60 * 1000 }; // per IP, best-effort

const client = new Anthropic();   // reads ANTHROPIC_API_KEY
const hits = new Map();           // in-memory: resets when the function cold-starts

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT.max;
}

function cleanMessages(raw) {
  if (!Array.isArray(raw)) return null;
  const msgs = raw
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, m.role === "user" ? MAX_CHARS : 2000) }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();   // must start with the visitor
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return null;
  return msgs;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) return res.status(429).json({ error: "Too many questions, please try again in a few minutes." });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const messages = cleanMessages(body.messages);
  if (!messages) return res.status(400).json({ error: "Invalid conversation." });

  res.writeHead(200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });

  try {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 1024,
      output_config: { effort: "low" },        // quick, conversational answers
      cache_control: { type: "ephemeral" },    // the CV prompt is cached across visitors
      system: SYSTEM_PROMPT,
      messages,
    });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") res.write(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") res.write("\n\nI can't help with that one, but I'm happy to answer questions about Bunly's work.");
    else if (final.stop_reason === "max_tokens") res.write("…");
  } catch (err) {
    console.error("chat error", err?.status, err?.message);
    if (err instanceof Anthropic.RateLimitError) res.write("I'm getting a lot of questions right now. Please try again in a moment.");
    else res.write(`Sorry, I couldn't answer just now. You can reach Bunly directly at bunly.lay@outlook.de.`);
  }
  res.end();
}
