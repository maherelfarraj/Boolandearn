'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { writeAudit } from '@/lib/tenant-resolver';
import { Wallet, Users, DollarSign, Plus, Trash2, Play, Loader2, CheckCircle2, Clock, FileText, X, TrendingUp, ChevronRight } from 'lucide-react';

type RuleKind = 'service' | 'product' | 'both';
type RateType = 'percent' | 'fixed';

interface Rule {
  id: string;
  staff_id: string | null;
  service_id: string | null;
  kind: RuleKind;
  rate_type: RateType;
  rate_value: number;
  is_active: boolean;
}

interface StaffOption { id: string; name: string }
interface ServiceOption { id: string; name: string }

interface LedgerRow {
  id: string;
  staff_id: string;
  source_type: 'booking' | 'pos_service' | 'pos_tip' | 'manual';
  source_id: string | null;
  base_amount: number;
  rate_type: 'percent' | 'fixed';
  rate_value: number;
  amount: number;
  status: 'pending' | 'paid' | 'void';
  notes: string | null;
  earned_at: string;
  paid_at: string | null;
}

interface Payout {
  id: string;
  staff_id: string;
  period_start: string;
  period_end: string;
  service_revenue: number;
  product_revenue: number;
  service_commission: number;
  product_commission: number;
  tips_total: number;
  adjustments: number;
  gross_total: number;
  net_total: number;
  status: 'draft' | 'approved' | 'paid';
  notes: string | null;
  paid_at: string | null;
  created_at: string;
}

interface StaffPreview {
  staff_id: string;
  staff_name: string;
  service_revenue: number;
  product_revenue: number;
  service_commission: number;
  product_commission: number;
  tips: number;
  lineItems: PreviewLine[];
}

interface PreviewLine {
  source: 'booking' | 'pos_order_item';
  source_id: string;
  service_id: string | null;
  description: string;
  revenue: number;
  commission_rate: number;
  commission_amount: number;
  kind: 'service' | 'product';
}

const STATUS_META: Record<Payout['status'], { label: string; className: string; icon: React.ElementType }> = {
  draft: { label: 'Draft', className: 'bg-neutral-100 text-neutral-700', icon: FileText },
  approved: { label: 'Approved', className: 'bg-blue-50 text-blue-700', icon: Clock },
  paid: { label: 'Paid', className: 'bg-emerald-50 text-emerald-700', icon: CheckCircle2 },
};

