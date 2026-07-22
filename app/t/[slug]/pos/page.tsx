'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { writeAudit } from '@/lib/tenant-resolver';
import {
  ShoppingCart,
  Plus,
  Trash2,
  Search,
  User,
  UserPlus,
  Banknote,
  CreditCard,
  Gift,
  Sparkles,
  Loader2,
  Receipt,
  Percent,
  Tag,
  X,
  ArrowRight,
  Check,
  Download,
} from 'lucide-react';
import { toCsv, downloadCsv } from '@/lib/csv';

type ItemKind = 'service' | 'product' | 'adjustment' | 'discount' | 'giftcard' | 'package' | 'membership';
type PaymentMethod = 'cash' | 'card' | 'wallet' | 'gift_card' | 'other';

interface Service {
  id: string;
  name: string;
  price: number;
  duration_minutes: number;
  category: string | null;
  image_url: string | null;
}

interface Product {
  id: string;
  name: string;
  price: number;
  sku: string | null;
  category: string | null;
  stock_quantity: number;
  low_stock_threshold: number;
}

interface StaffOption { id: string; name: string }

interface LineItem {
  key: string;
  kind: ItemKind;
  name: string;
  service_id: string | null;
  product_id: string | null;
  staff_id: string | null;
  quantity: number;
  unit_price: number;
  discount: number;
  bundle_source_id?: string | null;
  bundle_meta?: { code?: string; expiry?: string | null; sessions?: number | null } | null;
}

interface PackageOption {
  id: string;
  name: string;
  session_count: number;
  price: number;
  service: { name: string } | null;
}

interface MembershipOption {
  id: string;
  name: string;
  price_monthly: number;
  sessions_per_month: number | null;
  badge_color: string | null;
}

interface Tender { method: PaymentMethod; amount: number; reference?: string; gift_card_id?: string | null; gift_card_code?: string | null }

interface CustomerRow { id: string; full_name: string | null; phone: string | null; loyalty_points: number }

interface RecentOrder {
  id: string;
  status: string;
  total: number;
  currency: string;
  created_at: string;
  customer: { full_name: string | null } | null;
}

interface LoyaltyReward {
  id: string;
  name: string;
  description: string | null;
  cost_points: number;
  kind: 'discount_percent' | 'discount_amount' | 'free_service' | 'free_product' | 'gift' | 'upgrade';
  value: number;
}

interface Redemption { rewardId: string; costPoints: number; lineKey: string; label: string }

