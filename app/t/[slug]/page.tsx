'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  Calendar,
  Users,
  Sparkles,
  UserCircle,
  ArrowRight,
  ExternalLink,
  Rocket,
} from 'lucide-react';

interface DashState {
  todayBookings: number;
  upcomingBookings: number;
  customers: number;
  services: number;
  staff: number;
  recentBookings: Array<{
    id: string;
    booking_reference: string;
    customer_name: string;
    service: { name: string } | null;
    status: string;
    booking_date: string;
    start_time: string;
  }>;
}

export default function TenantDashboardPage() {
  const params = useParams<{ slug: string }>();
  const { ctx } = useTenant();
  const [state, setState] = useState<DashState | null>(null);

  useEffect(() => {
    if (!ctx) return;
    (async () => {
      const today = new Date().toISOString().slice(0, 10);
      const [tRes, uRes, cRes, sRes, stRes, recRes] = await Promise.all([
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId).eq('booking_date', today),
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId).gte('booking_date', today).in('status', ['pending', 'confirmed']),
        supabase.rpc('count_tenant_customers', { p_tenant_id: ctx.tenantId }).then(
          ({ data }) => ({ count: (data as number | null) ?? null }),
          () => ({ count: null }),
        ),
        supabase.from('services').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId),
        supabase.from('staff').select('id', { count: 'exact', head: true }).eq('tenant_id', ctx.tenantId).eq('is_active', true),
        supabase.from('bookings')
          .select('id, booking_reference, customer_name, status, booking_date, start_time, service:services(name)')
          .eq('tenant_id', ctx.tenantId)
          .order('booking_date', { ascending: false })
          .order('start_time', { ascending: false })
          .limit(6),
      ]);
      setState({
        todayBookings: tRes.count ?? 0,
        upcomingBookings: uRes.count ?? 0,
        customers: cRes.count ?? 0,
        services: sRes.count ?? 0,
        staff: stRes.count ?? 0,
        recentBookings: (recRes.data ?? []) as any,
      });
    })();
  }, [ctx]);

  if (!ctx || !state) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  const base = `/t/${params.slug}`;
  const showLaunch = ctx.tenant.launch_status !== 'live';

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Welcome back</p>
        <h1 className="text-2xl font-semibold text-neutral-900 mt-1">{ctx.tenant.name} today</h1>
        <p className="text-sm text-neutral-600 mt-1">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      </header>

      {showLaunch && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
              <Rocket className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <p className="text-sm font-semibold text-neutral-900">Finish launching {ctx.tenant.name}</p>
              <p className="text-xs text-neutral-600 mt-0.5">You&apos;re at step {ctx.tenant.onboarding_step ?? 0} of 22. Complete setup to accept public bookings.</p>
            </div>
          </div>
          <Link href="/onboarding" className="text-sm font-medium text-neutral-900 whitespace-nowrap hover:underline underline-offset-4">
            Continue setup <ArrowRight className="inline w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Metric icon={Calendar} label="Today" value={state.todayBookings} accent="text-emerald-700 bg-emerald-50 border-emerald-100" />
        <Metric icon={Calendar} label="Upcoming" value={state.upcomingBookings} accent="text-sky-700 bg-sky-50 border-sky-100" />
        <Metric icon={Users} label="Customers" value={state.customers} accent="text-neutral-700 bg-neutral-100 border-neutral-200" />
        <Metric icon={Sparkles} label="Services" value={state.services} accent="text-amber-700 bg-amber-50 border-amber-100" />
      </section>

      <section className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl bg-white border border-neutral-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs uppercase tracking-widest text-neutral-500">Recent bookings</p>
            <Link href={`${base}/bookings`} className="text-xs text-neutral-900 hover:underline underline-offset-4">See all</Link>
          </div>
          {state.recentBookings.length === 0 ? (
            <p className="text-sm text-neutral-500 italic py-6">No bookings yet.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {state.recentBookings.map((b) => (
                <li key={b.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-neutral-900">{b.customer_name}</p>
                    <p className="text-xs text-neutral-500">{b.service?.name ?? '—'} · {b.booking_reference}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-neutral-900 tabular-nums text-xs">{b.booking_date} · {b.start_time}</p>
                    <span className={`inline-block mt-0.5 text-[10px] uppercase tracking-widest rounded-full px-2 py-0.5 border ${
                      b.status === 'confirmed' ? 'text-emerald-700 bg-emerald-50 border-emerald-100' :
                      b.status === 'pending' ? 'text-amber-700 bg-amber-50 border-amber-100' :
                      b.status === 'cancelled' ? 'text-red-700 bg-red-50 border-red-100' :
                      'text-neutral-600 bg-neutral-50 border-neutral-200'
                    }`}>{b.status}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-neutral-200 p-5">
            <p className="text-xs uppercase tracking-widest text-neutral-500">Public booking</p>
            <p className="text-sm text-neutral-900 mt-2">/book/{ctx.tenant.slug}</p>
            <a href={`/book/${ctx.tenant.slug}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs text-neutral-900 hover:underline underline-offset-4">
              <ExternalLink className="w-3 h-3" /> Open customer booking site
            </a>
          </div>
          <div className="rounded-2xl bg-white border border-neutral-200 p-5">
            <p className="text-xs uppercase tracking-widest text-neutral-500">Team</p>
            <p className="text-2xl font-semibold text-neutral-900 mt-1 tabular-nums flex items-center gap-2">
              <UserCircle className="w-5 h-5 text-neutral-400" /> {state.staff}
            </p>
            <p className="text-xs text-neutral-500 mt-0.5">active staff members</p>
            <Link href={`${base}/staff`} className="mt-3 block">
              <Button variant="outline" size="sm" className="w-full">Manage team</Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-2xl bg-gradient-to-br from-neutral-900 to-neutral-800 text-white p-6">
        <p className="text-xs uppercase tracking-widest text-white/50">Active plan</p>
        <div className="mt-2 flex items-end justify-between flex-wrap gap-4">
          <div>
            <p className="text-2xl font-semibold">{ctx.plan?.name ?? 'No plan attached'}</p>
            <p className="text-sm text-white/60 mt-1">
              {ctx.enabledModules.length} module{ctx.enabledModules.length === 1 ? '' : 's'} enabled ·{' '}
              {ctx.roleCodes.length > 0 ? `Signed in as ${ctx.roleCodes[0].replace('_', ' ')}` : 'No tenant role assigned'}
            </p>
          </div>
          <Link href={`${base}/settings`} className="text-sm text-white/80 hover:text-white transition">
            Manage subscription <ArrowRight className="inline w-3.5 h-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}

function Metric({ icon: Icon, label, value, accent }: { icon: React.ElementType; label: string; value: number; accent: string }) {
  return (
    <div className="rounded-2xl bg-white border border-neutral-200 p-4">
      <div className={`w-8 h-8 rounded-xl flex items-center justify-center border ${accent}`}>
        <Icon className="w-4 h-4" />
      </div>
      <p className="mt-3 text-[11px] uppercase tracking-widest text-neutral-500">{label}</p>
      <p className="text-2xl font-semibold text-neutral-900 tabular-nums">{value}</p>
    </div>
  );
}
