import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Seed-Token",
};

interface StepResult {
  step: string;
  status: "created" | "already_existed" | "updated" | "skipped" | "error";
  detail?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  const results: StepResult[] = [];
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

    const SUPER_EMAIL = Deno.env.get("BOOKANDEARN_SUPERADMIN_EMAIL") ?? "maher@farah.jo";
    const SUPER_PASSWORD = Deno.env.get("BOOKANDEARN_SUPERADMIN_PASSWORD") ?? "M@her@135";
    const TADMIN_EMAIL = Deno.env.get("BOOKANDEARN_TENANT_ADMIN_EMAIL") ?? "maher@next.jo";
    const TADMIN_PASSWORD = Deno.env.get("BOOKANDEARN_TENANT_ADMIN_PASSWORD") ?? "M@her@135";

    async function findOrCreateUser(email: string, password: string, fullName: string): Promise<{ id: string; created: boolean }> {
      let page = 1;
      while (true) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw error;
        const found = data.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
        if (found) return { id: found.id, created: false };
        if (data.users.length < 200) break;
        page += 1;
      }
      const { data: created, error: cErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      if (cErr || !created.user) throw new Error(`auth.createUser(${email}) failed: ${cErr?.message}`);
      return { id: created.user.id, created: true };
    }

    async function upsertProfile(id: string, fullName: string, mustChange: boolean) {
      await admin.from("profiles").upsert({ id, full_name: fullName, must_change_password: mustChange }, { onConflict: "id" });
    }

    const superUser = await findOrCreateUser(SUPER_EMAIL, SUPER_PASSWORD, "Book&Earn Super Admin");
    await upsertProfile(superUser.id, "Book&Earn Super Admin", true);
    results.push({ step: `auth.super_admin(${SUPER_EMAIL})`, status: superUser.created ? "created" : "already_existed" });

    const { data: existingPa } = await admin.from("platform_admins").select("id").eq("profile_id", superUser.id).maybeSingle();
    if (!existingPa) {
      const { error } = await admin.from("platform_admins").insert({ profile_id: superUser.id, role: "super_admin" });
      if (error) results.push({ step: "platform_admins.super_admin", status: "error", detail: error.message });
      else results.push({ step: "platform_admins.super_admin", status: "created" });
    } else {
      results.push({ step: "platform_admins.super_admin", status: "already_existed" });
    }

    const tadmin = await findOrCreateUser(TADMIN_EMAIL, TADMIN_PASSWORD, "Book&Earn Tenant Admin");
    await upsertProfile(tadmin.id, "Book&Earn Tenant Admin", true);
    results.push({ step: `auth.tenant_admin(${TADMIN_EMAIL})`, status: tadmin.created ? "created" : "already_existed" });

    const tenantSeeds = [
      {
        slug: "artizone",
        name: "Artizone",
        tenant_code: "ARTIZONE",
        business_type: "salon",
        default_currency: "USD",
        default_language: "en",
        timezone: "UTC",
        email: null as string | null,
        phone: null as string | null,
        primary_color: "#0F172A",
        secondary_color: "#EAB308",
      },
      {
        slug: "halo-center",
        name: "Halo Center",
        tenant_code: "HALO",
        business_type: "clinic",
        default_currency: "USD",
        default_language: "en",
        timezone: "UTC",
        email: null as string | null,
        phone: null as string | null,
        primary_color: "#0EA5E9",
        secondary_color: "#F97316",
      },
    ];

    const tenantIds: Record<string, string> = {};

    const { data: rolesRows, error: rolesErr } = await admin
      .from("roles")
      .select("id, code")
      .in("code", ["tenant_admin", "super_admin"])
      .is("tenant_id", null);
    if (rolesErr) throw rolesErr;
    const roleByCode: Record<string, string> = {};
    (rolesRows ?? []).forEach((r) => { roleByCode[r.code] = r.id; });

