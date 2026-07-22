'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Activity, Database, ShieldCheck, Zap } from 'lucide-react';

interface HealthState {
  dbLatencyMs: number;
  tenantCount: number;
  moduleCount: number;
  permissionCount: number;
  planCount: number;
  activeSubscriptions: number;
  edgeFunctions: string[];
}

export default function PlatformSystemHealthPage() {
  const [state, setState] = useState<HealthState | null>(null);

  useEffect(() => {
    (async () => {
      const t0 = performance.now();
      const [tRes, mRes, pRes, plRes, subRes] = await Promise.all([
        supabase.from('tenants').select('id', { count: 'exact', head: true }),
        supabase.from('modules').select('id', { count: 'exact', head: true }),
        supabase.from('permissions').select('id', { count: 'exact', head: true }),
        supabase.from('subscription_plans').select('id', { count: 'exact', head: true }),
        supabase.from('tenant_subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      ]);
      const latency = Math.round(performance.now() - t0);
      setState({
        dbLatencyMs: latency,
        tenantCount: tRes.count ?? 0,
        moduleCount: mRes.count ?? 0,
        permissionCount: pRes.count ?? 0,
        planCount: plRes.count ?? 0,
        activeSubscriptions: subRes.count ?? 0,
        edgeFunctions: ['confirm-booking', 'create-tenant', 'accept-invitation', 'verify-domain', 'send-notifications', 'seed-bootstrap'],
      });
    })();
  }, []);

  if (!state) return <div className="p-8"><Skeleton className="h-96 rounded-2xl bg-white/5" /></div>;

  return (
    <div className="p-8 max-w-5xl">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.2em] text-white/40">Operations</p>
        <h1 className="text-2xl font-semibold text-white mt-1">System health</h1>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-8">
        <Card icon={Zap} label="DB round-trip" value={`${state.dbLatencyMs} ms`} tone={state.dbLatencyMs < 500 ? 'ok' : 'warn'} />
        <Card icon={Database} label="Tenants" value={state.tenantCount.toString()} tone="ok" />
        <Card icon={Activity} label="Active subs" value={state.activeSubscriptions.toString()} tone="ok" />
        <Card icon={ShieldCheck} label="Permissions" value={state.permissionCount.toString()} tone="ok" />
      </section>

      <section className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white/5 border border-white/10 p-5">
          <p className="text-xs uppercase tracking-widest text-white/40">Catalog</p>
          <ul className="mt-3 space-y-2 text-sm text-white/70">
            <li className="flex justify-between"><span>Modules seeded</span><span className="text-white tabular-nums">{state.moduleCount}</span></li>
            <li className="flex justify-between"><span>Plans</span><span className="text-white tabular-nums">{state.planCount}</span></li>
            <li className="flex justify-between"><span>Permission codes</span><span className="text-white tabular-nums">{state.permissionCount}</span></li>
          </ul>
        </div>

        <div className="rounded-2xl bg-white/5 border border-white/10 p-5">
          <p className="text-xs uppercase tracking-widest text-white/40">Edge functions</p>
          <ul className="mt-3 space-y-2 text-sm text-white/70">
            {state.edgeFunctions.map((fn) => (
              <li key={fn} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <code className="text-white/90 text-xs">{fn}</code>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <NotificationWorkerConfig />
    </div>
  );
}

function NotificationWorkerConfig() {
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [serviceKey, setServiceKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [urlPresent, setUrlPresent] = useState(false);
  const [keyPresent, setKeyPresent] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('app_config').select('key, value');
      const rows = (data ?? []) as { key: string; value: string }[];
      const urlRow = rows.find((r) => r.key === 'supabase_url');
      const keyRow = rows.find((r) => r.key === 'service_role_key');
      setSupabaseUrl(urlRow?.value ?? '');
      setUrlPresent(!!urlRow?.value);
      setKeyPresent(!!keyRow?.value);
      setLoading(false);
    })();
  }, []);

  async function save() {
    setSaving(true);
    setMessage(null);
    const upserts: { key: string; value: string }[] = [];
    if (supabaseUrl.trim()) upserts.push({ key: 'supabase_url', value: supabaseUrl.trim() });
    if (serviceKey.trim()) upserts.push({ key: 'service_role_key', value: serviceKey.trim() });
    if (upserts.length === 0) {
      setSaving(false);
      setMessage('Nothing to save.');
      return;
    }
    const { error } = await supabase.from('app_config').upsert(upserts, { onConflict: 'key' });
    setSaving(false);
    if (error) {
      setMessage(error.message);
    } else {
      setMessage('Saved. The next cron tick will pick up the new values.');
      setServiceKey('');
      if (upserts.some((u) => u.key === 'supabase_url')) setUrlPresent(true);
      if (upserts.some((u) => u.key === 'service_role_key')) setKeyPresent(true);
    }
  }

  async function runNow() {
    setSaving(true);
    setMessage(null);
    const { error } = await supabase.rpc('trigger_notification_worker');
    setSaving(false);
    setMessage(error ? error.message : 'Worker triggered. Check the notifications table for email_sent_at updates.');
  }

  return (
    <section className="rounded-2xl bg-white/5 border border-white/10 p-5 mt-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-white/40">Notification worker</p>
          <p className="mt-1 text-sm text-white/70 max-w-2xl">Cron pings <code className="text-white/80">send-notifications</code> every minute. Configure the endpoint and service-role JWT below. Empty rows keep the cron a no-op.</p>
        </div>
        <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest">
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 border ${urlPresent ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200' : 'bg-white/5 border-white/10 text-white/50'}`}>URL {urlPresent ? 'set' : 'missing'}</span>
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 border ${keyPresent ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200' : 'bg-amber-500/15 border-amber-400/30 text-amber-200'}`}>Key {keyPresent ? 'set' : 'missing'}</span>
        </div>
      </div>
      {loading ? (
        <p className="mt-4 text-xs text-white/40">Loading configuration…</p>
      ) : (
        <div className="mt-4 space-y-3 max-w-2xl">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-white/40">Supabase URL</span>
            <input
              value={supabaseUrl}
              onChange={(e) => setSupabaseUrl(e.target.value)}
              placeholder="https://<project>.supabase.co"
              className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm text-white placeholder:text-white/30"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-white/40">Service-role JWT (write-only)</span>
            <input
              type="password"
              value={serviceKey}
              onChange={(e) => setServiceKey(e.target.value)}
              placeholder={keyPresent ? '••••••••  (leave blank to keep existing)' : 'Paste service-role JWT'}
              className="w-full rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-sm text-white placeholder:text-white/30 font-mono"
            />
            <span className="text-[10px] text-white/40">Stored plaintext in <code>app_config</code>. Restrict this table to platform admins only.</span>
          </label>
          <div className="flex items-center gap-2 pt-2">
            <button onClick={save} disabled={saving} className="rounded-full bg-white text-neutral-900 text-xs font-medium px-4 py-1.5 hover:bg-neutral-100 disabled:opacity-40 transition">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button onClick={runNow} disabled={saving || !urlPresent || !keyPresent} className="rounded-full border border-white/20 text-white/80 text-xs px-4 py-1.5 hover:bg-white/10 disabled:opacity-40 transition">
              Run once now
            </button>
            {message && <span className="text-[11px] text-white/60">{message}</span>}
          </div>
        </div>
      )}
    </section>
  );
}

function Card({ icon: Icon, label, value, tone }: { icon: React.ElementType; label: string; value: string; tone: 'ok' | 'warn' }) {
  const bar = tone === 'ok' ? 'bg-emerald-400' : 'bg-amber-400';
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4 text-white/60" />
        <p className="text-[11px] uppercase tracking-widest text-white/40">{label}</p>
      </div>
      <p className="mt-2 text-2xl font-semibold text-white tabular-nums">{value}</p>
      <div className={`mt-3 h-1 w-8 rounded-full ${bar}`} />
    </div>
  );
}
