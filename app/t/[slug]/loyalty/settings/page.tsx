'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save } from 'lucide-react';
import {
  CALCULATION_METHODS, AWARD_TIMINGS, POINTS_ROUNDING, EXPIRY_RULES,
} from '@/lib/loyalty-types';
import type { LoyaltyProgram } from '@/lib/loyalty-types';

export default function LoyaltySettingsPage() {
  const params = useParams<{ slug: string }>();
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [program, setProgram] = useState<LoyaltyProgram | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!ctx) return;
    const { data } = await supabase
      .from('loyalty_programs')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .maybeSingle();
    setProgram(data as LoyaltyProgram | null);
    setLoading(false);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  function update<K extends keyof LoyaltyProgram>(key: K, value: LoyaltyProgram[K]) {
    setProgram((p) => p ? { ...p, [key]: value } : p);
  }

  async function save() {
    if (!program || !ctx) return;
    setSaving(true);
    const { error } = await supabase
      .from('loyalty_programs')
      .update({
        name: program.name,
        description: program.description,
        is_active: program.is_active,
        points_per_currency: program.points_per_currency,
        points_per_visit: program.points_per_visit,
        welcome_bonus: program.welcome_bonus,
        redeem_value_per_point: program.redeem_value_per_point,
        points_display_name: program.points_display_name,
        points_label_singular: program.points_label_singular,
        points_label_plural: program.points_label_plural,
        program_icon: program.program_icon,
        program_theme: program.program_theme,
        terms_and_conditions: program.terms_and_conditions,
        consent_required: program.consent_required,
        auto_enrollment: program.auto_enrollment,
        manual_enrollment: program.manual_enrollment,
        enroll_after_first_visit: program.enroll_after_first_visit,
        enroll_via_portal: program.enroll_via_portal,
        enroll_via_qr: program.enroll_via_qr,
        calculation_method: program.calculation_method,
        award_timing: program.award_timing,
        points_rounding: program.points_rounding,
        expiry_rule: program.expiry_rule,
        standard_expiry_days: program.standard_expiry_days,
        bonus_expiry_days: program.bonus_expiry_days,
        expiry_warning_days: program.expiry_warning_days,
        send_expiry_notifications: program.send_expiry_notifications,
        expiry_grace_period: program.expiry_grace_period,
        allow_expiry_override: program.allow_expiry_override,
        loyalty_budget_pct: program.loyalty_budget_pct,
        exclude_taxes: program.exclude_taxes,
        exclude_tips: program.exclude_tips,
        exclude_giftcard_from_standard: program.exclude_giftcard_from_standard,
        max_points_per_transaction: program.max_points_per_transaction,
        points_plus_cash_enabled: program.points_plus_cash_enabled,
        min_points_contribution: program.min_points_contribution,
        max_points_contribution_pct: program.max_points_contribution_pct,
        point_conversion_rate: program.point_conversion_rate,
        refund_allocation: program.refund_allocation,
        expiry_months: program.expiry_months,
        warning_threshold_pct: program.warning_threshold_pct,
        auto_pause_threshold_pct: program.auto_pause_threshold_pct,
        max_monthly_points: program.max_monthly_points,
        transfers_enabled: program.transfers_enabled,
        min_transfer: program.min_transfer,
        max_transfer: program.max_transfer,
        monthly_transfer_limit: program.monthly_transfer_limit,
        annual_transfer_limit: program.annual_transfer_limit,
        transfer_fee_pct: program.transfer_fee_pct,
        setup_completed: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', program.id);

    setSaving(false);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Saved', description: 'Loyalty program settings updated.' });
    }
  }

  if (!ctx || loading || !program) return (
    <div className="min-h-screen">
      <LoyaltySubnav baseHref={`/t/${params.slug}/loyalty`} />
      <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>
    </div>
  );

  const baseHref = `/t/${ctx.tenant.slug}/loyalty`;

  return (
    <div className="min-h-screen">
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 max-w-4xl space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-neutral-900">Program Settings</h1>
            <p className="text-sm text-neutral-500 mt-1">Configure your loyalty program rules, earning, and expiry.</p>
          </div>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
            Save Settings
          </Button>
        </div>

        {/* General */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-neutral-900">General</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Program Name</Label>
              <Input value={program.name} onChange={(e) => update('name', e.target.value)} />
            </div>
            <div>
              <Label>Program Description</Label>
              <Input value={program.description ?? ''} onChange={(e) => update('description', e.target.value)} />
            </div>
            <div>
              <Label>Points Display Name</Label>
              <Input value={program.points_display_name} onChange={(e) => update('points_display_name', e.target.value)} />
            </div>
            <div>
              <Label>Singular Label</Label>
              <Input value={program.points_label_singular} onChange={(e) => update('points_label_singular', e.target.value)} />
            </div>
            <div>
              <Label>Plural Label</Label>
              <Input value={program.points_label_plural} onChange={(e) => update('points_label_plural', e.target.value)} />
            </div>
            <div>
              <Label>Terms & Conditions</Label>
              <Textarea value={program.terms_and_conditions ?? ''} onChange={(e) => update('terms_and_conditions', e.target.value)} rows={3} />
            </div>
          </div>
          <div className="flex items-center gap-6 flex-wrap">
            <div className="flex items-center gap-2">
              <Switch checked={program.is_active} onCheckedChange={(v) => update('is_active', v)} />
              <Label>Program Active</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={program.consent_required} onCheckedChange={(v) => update('consent_required', v)} />
              <Label>Consent Required</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={program.auto_enrollment} onCheckedChange={(v) => update('auto_enrollment', v)} />
              <Label>Auto Enrollment</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={program.enroll_after_first_visit} onCheckedChange={(v) => update('enroll_after_first_visit', v)} />
              <Label>Enroll After First Visit</Label>
            </div>
          </div>
        </section>

        {/* Earning */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-neutral-900">Points Calculation</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Calculation Method</Label>
              <Select value={program.calculation_method} onValueChange={(v) => update('calculation_method', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CALCULATION_METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Award Timing</Label>
              <Select value={program.award_timing} onValueChange={(v) => update('award_timing', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {AWARD_TIMINGS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Points Rounding</Label>
              <Select value={program.points_rounding} onValueChange={(v) => update('points_rounding', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {POINTS_ROUNDING.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Points Per Currency Unit</Label>
              <Input type="number" step="0.01" value={program.points_per_currency} onChange={(e) => update('points_per_currency', parseFloat(e.target.value))} />
            </div>
            <div>
              <Label>Points Per Visit</Label>
              <Input type="number" value={program.points_per_visit} onChange={(e) => update('points_per_visit', parseInt(e.target.value))} />
            </div>
            <div>
              <Label>Welcome Bonus</Label>
              <Input type="number" value={program.welcome_bonus} onChange={(e) => update('welcome_bonus', parseInt(e.target.value))} />
            </div>
            <div>
              <Label>Redeem Value Per Point</Label>
              <Input type="number" step="0.0001" value={program.redeem_value_per_point} onChange={(e) => update('redeem_value_per_point', parseFloat(e.target.value))} />
            </div>
            <div>
              <Label>Max Points Per Transaction</Label>
              <Input type="number" value={program.max_points_per_transaction ?? ''} onChange={(e) => update('max_points_per_transaction', e.target.value ? parseInt(e.target.value) : null)} />
            </div>
          </div>
        </section>

        {/* Expiry */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-neutral-900">Expiry Rules</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Expiry Rule</Label>
              <Select value={program.expiry_rule} onValueChange={(v) => update('expiry_rule', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPIRY_RULES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Standard Expiry (days)</Label>
              <Input type="number" value={program.standard_expiry_days} onChange={(e) => update('standard_expiry_days', parseInt(e.target.value))} />
            </div>
            <div>
              <Label>Bonus Expiry (days)</Label>
              <Input type="number" value={program.bonus_expiry_days} onChange={(e) => update('bonus_expiry_days', parseInt(e.target.value))} />
            </div>
            <div>
              <Label>Warning Period (days before expiry)</Label>
              <Input type="number" value={program.expiry_warning_days} onChange={(e) => update('expiry_warning_days', parseInt(e.target.value))} />
            </div>
            <div>
              <Label>Grace Period (days)</Label>
              <Input type="number" value={program.expiry_grace_period} onChange={(e) => update('expiry_grace_period', parseInt(e.target.value))} />
            </div>
          </div>
          <div className="flex items-center gap-6 flex-wrap">
            <div className="flex items-center gap-2">
              <Switch checked={program.send_expiry_notifications} onCheckedChange={(v) => update('send_expiry_notifications', v)} />
              <Label>Send Expiry Notifications</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={program.allow_expiry_override} onCheckedChange={(v) => update('allow_expiry_override', v)} />
              <Label>Allow Manager Override</Label>
            </div>
          </div>
        </section>

        {/* Guardrails */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-neutral-900">Economics & Guardrails</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Loyalty Budget (% of revenue)</Label>
              <Input type="number" step="0.01" value={program.loyalty_budget_pct} onChange={(e) => update('loyalty_budget_pct', parseFloat(e.target.value))} />
            </div>
            <div>
              <Label>Warning Threshold (%)</Label>
              <Input type="number" step="0.01" value={program.warning_threshold_pct} onChange={(e) => update('warning_threshold_pct', parseFloat(e.target.value))} />
            </div>
            <div>
              <Label>Auto-Pause Threshold (%)</Label>
              <Input type="number" step="0.01" value={program.auto_pause_threshold_pct} onChange={(e) => update('auto_pause_threshold_pct', parseFloat(e.target.value))} />
            </div>
            <div>
              <Label>Max Monthly Points</Label>
              <Input type="number" value={program.max_monthly_points ?? ''} onChange={(e) => update('max_monthly_points', e.target.value ? parseInt(e.target.value) : null)} />
            </div>
          </div>
          <div className="flex items-center gap-6 flex-wrap">
            <div className="flex items-center gap-2">
              <Switch checked={program.exclude_taxes} onCheckedChange={(v) => update('exclude_taxes', v)} />
              <Label>Exclude Taxes</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={program.exclude_tips} onCheckedChange={(v) => update('exclude_tips', v)} />
              <Label>Exclude Tips</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={program.exclude_giftcard_from_standard} onCheckedChange={(v) => update('exclude_giftcard_from_standard', v)} />
              <Label>Exclude Gift Card Value</Label>
            </div>
          </div>
        </section>

        {/* Points Plus Cash */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-neutral-900">Points Plus Cash</h2>
          <div className="flex items-center gap-2">
            <Switch checked={program.points_plus_cash_enabled} onCheckedChange={(v) => update('points_plus_cash_enabled', v)} />
            <Label>Enable Points Plus Cash</Label>
          </div>
          {program.points_plus_cash_enabled && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label>Min Points Contribution</Label>
                <Input type="number" value={program.min_points_contribution} onChange={(e) => update('min_points_contribution', parseInt(e.target.value))} />
              </div>
              <div>
                <Label>Max Points (%)</Label>
                <Input type="number" step="0.01" value={program.max_points_contribution_pct} onChange={(e) => update('max_points_contribution_pct', parseFloat(e.target.value))} />
              </div>
              <div>
                <Label>Point Conversion Rate</Label>
                <Input type="number" step="0.0001" value={program.point_conversion_rate} onChange={(e) => update('point_conversion_rate', parseFloat(e.target.value))} />
              </div>
            </div>
          )}
        </section>

        {/* Transfers */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-neutral-900">Point Transfers</h2>
          <div className="flex items-center gap-2">
            <Switch checked={program.transfers_enabled} onCheckedChange={(v) => update('transfers_enabled', v)} />
            <Label>Enable Member-to-Member Transfers</Label>
          </div>
          {program.transfers_enabled && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label>Min Transfer</Label>
                <Input type="number" value={program.min_transfer} onChange={(e) => update('min_transfer', parseInt(e.target.value))} />
              </div>
              <div>
                <Label>Max Transfer</Label>
                <Input type="number" value={program.max_transfer} onChange={(e) => update('max_transfer', parseInt(e.target.value))} />
              </div>
              <div>
                <Label>Transfer Fee (%)</Label>
                <Input type="number" step="0.01" value={program.transfer_fee_pct} onChange={(e) => update('transfer_fee_pct', parseFloat(e.target.value))} />
              </div>
            </div>
          )}
        </section>

        <div className="pt-4">
          <Button onClick={save} disabled={saving} size="lg" className="w-full">
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
            Save All Settings
          </Button>
        </div>
      </div>
    </div>
  );
}
