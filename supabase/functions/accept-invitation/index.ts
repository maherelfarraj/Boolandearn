import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) return json(401, { error: "unauthenticated" });
    const profileId = userData.user.id;

    const { token } = await req.json();
    if (!token || typeof token !== "string") return json(400, { error: "missing_token" });

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const { data: invite, error: invErr } = await admin
      .from("tenant_invitations")
      .select("*")
      .eq("token", token)
      .maybeSingle();
    if (invErr) return json(500, { error: invErr.message });
    if (!invite) return json(404, { error: "invite_not_found" });
    if (invite.status !== "pending") return json(409, { error: "invite_not_pending", status: invite.status });
    if (new Date(invite.expires_at).getTime() < Date.now()) {
      await admin.from("tenant_invitations").update({ status: "expired" }).eq("id", invite.id);
      return json(410, { error: "invite_expired" });
    }

    // Ensure a profile row exists for this user.
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id")
      .eq("id", profileId)
      .maybeSingle();
    if (!existingProfile) {
      await admin.from("profiles").insert({
        id: profileId,
        full_name: userData.user.email?.split("@")[0] ?? null,
      });
    }

    // Skip if already a member.
    let { data: existingMembership } = await admin
      .from("tenant_memberships")
      .select("id, membership_status")
      .eq("tenant_id", invite.tenant_id)
      .eq("profile_id", profileId)
      .maybeSingle();

    if (existingMembership) {
      if (existingMembership.membership_status !== "active") {
        await admin
          .from("tenant_memberships")
          .update({ membership_status: "active" })
          .eq("id", existingMembership.id);
      }
    } else {
      const { data: created, error: mErr } = await admin
        .from("tenant_memberships")
        .insert({
          tenant_id: invite.tenant_id,
          profile_id: profileId,
          membership_status: "active",
          default_branch_id: invite.default_branch_id ?? null,
          activated_at: new Date().toISOString(),
          joined_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (mErr || !created) return json(500, { error: mErr?.message ?? "membership_failed" });
      existingMembership = { id: created.id, membership_status: "active" };

      if (invite.default_branch_id) {
        await admin.from("membership_branches").insert({
          tenant_id: invite.tenant_id,
          membership_id: created.id,
          branch_id: invite.default_branch_id,
          is_primary: true,
        });
      }
    }

    // Assign roles.
    if (Array.isArray(invite.role_ids) && invite.role_ids.length > 0) {
      const rows = invite.role_ids.map((role_id: string) => ({
        membership_id: existingMembership!.id,
        role_id,
      }));
      await admin.from("membership_roles").upsert(rows, { onConflict: "membership_id,role_id" });
    }

    // Mark invite accepted.
    await admin
      .from("tenant_invitations")
      .update({
        status: "accepted",
        accepted_at: new Date().toISOString(),
        accepted_by_profile_id: profileId,
      })
      .eq("id", invite.id);

    // Fetch tenant slug to redirect.
    const { data: tenant } = await admin
      .from("tenants")
      .select("slug, name")
      .eq("id", invite.tenant_id)
      .single();

    await admin.from("audit_logs").insert({
      tenant_id: invite.tenant_id,
      profile_id: profileId,
      membership_id: existingMembership.id,
      action: "team.invite_accepted",
      entity_type: "invitation",
      entity_id: invite.id,
    });

    return json(200, { tenantSlug: tenant?.slug, tenantName: tenant?.name });
  } catch (err) {
    return json(500, { error: err instanceof Error ? err.message : "unknown_error" });
  }
});
