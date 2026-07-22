'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save, GripVertical, ArrowUp, ArrowDown } from 'lucide-react';

const BENEFIT_LABELS: Record<string, string> = {
  membership_credit: 'Membership Credit',
  membership_discount: 'Membership Discount',
  promo_discount: 'Promo Code Discount',
  loyalty_points: 'Loyalty Points Redemption',
  gift_card: 'Gift Card',
  cash: 'Cash / Card Payment',
};

const DEFAULT_ORDER = ['membership_credit', 'membership_discount', 'promo_discount', 'loyalty_points', 'gift_card', 'cash'];

export default function BenefitSettingsPage() {
  const { ctx: tenantCtx } = useTenant();
  const { toast } = useToast();
  const tenantId = tenantCtx?.tenantId;
  const [order, setOrder] = useState<string[]>(DEFAULT_ORDER);
  const [loyaltyPointsMaxPct, setLoyaltyPointsMaxPct] = useState(50);
  const [giftCardMaxPct, setGiftCardMaxPct] = useState(100);
  const [promoStacksWithMembership, setPromoStacksWithMembership] = useState(false);
  const [creditExclusiveWithDiscount, setCreditExclusiveWithDiscount] = useState(true);
  const [pointsEarnBasis, setPointsEarnBasis] = useState<'final_amount' | 'original_amount'>('final_amount');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const { data } = await supabase
      .from('tenant_settings')
      .select('setting_key, setting_value')
      .eq('tenant_id', tenantId)
      .eq('setting_group', 'benefits');
    if (data) {
      for (const row of data) {
        if (row.setting_key === 'application_order' && Array.isArray(row.setting_value)) {
          setOrder(row.setting_value as string[]);
        }
        if (row.setting_key === 'combination_rules') {
          const rules = row.setting_value as any;
          setLoyaltyPointsMaxPct(rules.loyalty_points_max_pct ?? 50);
          setGiftCardMaxPct(rules.gift_card_max_pct ?? 100);
          setPromoStacksWithMembership(rules.promo_stacks_with_membership_discount ?? false);
          setCreditExclusiveWithDiscount(rules.membership_credit_exclusive_with_discount ?? true);
        }
        if (row.setting_key === 'points_earn_basis') {
          setPointsEarnBasis((row.setting_value as any)?.[0] === 'original_amount' ? 'original_amount' : 'final_amount');
        }
      }
    }
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { if (tenantId) load(); }, [tenantId, load]);

  function moveUp(idx: number) {
    if (idx === 0) return;
    const next = [...order];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    setOrder(next);
  }
  function moveDown(idx: number) {
    if (idx === order.length - 1) return;
    const next = [...order];
    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
    setOrder(next);
  }

  async function save() {
    if (!tenantId) return;
    setSaving(true);
    const upserts = [
      { tenant_id: tenantId, setting_group: 'benefits', setting_key: 'application_order', setting_value: JSON.parse(JSON.stringify(order)) },
      { tenant_id: tenantId, setting_group: 'benefits', setting_key: 'combination_rules', setting_value: {
        loyalty_points_max_pct: loyaltyPointsMaxPct,
        gift_card_max_pct: giftCardMaxPct,
        promo_stacks_with_membership_discount: promoStacksWithMembership,
        membership_credit_exclusive_with_discount: creditExclusiveWithDiscount,
      } as any },
      { tenant_id: tenantId, setting_group: 'benefits', setting_key: 'points_earn_basis', setting_value: [pointsEarnBasis] as any },
    ];
    const { error } = await supabase.from('tenant_settings').upsert(upserts, { onConflict: 'tenant_id,setting_group,setting_key' });
    setSaving(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Benefit settings saved' });
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-400" /></div>;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Benefit Calculation</h1>
        <p className="text-sm text-stone-500 mt-1">Configure how membership credits, discounts, promo codes, loyalty points, and gift cards combine at checkout.</p>
      </div>

      <Card className="p-6 border-stone-200">
        <h2 className="font-medium text-stone-900 mb-1">Application Priority</h2>
        <p className="text-sm text-stone-500 mb-4">Benefits are applied in this order. Drag using the arrows to reorder.</p>
        <div className="space-y-2">
          {order.map((key, idx) => (
            <div key={key} className="flex items-center gap-3 bg-stone-50 rounded-lg px-4 py-3 border border-stone-100">
              <GripVertical className="h-4 w-4 text-stone-300" />
              <span className="text-xs font-mono text-stone-400 w-6">{idx + 1}</span>
              <span className="flex-1 text-sm font-medium text-stone-800">{BENEFIT_LABELS[key] ?? key}</span>
              <Button variant="ghost" size="sm" onClick={() => moveUp(idx)} disabled={idx === 0}><ArrowUp className="h-3.5 w-3.5" /></Button>
              <Button variant="ghost" size="sm" onClick={() => moveDown(idx)} disabled={idx === order.length - 1}><ArrowDown className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6 border-stone-200">
        <h2 className="font-medium text-stone-900 mb-4">Combination Rules</h2>
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <Label>Membership credit exclusive with discount</Label>
              <p className="text-xs text-stone-400 mt-0.5">If credits cover the service, the membership percentage discount is not also applied.</p>
            </div>
            <Switch checked={creditExclusiveWithDiscount} onCheckedChange={setCreditExclusiveWithDiscount} />
          </div>
          <div className="flex items-center justify-between">
            <div>
              <Label>Promo codes stack with membership discount</Label>
              <p className="text-xs text-stone-400 mt-0.5">Allow promo code discounts on top of membership percentage discounts.</p>
            </div>
            <Switch checked={promoStacksWithMembership} onCheckedChange={setPromoStacksWithMembership} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Loyalty points max (% of total)</Label>
              <Input type="number" min="0" max="100" value={loyaltyPointsMaxPct} onChange={(e) => setLoyaltyPointsMaxPct(Number(e.target.value))} className="mt-1.5" />
              <p className="text-xs text-stone-400 mt-1">Points can cover at most this % of the remaining balance.</p>
            </div>
            <div>
              <Label>Gift card max (% of total)</Label>
              <Input type="number" min="0" max="100" value={giftCardMaxPct} onChange={(e) => setGiftCardMaxPct(Number(e.target.value))} className="mt-1.5" />
              <p className="text-xs text-stone-400 mt-1">Gift card can cover at most this % of the remaining balance.</p>
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-6 border-stone-200">
        <h2 className="font-medium text-stone-900 mb-4">Points Earning</h2>
        <div className="space-y-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="radio" name="earnBasis" checked={pointsEarnBasis === 'final_amount'} onChange={() => setPointsEarnBasis('final_amount')} className="accent-stone-800" />
            <div>
              <span className="text-sm font-medium text-stone-800">Earn on final paid amount</span>
              <p className="text-xs text-stone-400">Points are calculated after all discounts are applied.</p>
            </div>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="radio" name="earnBasis" checked={pointsEarnBasis === 'original_amount'} onChange={() => setPointsEarnBasis('original_amount')} className="accent-stone-800" />
            <div>
              <span className="text-sm font-medium text-stone-800">Earn on original amount</span>
              <p className="text-xs text-stone-400">Points are calculated on the pre-discount subtotal.</p>
            </div>
          </label>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
          Save Settings
        </Button>
      </div>
    </div>
  );
}