    for (const t of tenantSeeds) {
      const { data: existingT } = await admin.from("tenants").select("id, slug").eq("slug", t.slug).maybeSingle();
      let tenantId: string;
      if (existingT) {
        tenantId = existingT.id;
        await admin.from("tenants").update({
          tenant_code: t.tenant_code,
          primary_color: t.primary_color,
          secondary_color: t.secondary_color,
          status: "active",
          launch_status: "live",
          updated_by: superUser.id,
        }).eq("id", tenantId);
        results.push({ step: `tenants.${t.slug}`, status: "already_existed" });
      } else {
        const { data: created, error: cErr } = await admin.from("tenants").insert({
          slug: t.slug,
          name: t.name,
          tenant_code: t.tenant_code,
          business_type: t.business_type,
          status: "active",
          launch_status: "live",
          onboarding_step: 22,
          default_currency: t.default_currency,
          default_language: t.default_language,
          timezone: t.timezone,
          primary_color: t.primary_color,
          secondary_color: t.secondary_color,
          created_by: superUser.id,
          updated_by: superUser.id,
        }).select("id").single();
        if (cErr || !created) {
          results.push({ step: `tenants.${t.slug}`, status: "error", detail: cErr?.message });
          continue;
        }
        tenantId = created.id;
        results.push({ step: `tenants.${t.slug}`, status: "created" });
      }
      tenantIds[t.slug] = tenantId;

      const settingGroups = [
        { group: "business", value: { name: t.name, currency: t.default_currency, timezone: t.timezone, language: t.default_language, tax_number: null, invoice_prefix: t.tenant_code, receipt_prefix: t.tenant_code, booking_reference_format: `${t.tenant_code}-{YYYYMMDD}-{SEQ}` } },
        { group: "booking", value: { approval_mode: "auto", cancellation_hours: 24, reschedule_hours: 24, no_show_grace_minutes: 15, buffer_minutes: 0, min_notice_hours: 1, max_advance_days: 60, allow_online: true, allow_walkin: true, allow_recurring: true, allow_waitlist: true, allow_group: false, allow_multi_service: true } },
        { group: "loyalty", value: { enabled: true, earn_rate: 1, redeem_rate: 100, min_redeem_points: 100, points_expiry_days: 365, birthday_bonus: 100, referral_bonus: 250, no_show_penalty: 50, cancellation_penalty: 25 } },
        { group: "notifications", value: { booking_confirmation: true, booking_reminder: true, cancellation: true, reschedule: true, payment_receipt: true, loyalty_earned: true, loyalty_redeemed: true, membership_expiry: true, package_expiry: true, birthday: true, marketing_consent_required: true } },
        { group: "branding", value: { logo_url: null, app_icon_url: null, primary_color: t.primary_color, secondary_color: t.secondary_color, login_background_url: null, email_header_url: null, invoice_footer: null, receipt_footer: null, custom_domain: null } },
      ];
      let settingsCreated = 0;
      let settingsExisting = 0;
      for (const g of settingGroups) {
        const { data: existingS } = await admin.from("tenant_settings").select("id").eq("tenant_id", tenantId).eq("setting_group", g.group).eq("setting_key", "default").maybeSingle();
        if (!existingS) {
          const { error } = await admin.from("tenant_settings").insert({
            tenant_id: tenantId,
            setting_group: g.group,
            setting_key: "default",
            setting_value: g.value,
          });
          if (error) { results.push({ step: `tenant_settings.${t.slug}.${g.group}`, status: "error", detail: error.message }); }
          else settingsCreated += 1;
        } else {
          settingsExisting += 1;
        }
      }
      results.push({ step: `tenant_settings.${t.slug}`, status: settingsCreated > 0 ? "created" : "already_existed", detail: `${settingsCreated} created, ${settingsExisting} existed` });

      const { data: existingBranch } = await admin.from("branches").select("id").eq("tenant_id", tenantId).eq("is_main_branch", true).maybeSingle();
      let mainBranchId: string | null = existingBranch?.id ?? null;
      if (!mainBranchId) {
        const { data: any1 } = await admin.from("branches").select("id").eq("tenant_id", tenantId).limit(1).maybeSingle();
        if (any1) {
          mainBranchId = any1.id;
          await admin.from("branches").update({ is_main_branch: true }).eq("id", any1.id);
          results.push({ step: `branches.${t.slug}.main`, status: "updated" });
        } else {
          const { data: b, error: bErr } = await admin.from("branches").insert({
            tenant_id: tenantId,
            name: `${t.name} — Main`,
            code: "HQ",
            branch_type: "physical",
            timezone: t.timezone,
            currency: t.default_currency,
            is_active: true,
            booking_enabled: true,
            is_main_branch: true,
            status: "active",
          }).select("id").single();
          if (bErr || !b) {
            results.push({ step: `branches.${t.slug}.main`, status: "error", detail: bErr?.message });
          } else {
            mainBranchId = b.id;
            results.push({ step: `branches.${t.slug}.main`, status: "created" });
          }
        }
      } else {
        results.push({ step: `branches.${t.slug}.main`, status: "already_existed" });
      }

      const { data: freePlan } = await admin.from("subscription_plans").select("id").eq("is_active", true).order("monthly_price", { ascending: true }).limit(1).maybeSingle();
      if (freePlan) {
        const { data: existingSub } = await admin.from("tenant_subscriptions").select("id").eq("tenant_id", tenantId).maybeSingle();
        if (!existingSub) {
          const { error } = await admin.from("tenant_subscriptions").insert({
            tenant_id: tenantId,
            plan_id: freePlan.id,
            status: "active",
            billing_cycle: "monthly",
            current_period_end: new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
          });
          results.push({ step: `tenant_subscriptions.${t.slug}`, status: error ? "error" : "created", detail: error?.message });
        } else {
          await admin.from("tenant_subscriptions").update({ status: "active" }).eq("id", existingSub.id);
          results.push({ step: `tenant_subscriptions.${t.slug}`, status: "already_existed" });
        }
      }

      const { data: existingMem } = await admin
        .from("tenant_memberships")
        .select("id")
        .eq("tenant_id", tenantId)
        .eq("profile_id", tadmin.id)
        .maybeSingle();
      let membershipId: string;
      if (!existingMem) {
        const { data: created, error: mErr } = await admin.from("tenant_memberships").insert({
          tenant_id: tenantId,
          profile_id: tadmin.id,
          membership_status: "active",
          default_branch_id: mainBranchId,
          joined_at: new Date().toISOString(),
        }).select("id").single();
        if (mErr || !created) {
          results.push({ step: `tenant_memberships.${t.slug}`, status: "error", detail: mErr?.message });
          continue;
        }
        membershipId = created.id;
        results.push({ step: `tenant_memberships.${t.slug}`, status: "created" });
      } else {
        membershipId = existingMem.id;
        await admin.from("tenant_memberships").update({ membership_status: "active" }).eq("id", membershipId);
        results.push({ step: `tenant_memberships.${t.slug}`, status: "already_existed" });
      }

      const tenantAdminRoleId = roleByCode["tenant_admin"];
      if (tenantAdminRoleId) {
        const { data: existingMr } = await admin
          .from("membership_roles")
          .select("membership_id")
          .eq("membership_id", membershipId)
          .eq("role_id", tenantAdminRoleId)
          .maybeSingle();
        if (!existingMr) {
          const { error } = await admin.from("membership_roles").insert({
            tenant_id: tenantId,
            membership_id: membershipId,
            role_id: tenantAdminRoleId,
          });
          results.push({ step: `membership_roles.${t.slug}.tenant_admin`, status: error ? "error" : "created", detail: error?.message });
        } else {
          results.push({ step: `membership_roles.${t.slug}.tenant_admin`, status: "already_existed" });
        }
      }

      await admin.from("audit_logs").insert({
        tenant_id: tenantId,
        profile_id: superUser.id,
        action: "seed.tenant_bootstrapped",
        entity_type: "tenant",
        entity_id: tenantId,
        after_data: { source: "seed-bootstrap", slug: t.slug },
      });
    }

    return json({ ok: true, tenantIds, results }, 200);
  } catch (err) {
    return json({ ok: false, error: (err as Error).message, results }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
