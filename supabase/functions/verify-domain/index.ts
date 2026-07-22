import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

interface DnsAnswer { name: string; type: number; TTL: number; data: string }

async function lookupTxt(host: string): Promise<string[]> {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=TXT`;
  const res = await fetch(url, { headers: { accept: "application/dns-json" } });
  if (!res.ok) return [];
  const body = await res.json();
  const answers: DnsAnswer[] = body?.Answer ?? [];
  return answers
    .filter((a) => a.type === 16)
    .map((a) => a.data.replace(/^"|"$/g, "").replace(/""/g, ""));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) {
      return new Response(JSON.stringify({ error: "Missing bearer token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userErr } = await authClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const profileId = userData.user.id;

    const body = await req.json();
    const domainId: string | undefined = body?.domain_id;
    if (!domainId) {
      return new Response(JSON.stringify({ error: "domain_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: domain, error: dErr } = await admin
      .from("tenant_domains")
      .select("id, tenant_id, domain, verification_status, verification_token")
      .eq("id", domainId)
      .maybeSingle();
    if (dErr || !domain) {
      return new Response(JSON.stringify({ error: "Domain not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: isAdmin } = await admin
      .from("profiles")
      .select("is_admin")
      .eq("id", profileId)
      .maybeSingle();
    let allowed = !!isAdmin?.is_admin;
    if (!allowed) {
      const { data: member } = await admin
        .from("tenant_memberships")
        .select("id, membership_status")
        .eq("tenant_id", domain.tenant_id)
        .eq("profile_id", profileId)
        .maybeSingle();
      allowed = !!(member && member.membership_status === "active");
    }
    if (!allowed) {
      return new Response(JSON.stringify({ error: "Not authorized" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const expected = domain.verification_token;
    const hosts = [`_bookandearn.${domain.domain}`, domain.domain];
    let found = false;
    let matchedHost: string | null = null;
    let observed: string[] = [];
    for (const host of hosts) {
      const records = await lookupTxt(host);
      observed = observed.concat(records.map((r) => `${host}:${r}`));
      if (records.some((r) => r.includes(expected))) {
        found = true;
        matchedHost = host;
        break;
      }
    }

    const nowIso = new Date().toISOString();
    const nextStatus = found ? "verified" : "failed";
    const patch: Record<string, unknown> = {
      verification_status: nextStatus,
      verified_at: found ? nowIso : null,
    };
    if (found) patch.ssl_status = "provisioning";

    const { error: upErr } = await admin
      .from("tenant_domains")
      .update(patch)
      .eq("id", domain.id);
    if (upErr) throw upErr;

    await admin.from("audit_logs").insert({
      tenant_id: domain.tenant_id,
      actor_profile_id: profileId,
      action: found ? "domain.verified" : "domain.verification_failed",
      entity_type: "tenant_domain",
      entity_id: domain.id,
      after: { domain: domain.domain, matched_host: matchedHost, observed: observed.slice(0, 8) },
    });

    return new Response(
      JSON.stringify({
        verified: found,
        status: nextStatus,
        expected_token: expected,
        checked_hosts: hosts,
        matched_host: matchedHost,
        observed_records: observed.slice(0, 8),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
