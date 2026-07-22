'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  TrendingUp, Coins, DollarSign, Percent, ShieldAlert,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyProgram } from '@/lib/loyalty-types';
import { Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';

interface LiabilityRow {
  outstanding_points: number;
  dollar_liability: number;
  redemption_rate: number;
  breakage_rate: number;
}

export default function LiabilityPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [liability, setLiability] = useState<LiabilityRow | null>(null);
  const [program, setProgram] = useState<LoyaltyProgram | null>(null);
  const [loading, setLoading] = useState(true);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);

    const [liabRes, progRes] = await Promise.all([
      supabase.from('v_loyalty_liability').select('*').eq('tenant_id', ctx.tenantId).maybeSingle(),
      supabase.from('loyalty_programs').select('*').eq('tenant_id', ctx.tenantId).maybeSingle(),
    ]);

    if (liabRes.error || progRes.error) {
      toast({ title: 'Error loading liability data', variant: 'destructive' });
    } else {
      setLiability((liabRes.data as LiabilityRow) ?? null);
      setProgram((progRes.data as LoyaltyProgram) ?? null);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  const liabilityPct =
    program?.max_liability_amount && liability
      ? Math.min(100, (liability.dollar_liability / program.max_liability_amount) * 100)
      : 0;
  const warningPct = program?.warning_threshold_pct ?? 80;
  const autoPausePct = program?.auto_pause_threshold_pct ?? 100;

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Liability & Economics</h1>
          <p className="text-sm text-neutral-500">Outstanding points, dollar liability, and program guardrails.</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                icon={Coins}
                label="Outstanding Points"
                value={liability ? liability.outstanding_points.toLocaleString() : '0'}
                hint="Unredeemed balance"
              />
              <StatCard
                icon={DollarSign}
                label="Dollar Liability"
                value={liability ? `$${liability.dollar_liability.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '$0'}
                hint="At redeem value/point"
              />
              <StatCard
                icon={TrendingUp}
                label="Redemption Rate"
                value={liability ? `${liability.redemption_rate.toFixed(1)}%` : '0%'}
                hint="Redeemed / issued"
              />
              <StatCard
                icon={Percent}
                label="Breakage Rate"
                value={liability ? `${liability.breakage_rate.toFixed(1)}%` : '0%'}
                hint="Unredeemed / issued"
              />
            </div>

            {program && (
              <div className="rounded-xl border border-neutral-200 bg-white p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-neutral-400" />
                  <h3 className="font-medium text-neutral-900">Guardrail Settings</h3>
                </div>

                {program.max_liability_amount != null && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-neutral-600">Liability utilization</span>
                      <span className="font-medium text-neutral-900">
                        {liability ? `$${liability.dollar_liability.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '$0'} / ${program.max_liability_amount.toLocaleString()}
                      </span>
                    </div>
                    <Progress value={liabilityPct} className="h-2" />
                    <div className="flex items-center justify-between text-xs text-neutral-400">
                      <span>Warning at {warningPct}%</span>
                      <span>Auto-pause at {autoPausePct}%</span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2 border-t border-neutral-100">
                  <Guardrail label="Loyalty budget" value={`${program.loyalty_budget_pct}%`} />
                  <Guardrail label="Max monthly pts" value={program.max_monthly_points?.toLocaleString() ?? 'No cap'} />
                  <Guardrail label="Max annual pts" value={program.max_annual_points?.toLocaleString() ?? 'No cap'} />
                  <Guardrail label="Require approval above" value={program.require_approval_above?.toLocaleString() ?? 'None'} />
                  <Guardrail label="Redeem value / pt" value={`$${program.redeem_value_per_point}`} />
                  <Guardrail label="Expiry rule" value={program.expiry_rule.replace(/_/g, ' ')} />
                  <Guardrail label="Standard expiry" value={`${program.standard_expiry_days} days`} />
                  <Guardrail label="Grace period" value={`${program.expiry_grace_period} days`} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, hint }: { icon: typeof Coins; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-neutral-500 uppercase tracking-wide">{label}</span>
        <Icon className="w-4 h-4 text-neutral-400" />
      </div>
      <div className="text-2xl font-semibold text-neutral-900">{value}</div>
      <div className="text-xs text-neutral-400">{hint}</div>
    </div>
  );
}

function Guardrail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-neutral-500 capitalize">{label}</div>
      <div className="text-sm font-semibold text-neutral-900 capitalize">{value}</div>
    </div>
  );
}
