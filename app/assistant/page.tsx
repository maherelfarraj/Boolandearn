'use client';

import { FormEvent, useState } from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';
import Navbar from '@/components/navbar';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/auth-context';

type Message = {
  role: 'user' | 'assistant';
  content: string;
};

const starterPrompt = 'How can I help manage bookings, memberships, or loyalty today?';

export default function AssistantPage() {
  const { session, loading } = useAuth();
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: starterPrompt },
  ]);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || isSending || !session?.access_token) return;

    const nextMessages = [...messages, { role: 'user' as const, content }];
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setIsSending(true);

    try {
      const response = await fetch('/api/claude', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ messages: nextMessages.slice(-20) }),
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok || !result.message) throw new Error(result.error ?? 'The assistant did not return a response.');
      setMessages((current) => [...current, { role: 'assistant', content: result.message! }]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to reach the assistant.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="min-h-screen bg-[hsl(36_40%_97%)]">
      <Navbar />
      <main className="mx-auto flex min-h-screen max-w-4xl flex-col px-4 pb-8 pt-28 sm:px-6">
        <div className="mb-6">
          <div className="mb-2 flex items-center gap-2 text-accent">
            <Sparkles className="h-5 w-5" />
            <span className="text-sm font-semibold uppercase tracking-wider">Claude assistant</span>
          </div>
          <h1 className="text-3xl font-semibold text-foreground">Book&Earn Assistant</h1>
          <p className="mt-2 text-muted-foreground">Get help with the Book&Earn platform, bookings, memberships, and loyalty.</p>
        </div>

        <section className="flex flex-1 flex-col rounded-xl border border-border bg-background shadow-sm">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
            {loading ? (
              <div className="text-sm text-muted-foreground">Checking your session…</div>
            ) : !session ? (
              <div className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">Sign in to chat with the Book&Earn Assistant.</div>
            ) : (
              messages.map((message, index) => (
                <div key={`${message.role}-${index}`} className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div className={message.role === 'user' ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-primary-foreground' : 'max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-4 py-3 text-foreground'}>
                    <p className="whitespace-pre-wrap text-sm leading-6">{message.content}</p>
                  </div>
                </div>
              ))
            )}
            {isSending && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Claude is thinking…</div>}
          </div>

          {session && (
            <form onSubmit={sendMessage} className="border-t border-border p-3 sm:p-4">
              <div className="flex gap-2">
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask about Book&Earn…"
                  rows={2}
                  maxLength={4000}
                  disabled={isSending}
                  className="min-h-[48px] flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                />
                <Button type="submit" size="icon" disabled={!input.trim() || isSending} aria-label="Send message">
                  <Send className="h-4 w-4" />
                </Button>
              </div>
              {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
