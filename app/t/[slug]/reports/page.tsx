'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { writeAudit } from '@/lib/tenant-resolver';
import {
  ChevronLeft, ChevronRight, CalendarDays, CircleDollarSign, Receipt, CreditCard, HandCoins,
  Percent, RotateCcw, Loader2, Lock, Unlock, Printer, FileText, TrendingUp, Users,
} from 'lucide-react';

interface OrderItem {
  id: string;
  order_id: string;
  kind: string;
  name: string;
  staff_id: string | null;
  total: number;
}

interface Order {
  id: string;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  tip_total: number;
  total: number;
  status: string;
  staff_id: string | null;
  created_at: string;
  closed_at: string | null;
}

interface Payment {
  id: string;
  order_id: string;
  method: string;
  amount: number;
  created_at: string;
}

interface Booking {
  id: string;
  status: string;
  total_price: number | null;
  staff_id: string | null;
}

interface Close {
  id: string;
  close_date: string;
  gross_sales: number;
  discount_total: number;
  tax_total: number;
  tip_total: number;
  refunds_total: number;
  net_sales: number;
  payments_by_method: Record<string, number>;
  expected_cash: number;
  counted_cash: number;
  cash_variance: number;
  booking_count: number;
  order_count: number;
  notes: string | null;
  closed_at: string;
}

const METHOD_META: Record<string, { label: string; icon: React.ElementType; className: string }> = {
  cash: { label: 'Cash', icon: HandCoins, className: 'text-emerald-700' },
  card: { label: 'Card', icon: CreditCard, className: 'text-blue-700' },
  bank_transfer: { label: 'Bank transfer', icon: CreditCard, className: 'text-neutral-700' },
  gift_card: { label: 'Gift card', icon: Receipt, className: 'text-amber-700' },
  loyalty_points: { label: 'Loyalty points', icon: TrendingUp, className: 'text-purple-700' },
  other: { label: 'Other', icon: CircleDollarSign, className: 'text-neutral-700' },
};

