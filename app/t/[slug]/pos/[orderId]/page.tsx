'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { ArrowLeft, Printer, Building2, RotateCcw, Loader2, AlertTriangle } from 'lucide-react';

interface OrderItem {
  id: string;
  kind: string;
  name: string;
  quantity: number;
  unit_price: number;
  discount: number;
  total: number;
  staff: { name: string } | null;
}

interface OrderPayment {
  id: string;
  method: string;
  amount: number;
  reference: string | null;
  created_at: string;
}

interface OrderDetail {
  id: string;
  status: string;
  currency: string;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  tip_total: number;
  total: number;
  paid_total: number;
  balance_due: number;
  refunded_total: number;
  refunded_at: string | null;
  refund_reason: string | null;
  notes: string | null;
  created_at: string;
  closed_at: string | null;
  customer: { full_name: string | null; phone: string | null } | null;
  branch: { name: string; address_line_1: string | null; city: string | null; phone: string | null } | null;
  created_by: { full_name: string | null } | null;
  refunded_by: { full_name: string | null } | null;
}

export default function PosOrderReceiptPage() {
  const params = useParams<{ slug: string; orderId: string }>();
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [payments, setPayments] = useState<OrderPayment[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);

  const load = useCallback(async () => {
    const [orderRes, itemsRes, paymentsRes] = await Promise.all([
      supabase
        .from('pos_orders')
        .select(`
          id, status, currency, subtotal, discount_total, tax_total, tip_total,
          total, paid_total, balance_due, refunded_total, refunded_at, refund_reason,
          notes, created_at, closed_at,
          customer:profiles!pos_orders_customer_profile_id_fkey(full_name, phone),
          branch:branches(name, address_line_1, city, phone),
          created_by:profiles!pos_orders_created_by_fkey(full_name),
          refunded_by:profiles!pos_orders_refunded_by_fkey(full_name)
        `)
        .eq('id', params.orderId)
        .maybeSingle(),
      supabase
        .from('pos_order_items')
        .select('id, kind, name, quantity, unit_price, discount, total, staff:staff(name)')
        .eq('order_id', params.orderId)
        .order('sort_order'),
      supabase
        .from('pos_payments')
        .select('id, method, amount, reference, created_at')
        .eq('order_id', params.orderId)
        .order('created_at'),
    ]);
    if (!orderRes.data) { setNotFound(true); return; }
    setOrder(orderRes.data as unknown as OrderDetail);
    setItems((itemsRes.data ?? []) as unknown as OrderItem[]);
    setPayments((paymentsRes.data ?? []) as OrderPayment[]);
  }, [params.orderId]);

  useEffect(() => { load(); }, [load]);

  if (notFound) {
    return (
      <div className="p-8 max-w-md">
        <p className="text-sm text-neutral-500">Order not found.</p>
        {ctx && (
          <Link href={`/t/${ctx.tenant.slug}/pos`} className="mt-3 inline-flex items-center gap-1 text-sm text-neutral-900 underline underline-offset-4">
            <ArrowLeft className="w-3 h-3" /> Back to POS
          </Link>
        )}
      </div>
    );
  }

  if (!order || !ctx) {
    return <div className="p-8"><Skeleton className="h-96 max-w-2xl rounded-2xl" /></div>;
  }

  const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: order.currency || 'USD' });
  const refundable = order.status === 'paid' && Number(order.paid_total) - Number(order.refunded_total) > 0;
  const refundableAmount = Math.max(0, Number(order.paid_total) - Number(order.refunded_total));
  const isRefunded = order.status === 'refunded' || Number(order.refunded_total) > 0;

  return (
    <div className="p-8 max-w-3xl">
      <header className="flex items-center justify-between mb-6 print:hidden">
        <Link href={`/t/${ctx.tenant.slug}/pos`} className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:text-neutral-900">
          <ArrowLeft className="w-4 h-4" /> Back to POS
        </Link>
        <div className="flex items-center gap-2">
          {refundable && (
            <Button variant="outline" onClick={() => setRefundOpen(true)} className="text-red-700 border-red-200 hover:bg-red-50 hover:text-red-800">
              <RotateCcw className="w-4 h-4 mr-1" /> Issue refund
            </Button>
          )}
          <Button variant="ghost" onClick={() => window.print()}>
            <Printer className="w-4 h-4 mr-1" /> Print
          </Button>
        </div>
      </header>

      <article className="rounded-2xl bg-white border border-neutral-200 p-8 print:border-0 print:shadow-none print:p-0">
        <div className="flex items-start justify-between gap-6 pb-6 border-b border-neutral-200">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-neutral-100 overflow-hidden flex items-center justify-center">
              {ctx.tenant.logo_url ? (
                <img src={ctx.tenant.logo_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <Building2 className="w-5 h-5 text-neutral-500" />
              )}
            </div>
            <div>
              <p className="text-xs uppercase tracking-widest text-neutral-500">Receipt</p>
              <h1 className="text-xl font-semibold text-neutral-900 mt-0.5">{ctx.tenant.name}</h1>
              {order.branch && (
                <p className="text-xs text-neutral-500 mt-1">
                  {order.branch.name}
                  {order.branch.address_line_1 ? ` · ${order.branch.address_line_1}` : ''}
                  {order.branch.city ? `, ${order.branch.city}` : ''}
                </p>
              )}
              {order.branch?.phone && <p className="text-xs text-neutral-500">{order.branch.phone}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-widest text-neutral-500">Order</p>
            <p className="mt-0.5 text-sm font-mono">{order.id.slice(0, 8).toUpperCase()}</p>
            <p className="text-[10px] uppercase tracking-widest text-neutral-500 mt-2">Status</p>
            <p className={`mt-0.5 text-sm font-semibold uppercase tracking-widest ${order.status === 'paid' ? 'text-emerald-600' : order.status === 'void' ? 'text-red-600' : order.status === 'refunded' ? 'text-red-600' : 'text-neutral-700'}`}>{order.status}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 py-4 border-b border-neutral-100 text-xs">
          <div>
            <p className="uppercase tracking-widest text-neutral-500">Customer</p>
            <p className="mt-0.5 text-sm text-neutral-900">{order.customer?.full_name ?? 'Walk-in'}</p>
            {order.customer?.phone && <p className="text-neutral-500">{order.customer.phone}</p>}
          </div>
          <div className="text-right">
            <p className="uppercase tracking-widest text-neutral-500">Date</p>
            <p className="mt-0.5 text-sm text-neutral-900">{new Date(order.closed_at ?? order.created_at).toLocaleString()}</p>
            {order.created_by?.full_name && <p className="text-neutral-500">Cashier: {order.created_by.full_name}</p>}
          </div>
        </div>

        <table className="w-full text-sm mt-5">
          <thead>
            <tr className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
              <th className="text-left py-2 font-medium">Item</th>
              <th className="text-right py-2 font-medium w-16">Qty</th>
              <th className="text-right py-2 font-medium w-24">Price</th>
              <th className="text-right py-2 font-medium w-24">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-neutral-50">
                <td className="py-2.5">
                  <p className={`${it.kind === 'discount' ? 'text-amber-700' : 'text-neutral-900'}`}>{it.name}</p>
                  {it.staff?.name && <p className="text-[11px] text-neutral-500">with {it.staff.name}</p>}
                  {it.kind !== 'service' && <p className="text-[10px] uppercase tracking-widest text-neutral-400">{it.kind}</p>}
                </td>
                <td className="py-2.5 text-right tabular-nums text-neutral-700">{it.quantity}</td>
                <td className="py-2.5 text-right tabular-nums text-neutral-700">{currencyFmt.format(Number(it.unit_price))}</td>
                <td className="py-2.5 text-right tabular-nums font-medium text-neutral-900">{currencyFmt.format(Number(it.total))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 ml-auto max-w-xs space-y-1.5 text-sm">
          <TotalLine label="Subtotal" value={currencyFmt.format(Number(order.subtotal))} />
          {Number(order.discount_total) > 0 && <TotalLine label="Discount" value={`- ${currencyFmt.format(Number(order.discount_total))}`} tone="amber" />}
          {Number(order.tax_total) > 0 && <TotalLine label="Tax" value={currencyFmt.format(Number(order.tax_total))} />}
          {Number(order.tip_total) > 0 && <TotalLine label="Tip" value={currencyFmt.format(Number(order.tip_total))} />}
          <div className="border-t border-neutral-200 my-2" />
          <TotalLine label="Total" value={currencyFmt.format(Number(order.total))} tone="bold" />
          {Number(order.refunded_total) > 0 && (
            <TotalLine label="Refunded" value={`- ${currencyFmt.format(Number(order.refunded_total))}`} tone="red" />
          )}
        </div>

        <div className="mt-6 pt-4 border-t border-neutral-100">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500 mb-2">Payments</p>
          <ul className="space-y-1.5 text-sm">
            {payments.length === 0 ? (
              <li className="text-neutral-500 text-xs">No payments recorded.</li>
            ) : payments.map((p) => {
              const isRefund = Number(p.amount) < 0;
              return (
                <li key={p.id} className={`flex items-center justify-between ${isRefund ? 'text-red-700' : ''}`}>
                  <span className="capitalize">
                    {isRefund ? 'Refund · ' : ''}{p.method.replace('_', ' ')}
                    {p.reference && <span className="text-neutral-400 text-xs ml-2">· {p.reference}</span>}
                  </span>
                  <span className="tabular-nums font-medium">{currencyFmt.format(Number(p.amount))}</span>
                </li>
              );
            })}
          </ul>
        </div>

        {isRefunded && order.refunded_at && (
          <div className="mt-4 rounded-xl bg-red-50 border border-red-100 p-3 text-xs text-red-900 print:bg-white print:border-red-200">
            <p className="uppercase tracking-widest text-red-700 mb-1">Refund</p>
            <p>
              {currencyFmt.format(Number(order.refunded_total))} refunded on {new Date(order.refunded_at).toLocaleString()}
              {order.refunded_by?.full_name && ` by ${order.refunded_by.full_name}`}.
            </p>
            {order.refund_reason && <p className="mt-1">Reason: {order.refund_reason}</p>}
            {order.status === 'refunded' && (
              <p className="mt-2 text-[11px] text-red-700/80">
                Product stock and any earned loyalty points were automatically reversed.
              </p>
            )}
          </div>
        )}

        {order.notes && (
          <div className="mt-6 pt-4 border-t border-neutral-100 text-xs text-neutral-600">
            <p className="uppercase tracking-widest text-neutral-500 mb-1">Note</p>
            <p className="whitespace-pre-wrap">{order.notes}</p>
          </div>
        )}

        <div className="mt-8 pt-6 border-t border-neutral-100 text-center">
          <p className="text-xs text-neutral-500">Thank you for visiting {ctx.tenant.name}.</p>
          <p className="text-[10px] uppercase tracking-widest text-neutral-400 mt-2">
            Powered by Book&amp;Earn
          </p>
        </div>
      </article>

      <RefundDialog
        open={refundOpen}
        onClose={() => setRefundOpen(false)}
        order={order}
        payments={payments}
        maxAmount={refundableAmount}
        currencyFmt={currencyFmt}
        onSaved={() => { setRefundOpen(false); load(); toast({ title: 'Refund recorded' }); }}
      />
    </div>
  );
}

function RefundDialog({ open, onClose, order, payments, maxAmount, currencyFmt, onSaved }: {
  open: boolean; onClose: () => void;
  order: OrderDetail; payments: OrderPayment[]; maxAmount: number;
  currencyFmt: Intl.NumberFormat; onSaved: () => void;
}) {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [amount, setAmount] = useState(maxAmount.toFixed(2));
  const [method, setMethod] = useState<string>('cash');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setAmount(maxAmount.toFixed(2));
      setReason('');
      const dominant = [...payments].filter((p) => Number(p.amount) > 0).sort((a, b) => Number(b.amount) - Number(a.amount))[0];
      setMethod(dominant?.method ?? 'cash');
    }
  }, [open, maxAmount, payments]);

  async function submit() {
    if (!ctx) return;
    const value = parseFloat(amount);
    if (!Number.isFinite(value) || value <= 0) { toast({ title: 'Enter a valid amount', variant: 'destructive' }); return; }
    if (value > maxAmount + 0.005) { toast({ title: 'Cannot exceed remaining paid amount', variant: 'destructive' }); return; }

    setSaving(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const { error: refundErr } = await supabase.from('pos_refunds').insert({
        tenant_id: ctx.tenantId,
        order_id: order.id,
        amount: value,
        method,
        reason: reason.trim() || null,
        created_by: sess.user?.id ?? null,
      });
      if (refundErr) throw refundErr;

      const { error: payErr } = await supabase.from('pos_payments').insert({
        tenant_id: ctx.tenantId,
        order_id: order.id,
        method,
        amount: -value,
        reference: reason ? `refund: ${reason.slice(0, 80)}` : 'refund',
        created_by: sess.user?.id ?? null,
      });
      if (payErr) throw payErr;

      const newRefunded = Number(order.refunded_total) + value;
      const newPaid = Math.max(0, Number(order.paid_total) - value);
      const remaining = Number(order.paid_total) - newRefunded;
      const nextStatus = remaining < 0.005 ? 'refunded' : 'paid';

      const { error: ordErr } = await supabase.from('pos_orders')
        .update({
          refunded_total: newRefunded,
          refunded_at: new Date().toISOString(),
          refunded_by: sess.user?.id ?? null,
          refund_reason: reason.trim() || null,
          paid_total: newPaid,
          status: nextStatus,
          balance_due: Number(order.total) - newPaid,
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id)
        .eq('tenant_id', ctx.tenantId);
      if (ordErr) throw ordErr;

      onSaved();

      try {
        await writeAudit({
          tenantId: ctx.tenantId,
          action: 'pos.refund',
          entityType: 'pos_order',
          entityId: order.id,
          after: { amount: value, method, status: nextStatus, reason: reason.trim() || null },
        });
      } catch {
        // audit failure should not mask a successful refund
      }
    } catch (err: any) {
      toast({ title: 'Refund failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  const remaining = maxAmount - (parseFloat(amount) || 0);
  const willFullyRefund = remaining < 0.005;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Issue refund</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="rounded-xl bg-red-50 border border-red-100 p-3 flex items-start gap-2 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>Refunds create a negative payment entry and reduce the order's paid total. This action is recorded in the audit log and cannot be undone.</p>
          </div>

          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-neutral-600">Total charged</span>
              <span className="tabular-nums font-medium">{currencyFmt.format(Number(order.total))}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-neutral-600">Already refunded</span>
              <span className="tabular-nums">{currencyFmt.format(Number(order.refunded_total))}</span>
            </div>
            <div className="flex items-center justify-between pt-1 mt-1 border-t border-neutral-200">
              <span className="font-medium text-neutral-900">Refundable</span>
              <span className="tabular-nums font-semibold text-neutral-900">{currencyFmt.format(maxAmount)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Amount</span>
              <Input type="number" step="0.01" min="0" max={maxAmount} value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
              <button type="button" onClick={() => setAmount(maxAmount.toFixed(2))} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:underline">Refund full</button>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Method</span>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Reason</span>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this refund being issued?" />
          </label>

          <div className="flex items-center justify-between text-xs text-neutral-500 pt-1">
            <span>{willFullyRefund ? 'Order will be marked refunded.' : `${currencyFmt.format(remaining)} will remain paid.`}</span>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={submit} disabled={saving} className="bg-red-600 hover:bg-red-700 text-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <RotateCcw className="w-3.5 h-3.5 mr-1" />}
              Refund {currencyFmt.format(parseFloat(amount) || 0)}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TotalLine({ label, value, tone }: { label: string; value: string; tone?: 'bold' | 'amber' | 'red' }) {
  return (
    <div className="flex items-center justify-between">
      <span className={`text-neutral-500 ${tone === 'bold' ? 'text-neutral-900 text-base font-semibold' : ''}`}>{label}</span>
      <span className={`tabular-nums ${tone === 'bold' ? 'text-neutral-900 text-base font-semibold' : tone === 'amber' ? 'text-amber-700' : tone === 'red' ? 'text-red-700' : 'text-neutral-900'}`}>{value}</span>
    </div>
  );
}
