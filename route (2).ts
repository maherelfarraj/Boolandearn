// app/api/assistant/route.ts
// Server-side assistant endpoint: streams Claude replies over SSE.
// The system prompt, API key, auth gate, and rate limit all live here —
// nothing sensitive ships to the browser.

import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from env

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 1000;
const HISTORY_LIMIT = 20; // messages accepted per request
const MAX_MESSAGE_CHARS = 4000; // per message
const RATE_LIMIT = 20; // requests…
const RATE_WINDOW_MS = 5 * 60_000; // …per 5 minutes per session/IP

const SYSTEM_PROMPT = `You are the Book&Earn Assistant, the in-product help agent for Book&Earn — an all-in-one platform for wellness businesses (spas, clinics, salons, studios).

The platform includes:
- Online booking with real-time availability and double-booking protection
- Memberships and recurring billing
- Gift cards
- Point of sale (POS)
- A loyalty rewards program ("earn" points on visits and spend, redeem for services)
- A public business directory

Only answer questions about Book&Earn and running a wellness business on it. If asked about unrelated topics, politely steer back to the platform. Be concise, warm, and practical. If a question needs account-specific data you can't see, say so and point the user to the relevant screen (e.g. Dashboard → Bookings). Never invent account details.`;

// ── Auth gate ───────────────────────────────────────────────────────
// TODO: wire to your real session. Return a stable per-user key (used
// for rate limiting too) or null if unauthenticated.
//
// Supabase example:
//   import { createServerClient } from "@supabase/ssr";
//   const supabase = createServerClient(url, anonKey, { cookies: ... });
//   const { data: { user } } = await supabase.auth.getUser();
//   return user?.id ?? null;
async function getSessionKey(req: NextRequest): Promise<string | null> {
  const sid = req.cookies.get("be_session")?.value;
  if (sid) return sid;
  // Fallback: allow anonymous but rate-limit by IP. Change to
  // `return null;` to require sign-in.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return ip ? `ip:${ip}` : "ip:unknown";
}

// ── Rate limit (in-memory sliding window) ───────────────────────────
// Fine for a single instance / low traffic. On Vercel, serverless
// instances don't share memory — for production traffic move this to
// Upstash Redis (@upstash/ratelimit) keyed by the same session key.
const buckets = new Map<string, number[]>();
function allow(key: string): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_LIMIT) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  return true;
}

// ── Request validation ──────────────────────────────────────────────
type ChatMessage = { role: "user" | "assistant"; content: string };

function parseMessages(body: unknown): ChatMessage[] | null {
  if (typeof body !== "object" || body === null) return null;
  const raw = (body as { messages?: unknown }).messages;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > HISTORY_LIMIT) return null;
  const messages: ChatMessage[] = [];
  for (const m of raw) {
    if (
      typeof m !== "object" || m === null ||
      (m.role !== "user" && m.role !== "assistant") ||
      typeof m.content !== "string" ||
      m.content.length === 0 ||
      m.content.length > MAX_MESSAGE_CHARS
    ) return null;
    messages.push({ role: m.role, content: m.content });
  }
  if (messages[messages.length - 1].role !== "user") return null;
  return messages;
}

// ── Handler ─────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const sessionKey = await getSessionKey(req);
  if (!sessionKey) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!allow(sessionKey)) {
    return Response.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const messages = parseMessages(body);
  if (!messages) {
    return Response.json({ error: "invalid_messages" }, { status: 400 });
  }

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    messages,
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      const send = (payload: string) =>
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
      try {
        for await (const event of stream) {
          if (
            event.type === "content_block_delta" &&
            event.delta.type === "text_delta"
          ) {
            send(JSON.stringify({ text: event.delta.text }));
          }
          // Ignore unrecognized event types — new ones may be added.
        }
        send("[DONE]");
      } catch (e) {
        console.error("Assistant stream error:", e);
        send(JSON.stringify({ error: "stream_error" }));
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort(); // stop generation if the client disconnects
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
