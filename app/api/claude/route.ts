import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/server/supabase';

export const runtime = 'nodejs';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 4_000;
const MAX_TOTAL_LENGTH = 12_000;

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  return (
    (message.role === 'user' || message.role === 'assistant') &&
    typeof message.content === 'string' &&
    message.content.trim().length > 0 &&
    message.content.length <= MAX_MESSAGE_LENGTH
  );
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  const accessToken = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;

  if (!accessToken) {
    return NextResponse.json({ error: 'Sign in to use the assistant.' }, { status: 401 });
  }

  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  if (authError || !user) {
    return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });
  }

  let body: { messages?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES || !body.messages.every(isChatMessage)) {
    return NextResponse.json({ error: 'Provide up to 20 valid chat messages.' }, { status: 400 });
  }

  const messages = body.messages as ChatMessage[];
  if (messages.reduce((total, message) => total + message.content.length, 0) > MAX_TOTAL_LENGTH) {
    return NextResponse.json({ error: 'The conversation is too long. Start a new chat.' }, { status: 400 });
  }

  const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!gatewayToken) {
    return NextResponse.json({ error: 'The AI assistant is not configured yet.' }, { status: 503 });
  }

  let result: { choices?: Array<{ message?: { content?: string } }> };
  try {
    const response = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gatewayToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'anthropic/claude-sonnet-4.6',
        messages: [
          {
            role: 'system',
            content: 'You are the Book&Earn assistant. Help users understand and use the Book&Earn wellness booking platform. Be concise, practical, and clear. Do not claim to have performed actions or accessed account data unless it is included in the conversation.',
          },
          ...messages,
        ],
        max_tokens: 800,
        stream: false,
      }),
    });

    if (!response.ok) {
      console.error('AI Gateway request failed', response.status);
      return NextResponse.json({ error: 'The assistant is unavailable. Please try again shortly.' }, { status: 502 });
    }

    result = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  } catch (error) {
    console.error('AI Gateway request threw an error', error);
    return NextResponse.json({ error: 'The assistant is unavailable. Please try again shortly.' }, { status: 502 });
  }
  const message = result.choices?.[0]?.message?.content;
  if (!message) {
    return NextResponse.json({ error: 'The assistant returned an empty response. Please try again.' }, { status: 502 });
  }

  return NextResponse.json({ message });
}
