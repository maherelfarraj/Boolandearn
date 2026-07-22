import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ConfirmBookingPayload {
  hold_id: string;
  time_slot: string;
  total_price: number;
  notes?: string | null;
  points_earned?: number;
  points_redeemed?: number;
  promo_code_id?: string | null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "auth_required" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const body = (await req.json()) as ConfirmBookingPayload;
    if (!body.hold_id || !body.time_slot || typeof body.total_price !== "number") {
      return json({ error: "invalid_payload" }, 400);
    }

    const { data, error } = await supabase.rpc("confirm_booking_from_hold", {
      p_hold_id: body.hold_id,
      p_time_slot: body.time_slot,
      p_total_price: body.total_price,
      p_notes: body.notes ?? null,
      p_points_earned: body.points_earned ?? 0,
      p_points_redeemed: body.points_redeemed ?? 0,
      p_promo_code_id: body.promo_code_id ?? null,
    });

    if (error) {
      const status = error.message.includes("expired") || error.message.includes("conflict") ? 409 : 400;
      return json({ error: error.message }, status);
    }

    const booking = Array.isArray(data) ? data[0] : data;
    return json({ booking });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
