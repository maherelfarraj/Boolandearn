'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendingUp, TrendingDown, DollarSign, Calendar, Users, Star, ArrowUpRight, Sparkles, Award } from 'lucide-react';

type RangeKey = '7d' | '30d' | '90d';
const RANGE_DAYS: Record<RangeKey, number> = { '7d': 7, '30d': 30, '90d': 90 };

interface KpiSet {
  revenueCurrent: number;
  revenuePrevious: number;
  ordersCurrent: number;
  ordersPrevious: number;
  bookingsCurrent: number;
  bookingsPrevious: number;
  newCustomersCurrent: number;
  newCustomersPrevious: number;
  aovCurrent: number;
  aovPrevious: number;
  activeMemberships: number;
}

interface RevenuePoint { date: string; revenue: number; orders: number }
interface TopRow { id: string; name: string; count: number; revenue: number }

export default function TenantAnalyticsPage() {
  const { ctx } = useTenant();
  const [range, setRange] = useState<RangeKey>('30d');
  const [kpi, setKpi] = useState<KpiSet | null>(null);
  const [series, setSeries] = useState<RevenuePoint[]>([]);
  const [topServices, setTopServices] = useState<TopRow[]>([]);
  const [topStaff, setTopStaff] = useState<TopRow[]>([]);
  const [topCustomers, setTopCustomers] = useState<TopRow[]>([]);

  const currency = ctx?.tenant.default_currency ?? 'USD';
  const currencyFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency }), [currency]);
  const compactFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }), [currency]);

  const load = useCallback(async () => {
    if (!ctx) return;
    const days = RANGE_DAYS[range];
    const now = new Date();
    const currentStart = new Date(now); currentStart.setDate(currentStart.getDate() - days);
    const previousStart = new Date(currentStart); previousStart.setDate(previousStart.getDate() - days);
    const isoNow = now.toISOString();
    const isoCurrent = currentStart.toISOString();
    const isoPrevious = previousStart.toISOString();

    const branchFilter = ctx.branchId;
    const withBranch = (q: any): any => (branchFilter ? q.eq('branch_id', branchFilter) : q);

    const [ordersCurRes, ordersPrevRes, bookingsCurRes, bookingsPrevRes, customersCurRes, customersPrevRes, membershipsRes, itemsRes] = await Promise.all([
      withBranch(supabase.from('pos_orders').select('id, total, created_at, customer_profile_id').eq('tenant_id', ctx.tenantId).eq('status', 'paid').gte('created_at', isoCurrent).lte('created_at', isoNow)),
      withBranch(supabase.from('pos_orders').select('id, total').eq('tenant_id', ctx.tenantId).eq('status', 'paid').gte('created_at', isoPrevious).lt('created_at', isoCurrent)),
      withBranch(supabase.from('bookings').select('id, created_at, total_price, user_id').eq('tenant_id', ctx.tenantId).gte('created_at', isoCurrent).lte('created_at', isoNow)),
      withBranch(supabase.from('bookings').select('id').eq('tenant_id', ctx.tenantId).gte('created_at', isoPrevious).lt('created_at', isoCurrent)),
      supabase.from('tenant_customers').select('id, created_at').eq('tenant_id', ctx.tenantId).gte('created_at', isoCurrent).lte('created_at', isoNow),
      supabase.from('tenant_customers').select('id').eq('tenant_id', ctx.tenantId).gte('created_at', isoPrevious).lt('created_at', isoCurrent),
      supabase.from('memberships').select('id, is_active').eq('is_active', true),
      supabase
        .from('pos_order_items')
        .select('name, kind, service_id, staff_id, total, quantity, order:pos_orders!inner(tenant_id, status, created_at, customer_profile_id)')
        .eq('order.tenant_id', ctx.tenantId)
        .eq('order.status', 'paid')
        .gte('order.created_at', isoCurrent),
    ]);

    const ordersCur = (ordersCurRes.data ?? []) as Array<{ id: string; total: number; created_at: string; customer_profile_id: string | null }>;
    const ordersPrev = (ordersPrevRes.data ?? []) as Array<{ id: string; total: number }>;

    const revCur = ordersCur.reduce((s, o) => s + Number(o.total), 0);
    const revPrev = ordersPrev.reduce((s, o) => s + Number(o.total), 0);

    setKpi({
      revenueCurrent: revCur,
      revenuePrevious: revPrev,
      ordersCurrent: ordersCur.length,
      ordersPrevious: ordersPrev.length,
      bookingsCurrent: (bookingsCurRes.data ?? []).length,
      bookingsPrevious: (bookingsPrevRes.data ?? []).length,
      newCustomersCurrent: (customersCurRes.data ?? []).length,
      newCustomersPrevious: (customersPrevRes.data ?? []).length,
      aovCurrent: ordersCur.length > 0 ? revCur / ordersCur.length : 0,
      aovPrevious: ordersPrev.length > 0 ? revPrev / ordersPrev.length : 0,
      activeMemberships: (membershipsRes.data ?? []).length,
    });

    const byDay = new Map<string, RevenuePoint>();
    for (let i = 0; i < days; i++) {
      const d = new Date(currentStart); d.setDate(currentStart.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      byDay.set(key, { date: key, revenue: 0, orders: 0 });
    }
    for (const o of ordersCur) {
      const key = o.created_at.slice(0, 10);
      const bucket = byDay.get(key);
      if (bucket) { bucket.revenue += Number(o.total); bucket.orders += 1; }
    }
    setSeries(Array.from(byDay.values()));

    const items = ((itemsRes.data ?? []) as any[]).filter((it) => it.kind === 'service' || it.kind === 'product');
    setTopServices(aggregateBy(items, 'service_id', 'name'));

    const staffIds = Array.from(new Set(items.map((it) => it.staff_id).filter(Boolean))) as string[];
    const staffMap = new Map<string, string>();
    if (staffIds.length > 0) {
      const { data: staffRows } = await supabase.from('staff').select('id, name').in('id', staffIds);
      for (const s of (staffRows ?? []) as Array<{ id: string; name: string }>) staffMap.set(s.id, s.name);
    }
    const staffRows: TopRow[] = staffIds.map((id) => {
      const rows = items.filter((it) => it.staff_id === id);
      return {
        id,
        name: staffMap.get(id) ?? 'Unassigned',
        count: rows.reduce((s, r) => s + Number(r.quantity ?? 0), 0),
        revenue: rows.reduce((s, r) => s + Number(r.total ?? 0), 0),
      };
    }).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
    setTopStaff(staffRows);

    const customerIds = Array.from(new Set(ordersCur.map((o) => o.customer_profile_id).filter(Boolean))) as string[];
    const customerMap = new Map<string, string>();
    if (customerIds.length > 0) {
      const { data: profileRows } = await supabase.from('profiles').select('id, full_name').in('id', customerIds);
      for (const p of (profileRows ?? []) as Array<{ id: string; full_name: string | null }>) customerMap.set(p.id, p.full_name ?? 'Customer');
    }
    const custRows: TopRow[] = customerIds.map((id) => {
      const rows = ordersCur.filter((o) => o.customer_profile_id === id);
      return {
        id,
        name: customerMap.get(id) ?? 'Customer',
        count: rows.length,
        revenue: rows.reduce((s, r) => s + Number(r.total), 0),
      };
    }).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
    setTopCustomers(custRows);
  }, [ctx, range]);

  useEffect(() => { load(); }, [load]);

  if (!ctx || !kpi) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const kpiCards = [
    { key: 'revenue', label: 'Revenue', icon: DollarSign, current: kpi.revenueCurrent, previous: kpi.revenuePrevious, format: (v: number) => currencyFmt.format(v) },
    { key: 'orders', label: 'Paid orders', icon: Sparkles, current: kpi.ordersCurrent, previous: kpi.ordersPrevious, format: (v: number) => v.toString() },
    { key: 'bookings', label: 'Bookings', icon: Calendar, current: kpi.bookingsCurrent, previous: kpi.bookingsPrevious, format: (v: number) => v.toString() },
    { key: 'aov', label: 'Avg order', icon: TrendingUp, current: kpi.aovCurrent, previous: kpi.aovPrevious, format: (v: number) => currencyFmt.format(v) },
    { key: 'newCust', label: 'New customers', icon: Users, current: kpi.newCustomersCurrent, previous: kpi.newCustomersPrevious, format: (v: number) => v.toString() },
    { key: 'members', label: 'Active members', icon: Award, current: kpi.activeMemberships, previous: null, format: (v: number) => v.toString() },
  ] as const;

  const maxRevenue = Math.max(1, ...series.map((p) => p.revenue));

  return (
    <div className="p-8 space-y-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Insights</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Analytics</h1>
          <p className="text-sm text-neutral-500 mt-1">Revenue, bookings, and customer trends for {ctx.tenant.name}.</p>
        </div>
        <div className="inline-flex rounded-full border border-neutral-200 bg-white p-1 text-sm">
          {(['7d', '30d', '90d'] as RangeKey[]).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-3 py-1 rounded-full transition ${range === r ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}
            >
              {r === '7d' ? 'Last 7d' : r === '30d' ? 'Last 30d' : 'Last 90d'}
            </button>
          ))}
        </div>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const delta = card.previous !== null && card.previous !== undefined ? deltaPercent(card.current, card.previous) : null;
          return (
            <div key={card.key} className="rounded-2xl bg-white border border-neutral-200 p-4">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase tracking-widest text-neutral-500">{card.label}</p>
                <Icon className="w-3.5 h-3.5 text-neutral-400" />
              </div>
              <p className="mt-2 text-xl font-semibold text-neutral-900 tabular-nums">{card.format(card.current)}</p>
              {delta !== null && (
                <p className={`mt-1 text-[11px] inline-flex items-center gap-0.5 ${delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-red-600' : 'text-neutral-500'}`}>
                  {delta > 0 ? <TrendingUp className="w-3 h-3" /> : delta < 0 ? <TrendingDown className="w-3 h-3" /> : null}
                  {delta === 0 ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}% vs prev.`}
                </p>
              )}
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900">Revenue trend</p>
            <p className="text-xs text-neutral-500">Paid POS orders per day</p>
          </div>
          <p className="text-xs text-neutral-500">Peak: <span className="text-neutral-900 tabular-nums font-medium">{compactFmt.format(maxRevenue)}</span></p>
        </div>
        <div className="h-56 flex items-end gap-1">
          {series.map((point) => {
            const pct = (point.revenue / maxRevenue) * 100;
            return (
              <div key={point.date} className="flex-1 flex flex-col items-center justify-end gap-1 group relative">
                <div className="w-full rounded-t-md bg-gradient-to-t from-amber-400 to-amber-500 transition-all hover:from-amber-500 hover:to-amber-600" style={{ height: `${Math.max(2, pct)}%` }} />
                <div className="absolute -top-8 opacity-0 group-hover:opacity-100 transition pointer-events-none bg-neutral-900 text-white text-[10px] px-2 py-1 rounded whitespace-nowrap">
                  {new Date(point.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: {currencyFmt.format(point.revenue)}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-2 text-[10px] text-neutral-400">
          <span>{series[0] && new Date(series[0].date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
          <span>{series[series.length - 1] && new Date(series[series.length - 1].date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
        </div>
      </section>

      <section className="grid lg:grid-cols-3 gap-4">
        <TopList title="Top services" rows={topServices} valueFmt={(v) => currencyFmt.format(v)} unitLabel="units" />
        <TopList title="Top staff" rows={topStaff} valueFmt={(v) => currencyFmt.format(v)} unitLabel="services" />
        <TopList title="Top customers" rows={topCustomers} valueFmt={(v) => currencyFmt.format(v)} unitLabel="visits" />
      </section>

      <OccupancySection tenantId={ctx.tenantId} range={range} currencyFmt={currencyFmt} />
    </div>
  );
}

function deltaPercent(cur: number, prev: number): number {
  if (prev === 0) return cur > 0 ? 100 : 0;
  return ((cur - prev) / prev) * 100;
}

function aggregateBy(items: any[], idKey: string, nameKey: string): TopRow[] {
  const map = new Map<string, TopRow>();
  for (const it of items) {
    const id = String(it[idKey] ?? it[nameKey] ?? 'unknown');
    const existing = map.get(id);
    if (existing) {
      existing.count += Number(it.quantity ?? 0);
      existing.revenue += Number(it.total ?? 0);
    } else {
      map.set(id, { id, name: it[nameKey] ?? 'Unknown', count: Number(it.quantity ?? 0), revenue: Number(it.total ?? 0) });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
}

function TopList({ title, rows, valueFmt, unitLabel }: { title: string; rows: TopRow[]; valueFmt: (v: number) => string; unitLabel: string }) {
  const max = Math.max(1, ...rows.map((r) => r.revenue));
  return (
    <div className="rounded-2xl bg-white border border-neutral-200 p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-neutral-900">{title}</p>
        <Star className="w-3.5 h-3.5 text-neutral-300" />
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-neutral-500 text-center py-8">No data yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row, idx) => (
            <li key={row.id}>
              <div className="flex items-center justify-between text-sm mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-neutral-100 text-neutral-600 text-[10px] font-semibold flex items-center justify-center shrink-0">{idx + 1}</span>
                  <span className="truncate text-neutral-900">{row.name}</span>
                </div>
                <span className="text-neutral-900 font-medium tabular-nums">{valueFmt(row.revenue)}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                  <div className="h-full bg-neutral-900 rounded-full" style={{ width: `${(row.revenue / max) * 100}%` }} />
                </div>
                <span className="text-[10px] text-neutral-500 tabular-nums w-16 text-right">{row.count} {unitLabel}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface OccRow {
  staff_id: string;
  day: string;
  completed_count: number;
  confirmed_count: number;
  no_show_count: number;
  cancelled_count: number;
  booked_minutes: number;
  realized_revenue: number;
}

function OccupancySection({ tenantId, range, currencyFmt }: { tenantId: string; range: RangeKey; currencyFmt: Intl.NumberFormat }) {
  const [rows, setRows] = useState<OccRow[]>([]);
  const [staffNames, setStaffNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const days = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : 365;
    const start = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    setLoading(true);
    Promise.all([
      supabase.from("v_staff_daily_occupancy").select("*").eq("tenant_id", tenantId).gte("day", start).order("day", { ascending: false }).limit(1000),
      supabase.from("staff").select("id, name").eq("tenant_id", tenantId),
    ]).then(([occ, staff]) => {
      setRows((occ.data ?? []) as OccRow[]);
      const m = new Map<string, string>();
      for (const s of (staff.data ?? []) as { id: string; name: string }[]) m.set(s.id, s.name);
      setStaffNames(m);
      setLoading(false);
    });
  }, [tenantId, range]);

  const byStaff = useMemo(() => {
    const m = new Map<string, { staff_id: string; booked_minutes: number; completed: number; confirmed: number; no_shows: number; cancelled: number; revenue: number }>();
    for (const r of rows) {
      const cur = m.get(r.staff_id) ?? { staff_id: r.staff_id, booked_minutes: 0, completed: 0, confirmed: 0, no_shows: 0, cancelled: 0, revenue: 0 };
      cur.booked_minutes += Number(r.booked_minutes || 0);
      cur.completed += Number(r.completed_count || 0);
      cur.confirmed += Number(r.confirmed_count || 0);
      cur.no_shows += Number(r.no_show_count || 0);
      cur.cancelled += Number(r.cancelled_count || 0);
      cur.revenue += Number(r.realized_revenue || 0);
      m.set(r.staff_id, cur);
    }
    return Array.from(m.values()).sort((a, b) => b.booked_minutes - a.booked_minutes);
  }, [rows]);

  const totalMinutes = byStaff.reduce((s, r) => s + r.booked_minutes, 0);

  return (
    <section className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
      <div className="px-6 py-5 border-b border-neutral-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Staff occupancy</h2>
          <p className="text-xs text-neutral-500 mt-0.5">Booked time and outcomes over the current range.</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500">Total booked</p>
          <p className="text-sm font-semibold text-neutral-900 tabular-nums">{Math.round(totalMinutes / 60)}h</p>
        </div>
      </div>
      {loading ? (
        <div className="p-10 text-center text-sm text-neutral-500">Loading occupancy\u2026</div>
      ) : byStaff.length === 0 ? (
        <div className="p-10 text-center text-sm text-neutral-500">No bookings assigned to staff in this range.</div>
      ) : (
        <table className="w-full text-xs">
          <thead className="bg-neutral-50">
            <tr className="text-[10px] uppercase tracking-widest text-neutral-500">
              <th className="text-left px-5 py-2 font-medium">Staff</th>
              <th className="text-right px-3 py-2 font-medium">Booked hours</th>
              <th className="text-right px-3 py-2 font-medium">Completed</th>
              <th className="text-right px-3 py-2 font-medium">Confirmed</th>
              <th className="text-right px-3 py-2 font-medium">No-shows</th>
              <th className="text-right px-3 py-2 font-medium">Cancelled</th>
              <th className="text-right px-5 py-2 font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {byStaff.map((r) => (
              <tr key={r.staff_id} className="border-t border-neutral-50 hover:bg-neutral-50/40 transition">
                <td className="px-5 py-2 text-neutral-900 truncate max-w-[220px]">{staffNames.get(r.staff_id) ?? "Unknown"}</td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold text-neutral-900">{(r.booked_minutes / 60).toFixed(1)}h</td>
                <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{r.completed}</td>
                <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{r.confirmed}</td>
                <td className="px-3 py-2 text-right tabular-nums text-red-700">{r.no_shows}</td>
                <td className="px-3 py-2 text-right tabular-nums text-neutral-500">{r.cancelled}</td>
                <td className="px-5 py-2 text-right tabular-nums text-neutral-900">{currencyFmt.format(r.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
