"use client";

// components/AssistantChat.tsx
// Streaming chat UI for the Book&Earn Assistant. Talks to
// /api/assistant (SSE) — no API key or system prompt in the browser.

import { useState, useRef, useEffect, type ReactNode } from "react";

const SUGGESTIONS = [
  "How do loyalty points work?",
  "Set up a new membership plan",
  "Why is a time slot showing as unavailable?",
  "Sell a gift card at the front desk",
];

const HISTORY_LIMIT = 20;

const T = {
  ink: "#1F2D2A",
  soft: "#5C6B64",
  bg: "#F2F5F1",
  panel: "#FFFFFF",
  primary: "#2F6B5C",
  primaryDark: "#25564A",
  gold: "#C39A45",
  line: "#DCE5DE",
  mist: "#E9EFEA",
};

type Msg = { role: "user" | "assistant"; content: string };

// ── Minimal, safe markdown → React elements (no innerHTML) ──────────
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0, k = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`"))
      out.push(<code key={k++} style={{ background: T.mist, borderRadius: 4, padding: "1px 5px", fontSize: "0.9em", fontFamily: "ui-monospace, monospace" }}>{tok.slice(1, -1)}</code>);
    else out.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0, k = 0;
  const isBullet = (l: string) => /^\s*[-*]\s+/.test(l);
  const isNumbered = (l: string) => /^\s*\d+[.)]\s+/.test(l);
  const isSpecial = (l: string) =>
    isBullet(l) || isNumbered(l) || /^#{1,4}\s+/.test(l) || l.trim().startsWith("```");
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      const code: string[] = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      blocks.push(<pre key={k++} style={{ background: T.mist, borderRadius: 8, padding: "10px 12px", overflowX: "auto", fontSize: 13, fontFamily: "ui-monospace, monospace", margin: "8px 0", whiteSpace: "pre" }}>{code.join("\n")}</pre>);
    } else if (isBullet(line)) {
      const items: string[] = [];
      while (i < lines.length && isBullet(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
      blocks.push(<ul key={k++} style={{ margin: "6px 0", paddingLeft: 20 }}>{items.map((t, j) => <li key={j} style={{ margin: "3px 0" }}>{inline(t)}</li>)}</ul>);
    } else if (isNumbered(line)) {
      const items: string[] = [];
      while (i < lines.length && isNumbered(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""));
      blocks.push(<ol key={k++} style={{ margin: "6px 0", paddingLeft: 22 }}>{items.map((t, j) => <li key={j} style={{ margin: "3px 0" }}>{inline(t)}</li>)}</ol>);
    } else if (/^#{1,4}\s+/.test(line)) {
      blocks.push(<p key={k++} style={{ fontWeight: 600, margin: "10px 0 4px" }}>{inline(line.replace(/^#{1,4}\s+/, ""))}</p>);
      i++;
    } else if (line.trim() === "") {
      i++;
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() !== "" && !isSpecial(lines[i])) para.push(lines[i++]);
      blocks.push(<p key={k++} style={{ margin: "6px 0" }}>{inline(para.join(" "))}</p>);
    }
  }
  return <div style={{ overflowWrap: "anywhere" }}>{blocks}</div>;
}

// ── Component ───────────────────────────────────────────────────────
export default function AssistantChat() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const nearBottomRef = useRef(true);

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  useEffect(() => {
    const el = scrollRef.current;
    if (el && nearBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 140) + "px";
  }, [input]);

  const callApi = async (history: Msg[]) => {
    setError(null);
    setBusy(true);
    let streamed = false;
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-HISTORY_LIMIT) }),
      });
      if (res.status === 401) throw Object.assign(new Error(), { code: 401 });
      if (res.status === 429) throw Object.assign(new Error(), { code: 429 });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      // Append an empty assistant message and fill it as deltas arrive
      setMessages((m) => [...m, { role: "assistant", content: "" }]);
      streamed = true;

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const frames = buf.split("\n\n");
        buf = frames.pop() ?? "";
        for (const frame of frames) {
          const line = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = line.slice(6);
          if (payload === "[DONE]") continue;
          const j = JSON.parse(payload) as { text?: string; error?: string };
          if (j.error) throw new Error(j.error);
          if (j.text) {
            setMessages((m) => {
              const next = [...m];
              const lastMsg = next[next.length - 1];
              next[next.length - 1] = { ...lastMsg, content: lastMsg.content + j.text };
              return next;
            });
          }
        }
      }
    } catch (e: unknown) {
      console.error("Assistant error:", e);
      if (streamed) setMessages((m) => (m[m.length - 1]?.content === "" ? m.slice(0, -1) : m));
      const code = (e as { code?: number }).code;
      setError(
        code === 401 ? "Please sign in to use the assistant."
        : code === 429 ? "You're sending messages a little fast — wait a minute and retry."
        : "The assistant couldn't respond. Your message is still here — you can retry."
      );
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const send = (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput("");
    const history: Msg[] = [...messages, { role: "user", content }];
    setMessages(history);
    nearBottomRef.current = true;
    callApi(history);
  };

  const retry = () => {
    if (busy || messages.length === 0 || messages[messages.length - 1].role !== "user") return;
    callApi(messages);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const streaming = busy && messages[messages.length - 1]?.role === "assistant";

  return (
    <div style={{ minHeight: "100dvh", background: T.bg, color: T.ink, fontFamily: "var(--font-body, 'Albert Sans', system-ui, sans-serif)", display: "flex", flexDirection: "column" }}>
      <style>{`
        .be-fade { animation: beFade .28s ease both; }
        @keyframes beFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .be-fade { animation: none; } }
        .be-chip { transition: border-color .15s, background .15s; }
        .be-chip:hover { border-color: ${T.primary}; background: ${T.mist}; }
        .be-chip:focus-visible, .be-send:focus-visible, .be-retry:focus-visible, .be-input:focus-visible { outline: 2px solid ${T.primary}; outline-offset: 2px; }
        .be-send:hover:not(:disabled) { background: ${T.primaryDark}; }
        .be-dot { width: 6px; height: 6px; border-radius: 50%; background: ${T.soft}; animation: bePulse 1s infinite ease-in-out; }
        .be-dot:nth-child(2) { animation-delay: .15s; } .be-dot:nth-child(3) { animation-delay: .3s; }
        @keyframes bePulse { 0%, 100% { opacity: .3; } 50% { opacity: 1; } }
        .be-visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      `}</style>

      {/* Header */}
      <header style={{ borderBottom: `1px solid ${T.line}`, background: T.panel }}>
        <div style={{ maxWidth: 860, margin: "0 auto", padding: "14px 20px", display: "flex", alignItems: "center", gap: 12 }}>
          <div aria-hidden style={{ width: 34, height: 34, borderRadius: "50%", background: T.primary, color: "#fff", display: "grid", placeItems: "center", fontFamily: "var(--font-display, 'Fraunces', serif)", fontWeight: 560, fontSize: 15 }}>
            B&
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, letterSpacing: ".01em" }}>Book&Earn Assistant</div>
            <div style={{ fontSize: 12.5, color: T.soft }}>Bookings · Memberships · Loyalty</div>
          </div>
        </div>
      </header>

      {/* Screen-reader announcement of the latest completed reply */}
      <div aria-live="polite" className="be-visually-hidden">
        {!busy && lastAssistant ? `Assistant: ${lastAssistant.content}` : ""}
      </div>

      {/* Conversation */}
      <main ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflowY: "auto" }}>
        <div style={{ maxWidth: 860, margin: "0 auto", padding: "28px 20px 16px" }}>
          {messages.length === 0 && (
            <div className="be-fade" style={{ padding: "36px 4px 8px" }}>
              <h1 style={{ fontFamily: "var(--font-display, 'Fraunces', serif)", fontWeight: 460, fontStyle: "italic", fontSize: "clamp(26px, 4.5vw, 36px)", margin: 0, lineHeight: 1.2 }}>
                How can we help your business today?
              </h1>
              <p style={{ color: T.soft, fontSize: 15, margin: "12px 0 24px", maxWidth: 520 }}>
                Ask about setting up services, memberships, gift cards, the POS, or how your clients earn and redeem loyalty rewards.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="be-chip" onClick={() => send(s)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, border: `1.5px dashed ${T.line}`, background: T.panel, borderRadius: 999, padding: "9px 15px", fontSize: 13.5, color: T.ink, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                    <span aria-hidden style={{ width: 9, height: 9, borderRadius: "50%", background: T.gold, flexShrink: 0 }} />
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className="be-fade" style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", margin: "10px 0" }}>
              <div style={{
                maxWidth: "78%", padding: "4px 15px", fontSize: 14.5, lineHeight: 1.55,
                borderRadius: m.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                background: m.role === "user" ? T.primary : T.panel,
                color: m.role === "user" ? "#fff" : T.ink,
                border: m.role === "user" ? "none" : `1px solid ${T.line}`,
              }}>
                {m.role === "user"
                  ? <p style={{ margin: "7px 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.content}</p>
                  : <Markdown text={m.content} />}
              </div>
            </div>
          ))}

          {busy && !streaming && (
            <div className="be-fade" style={{ display: "flex", margin: "10px 0" }}>
              <div style={{ display: "flex", gap: 5, alignItems: "center", background: T.panel, border: `1px solid ${T.line}`, borderRadius: "16px 16px 16px 4px", padding: "14px 16px" }} aria-label="Assistant is typing">
                <span className="be-dot" /><span className="be-dot" /><span className="be-dot" />
              </div>
            </div>
          )}

          {error && (
            <div role="alert" style={{ margin: "10px 0", display: "flex", alignItems: "center", gap: 12, fontSize: 13.5, color: "#8A3B2E", background: "#FBEFEC", border: "1px solid #EDD3CC", borderRadius: 10, padding: "10px 14px" }}>
              <span style={{ flex: 1 }}>{error}</span>
              <button className="be-retry" onClick={retry}
                style={{ border: "1px solid #D9B3A8", background: "#fff", color: "#8A3B2E", borderRadius: 8, padding: "6px 14px", fontSize: 13, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>
                Retry
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Composer */}
      <div style={{ borderTop: `1px solid ${T.line}`, background: T.panel }}>
        <div style={{ maxWidth: 860, margin: "0 auto", padding: "14px 20px", display: "flex", gap: 10, alignItems: "flex-end" }}>
          <textarea
            ref={inputRef}
            className="be-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder="Ask about bookings, memberships, loyalty…"
            aria-label="Message the assistant"
            style={{ flex: 1, resize: "none", border: `1px solid ${T.line}`, borderRadius: 12, padding: "11px 14px", fontSize: 16, fontFamily: "inherit", color: T.ink, background: T.bg, lineHeight: 1.4, overflowY: "auto" }}
          />
          <button className="be-send" onClick={() => send()} disabled={busy || !input.trim()}
            style={{ background: T.primary, color: "#fff", border: "none", borderRadius: 12, padding: "12px 20px", fontSize: 14.5, fontWeight: 500, cursor: busy || !input.trim() ? "default" : "pointer", opacity: busy || !input.trim() ? 0.5 : 1, fontFamily: "inherit", transition: "background .15s" }}>
            Send
          </button>
        </div>
        <p style={{ maxWidth: 860, margin: "0 auto", padding: "0 20px 12px", fontSize: 11.5, color: T.soft }}>
          Answers are general product guidance — check your dashboard for account-specific details.
        </p>
      </div>
    </div>
  );
}