export default function TenantCommissionsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [payouts, setPayouts] = useState<Payout[] | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ledgerBusy, setLedgerBusy] = useState<string | null>(null);

  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<Rule | null>(null);
  const [detailPayout, setDetailPayout] = useState<Payout | null>(null);
  const [detailLines, setDetailLines] = useState<any[]>([]);

  const [periodStart, setPeriodStart] = useState<string>(() => {
    const d = new Date(); d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [periodEnd, setPeriodEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [previews, setPreviews] = useState<StaffPreview[] | null>(null);
  const [computing, setComputing] = useState(false);
  const [generating, setGenerating] = useState(false);

  const currency = ctx?.tenant.default_currency ?? 'USD';
  const currencyFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency }), [currency]);

  const staffMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of staffList) m.set(s.id, s.name);
    return m;
  }, [staffList]);

  const serviceMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of services) m.set(s.id, s.name);
    return m;
  }, [services]);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [rulesRes, staffRes, svcRes, payoutRes, ledgerRes] = await Promise.all([
      supabase.from('commission_rules').select('*').eq('tenant_id', ctx.tenantId).order('created_at', { ascending: false }),
      supabase.from('staff').select('id, name').eq('tenant_id', ctx.tenantId).eq('is_active', true).order('name'),
      supabase.from('services').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
      supabase.from('payouts').select('*').eq('tenant_id', ctx.tenantId).order('period_end', { ascending: false }).limit(30),
      supabase.from('staff_commissions_ledger').select('*').eq('tenant_id', ctx.tenantId).order('earned_at', { ascending: false }).limit(200),
    ]);
    setRules((rulesRes.data ?? []) as Rule[]);
    setStaffList((staffRes.data ?? []) as StaffOption[]);
    setServices((svcRes.data ?? []) as ServiceOption[]);
    setPayouts((payoutRes.data ?? []) as Payout[]);
    setLedger((ledgerRes.data ?? []) as LedgerRow[]);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  async function markLedgerPaid(row: LedgerRow) {
    if (!ctx) return;
    setLedgerBusy(row.id);
    const { error } = await supabase
      .from('staff_commissions_ledger')
      .update({ status: 'paid', paid_at: new Date().toISOString() })
      .eq('id', row.id)
      .eq('tenant_id', ctx.tenantId);
    setLedgerBusy(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    setLedger((prev) => prev.map((l) => (l.id === row.id ? { ...l, status: 'paid', paid_at: new Date().toISOString() } : l)));
    toast({ title: 'Marked paid', description: 'Ledger entry updated.' });
  }

  function resolveRate(staffId: string, serviceId: string | null, kind: 'service' | 'product'): { rate_type: RateType; rate_value: number } | null {
    if (!rules) return null;
    const active = rules.filter((r) => r.is_active && (r.kind === kind || r.kind === 'both'));
    const staffAndService = active.find((r) => r.staff_id === staffId && r.service_id === serviceId && serviceId !== null);
    if (staffAndService) return { rate_type: staffAndService.rate_type, rate_value: Number(staffAndService.rate_value) };
    const staffOnly = active.find((r) => r.staff_id === staffId && r.service_id === null);
    if (staffOnly) return { rate_type: staffOnly.rate_type, rate_value: Number(staffOnly.rate_value) };
    const serviceOnly = active.find((r) => r.staff_id === null && r.service_id === serviceId && serviceId !== null);
    if (serviceOnly) return { rate_type: serviceOnly.rate_type, rate_value: Number(serviceOnly.rate_value) };
    const tenantDefault = active.find((r) => r.staff_id === null && r.service_id === null);
    if (tenantDefault) return { rate_type: tenantDefault.rate_type, rate_value: Number(tenantDefault.rate_value) };
    return null;
  }

  function computeCommission(revenue: number, rate: { rate_type: RateType; rate_value: number } | null): number {
    if (!rate || revenue <= 0) return 0;
    if (rate.rate_type === 'percent') return Math.max(0, revenue * (rate.rate_value / 100));
    return Math.max(0, rate.rate_value);
  }

  const compute = useCallback(async () => {
    if (!ctx) return;
    setComputing(true);
    try {
      const startIso = `${periodStart}T00:00:00.000Z`;
      const endIso = `${periodEnd}T23:59:59.999Z`;

      const branchFilter = ctx.branchId;
      const [bookingsRes, orderItemsRes, ordersRes] = await Promise.all([
        (() => {
          let q = supabase
            .from('bookings')
            .select('id, staff_id, service_id, total_price, booking_date, status, service:services(name)')
            .eq('tenant_id', ctx.tenantId)
            .in('status', ['confirmed', 'completed'])
            .gte('booking_date', periodStart)
            .lte('booking_date', periodEnd)
            .not('staff_id', 'is', null);
          if (branchFilter) q = q.eq('branch_id', branchFilter);
          return q;
        })(),
        (() => {
          let q = supabase
            .from('pos_order_items')
            .select('id, kind, name, service_id, staff_id, total, order:pos_orders!inner(tenant_id, branch_id, status, created_at)')
            .eq('order.tenant_id', ctx.tenantId)
            .eq('order.status', 'paid')
            .gte('order.created_at', startIso)
            .lte('order.created_at', endIso)
            .not('staff_id', 'is', null);
          if (branchFilter) q = q.eq('order.branch_id', branchFilter);
          return q;
        })(),
        (() => {
          let q = supabase
            .from('pos_orders')
            .select('id, staff_id, tip_total, created_at')
            .eq('tenant_id', ctx.tenantId)
            .eq('status', 'paid')
            .gte('created_at', startIso)
            .lte('created_at', endIso)
            .not('staff_id', 'is', null);
          if (branchFilter) q = q.eq('branch_id', branchFilter);
          return q;
        })(),
      ]);

      const byStaff = new Map<string, StaffPreview>();
      const ensure = (id: string): StaffPreview => {
        let p = byStaff.get(id);
        if (!p) {
          p = {
            staff_id: id,
            staff_name: staffMap.get(id) ?? 'Staff',
            service_revenue: 0, product_revenue: 0,
            service_commission: 0, product_commission: 0,
            tips: 0, lineItems: [],
          };
          byStaff.set(id, p);
        }
        return p;
      };

      for (const b of (bookingsRes.data ?? []) as any[]) {
        if (!b.staff_id) continue;
        const revenue = Number(b.total_price ?? 0);
        if (revenue <= 0) continue;
        const rate = resolveRate(b.staff_id, b.service_id, 'service');
        const commission = computeCommission(revenue, rate);
        const p = ensure(b.staff_id);
        p.service_revenue += revenue;
        p.service_commission += commission;
        p.lineItems.push({
          source: 'booking', source_id: b.id, service_id: b.service_id,
          description: `Booking · ${b.service?.name ?? 'Service'} · ${b.booking_date}`,
          revenue, commission_rate: rate?.rate_value ?? 0,
          commission_amount: commission, kind: 'service',
        });
      }

      for (const it of (orderItemsRes.data ?? []) as any[]) {
        if (!it.staff_id) continue;
        const revenue = Number(it.total ?? 0);
        if (revenue <= 0) continue;
        const kind: 'service' | 'product' = it.kind === 'product' ? 'product' : 'service';
        const rate = resolveRate(it.staff_id, it.service_id ?? null, kind);
        const commission = computeCommission(revenue, rate);
        const p = ensure(it.staff_id);
        if (kind === 'service') { p.service_revenue += revenue; p.service_commission += commission; }
        else { p.product_revenue += revenue; p.product_commission += commission; }
        p.lineItems.push({
          source: 'pos_order_item', source_id: it.id, service_id: it.service_id ?? null,
          description: `POS · ${it.name}`,
          revenue, commission_rate: rate?.rate_value ?? 0,
          commission_amount: commission, kind,
        });
      }

      for (const o of (ordersRes.data ?? []) as any[]) {
        if (!o.staff_id || !Number(o.tip_total)) continue;
        const p = ensure(o.staff_id);
        p.tips += Number(o.tip_total);
      }

      const sorted = Array.from(byStaff.values()).sort((a, b) =>
        (b.service_commission + b.product_commission + b.tips) - (a.service_commission + a.product_commission + a.tips)
      );
      setPreviews(sorted);
      if (sorted.length === 0) toast({ title: 'No commissionable revenue', description: 'No bookings or POS sales in the period.' });
    } catch (err: any) {
      toast({ title: 'Compute failed', description: err.message, variant: 'destructive' });
    } finally {
      setComputing(false);
    }
  }, [ctx, periodStart, periodEnd, rules, staffMap, toast]);

  async function generatePayouts() {
    if (!ctx || !previews || previews.length === 0) return;
    setGenerating(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      for (const p of previews) {
        const gross = p.service_commission + p.product_commission + p.tips;
        const { data: payout, error } = await supabase.from('payouts').insert({
          tenant_id: ctx.tenantId,
          staff_id: p.staff_id,
          period_start: periodStart,
          period_end: periodEnd,
          service_revenue: p.service_revenue,
          product_revenue: p.product_revenue,
          service_commission: p.service_commission,
          product_commission: p.product_commission,
          tips_total: p.tips,
          adjustments: 0,
          gross_total: gross,
          net_total: gross,
          status: 'draft',
          created_by: sess.user?.id ?? null,
        }).select('id').single();
        if (error) throw error;

        if (p.lineItems.length > 0) {
          const { error: liErr } = await supabase.from('payout_line_items').insert(p.lineItems.map((li) => ({
            payout_id: payout.id,
            tenant_id: ctx.tenantId,
            source: li.source,
            source_id: li.source_id,
            service_id: li.service_id,
            description: li.description,
            revenue: li.revenue,
            commission_rate: li.commission_rate,
            commission_amount: li.commission_amount,
          })));
          if (liErr) throw liErr;
        }
        await writeAudit({ tenantId: ctx.tenantId, action: 'payout.created', entityType: 'payout', entityId: payout.id, after: { staff_id: p.staff_id, gross, period_start: periodStart, period_end: periodEnd } });
      }
      toast({ title: 'Payouts created', description: `${previews.length} staff · draft status.` });
      setPreviews(null);
      load();
    } catch (err: any) {
      toast({ title: 'Failed to create payouts', description: err.message, variant: 'destructive' });
    } finally {
      setGenerating(false);
    }
  }

  async function updatePayoutStatus(payout: Payout, status: Payout['status']) {
    if (!ctx) return;
    const update: any = { status };
    if (status === 'paid' && !payout.paid_at) update.paid_at = new Date().toISOString();
    const { error } = await supabase.from('payouts').update(update).eq('id', payout.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }

    if (status === 'paid') {
      await supabase.from('staff_commissions_ledger')
        .update({ status: 'paid', payout_id: payout.id, updated_at: new Date().toISOString() })
        .eq('staff_id', payout.staff_id)
        .eq('tenant_id', ctx.tenantId)
        .eq('status', 'pending')
        .gte('created_at', payout.period_start)
        .lte('created_at', payout.period_end + 'T23:59:59');
    }

    await writeAudit({ tenantId: ctx.tenantId, action: `payout.${status}`, entityType: 'payout', entityId: payout.id });
    toast({ title: `Marked ${STATUS_META[status].label.toLowerCase()}` });
    load();
  }

  async function deleteRule(id: string) {
    if (!ctx) return;
    if (!confirm('Delete this commission rule?')) return;
    const { error } = await supabase.from('commission_rules').delete().eq('id', id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  async function openDetail(payout: Payout) {
    setDetailPayout(payout);
    const { data } = await supabase.from('payout_line_items').select('*').eq('payout_id', payout.id).order('created_at');
    setDetailLines(data ?? []);
  }

  if (!ctx || !rules || !payouts) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const tenantDefault = rules.find((r) => r.staff_id === null && r.service_id === null);
  const totalStaffCommission = previews?.reduce((s, p) => s + p.service_commission + p.product_commission + p.tips, 0) ?? 0;

  return (
    <div className="p-8 space-y-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Finance</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Commissions & payouts</h1>
          <p className="text-sm text-neutral-500 mt-1">Automate what each staff member earns on services, retail, and tips.</p>
        </div>
      </header>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900">Commission rules</p>
            <p className="text-xs text-neutral-500 mt-0.5">
              Priority: staff + service &gt; staff-only &gt; service-only &gt; tenant default.
              {tenantDefault ? ` Default: ${tenantDefault.rate_type === 'percent' ? `${Number(tenantDefault.rate_value)}%` : currencyFmt.format(Number(tenantDefault.rate_value))}` : ' No default set.'}
            </p>
          </div>
          <Button onClick={() => { setEditingRule(null); setRuleDialogOpen(true); }} className="bg-neutral-900 hover:bg-neutral-800 text-white">
            <Plus className="w-4 h-4 mr-1" /> New rule
          </Button>
        </div>

        {rules.length === 0 ? (
          <p className="text-center py-8 text-sm text-neutral-500">
            Add a rule to start paying commissions. Tip: start with one tenant-wide default.
          </p>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-2">
            {rules.map((rule) => {
              const staffName = rule.staff_id ? staffMap.get(rule.staff_id) ?? 'Staff' : 'Any staff';
              const serviceName = rule.service_id ? serviceMap.get(rule.service_id) ?? 'Service' : 'All services';
              const rate = rule.rate_type === 'percent' ? `${Number(rule.rate_value)}%` : currencyFmt.format(Number(rule.rate_value));
              return (
                <div key={rule.id} className={`rounded-xl border p-3 ${rule.is_active ? 'border-neutral-200 bg-white' : 'border-neutral-100 bg-neutral-50 opacity-70'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-900 tabular-nums">{rate}</p>
                      <p className="text-[11px] text-neutral-500 mt-0.5 uppercase tracking-widest">{rule.kind}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => { setEditingRule(rule); setRuleDialogOpen(true); }} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:text-neutral-900">Edit</button>
                      <button onClick={() => deleteRule(rule.id)} className="p-1 rounded text-neutral-400 hover:text-red-600 hover:bg-red-50 transition">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-neutral-600 space-y-0.5">
                    <p><span className="text-neutral-400">Staff:</span> {staffName}</p>
                    <p><span className="text-neutral-400">Service:</span> {serviceName}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5">
        <div className="flex items-end justify-between flex-wrap gap-3 mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900">Run payroll</p>
            <p className="text-xs text-neutral-500 mt-0.5">Pick a period and preview commissions before creating payouts.</p>
          </div>
          <div className="flex items-end gap-2">
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500 block mb-1">Start</span>
              <Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="h-9 w-40" />
            </label>
            <label className="block">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500 block mb-1">End</span>
              <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="h-9 w-40" />
            </label>
            <Button onClick={compute} disabled={computing} className="h-9 bg-neutral-900 hover:bg-neutral-800 text-white">
              {computing ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Play className="w-3.5 h-3.5 mr-1" />}
              Compute
            </Button>
          </div>
        </div>

        {previews && previews.length > 0 && (
          <div>
            <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between mb-3">
              <div className="flex items-center gap-6 text-sm">
                <div><p className="text-[10px] uppercase tracking-widest text-neutral-500">Staff</p><p className="font-semibold text-neutral-900 tabular-nums">{previews.length}</p></div>
                <div><p className="text-[10px] uppercase tracking-widest text-neutral-500">Total commission + tips</p><p className="font-semibold text-neutral-900 tabular-nums">{currencyFmt.format(totalStaffCommission)}</p></div>
              </div>
              <Button onClick={generatePayouts} disabled={generating} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {generating ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Create {previews.length} payout{previews.length === 1 ? '' : 's'}
              </Button>
            </div>
            <table className="w-full text-sm">
              <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Staff</th>
                  <th className="text-right px-3 py-2 font-medium">Service rev.</th>
                  <th className="text-right px-3 py-2 font-medium">Product rev.</th>
                  <th className="text-right px-3 py-2 font-medium">Commission</th>
                  <th className="text-right px-3 py-2 font-medium">Tips</th>
                  <th className="text-right px-3 py-2 font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {previews.map((p) => {
                  const total = p.service_commission + p.product_commission + p.tips;
                  return (
                    <tr key={p.staff_id} className="border-t border-neutral-50">
                      <td className="px-3 py-2 text-neutral-900">{p.staff_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{currencyFmt.format(p.service_revenue)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{currencyFmt.format(p.product_revenue)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-neutral-900">{currencyFmt.format(p.service_commission + p.product_commission)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{currencyFmt.format(p.tips)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-neutral-900">{currencyFmt.format(total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {previews && previews.length === 0 && (
          <p className="text-center py-6 text-sm text-neutral-500">No commissionable revenue in this period.</p>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200">
        <div className="p-5 border-b border-neutral-100">
          <p className="text-sm font-semibold text-neutral-900">Payout history</p>
          <p className="text-xs text-neutral-500 mt-0.5">Latest 30 payouts. Click a row to inspect line items.</p>
        </div>
        {payouts.length === 0 ? (
          <div className="text-center py-16 text-sm text-neutral-500">
            <Wallet className="w-6 h-6 mx-auto text-neutral-300" />
            <p className="mt-3">No payouts yet. Compute a period above to create your first.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Period</th>
                <th className="text-left px-5 py-3 font-medium">Staff</th>
                <th className="text-right px-5 py-3 font-medium">Commission</th>
                <th className="text-right px-5 py-3 font-medium">Tips</th>
                <th className="text-right px-5 py-3 font-medium">Net</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="text-right px-5 py-3 font-medium w-40">Actions</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((p) => {
                const meta = STATUS_META[p.status];
                const Icon = meta.icon;
                return (
                  <tr key={p.id} onClick={() => openDetail(p)} className="border-t border-neutral-50 hover:bg-neutral-50/60 transition cursor-pointer">
                    <td className="px-5 py-3">
                      <p className="text-neutral-900 tabular-nums text-xs">{p.period_start} → {p.period_end}</p>
                      <p className="text-[10px] text-neutral-500">Created {new Date(p.created_at).toLocaleDateString()}</p>
                    </td>
                    <td className="px-5 py-3 text-neutral-900">{staffMap.get(p.staff_id) ?? 'Staff'}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-neutral-900">{currencyFmt.format(Number(p.service_commission) + Number(p.product_commission))}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-neutral-600">{currencyFmt.format(Number(p.tips_total))}</td>
                    <td className="px-5 py-3 text-right tabular-nums font-semibold text-neutral-900">{currencyFmt.format(Number(p.net_total))}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 text-[10px] uppercase tracking-widest px-2 py-1 rounded-full ${meta.className}`}>
                        <Icon className="w-3 h-3" /> {meta.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex gap-1">
                        {p.status === 'draft' && (
                          <button onClick={() => updatePayoutStatus(p, 'approved')} className="text-[10px] uppercase tracking-widest text-blue-700 hover:underline">Approve</button>
                        )}
                        {p.status === 'approved' && (
                          <button onClick={() => updatePayoutStatus(p, 'paid')} className="text-[10px] uppercase tracking-widest text-emerald-700 hover:underline">Mark paid</button>
                        )}
                        <ChevronRight className="w-3.5 h-3.5 text-neutral-300 self-center" />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        <div className="px-6 py-5 border-b border-neutral-200 flex flex-wrap gap-3 items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Accrual ledger</h2>
            <p className="text-xs text-neutral-500 mt-0.5">Every commission or tip earned by a staff member, latest first.</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-neutral-500">Pending</span>
            <span className="font-semibold text-neutral-900 tabular-nums">{currencyFmt.format(ledger.filter((l) => l.status === 'pending').reduce((sum, l) => sum + Number(l.amount), 0))}</span>
          </div>
        </div>
        {ledger.length === 0 ? (
          <div className="p-10 text-center text-sm text-neutral-500">No commissions or tips accrued yet. They'll appear here after completed bookings and paid POS orders.</div>
        ) : (
          <div className="max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-neutral-50 sticky top-0">
                <tr className="text-[10px] uppercase tracking-widest text-neutral-500">
                  <th className="text-left px-5 py-2 font-medium">Earned</th>
                  <th className="text-left px-3 py-2 font-medium">Staff</th>
                  <th className="text-left px-3 py-2 font-medium">Source</th>
                  <th className="text-right px-3 py-2 font-medium">Base</th>
                  <th className="text-right px-3 py-2 font-medium">Rate</th>
                  <th className="text-right px-3 py-2 font-medium">Amount</th>
                  <th className="text-left px-3 py-2 font-medium">Status</th>
                  <th className="text-right px-5 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((l) => {
                  const staffName = staffList.find((s) => s.id === l.staff_id)?.name ?? 'Unknown';
                  const rate = l.rate_type === 'percent' ? `${Number(l.rate_value).toFixed(1)}%` : currencyFmt.format(Number(l.rate_value));
                  const badgeCls = l.status === 'paid'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : l.status === 'void'
                    ? 'bg-neutral-50 text-neutral-500 border-neutral-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200';
                  return (
                    <tr key={l.id} className="border-t border-neutral-50 hover:bg-neutral-50/40 transition">
                      <td className="px-5 py-2 text-neutral-600 tabular-nums">{new Date(l.earned_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td>
                      <td className="px-3 py-2 text-neutral-900 truncate max-w-[180px]">{staffName}</td>
                      <td className="px-3 py-2 text-neutral-600 uppercase tracking-wider text-[10px]">{l.source_type.replace('_', ' ')}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{currencyFmt.format(Number(l.base_amount))}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-neutral-500">{rate}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-neutral-900">{currencyFmt.format(Number(l.amount))}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] uppercase tracking-widest ${badgeCls}`}>{l.status}</span>
                      </td>
                      <td className="px-5 py-2 text-right">
                        {l.status === 'pending' && (
                          <button
                            disabled={ledgerBusy === l.id}
                            onClick={() => markLedgerPaid(l)}
                            className="text-[10px] uppercase tracking-widest text-emerald-700 hover:underline disabled:opacity-50"
                          >
                            {ledgerBusy === l.id ? 'Saving…' : 'Mark paid'}
                          </button>
                        )}
                        {l.status === 'paid' && l.paid_at && (
                          <span className="text-[10px] uppercase tracking-widest text-neutral-400">
                            {new Date(l.paid_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RuleDialog
        open={ruleDialogOpen}
        onClose={() => setRuleDialogOpen(false)}
        editing={editingRule}
        tenantId={ctx.tenantId}
        staffList={staffList}
        services={services}
        onSaved={() => { setRuleDialogOpen(false); load(); }}
      />

      <Dialog open={!!detailPayout} onOpenChange={(o) => !o && setDetailPayout(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Payout detail</DialogTitle></DialogHeader>
          {detailPayout && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <MiniStat label="Service commission" value={currencyFmt.format(Number(detailPayout.service_commission))} />
                <MiniStat label="Product commission" value={currencyFmt.format(Number(detailPayout.product_commission))} />
                <MiniStat label="Tips" value={currencyFmt.format(Number(detailPayout.tips_total))} />
              </div>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-neutral-200">
                <table className="w-full text-xs">
                  <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100 bg-neutral-50/50">
                    <tr>
                      <th className="text-left px-3 py-2 font-medium">Item</th>
                      <th className="text-right px-3 py-2 font-medium">Revenue</th>
                      <th className="text-right px-3 py-2 font-medium">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailLines.map((li) => (
                      <tr key={li.id} className="border-t border-neutral-50">
                        <td className="px-3 py-2 text-neutral-800">{li.description}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-neutral-600">{currencyFmt.format(Number(li.revenue))}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-neutral-900">{currencyFmt.format(Number(li.commission_amount))}</td>
                      </tr>
                    ))}
                    {detailLines.length === 0 && (
                      <tr><td colSpan={3} className="text-center py-6 text-neutral-500">No line items.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between">
                <p className="text-xs text-neutral-500">Net payout</p>
                <p className="text-lg font-semibold tabular-nums text-neutral-900">{currencyFmt.format(Number(detailPayout.net_total))}</p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 p-3">
      <p className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</p>
      <p className="text-sm font-semibold text-neutral-900 tabular-nums mt-1">{value}</p>
    </div>
  );
}

function RuleDialog({
  open, onClose, editing, tenantId, staffList, services, onSaved,
}: {
  open: boolean; onClose: () => void; editing: Rule | null; tenantId: string;
  staffList: StaffOption[]; services: ServiceOption[]; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [staffId, setStaffId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [kind, setKind] = useState<RuleKind>('service');
  const [rateType, setRateType] = useState<RateType>('percent');
  const [rateValue, setRateValue] = useState('30');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setStaffId(editing.staff_id ?? '');
      setServiceId(editing.service_id ?? '');
      setKind(editing.kind); setRateType(editing.rate_type);
      setRateValue(String(editing.rate_value));
    } else {
      setStaffId(''); setServiceId(''); setKind('service'); setRateType('percent'); setRateValue('30');
    }
  }, [open, editing]);

  async function save() {
    setSaving(true);
    try {
      const payload = {
        tenant_id: tenantId,
        staff_id: staffId || null,
        service_id: serviceId || null,
        kind, rate_type: rateType,
        rate_value: Math.max(0, Number(rateValue) || 0),
      };
      if (editing) {
        const { error } = await supabase.from('commission_rules').update(payload).eq('id', editing.id).eq('tenant_id', tenantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('commission_rules').insert(payload);
        if (error) throw error;
      }
      toast({ title: editing ? 'Rule updated' : 'Rule created' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editing ? 'Edit commission rule' : 'New commission rule'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Staff</span>
              <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="">Any staff</option>
                {staffList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Service</span>
              <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="">All services</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Applies to</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as RuleKind)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="service">Services</option>
                <option value="product">Products</option>
                <option value="both">Both</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Type</span>
              <select value={rateType} onChange={(e) => setRateType(e.target.value as RateType)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="percent">Percent</option>
                <option value="fixed">Fixed</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">{rateType === 'percent' ? 'Value (%)' : 'Value'}</span>
              <Input type="number" min={0} step={0.01} value={rateValue} onChange={(e) => setRateValue(e.target.value)} />
            </label>
          </div>
          <p className="text-[11px] text-neutral-500">
            The most specific rule wins. Leave staff empty for a global rate, leave service empty for a role-wide rate.
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              {editing ? 'Save' : 'Create'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
