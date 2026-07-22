import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import Stripe from "npm:stripe@16.12.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface CheckoutBody {
  item_type: 'package' | 'membership' | 'booking' | 'gift_card';
  item_id: string;
  tenant_id?: string;
  amount?: number;
  recipient_email?: string;
  success_url?: string;
  cancel_url?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY")!;
    const APP_BASE_URL = (Deno.env.get("APP_BASE_URL") ?? "https://bookandearn.com").replace(/\/$/, "");

    if (!STRIPE_SECRET_KEY) return json({ error: "Stripe is not configured" }, 500);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing auth token" }, 401);

    const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Unauthorized" }, 401);

    const body: CheckoutBody = await req.json();
    if (!body.item_type || !body.item_id) return json({ error: "item_type and item_id are required" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const stripe = new Stripe(STRIPE_SECRET_KEY);

    let productName: string;
    let amountCents: number;
    let currency = "usd";
    let metadata: Record<string, string> = {
      user_id: user.id,
      item_type: body.item_type,
      item_id: body.item_id,
    };

    if (body.tenant_id) metadata.tenant_id = body.tenant_id;

    if (body.item_type === 'package') {
      const { data: pkg, error } = await admin
        .from('service_packages')
        .select('name, price, service_id, tenant_id, service:services(name)')
        .eq('id', body.item_id)
        .maybeSingle();
      if (error || !pkg) return json({ error: "Package not found" }, 404);
      productName = `Package: ${pkg.name}`;
      amountCents = Math.round(Number(pkg.price) * 100);
      if (pkg.tenant_id) metadata.tenant_id = pkg.tenant_id;
    } else if (body.item_type === 'membership') {
      const { data: plan, error } = await admin
        .from('membership_plans')
        .select('name, price_monthly')
        .eq('id', body.item_id)
        .maybeSingle();
      if (error || !plan) return json({ error: "Membership plan not found" }, 404);
      productName = `Membership: ${plan.name}`;
      amountCents = Math.round(Number(plan.price_monthly) * 100);
    } else if (body.item_type === 'booking') {
      const { data: booking, error } = await admin
        .from('bookings')
        .select('total_price, tenant_id, service:services(name)')
        .eq('id', body.item_id)
        .eq('user_id', user.id)
        .maybeSingle();
      if (error || !booking) return json({ error: "Booking not found" }, 404);
      productName = `Booking: ${booking.service?.name ?? 'Service'}`;
      amountCents = Math.round(Number(booking.total_price) * 100);
      if (booking.tenant_id) metadata.tenant_id = booking.tenant_id;
    } else if (body.item_type === 'gift_card') {
      if (!body.amount || body.amount < 1) return json({ error: "Gift card amount is required (minimum $1)" }, 400);
      if (!body.tenant_id) return json({ error: "tenant_id is required for gift cards" }, 400);
      productName = 'Gift Card';
      amountCents = Math.round(body.amount * 100);
      metadata.tenant_id = body.tenant_id;
      if (body.recipient_email) metadata.recipient_email = body.recipient_email;
    } else {
      return json({ error: "Invalid item_type" }, 400);
    }

    if (amountCents <= 0) return json({ error: "Amount must be greater than zero" }, 400);

    const successUrl = body.success_url ?? `${APP_BASE_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = body.cancel_url ?? `${APP_BASE_URL}/checkout/cancel`;

    const session = await stripe.checkout.sessions.create({
      mode: body.item_type === 'membership' ? 'subscription' : 'payment',
      line_items: [{
        price_data: {
          currency,
          product_data: { name: productName },
          unit_amount: amountCents,
          ...(body.item_type === 'membership' ? { recurring: { interval: 'month' as const } } : {}),
        },
        quantity: 1,
      }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata,
      customer_email: user.email,
    });

    await admin.from('stripe_checkout_sessions').insert({
      stripe_session_id: session.id,
      user_id: user.id,
      tenant_id: metadata.tenant_id ?? null,
      item_type: body.item_type,
      item_id: body.item_id,
      amount_cents: amountCents,
      currency,
      status: 'pending',
      metadata,
    });

    return json({ url: session.url, session_id: session.id });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
