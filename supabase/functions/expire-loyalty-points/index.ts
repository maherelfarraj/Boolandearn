import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const DEFAULT_BATCH_SIZE = 100;
const MAX_BATCH_SIZE = 10000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed. Use POST." }, 405);
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!SUPABASE_URL || !SERVICE_KEY) {
      return json({ error: "Server is missing Supabase configuration." }, 500);
    }

    // Connect with the service role key — this cron job bypasses RLS to run
    // the expiry routine across all tenants/programs.
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // Parse optional { batchSize } body; default to 100. The scheduler may
    // call this with an empty body, so guard against that.
    let batchSize = DEFAULT_BATCH_SIZE;
    try {
      const raw = await req.text();
      if (raw.trim()) {
        const body = JSON.parse(raw);
        if (typeof body.batchSize === "number" && Number.isFinite(body.batchSize)) {
          batchSize = Math.floor(body.batchSize);
        }
      }
    } catch {
      // Malformed JSON body — fall back to the default batch size rather than
      // failing the whole run, since this is a cron-triggered job.
    }

    if (batchSize <= 0) {
      return json({ error: "batchSize must be a positive integer." }, 400);
    }
    if (batchSize > MAX_BATCH_SIZE) {
      batchSize = MAX_BATCH_SIZE;
    }

    // Invoke the SQL function that expires points which have passed their
    // expiry date, derived from each program's expiry_rule. The function
    // returns the number of point ledgers expired in this batch.
    const { data, error } = await admin.rpc("expire_loyalty_points", {
      batchSize,
    });

    if (error) {
      return json({ error: error.message }, 500);
    }

    const expired = typeof data === "number" ? data : 0;

    return json({ expired, message: "Points expiry job completed" });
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
