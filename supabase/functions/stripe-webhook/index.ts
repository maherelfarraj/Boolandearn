import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import Stripe from "npm:stripe@16.12.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY");
  const STRIPE_WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET || !SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: "Server misconfigured: missing environment variables" }, 500);
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY);
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  const sig = req.headers.get("stripe-signature");
  if (!sig) return json({ error: "Missing stripe-signature header" }, 400);

  const rawBody = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return json({ error: `Webhook signature verification failed: ${(err as Error).message}` }, 400);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const metadata = session.metadata ?? {};

        // Only fulfill if the payment actually succeeded
        if (session.payment_status !== "paid") {
          await admin.from("stripe_checkout_sessions")
            .update({ status: "processing" })
            .eq("stripe_session_id", session.id);
          break;
        }

        // Idempotency: check if already fulfilled
        const { data: existing } = await admin.from("stripe_checkout_sessions")
          .select("status")
          .eq("stripe_session_id", session.id)
          .maybeSingle();
        if (existing?.status === "paid") break;

        await admin.from("stripe_checkout_sessions")
          .update({
            status: "paid",
            stripe_payment_intent_id: session.payment_intent as string,
            paid_at: new Date().toISOString(),
          })
          .eq("stripe_session_id", session.id);

        if (metadata.item_type === "package" && metadata.item_id && metadata.user_id) {
          const { data: pkg } = await admin.from("service_packages")
            .select("session_count")
            .eq("id", metadata.item_id)
            .maybeSingle();
          if (pkg) {
            await admin.from("customer_packages").insert({
              user_id: metadata.user_id,
              package_id: metadata.item_id,
              sessions_remaining: pkg.session_count,
              ...(metadata.tenant_id ? { tenant_id: metadata.tenant_id } : {}),
            });
          }
        } else if (metadata.item_type === "membership" && metadata.item_id && metadata.user_id) {
          await admin.from("customer_memberships")
            .update({ is_active: false })
            .eq("user_id", metadata.user_id)
            .eq("is_active", true);
          await admin.from("customer_memberships").insert({
            user_id: metadata.user_id,
            membership_id: metadata.item_id,
            is_active: true,
            next_billing_at: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
            sessions_remaining: 0,
            ...(metadata.tenant_id ? { tenant_id: metadata.tenant_id } : {}),
          });
        } else if (metadata.item_type === "booking" && metadata.item_id) {
          await admin.from("bookings")
            .update({ status: "confirmed" })
            .eq("id", metadata.item_id);
        } else if (metadata.item_type === "gift_card" && metadata.tenant_id) {
          const amountDollars = session.amount_total ? session.amount_total / 100 : 0;
          if (amountDollars > 0) {
            const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
            const code = 'GC-' + Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
            await admin.from("gift_cards").insert({
              tenant_id: metadata.tenant_id,
              code,
              initial_amount: amountDollars,
              balance: amountDollars,
              is_active: true,
              recipient_profile_id: metadata.user_id ?? null,
            });
          }
        }
        break;
      }
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        const metadata = session.metadata ?? {};
        await admin.from("stripe_checkout_sessions")
          .update({ status: "paid", paid_at: new Date().toISOString() })
          .eq("stripe_session_id", session.id);
        if (metadata.item_type === "booking" && metadata.item_id) {
          await admin.from("bookings").update({ status: "confirmed" }).eq("id", metadata.item_id);
        }
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        await admin.from("stripe_checkout_sessions")
          .update({ status: "failed" })
          .eq("stripe_session_id", session.id);
        break;
      }
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        await admin.from("stripe_checkout_sessions")
          .update({ status: "expired" })
          .eq("stripe_session_id", session.id);
        break;
      }
      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        await admin.from("stripe_checkout_sessions")
          .update({ status: "failed" })
          .eq("stripe_payment_intent_id", pi.id);
        break;
      }
      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const sessionId = charge.metadata?.stripe_session_id;
        if (sessionId) {
          await admin.from("stripe_checkout_sessions")
            .update({ status: "refunded" })
            .eq("stripe_session_id", sessionId);
        }
        break;
      }
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const parentId = invoice.parent?.subscription_details?.metadata?.item_id;
        if (parentId) {
          const { data: sess } = await admin.from("stripe_checkout_sessions")
            .select("user_id, tenant_id")
            .eq("item_type", "membership")
            .eq("item_id", parentId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (sess) {
            await admin.from("customer_memberships")
              .update({ next_billing_at: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) })
              .eq("user_id", sess.user_id)
              .eq("membership_id", parentId)
              .eq("is_active", true);
          }
        }
        break;
      }
      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const itemId = subscription.metadata?.item_id;
        const userId = subscription.metadata?.user_id;
        if (itemId && userId) {
          await admin.from("customer_memberships")
            .update({ is_active: false })
            .eq("user_id", userId)
            .eq("membership_id", itemId);
        }
        break;
      }
      default:
        break;
    }
    return json({ received: true, type: event.type });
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
