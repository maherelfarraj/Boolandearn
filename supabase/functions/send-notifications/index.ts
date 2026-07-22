import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const BATCH_SIZE = 20;
const MAX_ATTEMPTS = 3;

interface PendingRow {
  id: string;
  tenant_id: string;
  profile_id: string;
  booking_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  action_href: string | null;
  created_at: string;
  email_attempts: number;
}

interface TenantRow {
  id: string;
  name: string;
  slug: string;
}

interface ProfileRow {
  id: string;
  locale: string;
  phone: string | null;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
}

function renderEmail(title: string, body: string | null, tenantName: string, actionUrl: string | null, kind: string) {
  const brandFooter = `<p style="margin:24px 0 0 0;font-size:12px;color:#71717a;text-align:center;">Sent by ${escapeHtml(tenantName)} \u00b7 Powered by Book&amp;Earn</p>`;
  const buttonLabel = kind === 'review_request' ? 'Leave a review'
    : kind === 'waitlist_available' ? 'Book this slot'
    : kind === 'confirmation' ? 'View booking'
    : 'View details';
  const button = actionUrl
    ? `<p style="text-align:center;margin:28px 0;"><a href="${actionUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px;font-weight:500;">${buttonLabel}</a></p>`
    : '';
  const bodyText = body ? `<p style="font-size:15px;line-height:1.6;color:#334155;margin:12px 0;">${escapeHtml(body)}</p>` : '';
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:20px;padding:36px 32px;border:1px solid #e5e7eb;">
    <p style="margin:0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#64748b;">${escapeHtml(tenantName)}</p>
    <h1 style="font-size:22px;color:#0f172a;line-height:1.35;margin:8px 0 4px 0;font-weight:600;">${escapeHtml(title)}</h1>
    ${bodyText}
    ${button}
  </div>
  ${brandFooter}
</body></html>`;
}

function renderSms(title: string, body: string | null, tenantName: string): string {
  const msg = body ? `${title}: ${body}` : title;
  return `${msg} — ${tenantName}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const RESEND_FROM = Deno.env.get("RESEND_FROM") ?? "Book&Earn <onboarding@resend.dev>";
    const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID");
    const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN");
    const TWILIO_FROM = Deno.env.get("TWILIO_FROM");
    const APP_BASE_URL = (Deno.env.get("APP_BASE_URL") ?? "https://bookandearn.com").replace(/\/$/, "");

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: pending, error: pendErr } = await admin
      .from("customer_notifications")
      .select("id, tenant_id, profile_id, booking_id, kind, title, body, action_href, created_at, email_attempts")
      .is("email_sent_at", null)
      .lt("email_attempts", MAX_ATTEMPTS)
      .order("created_at", { ascending: true })
      .limit(BATCH_SIZE);
    if (pendErr) throw pendErr;

    const rows = (pending ?? []) as PendingRow[];
    if (rows.length === 0) {
      return json({ pending: 0, sent: 0, failed: 0, skipped: 0, provider: RESEND_API_KEY ? "resend" : "unconfigured" });
    }

    if (!RESEND_API_KEY) {
      return json({ pending: rows.length, sent: 0, failed: 0, skipped: rows.length, provider: "unconfigured", note: "Set RESEND_API_KEY to enable email delivery." });
    }

    const tenantIds = Array.from(new Set(rows.map((r) => r.tenant_id)));
    const profileIds = Array.from(new Set(rows.map((r) => r.profile_id)));

    const [tenantsRes, profilesRes, authUsersRes] = await Promise.all([
      admin.from("tenants").select("id, name, slug").in("id", tenantIds),
      admin.from("profiles").select("id, locale, phone").in("id", profileIds),
      Promise.all(profileIds.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        return { id, email: data?.user?.email ?? null };
      })),
    ]);

    const tenantById: Record<string, TenantRow> = {};
    (tenantsRes.data ?? []).forEach((t) => { tenantById[t.id] = t; });
    const emailByProfile: Record<string, string | null> = {};
    authUsersRes.forEach((u) => { emailByProfile[u.id] = u.email; });
    const profileById: Record<string, ProfileRow> = {};
    (profilesRes.data ?? []).forEach((p) => { profileById[p.id] = p; });

    // Fetch localized loyalty notification templates for these tenants
    const { data: templates } = await admin
      .from("loyalty_notification_templates")
      .select("tenant_id, kind, channel, locale, title, body, is_active")
      .in("tenant_id", tenantIds)
      .eq("is_active", true);

    const templateMap: Record<string, { title: string; body: string }> = {};
    (templates ?? []).forEach((t) => {
      templateMap[`${t.tenant_id}:${t.kind}:${t.locale}`] = { title: t.title, body: t.body };
    });

    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const row of rows) {
      const email = emailByProfile[row.profile_id];
      const tenant = tenantById[row.tenant_id];
      const profile = profileById[row.profile_id];
      const locale = profile?.locale ?? "en";

      if (!tenant) {
        skipped += 1;
        continue;
      }

      // Check for localized loyalty template override
      const tmpl = templateMap[`${row.tenant_id}:${row.kind}:${locale}`];
      const effectiveTitle = tmpl?.title ?? row.title;
      const effectiveBody = tmpl?.body ?? row.body;

      let emailSent = false;
      let smsSent = false;

      // Email delivery via Resend
      if (email) {
        const actionUrl = row.action_href ? `${APP_BASE_URL}${row.action_href}` : (row.booking_id ? `${APP_BASE_URL}/portal/${tenant.slug}` : null);
        const html = renderEmail(effectiveTitle, effectiveBody, tenant.name, actionUrl, row.kind);

        try {
          const resp = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` },
            body: JSON.stringify({ from: RESEND_FROM, to: email, subject: effectiveTitle, html }),
          });
          if (!resp.ok) {
            const txt = await resp.text();
            throw new Error(`Resend ${resp.status}: ${txt.slice(0, 200)}`);
          }
          emailSent = true;
        } catch (err) {
          failed += 1;
          await admin
            .from("customer_notifications")
            .update({ email_error: (err as Error).message.slice(0, 500), email_attempts: row.email_attempts + 1, email_last_attempt_at: new Date().toISOString() })
            .eq("id", row.id);
          continue;
        }
      }

      // SMS delivery via Twilio (if configured and phone available)
      if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM && profile?.phone) {
        const smsText = renderSms(effectiveTitle, effectiveBody, tenant.name);
        try {
          const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
          const resp = await fetch(twilioUrl, {
            method: "POST",
            headers: {
              Authorization: `Basic ${btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({ From: TWILIO_FROM, To: profile.phone, Body: smsText }),
          });
          if (resp.ok) smsSent = true;
        } catch {
          // SMS failure is non-fatal — email is primary
        }
      }

      if (emailSent || smsSent) {
        sent += 1;
        await admin
          .from("customer_notifications")
          .update({
            email_sent_at: emailSent ? new Date().toISOString() : null,
            email_error: null,
            email_attempts: row.email_attempts + 1,
            email_last_attempt_at: new Date().toISOString(),
          })
          .eq("id", row.id);
      } else if (!email && !profile?.phone) {
        skipped += 1;
        await admin
          .from("customer_notifications")
          .update({ email_error: "no email or phone on file", email_attempts: row.email_attempts + 1, email_last_attempt_at: new Date().toISOString() })
          .eq("id", row.id);
      }
    }

    return json({
      pending: rows.length,
      sent,
      failed,
      skipped,
      provider: RESEND_API_KEY ? "resend" : "unconfigured",
      sms: TWILIO_ACCOUNT_SID ? "twilio" : "unconfigured",
    });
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
