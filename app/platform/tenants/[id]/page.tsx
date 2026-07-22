'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ArrowLeft, Building2, Users, Package, ExternalLink } from 'lucide-react';

interface Detail {
  tenant: any;
  branches: any[];
  memberCount: number;
  appointmentCount: number;
  plan: any;
  subscription: any;
  modules: string[];
}

export default function PlatformTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const [tRes, brRes, mRes, aRes, sRes, mdRes] = await Promise.all([
        supabase.from('tenants').select('*').eq('id', params.id).maybeSingle(),
        supabase.from('branches').select('*').eq('tenant_id', params.id).order('name'),
        supabase.from('tenant_memberships').select('id', { count: 'exact', head: true }).eq('tenant_id', params.id).eq('membership_status', 'active'),
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('tenant_id', params.id),
        supabase.from('tenant_subscriptions').select('*, plan:subscription_plans(*)').eq('tenant_id', params.id).maybeSingle(),
        supabase.from('tenant_modules').select('module_code').eq('tenant_id', params.id).eq('is_enabled', true),
      ]);
      if (!tRes.data) { router.push('/platform/tenants'); return; }
      setDetail({
        tenant: tRes.data,
        branches: brRes.data ?? [],
        memberCount: mRes.count ?? 0,
        appointmentCount: aRes.count ?? 0,
        plan: (sRes.data as any)?.plan ?? null,
        subscription: sRes.data,
        modules: (mdRes.data ?? []).map((m: any) => m.module_code),
      });
    })();
  }, [params.id, router]);

  async function updateStatus(status: string) {
    setSaving(true);
    const { error } = await supabase.from('tenants').update({ status }).eq('id', params.id);
    if (!error && detail) setDetail({ ...detail, tenant: { ...detail.tenant, status } });
    setSaving(false);
  }

  if (!detail) {
    return <div className="p-8"><Skeleton className="h-96 rounded-2xl bg-white/5" /></div>;
  }
  const { tenant, branches, memberCount, appointmentCount, plan, subscription, modules } = detail;

  return (
    <div className="p-8 max-w-5xl">
      <Link href="/platform/tenants" className="inline-flex items-center gap-1.5 text-xs text-white/40 hover:text-white transition mb-4">
        <ArrowLeft className="w-3.5 h-3.5" /> All tenants
      </Link>

      <header className="flex items-start justify-between flex-wrap gap-4 mb-8">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400/20 to-white/5 flex items-center justify-center border border-white/10">
            <Building2 className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-widest text-white/40">/{tenant.slug}</p>
            <h1 className="text-2xl font-semibold text-white mt-1">{tenant.name}</h1>
            <p className="text-sm text-white/60 mt-1">
              {tenant.business_type.replace('_', ' ')} · {tenant.default_currency} · {tenant.timezone}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/t/${tenant.slug}`} target="_blank" className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg px-3 py-2 transition">
            <ExternalLink className="w-3.5 h-3.5" /> Tenant portal
          </Link>
          <Link href={`/book/${tenant.slug}`} target="_blank" className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg px-3 py-2 transition">
            <ExternalLink className="w-3.5 h-3.5" /> Booking site
          </Link>
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-8">
        <MetricCard label="Status" value={<StatusBadge status={tenant.status} />} />
        <MetricCard label="Branches" value={branches.length.toString()} />
        <MetricCard label="Active members" value={memberCount.toString()} />
        <MetricCard label="Appointments" value={appointmentCount.toString()} />
      </section>

      <section className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white/5 border border-white/10 p-5">
          <p className="text-xs uppercase tracking-widest text-white/40">Subscription</p>
          {plan ? (
            <div className="mt-3 space-y-1.5 text-sm">
              <p className="text-white font-medium">{plan.name}</p>
              <p className="text-white/60">${plan.monthly_price}/mo · billed {subscription?.billing_cycle}</p>
              <p className="text-white/50 text-xs">Status: {subscription?.status}</p>
              {subscription?.current_period_end && (
                <p className="text-white/50 text-xs">Renews: {new Date(subscription.current_period_end).toLocaleDateString()}</p>
              )}
            </div>
          ) : <p className="mt-3 text-sm text-white/50 italic">No subscription attached.</p>}
        </div>

        <div className="rounded-2xl bg-white/5 border border-white/10 p-5">
          <p className="text-xs uppercase tracking-widest text-white/40">Enabled modules</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {modules.length === 0 ? (
              <p className="text-sm text-white/50 italic">None</p>
            ) : modules.map((m) => (
              <span key={m} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] uppercase tracking-widest text-white/70">
                <Package className="w-2.5 h-2.5" /> {m.replace('_', ' ')}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white/5 border border-white/10 p-5 md:col-span-2">
          <p className="text-xs uppercase tracking-widest text-white/40 mb-3">Platform actions</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={saving || tenant.status === 'active'} onClick={() => updateStatus('active')} className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25">
              Activate
            </Button>
            <Button size="sm" disabled={saving || tenant.status === 'suspended'} onClick={() => updateStatus('suspended')} className="bg-red-500/15 border border-red-500/30 text-red-300 hover:bg-red-500/25">
              Suspend
            </Button>
            <Button size="sm" disabled={saving || tenant.status === 'trial'} onClick={() => updateStatus('trial')} className="bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25">
              Move to trial
            </Button>
          </div>
          <p className="text-[11px] text-white/40 mt-3">Every status change writes an audit log entry.</p>
        </div>
      </section>

      <Separator className="my-8 bg-white/10" />

      <section>
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-4 h-4 text-white/60" />
          <p className="text-xs uppercase tracking-widest text-white/40">Branches</p>
        </div>
        {branches.length === 0 ? (
          <p className="text-sm text-white/50 italic">No branches yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {branches.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl bg-white/5 border border-white/10 p-3">
                <div>
                  <p className="text-sm text-white font-medium">{b.name}</p>
                  <p className="text-xs text-white/50 mt-0.5">{b.city ?? '—'} · {b.branch_type} · {b.is_active ? 'active' : 'inactive'}</p>
                </div>
                <span className="text-[10px] uppercase tracking-widest text-white/40">{b.code}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
      <p className="text-[11px] uppercase tracking-widest text-white/40">{label}</p>
      <div className="mt-2 text-lg font-semibold text-white">{value}</div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const tone = {
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
    trial: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
    past_due: 'bg-orange-500/15 text-orange-300 border-orange-500/20',
    suspended: 'bg-red-500/15 text-red-300 border-red-500/20',
    cancelled: 'bg-white/10 text-white/60 border-white/10',
    archived: 'bg-white/5 text-white/40 border-white/5',
  }[status] ?? 'bg-white/10 text-white/60 border-white/10';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] uppercase tracking-widest border ${tone}`}>
      {status}
    </span>
  );
}