export default function TenantPosPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [services, setServices] = useState<Service[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [catalogTab, setCatalogTab] = useState<'services' | 'products' | 'bundles'>('services');
  const [bundleTab, setBundleTab] = useState<'giftcard' | 'package' | 'membership'>('giftcard');
  const [packages, setPackages] = useState<PackageOption[]>([]);
  const [memberships, setMemberships] = useState<MembershipOption[]>([]);
  const [giftAmount, setGiftAmount] = useState<string>('50');
  const [giftExpiry, setGiftExpiry] = useState<string>('');
  const [giftRedeemOpen, setGiftRedeemOpen] = useState(false);
  const [giftRedeemCode, setGiftRedeemCode] = useState('');
  const [giftRedeemErr, setGiftRedeemErr] = useState<string | null>(null);
  const [giftRedeemLoading, setGiftRedeemLoading] = useState(false);
  const [items, setItems] = useState<LineItem[]>([]);
  const [notes, setNotes] = useState('');
  const [customer, setCustomer] = useState<CustomerRow | null>(null);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState<CustomerRow[]>([]);
  const [customerSearching, setCustomerSearching] = useState(false);
  const [tenders, setTenders] = useState<Tender[]>([]);
  const [serviceSearch, setServiceSearch] = useState('');
  const [tipAmount, setTipAmount] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [recent, setRecent] = useState<RecentOrder[] | null>(null);
  const [rewards, setRewards] = useState<LoyaltyReward[]>([]);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [redemption, setRedemption] = useState<Redemption | null>(null);

  const currency = ctx?.tenant.default_currency ?? 'USD';
  const currencyFmt = useMemo(
    () => new Intl.NumberFormat(undefined, { style: 'currency', currency }),
    [currency],
  );

  const loadRecent = useCallback(async () => {
    if (!ctx) return;
    let query = supabase
      .from('pos_orders')
      .select('id, status, total, currency, created_at, customer:profiles(full_name), subtotal, discount_total, tax_total, tip_total, paid_total, refunded_total')
      .eq('tenant_id', ctx.tenantId);
    if (ctx.branchId) query = query.eq('branch_id', ctx.branchId);
    const { data } = await query
      .order('created_at', { ascending: false })
      .limit(15);
    setRecent(((data ?? []) as unknown) as RecentOrder[]);
  }, [ctx]);

  useEffect(() => {
    if (!ctx) return;
    (async () => {
      const [svcRes, productRes, staffRes] = await Promise.all([
        supabase
          .from('services')
          .select('id, name, price, duration_minutes, category, image_url')
          .eq('tenant_id', ctx.tenantId)
          .order('name'),
        supabase
          .from('products')
          .select('id, name, price, sku, category, stock_quantity, low_stock_threshold')
          .eq('tenant_id', ctx.tenantId)
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('staff')
          .select('id, name')
          .eq('tenant_id', ctx.tenantId)
          .eq('is_active', true)
          .order('name'),
      ]);
      setServices((svcRes.data ?? []) as Service[]);
      setProducts((productRes.data ?? []) as Product[]);
      setStaff((staffRes.data ?? []) as StaffOption[]);
      loadRecent();
    })();
  }, [ctx, loadRecent]);

  useEffect(() => {
    if (!ctx) { setRewards([]); return; }
    supabase
      .from('loyalty_rewards')
      .select('id, name, description, cost_points, kind, value')
      .eq('tenant_id', ctx.tenantId)
      .eq('is_active', true)
      .order('cost_points')
      .then(({ data }) => setRewards((data ?? []) as LoyaltyReward[]));
  }, [ctx]);

  useEffect(() => {
    if (!ctx) { setPackages([]); setMemberships([]); return; }
    (async () => {
      const [pkgRes, memRes] = await Promise.all([
        supabase
          .from('service_packages')
          .select('id, name, session_count, price, service:services!inner(name, tenant_id)')
          .eq('is_active', true)
          .eq('service.tenant_id', ctx.tenantId)
          .order('price'),
        supabase
          .from('memberships')
          .select('id, name, price_monthly, sessions_per_month, badge_color')
          .eq('tenant_id', ctx.tenantId)
          .eq('is_active', true)
          .order('price_monthly'),
      ]);
      setPackages((pkgRes.data ?? []) as unknown as PackageOption[]);
      setMemberships((memRes.data ?? []) as MembershipOption[]);
    })();
  }, [ctx]);

  useEffect(() => {
    if (!customerQuery.trim()) { setCustomerResults([]); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setCustomerSearching(true);
      const q = customerQuery.trim();
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, phone, loyalty_points')
        .or(`full_name.ilike.%${q}%,phone.ilike.%${q}%`)
        .eq('tenant_id', ctx!.tenantId)
        .limit(8);
      if (!cancelled) {
        setCustomerResults((data ?? []) as CustomerRow[]);
        setCustomerSearching(false);
      }
    }, 220);
    return () => { cancelled = true; clearTimeout(t); };
  }, [customerQuery]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) =>
      s.name.toLowerCase().includes(q) || (s.category ?? '').toLowerCase().includes(q),
    );
  }, [services, serviceSearch]);

  const filteredProducts = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || (p.category ?? '').toLowerCase().includes(q),
    );
  }, [products, serviceSearch]);

  function addService(svc: Service) {
    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind: 'service',
        name: svc.name,
        service_id: svc.id,
        product_id: null,
        staff_id: null,
        quantity: 1,
        unit_price: Number(svc.price),
        discount: 0,
      },
    ]);
  }

  function addProduct(prod: Product) {
    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind: 'product',
        name: prod.name,
        service_id: null,
        product_id: prod.id,
        staff_id: null,
        quantity: 1,
        unit_price: Number(prod.price),
        discount: 0,
      },
    ]);
  }

  function addAdjustment(sign: 1 | -1) {
    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind: sign > 0 ? 'adjustment' : 'discount',
        name: sign > 0 ? 'Custom charge' : 'Manual discount',
        service_id: null,
        product_id: null,
        staff_id: null,
        quantity: 1,
        unit_price: 0,
        discount: 0,
      },
    ]);
  }

  function generateGiftCardCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'GC-';
    for (let i = 0; i < 8; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function addGiftCard() {
    const amount = parseFloat(giftAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast({ title: 'Enter a valid amount', variant: 'destructive' });
      return;
    }
    const code = generateGiftCardCode();
    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind: 'giftcard',
        name: `Gift card ${code}${giftExpiry ? ` \u00b7 expires ${giftExpiry}` : ''}`,
        service_id: null,
        product_id: null,
        staff_id: null,
        quantity: 1,
        unit_price: amount,
        discount: 0,
        bundle_meta: { code, expiry: giftExpiry || null },
      },
    ]);
    toast({ title: 'Gift card added', description: `${code} \u00b7 ${currencyFmt.format(amount)}` });
  }

  async function redeemGiftCardTender() {
    if (!ctx) return;
    const code = giftRedeemCode.trim().toUpperCase();
    if (!code) { setGiftRedeemErr('Enter a code.'); return; }
    setGiftRedeemLoading(true);
    setGiftRedeemErr(null);
    try {
      const { data: card, error } = await supabase
        .from('gift_cards')
        .select('id, code, balance, is_active, expires_at, tenant_id')
        .eq('code', code)
        .maybeSingle();
      if (error) throw error;
      if (!card) { setGiftRedeemErr('No gift card found for that code.'); return; }
      if (!card.is_active) { setGiftRedeemErr('This gift card is not active.'); return; }
      if (card.tenant_id && card.tenant_id !== ctx.tenantId) { setGiftRedeemErr('This gift card belongs to a different location.'); return; }
      if (card.expires_at && new Date(card.expires_at) < new Date(new Date().toDateString())) { setGiftRedeemErr('This gift card has expired.'); return; }
      const cardBalance = Number(card.balance);
      if (cardBalance <= 0) { setGiftRedeemErr('This gift card has no remaining balance.'); return; }
      if (tenders.some((t) => t.gift_card_id === card.id)) { setGiftRedeemErr('This card is already applied to the sale.'); return; }
      const outstanding = Math.max(0, balance);
      const applyAmount = Math.min(cardBalance, outstanding > 0 ? outstanding : cardBalance);
      if (applyAmount <= 0) { setGiftRedeemErr('Nothing to charge \u2014 balance is already 0.'); return; }
      setTenders((prev) => [
        ...prev,
        { method: 'gift_card', amount: applyAmount, reference: code, gift_card_id: card.id, gift_card_code: code },
      ]);
      toast({ title: 'Gift card applied', description: `${code} \u00b7 ${currencyFmt.format(applyAmount)} of ${currencyFmt.format(cardBalance)} available.` });
      setGiftRedeemOpen(false);
      setGiftRedeemCode('');
    } catch (err) {
      setGiftRedeemErr((err as Error).message);
    } finally {
      setGiftRedeemLoading(false);
    }
  }

  function addPackage(pkg: PackageOption) {
    if (!customer) { toast({ title: 'Select a customer first', description: 'Packages must be assigned to a customer.', variant: 'destructive' }); return; }
    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind: 'package',
        name: `Package: ${pkg.name}${pkg.service?.name ? ` (${pkg.service.name})` : ''} \u00b7 ${pkg.session_count} sessions`,
        service_id: null,
        product_id: null,
        staff_id: null,
        quantity: 1,
        unit_price: Number(pkg.price),
        discount: 0,
        bundle_source_id: pkg.id,
        bundle_meta: { sessions: pkg.session_count },
      },
    ]);
  }

  function addMembership(mem: MembershipOption) {
    if (!customer) { toast({ title: 'Select a customer first', description: 'Memberships must be assigned to a customer.', variant: 'destructive' }); return; }
    const sessions = mem.sessions_per_month ?? 0;
    setItems((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        kind: 'membership',
        name: `Membership: ${mem.name}${sessions > 0 ? ` \u00b7 ${sessions}/mo` : ''}`,
        service_id: null,
        product_id: null,
        staff_id: null,
        quantity: 1,
        unit_price: Number(mem.price_monthly),
        discount: 0,
        bundle_source_id: mem.id,
        bundle_meta: { sessions },
      },
    ]);
  }

  function updateItem(key: string, patch: Partial<LineItem>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((it) => it.key !== key));
    if (redemption && redemption.lineKey === key) setRedemption(null);
  }

  function rewardDiscountAmount(r: LoyaltyReward, subtotalNow: number): number {
    switch (r.kind) {
      case 'discount_amount':
      case 'free_service':
      case 'free_product':
      case 'gift':
      case 'upgrade':
        return Math.min(Number(r.value) || 0, subtotalNow);
      case 'discount_percent':
        return Math.round(subtotalNow * ((Number(r.value) || 0) / 100) * 100) / 100;
      default:
        return 0;
    }
  }

  function applyReward(r: LoyaltyReward) {
    if (!customer || customer.loyalty_points < r.cost_points) return;
    const preSubtotal = items.filter((i) => i.kind !== 'discount').reduce((s, i) => s + lineTotal(i), 0);
    const amount = rewardDiscountAmount(r, preSubtotal);
    if (amount <= 0) return;
    if (redemption) {
      setItems((prev) => prev.filter((it) => it.key !== redemption.lineKey));
    }
    const lineKey = crypto.randomUUID();
    setItems((prev) => [
      ...prev,
      {
        key: lineKey,
        kind: 'discount',
        name: `Reward: ${r.name}`,
        service_id: null,
        product_id: null,
        staff_id: null,
        quantity: 1,
        unit_price: amount,
        discount: 0,
      },
    ]);
    setRedemption({ rewardId: r.id, costPoints: r.cost_points, lineKey, label: r.name });
    setRewardsOpen(false);
    toast({ title: 'Reward applied', description: `-${currencyFmt.format(amount)} · ${r.cost_points} pts will be redeemed on completion.` });
  }

  function lineTotal(item: LineItem): number {
    const sign = item.kind === 'discount' ? -1 : 1;
    const gross = item.quantity * item.unit_price;
    return sign * Math.max(0, gross - item.discount);
  }

  const subtotal = items.filter((i) => i.kind !== 'discount').reduce((s, i) => s + lineTotal(i), 0);
  const discountTotal = items.filter((i) => i.kind === 'discount').reduce((s, i) => s + Math.abs(lineTotal(i)), 0);
  const total = Math.max(0, subtotal - discountTotal + tipAmount);
  const tenderedTotal = tenders.reduce((s, t) => s + t.amount, 0);
  const balance = total - tenderedTotal;

  function addTender(method: PaymentMethod, presetAmount?: number) {
    setTenders((prev) => [...prev, { method, amount: presetAmount ?? Math.max(0, balance) }]);
  }

  function updateTender(idx: number, patch: Partial<Tender>) {
    setTenders((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
  }

  function removeTender(idx: number) {
    setTenders((prev) => prev.filter((_, i) => i !== idx));
  }

  function resetSale() {
    setItems([]);
    setTenders([]);
    setNotes('');
    setTipAmount(0);
    setCustomer(null);
    setCustomerQuery('');
    setRedemption(null);
    setRewardsOpen(false);
  }

  async function completeSale() {
    if (!ctx) return;
    if (items.length === 0) {
      toast({ title: 'No items', description: 'Add at least one line to the sale.', variant: 'destructive' });
      return;
    }
    if (balance > 0.001) {
      toast({ title: 'Balance due', description: `Add ${currencyFmt.format(balance)} in tender to complete the sale.`, variant: 'destructive' });
      return;
    }
    const needsCustomer = items.some((it) => it.kind === 'package' || it.kind === 'membership');
    if (needsCustomer && !customer) {
      toast({ title: 'Select a customer', description: 'Packages and memberships must be assigned to a customer profile.', variant: 'destructive' });
      return;
    }
    setCompleting(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const profileId = sess.user?.id ?? null;

      const { data: order, error: orderErr } = await supabase
        .from('pos_orders')
        .insert({
          tenant_id: ctx.tenantId,
          branch_id: ctx.branchId ?? null,
          customer_profile_id: customer?.id ?? null,
          currency,
          subtotal,
          discount_total: discountTotal,
          tax_total: 0,
          tip_total: tipAmount,
          total,
          paid_total: 0,
          balance_due: total,
          status: 'open',
          notes: notes.trim() || null,
          created_by: profileId,
          staff_id: items.find((it) => it.kind === 'service' && it.staff_id)?.staff_id ?? null,
        })
        .select('*')
        .single();
      if (orderErr) throw orderErr;

      const orderItems = items.map((it, idx) => ({
        order_id: order.id,
        kind: it.kind,
        name: it.name,
        service_id: it.service_id,
        staff_id: it.staff_id,
        quantity: it.quantity,
        unit_price: it.unit_price,
        discount: it.discount,
        tax: 0,
        total: lineTotal(it),
        sort_order: idx,
      }));
      if (orderItems.length > 0) {
        const { error: itemsErr } = await supabase.from('pos_order_items').insert(orderItems);
        if (itemsErr) throw itemsErr;
      }

      const productLines = items.filter((it) => it.kind === 'product' && it.product_id);
      if (productLines.length > 0) {
        const { error: stockErr } = await supabase.from('stock_movements').insert(productLines.map((it) => ({
          tenant_id: ctx.tenantId,
          product_id: it.product_id!,
          kind: 'sale',
          quantity: -Math.abs(it.quantity),
          reason: 'POS sale',
          reference_type: 'pos_order',
          reference_id: order.id,
        })));
        if (stockErr) throw stockErr;
      }

      if (tenders.length > 0) {
        const { error: payErr } = await supabase.from('pos_payments').insert(tenders.map((t) => ({
          order_id: order.id,
          method: t.method,
          amount: t.amount,
          reference: t.reference?.trim() || null,
          created_by: profileId,
        })));
        if (payErr) throw payErr;
      }

      const { error: updErr } = await supabase
        .from('pos_orders')
        .update({
          paid_total: tenderedTotal,
          balance_due: Math.max(0, total - tenderedTotal),
          status: 'paid',
          closed_at: new Date().toISOString(),
        })
        .eq('id', order.id);
      if (updErr) throw updErr;

      await writeAudit({
        tenantId: ctx.tenantId,
        action: 'pos.sale_completed',
        entityType: 'pos_order',
        entityId: order.id,
        after: { total, customer: customer?.id ?? null, items: items.length, tenders: tenders.map((t) => t.method) },
      });

      if (redemption && customer) {
        const newBalance = customer.loyalty_points - redemption.costPoints;
        await supabase.from('loyalty_ledger').insert({
          tenant_id: ctx.tenantId,
          profile_id: customer.id,
          kind: 'redeem',
          points: -redemption.costPoints,
          balance_after: newBalance,
          reason: `Redeemed ${redemption.label}`,
          reference_type: 'pos_order',
          reference_id: order.id,
          reward_id: redemption.rewardId,
          created_by: profileId,
        });
        await supabase.from('profiles').update({ loyalty_points: newBalance }).eq('id', customer.id);
      }

      const bundleWarnings: string[] = [];
      for (const it of items) {
        try {
          if (it.kind === 'giftcard' && it.bundle_meta?.code) {
            const { error: gcErr } = await supabase.from('gift_cards').insert({
              tenant_id: ctx.tenantId,
              pos_order_id: order.id,
              code: it.bundle_meta.code,
              initial_amount: it.unit_price,
              balance: it.unit_price,
              is_active: true,
              expires_at: it.bundle_meta.expiry || null,
              recipient_profile_id: customer?.id ?? null,
            });
            if (gcErr) throw gcErr;
          } else if (it.kind === 'package' && it.bundle_source_id && customer) {
            const { error: pkgErr } = await supabase.from('customer_packages').insert({
              tenant_id: ctx.tenantId,
              pos_order_id: order.id,
              user_id: customer.id,
              package_id: it.bundle_source_id,
              sessions_remaining: it.bundle_meta?.sessions ?? 0,
            });
            if (pkgErr) throw pkgErr;
          } else if (it.kind === 'membership' && it.bundle_source_id && customer) {
            const startedAt = new Date();
            const nextBilling = new Date(startedAt);
            nextBilling.setMonth(nextBilling.getMonth() + 1);
            const { error: memErr } = await supabase.from('customer_memberships').insert({
              tenant_id: ctx.tenantId,
              pos_order_id: order.id,
              user_id: customer.id,
              membership_id: it.bundle_source_id,
              sessions_remaining: it.bundle_meta?.sessions ?? 0,
              started_at: startedAt.toISOString(),
              next_billing_at: nextBilling.toISOString().slice(0, 10),
              is_active: true,
            });
            if (memErr) throw memErr;
          }
        } catch (err) {
          bundleWarnings.push(`${it.name}: ${(err as Error).message}`);
        }
      }

      if (bundleWarnings.length > 0) {
        toast({ title: 'Sale completed with warnings', description: bundleWarnings.join(' \u2022 '), variant: 'destructive' });
      } else {
        toast({ title: 'Sale completed', description: `Order ${order.id.slice(0, 8)}` });
      }

      const giftTenders = tenders.filter((t) => t.method === 'gift_card' && t.gift_card_id);
      for (const gt of giftTenders) {
        const { data: fresh } = await supabase
          .from('gift_cards')
          .select('balance')
          .eq('id', gt.gift_card_id!)
          .maybeSingle();
        if (!fresh) continue;
        const currentBal = Number(fresh.balance);
        const newBal = Math.max(0, Math.round((currentBal - gt.amount) * 100) / 100);
        await supabase
          .from('gift_cards')
          .update({ balance: newBal, is_active: newBal > 0 })
          .eq('id', gt.gift_card_id!)
          .gte('balance', gt.amount);
      }
      resetSale();
      loadRecent();
      window.location.assign(`/t/${ctx.tenant.slug}/pos/${order.id}`);
    } catch (err: any) {
      toast({ title: 'Could not complete sale', description: err.message, variant: 'destructive' });
    } finally {
      setCompleting(false);
    }
  }

  if (!ctx) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_360px] gap-6 p-8 min-h-full">
      <div className="space-y-6 min-w-0">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Register</p>
            <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Point of sale</h1>
            <p className="text-sm text-neutral-500 mt-1">Walk-in checkout, deposits, and booking payments.</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-widest text-neutral-500">Balance due</p>
            <p className={`text-2xl font-semibold tabular-nums ${balance > 0.001 ? 'text-red-600' : 'text-emerald-600'}`}>
              {currencyFmt.format(Math.max(0, balance))}
            </p>
          </div>
        </header>

        <section className="rounded-2xl bg-white border border-neutral-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-neutral-900">Customer</p>
            {customer && (
              <button
                onClick={() => { setCustomer(null); setCustomerQuery(''); }}
                className="text-xs text-neutral-500 hover:text-neutral-900 inline-flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Clear
              </button>
            )}
          </div>
          {customer ? (
            <div className="flex items-center gap-3 rounded-xl bg-neutral-50 border border-neutral-200 p-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-900 flex items-center justify-center font-semibold">
                {(customer.full_name ?? 'G').slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-neutral-900 truncate">{customer.full_name ?? 'Guest'}</p>
                <p className="text-xs text-neutral-500">{customer.phone ?? '—'} · <span className="font-semibold text-amber-900">{customer.loyalty_points} pts</span></p>
              </div>
              {rewards.length > 0 && (
                <button
                  onClick={() => setRewardsOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium bg-amber-500 hover:bg-amber-600 text-white transition"
                >
                  <Sparkles className="w-3 h-3" /> {redemption ? 'Swap reward' : 'Redeem'}
                </button>
              )}
            </div>
          ) : (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
              <Input
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="Search by name or phone…"
                className="pl-9"
              />
              {customerQuery && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-neutral-200 rounded-xl shadow-lg overflow-hidden">
                  {customerSearching ? (
                    <div className="p-3 text-xs text-neutral-500 flex items-center gap-2"><Loader2 className="w-3 h-3 animate-spin" /> Searching…</div>
                  ) : customerResults.length === 0 ? (
                    <div className="p-3 text-xs text-neutral-500 flex items-center gap-2">
                      <UserPlus className="w-3 h-3" /> No matches — sale can still be processed as a walk-in.
                    </div>
                  ) : (
                    <ul>
                      {customerResults.map((c) => (
                        <li key={c.id}>
                          <button
                            onClick={() => { setCustomer(c); setCustomerQuery(''); setCustomerResults([]); }}
                            className="w-full text-left px-3 py-2 hover:bg-neutral-50 transition text-sm flex items-center gap-2"
                          >
                            <User className="w-3 h-3 text-neutral-400" />
                            <span className="flex-1">{c.full_name ?? 'Guest'}</span>
                            <span className="text-xs text-neutral-500">{c.phone ?? '—'}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {customer && rewardsOpen && rewards.length > 0 && (
          <section className="rounded-2xl bg-white border border-amber-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-500" /> Redeem a reward</p>
              <button onClick={() => setRewardsOpen(false)} className="text-xs text-neutral-500 hover:text-neutral-900">Close</button>
            </div>
            {redemption && (
              <div className="mb-3 rounded-xl bg-amber-50 border border-amber-100 p-3 text-xs text-amber-900 flex items-center justify-between">
                <span><strong>{redemption.label}</strong> applied · {redemption.costPoints} pts</span>
                <button
                  onClick={() => { removeItem(redemption.lineKey); }}
                  className="text-amber-900 hover:underline"
                >Remove</button>
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-2">
              {rewards.map((r) => {
                const affordable = customer.loyalty_points >= r.cost_points;
                const preSubtotal = items.filter((i) => i.kind !== 'discount').reduce((s, i) => s + lineTotal(i), 0);
                const amount = rewardDiscountAmount(r, preSubtotal);
                const zeroValue = amount <= 0;
                const disabled = !affordable || zeroValue;
                return (
                  <button
                    key={r.id}
                    onClick={() => applyReward(r)}
                    disabled={disabled}
                    className="text-left rounded-xl border border-neutral-200 p-3 hover:border-amber-400 hover:shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-neutral-900 truncate">{r.name}</p>
                      <span className="text-[10px] uppercase tracking-widest text-amber-700 font-semibold shrink-0">{r.cost_points} pts</span>
                    </div>
                    {r.description && <p className="text-xs text-neutral-500 mt-1 line-clamp-2">{r.description}</p>}
                    <p className="text-[10px] uppercase tracking-widest text-neutral-500 mt-2">
                      {r.kind === 'discount_percent' ? `${r.value}% off subtotal` : r.kind === 'discount_amount' ? `${currencyFmt.format(Number(r.value))} off` : `Value ${currencyFmt.format(Number(r.value))}`}
                      {!affordable && ' · not enough points'}
                      {affordable && zeroValue && ' · add items to redeem'}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="rounded-2xl bg-white border border-neutral-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2">
              <ShoppingCart className="w-4 h-4" /> Cart <span className="text-xs text-neutral-500 font-normal">({items.length})</span>
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => addAdjustment(1)} className="text-xs text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1">
                <Plus className="w-3 h-3" /> Custom charge
              </button>
              <button onClick={() => addAdjustment(-1)} className="text-xs text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1">
                <Percent className="w-3 h-3" /> Discount
              </button>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="text-center py-10 text-sm text-neutral-500 border border-dashed border-neutral-200 rounded-xl">
              Add services below to start a sale.
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((it) => (
                <li key={it.key} className={`rounded-xl border p-3 flex items-center gap-3 ${it.kind === 'discount' ? 'bg-amber-50/50 border-amber-100' : 'bg-neutral-50 border-neutral-200'}`}>
                  <div className="flex-1 min-w-0 grid md:grid-cols-[1fr_120px_120px_90px] gap-2 items-center">
                    <Input
                      value={it.name}
                      onChange={(e) => updateItem(it.key, { name: e.target.value })}
                      className="h-9 bg-white"
                    />
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] uppercase tracking-widest text-neutral-500 w-6">Qty</span>
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        value={it.quantity}
                        onChange={(e) => updateItem(it.key, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                        className="h-9 bg-white"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] uppercase tracking-widest text-neutral-500 w-6">{it.kind === 'discount' ? 'Amt' : 'Prc'}</span>
                      <Input
                        type="number"
                        min={0}
                        step={0.01}
                        value={it.unit_price}
                        onChange={(e) => updateItem(it.key, { unit_price: Math.max(0, Number(e.target.value) || 0) })}
                        className="h-9 bg-white"
                      />
                    </div>
                    <p className={`text-right text-sm font-semibold tabular-nums ${it.kind === 'discount' ? 'text-amber-700' : 'text-neutral-900'}`}>
                      {currencyFmt.format(lineTotal(it))}
                    </p>
                  </div>
                  {it.kind === 'service' && staff.length > 0 && (
                    <select
                      value={it.staff_id ?? ''}
                      onChange={(e) => updateItem(it.key, { staff_id: e.target.value || null })}
                      className="h-9 rounded-md border border-neutral-200 bg-white text-xs px-2 max-w-[130px]"
                    >
                      <option value="">Any staff</option>
                      {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  )}
                  <button onClick={() => removeItem(it.key)} className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 pt-4 border-t border-neutral-100 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <SummaryLine label="Subtotal" value={currencyFmt.format(subtotal)} />
            <SummaryLine label="Discount" value={`- ${currencyFmt.format(discountTotal)}`} tone={discountTotal > 0 ? 'amber' : undefined} />
            <div>
              <p className="text-[10px] uppercase tracking-widest text-neutral-500">Tip</p>
              <Input
                type="number"
                min={0}
                step={0.5}
                value={tipAmount}
                onChange={(e) => setTipAmount(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 mt-1"
              />
            </div>
            <SummaryLine label="Total" value={currencyFmt.format(total)} tone="bold" />
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-neutral-200 p-5">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="inline-flex rounded-full border border-neutral-200 p-1 text-xs">
              <button
                onClick={() => setCatalogTab('services')}
                className={`px-3 py-1 rounded-full transition ${catalogTab === 'services' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}
              >
                Services ({services.length})
              </button>
              <button
                onClick={() => setCatalogTab('products')}
                className={`px-3 py-1 rounded-full transition ${catalogTab === 'products' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}
              >
                Products ({products.length})
              </button>
              <button
                onClick={() => setCatalogTab('bundles')}
                className={`px-3 py-1 rounded-full transition inline-flex items-center gap-1 ${catalogTab === 'bundles' ? 'bg-amber-500 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}
              >
                <Gift className="w-3 h-3" /> Bundles
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-400" />
              <Input
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="Search"
                className="pl-8 h-9 w-56"
              />
            </div>
          </div>
          {catalogTab === 'bundles' ? (
            <BundlesCatalog
              bundleTab={bundleTab}
              setBundleTab={setBundleTab}
              giftAmount={giftAmount}
              setGiftAmount={setGiftAmount}
              giftExpiry={giftExpiry}
              setGiftExpiry={setGiftExpiry}
              onAddGiftCard={addGiftCard}
              packages={packages}
              memberships={memberships}
              onAddPackage={addPackage}
              onAddMembership={addMembership}
              hasCustomer={!!customer}
              currencyFmt={currencyFmt}
            />
          ) : catalogTab === 'services' ? (
            filteredServices.length === 0 ? (
              <p className="text-center py-8 text-sm text-neutral-500">No services match your search.</p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[440px] overflow-y-auto">
                {filteredServices.map((svc) => (
                  <button
                    key={svc.id}
                    onClick={() => addService(svc)}
                    className="text-left rounded-xl border border-neutral-200 p-3 hover:border-amber-400 hover:shadow-sm transition group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-neutral-900 truncate">{svc.name}</p>
                      <Plus className="w-3.5 h-3.5 text-neutral-400 group-hover:text-amber-500 transition shrink-0" />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-neutral-500">
                      <span>{svc.category ?? 'General'} · {svc.duration_minutes} min</span>
                      <span className="tabular-nums text-neutral-900 font-semibold">{currencyFmt.format(Number(svc.price))}</span>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : filteredProducts.length === 0 ? (
            <p className="text-center py-8 text-sm text-neutral-500">
              {products.length === 0 ? 'Add retail products from Inventory to sell them here.' : 'No products match your search.'}
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[440px] overflow-y-auto">
              {filteredProducts.map((prod) => {
                const outOfStock = prod.stock_quantity <= 0;
                const low = !outOfStock && prod.stock_quantity <= prod.low_stock_threshold;
                return (
                  <button
                    key={prod.id}
                    onClick={() => addProduct(prod)}
                    disabled={outOfStock}
                    className="text-left rounded-xl border border-neutral-200 p-3 hover:border-amber-400 hover:shadow-sm transition group disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-neutral-900 truncate">{prod.name}</p>
                      <Plus className="w-3.5 h-3.5 text-neutral-400 group-hover:text-amber-500 transition shrink-0" />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs">
                      <span className={outOfStock ? 'text-red-600' : low ? 'text-amber-700' : 'text-neutral-500'}>
                        {outOfStock ? 'Out of stock' : `Stock: ${prod.stock_quantity}`}
                        {prod.sku && ` · ${prod.sku}`}
                      </span>
                      <span className="tabular-nums text-neutral-900 font-semibold">{currencyFmt.format(Number(prod.price))}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside className="space-y-4">
        <section className="rounded-2xl bg-white border border-neutral-200 p-5">
          <p className="text-sm font-semibold text-neutral-900 mb-3">Tender</p>
          <div className="grid grid-cols-2 gap-2 mb-4">
            <TenderButton icon={Banknote} label="Cash" onClick={() => addTender('cash')} />
            <TenderButton icon={CreditCard} label="Card" onClick={() => addTender('card')} />
            <TenderButton icon={Gift} label="Gift card" onClick={() => { setGiftRedeemCode(''); setGiftRedeemErr(null); setGiftRedeemOpen(true); }} />
            <TenderButton icon={Sparkles} label="Wallet" onClick={() => addTender('wallet')} />
          </div>

          <ul className="space-y-2 max-h-52 overflow-y-auto">
            {tenders.length === 0 && (
              <li className="text-xs text-neutral-500 text-center py-4 border border-dashed border-neutral-200 rounded-xl">
                Choose a tender to apply payment
              </li>
            )}
            {tenders.map((t, idx) => (
              <li key={idx} className="rounded-xl border border-neutral-200 p-2.5 flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-widest text-neutral-500 capitalize w-16">{t.method.replace('_', ' ')}</span>
                <Input
                  type="number"
                  min={0}
                  step={0.01}
                  value={t.amount}
                  onChange={(e) => updateTender(idx, { amount: Math.max(0, Number(e.target.value) || 0) })}
                  className="h-8 flex-1"
                />
                <button onClick={() => removeTender(idx)} className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition">
                  <X className="w-3 h-3" />
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-4 pt-4 border-t border-neutral-100 space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-neutral-500">Total</span><span className="tabular-nums font-semibold">{currencyFmt.format(total)}</span></div>
            <div className="flex justify-between"><span className="text-neutral-500">Tendered</span><span className="tabular-nums">{currencyFmt.format(tenderedTotal)}</span></div>
            <div className="flex justify-between text-base">
              <span className={balance > 0.001 ? 'text-red-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                {balance > 0.001 ? 'Balance' : balance < -0.001 ? 'Change' : 'Settled'}
              </span>
              <span className={`tabular-nums font-semibold ${balance > 0.001 ? 'text-red-600' : 'text-emerald-600'}`}>
                {currencyFmt.format(Math.abs(balance))}
              </span>
            </div>
          </div>

          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add note (optional)"
            rows={2}
            className="mt-3"
          />

          <Button
            onClick={completeSale}
            disabled={completing || items.length === 0 || balance > 0.001}
            className="w-full mt-3 bg-neutral-900 hover:bg-neutral-800 text-white"
          >
            {completing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Check className="w-4 h-4 mr-2" />}
            Complete sale
          </Button>
        </section>

        <section className="rounded-2xl bg-white border border-neutral-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-neutral-900">Recent sales</p>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                disabled={!recent || recent.length === 0}
                onClick={() => {
                  const csv = toCsv(
                    ['order_id', 'created_at', 'customer', 'status', 'subtotal', 'discount', 'tax', 'tip', 'total', 'paid', 'refunded'],
                    (recent ?? []).map((o: any) => ({
                      order_id: o.id,
                      created_at: o.created_at,
                      customer: o.customer_profile?.full_name ?? '',
                      status: o.status,
                      subtotal: Number(o.subtotal ?? 0).toFixed(2),
                      discount: Number(o.discount_total ?? 0).toFixed(2),
                      tax: Number(o.tax_total ?? 0).toFixed(2),
                      tip: Number(o.tip_total ?? 0).toFixed(2),
                      total: Number(o.total ?? 0).toFixed(2),
                      paid: Number(o.paid_total ?? 0).toFixed(2),
                      refunded: Number(o.refunded_total ?? 0).toFixed(2),
                    })),
                  );
                  downloadCsv(`pos-orders-${ctx?.tenant.slug ?? 'export'}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
                }}
                className="text-neutral-500 hover:text-neutral-900 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" /> Export
              </button>
              <button onClick={loadRecent} className="text-neutral-500 hover:text-neutral-900">Refresh</button>
            </div>
          </div>
          {!recent ? (
            <Skeleton className="h-32 rounded-lg" />
          ) : recent.length === 0 ? (
            <p className="text-xs text-neutral-500 text-center py-6">No sales yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/t/${ctx.tenant.slug}/pos/${r.id}`}
                    className="block rounded-lg px-2.5 py-2 hover:bg-neutral-50 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-neutral-500 truncate">{r.id.slice(0, 8)}</span>
                      <span className="text-sm font-semibold tabular-nums text-neutral-900">{new Intl.NumberFormat(undefined, { style: 'currency', currency: r.currency || 'USD' }).format(Number(r.total))}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-neutral-500 mt-0.5">
                      <span className="truncate">{r.customer?.full_name ?? 'Walk-in'}</span>
                      <span className="uppercase tracking-widest">{r.status}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>

      <Dialog open={giftRedeemOpen} onOpenChange={setGiftRedeemOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Gift className="w-4 h-4 text-amber-500" /> Redeem gift card</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Gift card code</span>
              <Input
                autoFocus
                value={giftRedeemCode}
                onChange={(e) => setGiftRedeemCode(e.target.value)}
                placeholder="GC-XXXXXXXX"
                className="uppercase tracking-widest font-mono"
                onKeyDown={(e) => { if (e.key === 'Enter') redeemGiftCardTender(); }}
              />
            </label>
            {giftRedeemErr && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">{giftRedeemErr}</div>
            )}
            <p className="text-[11px] text-neutral-500">
              {"We\u2019ll apply the smaller of the outstanding balance or the card\u2019s remaining value. Any unused amount stays on the card."}
            </p>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => setGiftRedeemOpen(false)} disabled={giftRedeemLoading}>Cancel</Button>
              <Button className="flex-1 bg-amber-500 hover:bg-amber-600 text-white" onClick={redeemGiftCardTender} disabled={giftRedeemLoading || !giftRedeemCode.trim()}>
                {giftRedeemLoading ? 'Checking…' : 'Apply card'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryLine({ label, value, tone }: { label: string; value: string; tone?: 'bold' | 'amber' }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</p>
      <p className={`mt-1 tabular-nums ${tone === 'bold' ? 'text-lg font-semibold text-neutral-900' : tone === 'amber' ? 'text-amber-700' : 'text-neutral-900'}`}>{value}</p>
    </div>
  );
}

function TenderButton({ icon: Icon, label, onClick }: { icon: React.ElementType; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-xl border border-neutral-200 p-3 hover:border-neutral-900 hover:shadow-sm transition text-left"
    >
      <Icon className="w-4 h-4 text-neutral-700" />
      <p className="text-sm font-medium text-neutral-900 mt-2">{label}</p>
    </button>
  );
}

function BundlesCatalog({
  bundleTab, setBundleTab,
  giftAmount, setGiftAmount, giftExpiry, setGiftExpiry, onAddGiftCard,
  packages, memberships, onAddPackage, onAddMembership,
  hasCustomer, currencyFmt,
}: {
  bundleTab: 'giftcard' | 'package' | 'membership';
  setBundleTab: (t: 'giftcard' | 'package' | 'membership') => void;
  giftAmount: string; setGiftAmount: (v: string) => void;
  giftExpiry: string; setGiftExpiry: (v: string) => void;
  onAddGiftCard: () => void;
  packages: PackageOption[]; memberships: MembershipOption[];
  onAddPackage: (p: PackageOption) => void;
  onAddMembership: (m: MembershipOption) => void;
  hasCustomer: boolean;
  currencyFmt: Intl.NumberFormat;
}) {
  const presets = [25, 50, 100, 200];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 text-xs">
        <TabPill active={bundleTab === 'giftcard'} onClick={() => setBundleTab('giftcard')} label="Gift card" />
        <TabPill active={bundleTab === 'package'} onClick={() => setBundleTab('package')} label={`Packages (${packages.length})`} />
        <TabPill active={bundleTab === 'membership'} onClick={() => setBundleTab('membership')} label={`Memberships (${memberships.length})`} />
      </div>

      {(bundleTab === 'package' || bundleTab === 'membership') && !hasCustomer && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
          Select a customer above before selling a package or membership \u2014 the item must be assigned to a profile.
        </div>
      )}

      {bundleTab === 'giftcard' && (
        <div className="rounded-xl border border-neutral-200 p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button key={p} onClick={() => setGiftAmount(String(p))} className={`text-xs px-3 py-1.5 rounded-full border transition ${parseFloat(giftAmount) === p ? 'bg-neutral-900 text-white border-neutral-900' : 'border-neutral-200 text-neutral-700 hover:border-neutral-400'}`}>
                {currencyFmt.format(p)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Amount</span>
              <Input type="number" step="0.01" min="0" value={giftAmount} onChange={(e) => setGiftAmount(e.target.value)} className="tabular-nums" />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Expires (optional)</span>
              <Input type="date" value={giftExpiry} onChange={(e) => setGiftExpiry(e.target.value)} />
            </label>
          </div>
          <Button onClick={onAddGiftCard} className="w-full bg-amber-500 hover:bg-amber-600 text-white">
            <Gift className="w-4 h-4 mr-1" /> Add gift card to sale
          </Button>
          <p className="text-[11px] text-neutral-500">A unique code is generated and printed on the receipt. Balance is set to the sold amount and it activates immediately on sale completion.</p>
        </div>
      )}

      {bundleTab === 'package' && (
        packages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-sm text-neutral-500">No active packages. Add one in Services \u203a Packages.</div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            {packages.map((p) => (
              <button
                key={p.id}
                disabled={!hasCustomer}
                onClick={() => onAddPackage(p)}
                className="text-left rounded-xl border border-neutral-200 p-3 hover:border-neutral-900 hover:shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-neutral-900 truncate">{p.name}</p>
                  <span className="text-sm tabular-nums font-semibold text-neutral-900 shrink-0">{currencyFmt.format(Number(p.price))}</span>
                </div>
                {p.service?.name && <p className="text-xs text-neutral-500 mt-0.5 truncate">for {p.service.name}</p>}
                <p className="text-[10px] uppercase tracking-widest text-neutral-500 mt-2">{p.session_count} sessions</p>
              </button>
            ))}
          </div>
        )
      )}

      {bundleTab === 'membership' && (
        memberships.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-sm text-neutral-500">No memberships configured. Create one in Memberships.</div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            {memberships.map((m) => (
              <button
                key={m.id}
                disabled={!hasCustomer}
                onClick={() => onAddMembership(m)}
                className="text-left rounded-xl border border-neutral-200 p-3 hover:border-neutral-900 hover:shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-neutral-900 truncate">{m.name}</p>
                  <span className="text-sm tabular-nums font-semibold text-neutral-900 shrink-0">{currencyFmt.format(Number(m.price_monthly))}/mo</span>
                </div>
                <p className="text-[10px] uppercase tracking-widest text-neutral-500 mt-2">
                  {m.sessions_per_month ? `${m.sessions_per_month} sessions / mo` : 'Unlimited'}
                </p>
              </button>
            ))}
          </div>
        )
      )}
    </div>
  );
}

function TabPill({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1 rounded-full transition ${active ? 'bg-amber-500 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}
    >
      {label}
    </button>
  );
}
