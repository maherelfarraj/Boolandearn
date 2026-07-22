# Book&Earn Assistant — Next.js setup

Streaming Claude assistant for `/assistant`. App Router + TypeScript.

## Files

```
app/api/assistant/route.ts    ← SSE endpoint: prompt, key, auth, rate limit (server-side)
app/assistant/page.tsx        ← page + next/font (Fraunces, Albert Sans)
components/AssistantChat.tsx  ← "use client" chat UI, consumes the SSE stream
```

## Install

```bash
npm i @anthropic-ai/sdk
```

Add to `.env.local` (and to Vercel → Project → Settings → Environment Variables):

```
ANTHROPIC_API_KEY=sk-ant-...
```

Never prefix it with `NEXT_PUBLIC_` — that would ship it to the browser.

## Wire your auth

`getSessionKey()` in `route.ts` currently reads a `be_session` cookie and
falls back to rate-limiting anonymous users by IP. Two decisions to make:

1. **Require sign-in?** Replace the IP fallback with `return null` and the
   route returns 401 (the UI shows "Please sign in").
2. **Real session lookup.** Swap the cookie read for your auth provider —
   a Supabase example is commented in the file. Whatever you return is
   also the rate-limit key, so return a stable user id.

Page-level gating (redirect to `/signin`) is optional UX — the API route
is the security boundary. This also fixes the current deployment's
"Checking your session…" dead-end: the page renders immediately and only
the API enforces auth.

## Rate limiting caveat

The in-memory sliding window (20 req / 5 min) works per server instance.
Vercel serverless instances don't share memory, so under real traffic
each cold instance gets its own bucket. For production, swap in
`@upstash/ratelimit` + Upstash Redis using the same session key — it's a
~10-line change in `allow()`.

## Tuning

All knobs at the top of `route.ts`: model, max tokens, history limit
(20 messages), per-message char cap (4000), rate limit window. The
system prompt lives there too — extend it as the platform grows, or
later replace static guidance with tool calls into your real
availability/membership endpoints.
