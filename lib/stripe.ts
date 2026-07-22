import { supabase } from './supabase';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export async function createCheckoutSession(params: {
  item_type: 'package' | 'membership' | 'booking' | 'gift_card';
  item_id: string;
  tenant_id?: string;
  amount?: number;
  recipient_email?: string;
  success_url?: string;
  cancel_url?: string;
}): Promise<{ url?: string; error?: string }> {
  const { data: sess } = await supabase.auth.getSession();
  const bearer = sess.session?.access_token;
  if (!bearer) return { error: 'You must be signed in to checkout.' };

  const res = await fetch(`${SUPABASE_URL}/functions/v1/create-checkout-session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(params),
  });
  const body = await res.json();
  if (!res.ok) return { error: body?.error ?? 'Failed to create checkout session' };
  return { url: body.url };
}

export async function getCheckoutSessionStatus(sessionId: string): Promise<{
  status?: string;
  item_type?: string;
  error?: string;
}> {
  const { data: sess } = await supabase.auth.getSession();
  const bearer = sess.session?.access_token;
  if (!bearer) return { error: 'You must be signed in.' };

  const { data, error } = await supabase
    .from('stripe_checkout_sessions')
    .select('status, item_type')
    .eq('stripe_session_id', sessionId)
    .maybeSingle();
  if (error) return { error: error.message };
  return { status: data?.status, item_type: data?.item_type };
}
