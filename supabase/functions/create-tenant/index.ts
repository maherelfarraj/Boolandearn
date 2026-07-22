import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface Payload {
  tenant: {
    name: string;
    legal_name?: string;
    slug: string;
    business_type: string;
    country_code?: string;
    default_currency: string;
    default_language: string;
    timezone: string;
    email?: string;
    phone?: string;
    website?: string;
    primary_color?: string;
    accent_color?: string;
  };
  branch: {
    name: string;
    code?: string;
    branch_type?: string;
    city?: string;
    country_code?: string;
    phone?: string;
    email?: string;
    timezone?: string;
  };
  planCode: string;
  billingCycle: "monthly" | "annual";
  moduleCodes: string[];
  loyaltyTemplate?: string;
  landingPage?: {
    enabled: boolean;
    templateKey?: string;
    themeOverrides?: Record<string, unknown>;
  };
}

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
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json(401, { error: "unauthenticated" });
    const profileId = userData.user.id;

    const payload = (await req.json()) as Payload;
    if (!payload?.tenant?.slug || !payload?.tenant?.name) return json(400, { error: "missing_tenant_fields" });

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    // Prevent duplicate slugs.
    const { data: existing } = await admin.from("tenants").select("id").eq("slug", payload.tenant.slug).maybeSingle();
    if (existing) return json(409, { error: "slug_taken" });

    // 1. Create tenant.
    const { data: tenant, error: tenantErr } = await admin
      .from("tenants")
      .insert({
        ...payload.tenant,
        status: "trial",
        launch_status: "in_progress",
        onboarding_step: 22,
        created_by: profileId,
      })
      .select()
      .single();
    if (tenantErr || !tenant) return json(500, { error: tenantErr?.message ?? "tenant_insert_failed" });

    // 2. Create tenant_settings row.
    await admin.from("tenant_settings").insert({ tenant_id: tenant.id });

    // 3. Create first branch (headquarters).
    const { data: branch, error: branchErr } = await admin
      .from("branches")
      .insert({
        tenant_id: tenant.id,
        name: payload.branch.name,
        code: payload.branch.code ?? "HQ",
        branch_type: payload.branch.branch_type ?? "headquarters",
        city: payload.branch.city ?? null,
        country_code: payload.branch.country_code ?? payload.tenant.country_code ?? null,
        phone: payload.branch.phone ?? null,
        email: payload.branch.email ?? payload.tenant.email ?? null,
        timezone: payload.branch.timezone ?? payload.tenant.timezone,
        currency: payload.tenant.default_currency,
        is_active: true,
        booking_enabled: true,
      })
      .select()
      .single();
    if (branchErr || !branch) return json(500, { error: branchErr?.message ?? "branch_insert_failed" });

    // 4. Create tenant_membership as owner.
    const { data: membership, error: mErr } = await admin
      .from("tenant_memberships")
      .insert({
        tenant_id: tenant.id,
        profile_id: profileId,
        membership_status: "active",
        default_branch_id: branch.id,
        joined_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (mErr || !membership) return json(500, { error: mErr?.message ?? "membership_insert_failed" });

    await admin.from("membership_branches").insert({
      tenant_id: tenant.id,
      membership_id: membership.id,
      branch_id: branch.id,
      is_primary: true,
    });

    // 5. Assign tenant_owner role.
    const { data: ownerRole } = await admin
      .from("roles")
      .select("id")
      .eq("code", "tenant_owner")
      .is("tenant_id", null)
      .maybeSingle();
    if (ownerRole) {
      await admin.from("membership_roles").insert({
        membership_id: membership.id,
        role_id: ownerRole.id,
      });
    }

    // 6. Attach subscription.
    const { data: plan } = await admin
      .from("subscription_plans")
      .select("*")
      .eq("code", payload.planCode)
      .maybeSingle();
    if (plan) {
      const trialEnds = new Date();
      trialEnds.setDate(trialEnds.getDate() + (plan.trial_days ?? 14));
      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + (payload.billingCycle === "annual" ? 12 : 1));
      await admin.from("tenant_subscriptions").insert({
        tenant_id: tenant.id,
        plan_id: plan.id,
        status: "trialing",
        billing_cycle: payload.billingCycle,
        trial_ends_at: trialEnds.toISOString(),
        current_period_end: periodEnd.toISOString(),
      });
    }

    // 7. Enable requested modules.
    if (payload.moduleCodes?.length) {
      const rows = payload.moduleCodes.map((code) => ({
        tenant_id: tenant.id,
        module_code: code,
        is_enabled: true,
      }));
      await admin.from("tenant_modules").upsert(rows, { onConflict: "tenant_id,module_code" });
    }

    // 8. Audit.
    await admin.from("audit_logs").insert({
      tenant_id: tenant.id,
      branch_id: branch.id,
      profile_id: profileId,
      membership_id: membership.id,
      action: "tenant.created",
      entity_type: "tenant",
      entity_id: tenant.id,
      after_data: { slug: tenant.slug, plan: payload.planCode },
    });

    // 9. Loyalty provisioning — create default program + apply template if selected.
    const { data: existingProg } = await admin
      .from("loyalty_programs")
      .select("id")
      .eq("tenant_id", tenant.id)
      .maybeSingle();

    if (!existingProg) {
      const templateKey = payload.loyaltyTemplate ?? "basic_points";
      const { data: template } = await admin
        .from("loyalty_templates")
        .select("program_config, tiers_config, earning_rules_config")
        .eq("template_key", templateKey)
        .maybeSingle();

      const progConfig = (template?.program_config as Record<string, unknown>) ?? {};

      const { data: program } = await admin
        .from("loyalty_programs")
        .insert({
          tenant_id: tenant.id,
          name: "Loyalty Rewards",
          is_active: templateKey !== "none",
          points_per_currency: (progConfig.points_per_currency as number) ?? 1,
          points_per_visit: (progConfig.points_per_visit as number) ?? 0,
          welcome_bonus: (progConfig.welcome_bonus as number) ?? 0,
          expiry_days: (progConfig.standard_expiry_days as number) ?? 365,
          calculation_method: (progConfig.calculation_method as string) ?? "spend_based",
          award_timing: (progConfig.award_timing as string) ?? "after_completion",
          expiry_rule: (progConfig.expiry_rule as string) ?? "fixed_months",
          standard_expiry_days: (progConfig.standard_expiry_days as number) ?? 365,
          setup_completed: false,
          setup_template: templateKey,
        })
        .select("id")
        .single();

      // Provision default tiers from template
      if (program && template?.tiers_config && Array.isArray(template.tiers_config)) {
        const tierRows = (template.tiers_config as Array<Record<string, unknown>>).map((t, i) => ({
          tenant_id: tenant.id,
          program_id: program.id,
          name: (t.name as string) ?? `Tier ${i + 1}`,
          min_points: (t.min_points as number) ?? 0,
          multiplier: (t.multiplier as number) ?? 1,
          perks: (t.perks as string[]) ?? [],
          color: (t.color as string) ?? "#f5f5f4",
          sort_order: i,
        }));
        if (tierRows.length > 0) {
          await admin.from("loyalty_tiers").insert(tierRows);
        }
      }

      // Provision default earning rules from template
      if (program && template?.earning_rules_config && Array.isArray(template.earning_rules_config)) {
        const ruleRows = (template.earning_rules_config as Array<Record<string, unknown>>).map((r) => ({
          tenant_id: tenant.id,
          program_id: program.id,
          name: (r.name as string) ?? "Default rule",
          is_active: true,
          rule_type: (r.rule_type as string) ?? "points_per_currency",
          point_multiplier: (r.point_multiplier as number) ?? 1,
          fixed_bonus_points: (r.fixed_bonus_points as number) ?? 0,
          is_stackable: (r.is_stackable as boolean) ?? true,
          priority: (r.priority as number) ?? 0,
        }));
        if (ruleRows.length > 0) {
          await admin.from("loyalty_earning_rules").insert(ruleRows);
        }
      }
    }

    // 10. Landing page provisioning — create from template if enabled.
    if (payload.landingPage?.enabled) {
      const lpTemplateKey = payload.landingPage.templateKey ?? "universal";
      const { data: lpTemplate } = await admin
        .from("landing_page_templates")
        .select("default_blocks, default_theme, default_seo")
        .eq("template_key", lpTemplateKey)
        .eq("is_active", true)
        .maybeSingle();

      if (lpTemplate) {
        const themeOverrides = (payload.landingPage.themeOverrides ?? {}) as Record<string, unknown>;
        const mergedTheme = {
          ...(lpTemplate.default_theme as Record<string, unknown>),
          ...themeOverrides,
          primary_color: payload.tenant.primary_color ?? (themeOverrides.primary_color ?? undefined),
          accent_color: payload.tenant.accent_color ?? (themeOverrides.accent_color ?? undefined),
        };

        await admin.from("tenant_landing_pages").insert({
          tenant_id: tenant.id,
          template_key: lpTemplateKey,
          is_published: true,
          blocks: lpTemplate.default_blocks,
          theme: mergedTheme,
          seo_overrides: lpTemplate.default_seo ?? {},
        });

        await admin.from("tenants").update({ landing_page_enabled: true }).eq("id", tenant.id);
      }
    }

    return json(200, { tenant, branch, membership });
  } catch (err) {
    return json(500, { error: err instanceof Error ? err.message : "unknown_error" });
  }
});