function methodMeta(m: string) { return METHOD_META[m] ?? { label: m, icon: CircleDollarSign, className: 'text-neutral-700' }; }

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function TenantReportsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [staffMap, setStaffMap] = useState<Map<string, string>>(new Map());
  const [existingClose, setExistingClose] = useState<Close | null>(null);
  const [recentCloses, setRecentCloses] = useState<Close[]>([]);
  const [countedCash, setCountedCash] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const currency = ctx?.tenant.default_currency ?? 'USD';
  const currencyFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency }), [currency]);

  const load = useCallback(async () => {
    if (!ctx) return;
    setLoading(true);
    const startIso = `${selectedDate}T00:00:00.000Z`;
    const endIso = `${selectedDate}T23:59:59.999Z`;

    const branchFilter = ctx.branchId;
    const [ordersRes, staffRes, closeRes, recentRes, bookingRes] = await Promise.all([
      (() => {
        let q = supabase.from('pos_orders')
          .select('id, subtotal, discount_total, tax_total, tip_total, total, status, staff_id, created_at, closed_at')
          .eq('tenant_id', ctx.tenantId)
          .gte('created_at', startIso).lte('created_at', endIso);
        if (branchFilter) q = q.eq('branch_id', branchFilter);
        return q;
      })(),
      (() => {
        let q = supabase.from('staff').select('id, name').eq('tenant_id', ctx.tenantId);
        if (branchFilter) q = q.or(`branch_id.eq.${branchFilter},branch_id.is.null`);
        return q;
      })(),
      supabase.from('daily_closes')
        .select('*').eq('tenant_id', ctx.tenantId).eq('close_date', selectedDate).maybeSingle(),
      supabase.from('daily_closes')
        .select('*').eq('tenant_id', ctx.tenantId).order('close_date', { ascending: false }).limit(15),
      (() => {
        let q = supabase.from('bookings')
          .select('id, status, total_price, staff_id')
          .eq('tenant_id', ctx.tenantId)
          .eq('booking_date', selectedDate);
        if (branchFilter) q = q.eq('branch_id', branchFilter);
        return q;
      })(),
    ]);

    const orderList = (ordersRes.data ?? []) as Order[];
    setOrders(orderList);
    const orderIds = orderList.map((o) => o.id);
    if (orderIds.length > 0) {
      const [itemsRes, paysRes] = await Promise.all([
        supabase.from('pos_order_items').select('id, order_id, kind, name, staff_id, total').in('order_id', orderIds),
        supabase.from('pos_payments').select('id, order_id, method, amount, created_at').in('order_id', orderIds),
      ]);
      setItems((itemsRes.data ?? []) as OrderItem[]);
      setPayments((paysRes.data ?? []) as Payment[]);
    } else {
      setItems([]); setPayments([]);
    }

    const nameMap = new Map<string, string>();
    for (const s of (staffRes.data ?? []) as any[]) nameMap.set(s.id, s.name);
    setStaffMap(nameMap);

    setBookings((bookingRes.data ?? []) as Booking[]);
    const close = (closeRes.data ?? null) as Close | null;
    setExistingClose(close);
    setRecentCloses((recentRes.data ?? []) as Close[]);
    if (close) {
      setCountedCash(String(close.counted_cash));
      setNotes(close.notes ?? '');
    } else {
      setCountedCash('');
      setNotes('');
    }
    setLoading(false);
  }, [ctx, selectedDate]);

  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const paidOrders = orders.filter((o) => o.status === 'paid');
    const refundedOrders = orders.filter((o) => o.status === 'refunded' || o.status === 'voided');

    let gross = 0, discount = 0, tax = 0, tips = 0, net = 0, refunds = 0;
    for (const o of paidOrders) {
      gross += Number(o.subtotal) + Number(o.tax_total);
      discount += Number(o.discount_total);
      tax += Number(o.tax_total);
      tips += Number(o.tip_total);
      net += Number(o.total);
    }
    for (const o of refundedOrders) {
      refunds += Number(o.total);
    }

    const byMethod: Record<string, number> = {};
    const paidOrderIds = new Set(paidOrders.map((o) => o.id));
    for (const p of payments) {
      if (!paidOrderIds.has(p.order_id)) continue;
      byMethod[p.method] = (byMethod[p.method] ?? 0) + Number(p.amount);
    }

    return {
      gross, discount, tax, tips, net, refunds,
      byMethod,
      orderCount: paidOrders.length,
      refundedCount: refundedOrders.length,
    };
  }, [orders, payments]);

  const categoryBreakdown = useMemo(() => {
    const paidOrderIds = new Set(orders.filter((o) => o.status === 'paid').map((o) => o.id));
    const byKind = new Map<string, { revenue: number; count: number }>();
    for (const it of items) {
      if (!paidOrderIds.has(it.order_id)) continue;
      const prev = byKind.get(it.kind) ?? { revenue: 0, count: 0 };
      prev.revenue += Number(it.total);
      prev.count += 1;
      byKind.set(it.kind, prev);
    }
    return Array.from(byKind.entries())
      .map(([kind, v]) => ({ kind, ...v }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [items, orders]);

  const staffLeaderboard = useMemo(() => {
    const paidOrderIds = new Set(orders.filter((o) => o.status === 'paid').map((o) => o.id));
    const byStaff = new Map<string, { revenue: number; orders: number; tips: number }>();
    for (const it of items) {
      if (!it.staff_id || !paidOrderIds.has(it.order_id)) continue;
      const prev = byStaff.get(it.staff_id) ?? { revenue: 0, orders: 0, tips: 0 };
      prev.revenue += Number(it.total);
      byStaff.set(it.staff_id, prev);
    }
    for (const o of orders) {
      if (o.status !== 'paid' || !o.staff_id || !Number(o.tip_total)) continue;
      const prev = byStaff.get(o.staff_id) ?? { revenue: 0, orders: 0, tips: 0 };
      prev.tips += Number(o.tip_total);
      prev.orders += 1;
      byStaff.set(o.staff_id, prev);
    }
    return Array.from(byStaff.entries())
      .map(([id, v]) => ({ id, name: staffMap.get(id) ?? 'Staff', ...v }))
      .sort((a, b) => (b.revenue + b.tips) - (a.revenue + a.tips));
  }, [items, orders, staffMap]);

  const bookingSummary = useMemo(() => {
    const summary = new Map<string, number>();
    for (const b of bookings) summary.set(b.status, (summary.get(b.status) ?? 0) + 1);
    return {
      total: bookings.length,
      byStatus: Array.from(summary.entries()),
    };
  }, [bookings]);

  const expectedCash = totals.byMethod.cash ?? 0;
  const cashVariance = Number(countedCash || 0) - expectedCash;

  async function saveClose() {
    if (!ctx) return;
    setSaving(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const payload = {
        tenant_id: ctx.tenantId,
        close_date: selectedDate,
        gross_sales: totals.gross,
        discount_total: totals.discount,
        tax_total: totals.tax,
        tip_total: totals.tips,
        refunds_total: totals.refunds,
        net_sales: totals.net,
        payments_by_method: totals.byMethod,
        expected_cash: expectedCash,
        counted_cash: Number(countedCash || 0),
        cash_variance: cashVariance,
        booking_count: bookingSummary.total,
        order_count: totals.orderCount,
        notes: notes.trim() || null,
        closed_by: sess.user?.id ?? null,
      };

      if (existingClose) {
        const { error } = await supabase.from('daily_closes').update(payload).eq('id', existingClose.id).eq('tenant_id', ctx.tenantId);
        if (error) throw error;
        await writeAudit({ tenantId: ctx.tenantId, action: 'reports.close.updated', entityType: 'daily_close', entityId: existingClose.id, after: { close_date: selectedDate, variance: cashVariance } });
        toast({ title: 'Close updated' });
      } else {
        const { data, error } = await supabase.from('daily_closes').insert(payload).select('id').single();
        if (error) throw error;
        await writeAudit({ tenantId: ctx.tenantId, action: 'reports.close.locked', entityType: 'daily_close', entityId: data.id, after: { close_date: selectedDate, variance: cashVariance } });
        toast({ title: 'Day closed', description: `${selectedDate} · Variance ${currencyFmt.format(cashVariance)}` });
      }
      load();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  async function reopenClose() {
    if (!ctx || !existingClose) return;
    if (!confirm('Reopen this close? The record will be removed and you can save a new one.')) return;
    const { error } = await supabase.from('daily_closes').delete().eq('id', existingClose.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'reports.close.reopened', entityType: 'daily_close', entityId: existingClose.id });
    toast({ title: 'Close reopened' });
    load();
  }

  if (!ctx || loading) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const isToday = selectedDate === new Date().toISOString().slice(0, 10);

  return (
    <div className="p-8 space-y-6 print:p-0">
      <header className="flex items-center justify-between flex-wrap gap-3 print:hidden">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Finance</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Daily reports & close</h1>
          <p className="text-sm text-neutral-500 mt-1">One report per day. Reconcile cash and lock the books.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-neutral-200 bg-white overflow-hidden">
            <button onClick={() => setSelectedDate(shiftDate(selectedDate, -1))} className="px-3 py-2 hover:bg-neutral-50 transition"><ChevronLeft className="w-4 h-4" /></button>
            <div className="flex items-center gap-2 px-3 py-2 border-x border-neutral-200">
              <CalendarDays className="w-3.5 h-3.5 text-neutral-500" />
              <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="text-sm bg-transparent outline-none tabular-nums" />
            </div>
            <button onClick={() => setSelectedDate(shiftDate(selectedDate, 1))} disabled={isToday} className="px-3 py-2 hover:bg-neutral-50 transition disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <Button variant="outline" onClick={() => setSelectedDate(new Date().toISOString().slice(0, 10))}>Today</Button>
          <Button variant="outline" onClick={() => window.print()}><Printer className="w-3.5 h-3.5 mr-1" /> Print</Button>
        </div>
      </header>

      <div className="rounded-2xl bg-white border border-neutral-200 p-4 flex items-center justify-between flex-wrap gap-3 print:border-none print:p-0">
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${existingClose ? 'bg-emerald-50' : 'bg-neutral-100'}`}>
            {existingClose ? <Lock className="w-4 h-4 text-emerald-700" /> : <Unlock className="w-4 h-4 text-neutral-500" />}
          </div>
          <div>
            <p className="text-sm font-semibold text-neutral-900">{new Date(selectedDate + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
            <p className="text-xs text-neutral-500">
              {existingClose
                ? `Closed ${new Date(existingClose.closed_at).toLocaleString()}`
                : 'Open — reconcile cash below to close the day.'}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500">Net sales</p>
          <p className="text-2xl font-semibold text-neutral-900 tabular-nums">{currencyFmt.format(totals.net)}</p>
        </div>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <KpiCard label="Gross" value={currencyFmt.format(totals.gross)} />
        <KpiCard label="Discounts" value={currencyFmt.format(totals.discount)} tone="negative" />
        <KpiCard label="Tax" value={currencyFmt.format(totals.tax)} />
        <KpiCard label="Tips" value={currencyFmt.format(totals.tips)} tone="positive" />
        <KpiCard label="Refunds" value={currencyFmt.format(totals.refunds)} tone="negative" />
        <KpiCard label="Orders" value={totals.orderCount.toString()} />
      </section>

      <div className="grid lg:grid-cols-3 gap-4">
        <section className="rounded-2xl bg-white border border-neutral-200">
          <div className="p-5 border-b border-neutral-100">
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><CreditCard className="w-4 h-4 text-neutral-400" /> Payment methods</p>
          </div>
          {Object.keys(totals.byMethod).length === 0 ? (
            <p className="text-center py-8 text-sm text-neutral-500">No payments recorded.</p>
          ) : (
            <ul className="divide-y divide-neutral-50">
              {Object.entries(totals.byMethod).sort((a, b) => b[1] - a[1]).map(([method, amount]) => {
                const meta = methodMeta(method);
                const Icon = meta.icon;
                const pct = totals.net > 0 ? (amount / totals.net) * 100 : 0;
                return (
                  <li key={method} className="px-5 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg bg-neutral-50 flex items-center justify-center ${meta.className}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <p className="text-sm text-neutral-900">{meta.label}</p>
                        <p className="text-[10px] uppercase tracking-widest text-neutral-500 tabular-nums">{pct.toFixed(1)}%</p>
                      </div>
                    </div>
                    <p className="text-sm font-semibold tabular-nums text-neutral-900">{currencyFmt.format(amount)}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-neutral-200">
          <div className="p-5 border-b border-neutral-100">
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Percent className="w-4 h-4 text-neutral-400" /> Sales by category</p>
          </div>
          {categoryBreakdown.length === 0 ? (
            <p className="text-center py-8 text-sm text-neutral-500">No sales yet.</p>
          ) : (
            <ul className="divide-y divide-neutral-50">
              {categoryBreakdown.map((c) => {
                const pct = totals.net > 0 ? (c.revenue / totals.net) * 100 : 0;
                return (
                  <li key={c.kind} className="px-5 py-3">
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-sm text-neutral-900 capitalize">{c.kind.replace(/_/g, ' ')}</p>
                      <p className="text-sm font-semibold tabular-nums text-neutral-900">{currencyFmt.format(c.revenue)}</p>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-neutral-500">
                      <span>{c.count} line{c.count === 1 ? '' : 's'}</span>
                      <span className="tabular-nums">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="mt-1 h-1 bg-neutral-100 rounded-full overflow-hidden">
                      <div className="h-full bg-neutral-900 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-neutral-200">
          <div className="p-5 border-b border-neutral-100">
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><CalendarDays className="w-4 h-4 text-neutral-400" /> Bookings today</p>
          </div>
          <div className="p-5 space-y-3">
            <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between">
              <p className="text-xs uppercase tracking-widest text-neutral-500">Total</p>
              <p className="text-lg font-semibold tabular-nums text-neutral-900">{bookingSummary.total}</p>
            </div>
            {bookingSummary.byStatus.length === 0 ? (
              <p className="text-center py-4 text-sm text-neutral-500">No bookings scheduled.</p>
            ) : (
              bookingSummary.byStatus.map(([status, count]) => (
                <div key={status} className="flex items-center justify-between text-sm">
                  <span className="capitalize text-neutral-600">{status.replace(/_/g, ' ')}</span>
                  <span className="tabular-nums text-neutral-900 font-medium">{count}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-2xl bg-white border border-neutral-200">
        <div className="p-5 border-b border-neutral-100 flex items-center justify-between">
          <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Users className="w-4 h-4 text-neutral-400" /> Staff performance</p>
          <p className="text-xs text-neutral-500">{staffLeaderboard.length} staff active today</p>
        </div>
        {staffLeaderboard.length === 0 ? (
          <p className="text-center py-8 text-sm text-neutral-500">No staff-attributed sales.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
              <tr>
                <th className="text-left px-5 py-2 font-medium">Staff</th>
                <th className="text-right px-5 py-2 font-medium">Revenue</th>
                <th className="text-right px-5 py-2 font-medium">Tips</th>
                <th className="text-right px-5 py-2 font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {staffLeaderboard.map((s) => (
                <tr key={s.id} className="border-t border-neutral-50">
                  <td className="px-5 py-2 text-neutral-900">{s.name}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-neutral-900">{currencyFmt.format(s.revenue)}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-neutral-600">{currencyFmt.format(s.tips)}</td>
                  <td className="px-5 py-2 text-right tabular-nums font-semibold text-neutral-900">{currencyFmt.format(s.revenue + s.tips)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5 print:hidden">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><HandCoins className="w-4 h-4 text-neutral-400" /> Cash reconciliation</p>
            <p className="text-xs text-neutral-500 mt-0.5">Count the drawer, log the variance, lock the day.</p>
          </div>
          {existingClose && (
            <button onClick={reopenClose} className="text-xs text-red-600 hover:underline inline-flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Reopen day
            </button>
          )}
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-4">
            <p className="text-[10px] uppercase tracking-widest text-neutral-500">Expected cash</p>
            <p className="mt-2 text-xl font-semibold tabular-nums text-neutral-900">{currencyFmt.format(expectedCash)}</p>
            <p className="text-[11px] text-neutral-500 mt-1">Sum of cash payments taken today.</p>
          </div>
          <div className="rounded-xl border border-neutral-200 p-4">
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Counted cash</span>
              <Input
                type="number" step="0.01" min={0}
                value={countedCash} onChange={(e) => setCountedCash(e.target.value)}
                placeholder="0.00"
                className="mt-1 text-xl font-semibold tabular-nums h-11"
                disabled={!!existingClose}
              />
            </label>
            <p className="text-[11px] text-neutral-500 mt-1">Amount physically counted in the drawer.</p>
          </div>
          <div className={`rounded-xl border p-4 ${Math.abs(cashVariance) < 0.005 ? 'bg-emerald-50 border-emerald-200' : cashVariance > 0 ? 'bg-blue-50 border-blue-200' : 'bg-red-50 border-red-200'}`}>
            <p className={`text-[10px] uppercase tracking-widest ${Math.abs(cashVariance) < 0.005 ? 'text-emerald-700' : cashVariance > 0 ? 'text-blue-700' : 'text-red-700'}`}>Variance</p>
            <p className="mt-2 text-xl font-semibold tabular-nums text-neutral-900">
              {cashVariance >= 0 ? '+' : ''}{currencyFmt.format(cashVariance)}
            </p>
            <p className="text-[11px] text-neutral-600 mt-1">
              {Math.abs(cashVariance) < 0.005 ? 'Drawer balances.' : cashVariance > 0 ? 'Over. Log a note explaining.' : 'Short. Investigate before closing.'}
            </p>
          </div>
        </div>
        <label className="block mt-4">
          <span className="text-[10px] uppercase tracking-widest text-neutral-500">Notes</span>
          <Textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything worth remembering about today's numbers?"
            disabled={!!existingClose}
            className="mt-1"
          />
        </label>
        <div className="flex justify-end mt-4 gap-2 pt-3 border-t border-neutral-100">
          <Button onClick={saveClose} disabled={saving} className={`${existingClose ? 'bg-neutral-900 hover:bg-neutral-800' : 'bg-emerald-600 hover:bg-emerald-700'} text-white`}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Lock className="w-3.5 h-3.5 mr-1" />}
            {existingClose ? 'Update close' : 'Lock the day'}
          </Button>
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 print:hidden">
        <div className="p-5 border-b border-neutral-100">
          <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><FileText className="w-4 h-4 text-neutral-400" /> Recent closes</p>
        </div>
        {recentCloses.length === 0 ? (
          <p className="text-center py-10 text-sm text-neutral-500">No closes yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
              <tr>
                <th className="text-left px-5 py-2 font-medium">Date</th>
                <th className="text-right px-5 py-2 font-medium">Orders</th>
                <th className="text-right px-5 py-2 font-medium">Net</th>
                <th className="text-right px-5 py-2 font-medium">Variance</th>
                <th className="text-right px-5 py-2 font-medium">Closed</th>
              </tr>
            </thead>
            <tbody>
              {recentCloses.map((c) => (
                <tr key={c.id} onClick={() => setSelectedDate(c.close_date)} className="border-t border-neutral-50 hover:bg-neutral-50/60 transition cursor-pointer">
                  <td className="px-5 py-2 text-neutral-900 tabular-nums">{c.close_date}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-neutral-600">{c.order_count}</td>
                  <td className="px-5 py-2 text-right tabular-nums font-semibold text-neutral-900">{currencyFmt.format(Number(c.net_sales))}</td>
                  <td className={`px-5 py-2 text-right tabular-nums ${Math.abs(Number(c.cash_variance)) < 0.005 ? 'text-emerald-700' : Number(c.cash_variance) > 0 ? 'text-blue-700' : 'text-red-700'}`}>
                    {Number(c.cash_variance) >= 0 ? '+' : ''}{currencyFmt.format(Number(c.cash_variance))}
                  </td>
                  <td className="px-5 py-2 text-right text-xs text-neutral-500">{new Date(c.closed_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function KpiCard({ label, value, tone }: { label: string; value: string; tone?: 'positive' | 'negative' }) {
  return (
    <div className="rounded-2xl bg-white border border-neutral-200 p-4">
      <p className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</p>
      <p className={`mt-2 text-lg font-semibold tabular-nums ${tone === 'negative' ? 'text-red-700' : tone === 'positive' ? 'text-emerald-700' : 'text-neutral-900'}`}>
        {value}
      </p>
    </div>
  );
}
