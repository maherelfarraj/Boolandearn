'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Building2, Users, Activity, Package, TrendingUp, AlertCircle } from 'lucide-react';

interface Stats {
  totalTenants: number;
  activeTenants: number;
  trialTenants: number;
  suspendedTenants: number;
  totalUsers: number;
  totalAppointments: number;
  mrr: number;
  arr: number;
  totalPlans: number;
}

export default function PlatformDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    (async () => {
      const [tenantsRes, usersRes, apptsRes, subsRes, plansRes] = await Promise.all([
        supabase.from('tenants').select('status'),
        supabase.from('tenant_memberships').select('id', { count: 'exact', head: true }).eq('membership_status', 'active'),
        supabase.from('bookings').select('id', { count: 'exact', head: true }),
        supabase.from('tenant_subscriptions').select('status, billing_cycle, plan:subscription_plans(monthly_price, annual_price)').eq('status', 'active'),
        supabase.from('subscription_plans').select('id', { count: 'exact', head: true }),
      ]);

      const tenants = tenantsRes.data ?? [];
      const subs = (subsRes.data ?? []) as any[];
      const mrr = subs.reduce((sum, s) => sum + (s.billing_cycle === 'annual' ? Number(s.plan?.annual_price ?? 0) / 12 : Number(s.plan?.monthly_price ?? 0)), 0);

      setStats({
        totalTenants: tenants.length,
        activeTenants: tenants.filter((t) => t.status === 'active').length,
        trialTenants: tenants.filter((t) => t.status === 'trial').length,
        suspendedTenants: tenants.filter((t) => t.status === 'suspended').length,
        totalUsers: usersRes.count ?? 0,
        totalAppointments: apptsRes.count ?? 0,
        mrr,
        arr: mrr * 12,
        totalPlans: plansRes.count ?? 0,
      });
    })();
  }, []);

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-white/40">Platform Overview</p>
        <h1 className="text-2xl font-semibold text-white mt-1">Book&amp;Earn control plane</h1>
      </header>

      {!stats ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl bg-white/5" />)}
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <MetricCard label="Total tenants" value={stats.totalTenants} icon={Building2} tone="neutral" />
            <MetricCard label="Active" value={stats.activeTenants} icon={Activity} tone="success" />
            <MetricCard label="Trial" value={stats.trialTenants} icon={TrendingUp} tone="amber" />
            <MetricCard label="Suspended" value={stats.suspendedTenants} icon={AlertCircle} tone="red" />
            <MetricCard label="Active users" value={stats.totalUsers} icon={Users} tone="neutral" />
            <MetricCard label="Appointments processed" value={stats.totalAppointments} icon={Package} tone="neutral" />
            <MetricCard label="MRR" value={`$${stats.mrr.toFixed(0)}`} icon={TrendingUp} tone="success" />
            <MetricCard label="ARR" value={`$${stats.arr.toFixed(0)}`} icon={TrendingUp} tone="success" />
          </section>

          <section className="mt-10 grid md:grid-cols-2 gap-4">
            <QuickCard title="Tenant operations" links={[
              { href: '/platform/tenants', label: 'Manage tenants' },
              { href: '/platform/subscriptions', label: 'View subscriptions' },
              { href: '/platform/domains', label: 'Domain verification queue' },
            ]} />
            <QuickCard title="Compliance & health" links={[
              { href: '/platform/audit', label: 'Audit log' },
              { href: '/platform/system-health', label: 'System health' },
              { href: '/platform/plans', label: 'Configure plans' },
            ]} />
          </section>
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, icon: Icon, tone }: { label: string; value: string | number; icon: any; tone: 'neutral' | 'success' | 'amber' | 'red' }) {
  const toneClass = {
    neutral: 'text-white/70',
    success: 'text-emerald-400',
    amber: 'text-amber-400',
    red: 'text-red-400',
  }[tone];
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
        <Icon className={`w-3.5 h-3.5 ${toneClass}`} /> {label}
      </div>
      <p className="text-2xl font-semibold text-white mt-2 tabular-nums">{value}</p>
    </div>
  );
}

function QuickCard({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-5">
      <p className="text-xs uppercase tracking-widest text-white/40">{title}</p>
      <div className="mt-3 space-y-2">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center justify-between text-sm text-white/80 hover:text-white transition py-1.5 border-b border-white/5 last:border-0">
            {l.label}
            <span className="text-white/40 text-xs">→</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
