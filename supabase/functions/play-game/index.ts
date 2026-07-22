import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface RpcResult {
  success: boolean;
  prize_id: string | null;
  prize_name: string | null;
  prize_points: number | null;
  prize_is_win: boolean | null;
  points_awarded: number | null;
  plays_remaining: number | null;
  error_message: string | null;
}

// Maps RPC error_message values to HTTP status codes.
const ERROR_STATUS: Record<string, number> = {
  game_not_found: 404,
  game_inactive: 400,
  game_not_in_date_range: 400,
  no_prizes_configured: 400,
  max_plays_reached: 429,
  profile_mismatch: 403,
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    // Auth check (kept from original)
    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return json(401, { error: "unauthenticated" });

    const body = await req.json().catch(() => ({}));
    const { gameCampaignId, profileId } = body as { gameCampaignId?: string; profileId?: string };
    if (!gameCampaignId || !profileId) return json(400, { error: "missing_params" });
    // profile_id mismatch check (kept from original)
    if (profileId !== userData.user.id) return json(403, { error: "profile_mismatch" });

    // Single atomic RPC: validates campaign, enforces max_plays, picks the prize,
    // records the play, awards points + ledger entry — all in one transaction.
    const { data: rpcData, error: rpcErr } = await admin
      .rpc("play_loyalty_game", { p_game_campaign_id: gameCampaignId, p_profile_id: profileId })
      .maybeSingle() as { data: RpcResult | null; error: any };
    if (rpcErr) throw rpcErr;
    if (!rpcData) return json(500, { error: "rpc_no_result" });

    if (!rpcData.success) {
      const errMsg = rpcData.error_message ?? "unknown_error";
      const status = ERROR_STATUS[errMsg] ?? 400;
      const errorBody: Record<string, unknown> = { error: errMsg };
      if (errMsg === "max_plays_reached") {
        errorBody.playsRemaining = rpcData.plays_remaining ?? 0;
      }
      return json(status, errorBody);
    }

    // The RPC doesn't return image_url (it wasn't part of its result table), so
    // fetch it separately to preserve the portal's response shape. This is a
    // read-only follow-up AFTER the atomic play has already committed, so it
    // never affects the transactional integrity of the game play. If the fetch
    // fails, fall back to null — the play already succeeded and must be reported.
    let imageUrl: string | null = null;
    if (rpcData.prize_id) {
      const { data: prize, error: imgErr } = await admin
        .from("loyalty_game_prizes")
        .select("image_url")
        .eq("id", rpcData.prize_id)
        .maybeSingle();
      if (!imgErr && prize) {
        imageUrl = prize.image_url ?? null;
      }
    }

    return json(200, {
      prize: {
        id: rpcData.prize_id,
        name: rpcData.prize_name,
        points: rpcData.prize_points,
        isWin: rpcData.prize_is_win,
        imageUrl,
      },
      pointsAwarded: rpcData.points_awarded,
      playsRemaining: rpcData.plays_remaining,
    });
  } catch (err) {
    return json(500, { error: (err as Error).message });
  }
});

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
