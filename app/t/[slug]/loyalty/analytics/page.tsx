'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  TrendingUp, Users, Coins, Gift, Activity, BarChart3,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';

interface Stats {
  totalMembers: number;
  pointsIssued: number;
  pointsRedeemed: number;
  redemptionRate: number;
  activeCampaigns: number;
}

export default function AnalyticsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);

    const [membersRes, issuedRes, redeemedRes, campaignsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .or('loyalty_points.gt.0,loyalty_enrolled_at.not.is.null'),
      supabase
        .from('loyalty_ledger')
        .select('points')
        .eq('tenant_id', ctx.tenantId)
        .in('kind', ['earn', 'bonus']),
      supabase
        .from('loyalty_ledger')
        .select('points')
        .eq('tenant_id', ctx.tenantId)
        .eq('kind', 'redeem'),
      supabase
        .from('loyalty_campaigns')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', ctx.tenantId)
        .eq('is_active', true),
    ]);

    if (membersRes.error || issuedRes.error || redeemedRes.error) {
      toast({ title: 'Error loading analytics', variant: 'destructive' });
      setLoading(false);
      return;
    }

    const totalMembers = membersRes.count ?? 0;
    const pointsIssued = (issuedRes.data ?? []).reduce((s, r: { points: number }) => s + Math.abs(r.points), 0);
    const pointsRedeemed = Math.abs((redeemedRes.data ?? []).reduce((s, r: { points: number }) => s + Math.abs(r.points), 0));
    const redemptionRate = pointsIssued > 0 ? (pointsRedeemed / pointsIssued) * 100 : 0;

    setStats({
      totalMembers,
      pointsIssued,
      pointsRedeemed,
      redemptionRate,
      activeCampaigns: campaignsRes.count ?? 0,
    });
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  const cards = stats ? [
    { label: 'Total Members', value: stats.totalMembers.toLocaleString(), icon: Users, hint: 'Enrolled in loyalty' },
    { label: 'Points Issued', value: stats.pointsIssued.toLocaleString(), icon: Coins, hint: 'All-time earned + bonus' },
    { label: 'Points Redeemed', value: stats.pointsRedeemed.toLocaleString(), icon: Gift, hint: 'All-time redeemed' },
    { label: 'Redemption Rate', value: `${stats.redemptionRate.toFixed(1)}%`, icon: TrendingUp, hint: 'Redeemed / issued' },
  ] : [];

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Loyalty Analytics</h1>
          <p className="text-sm text-neutral-500">Program performance at a glance.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)
            : cards.map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.label} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-neutral-500 uppercase tracking-wide">{c.label}</span>
                      <Icon className="w-4 h-4 text-neutral-400" />
                    </div>
                    <div className="text-2xl font-semibold text-neutral-900">{c.value}</div>
                    <div className="text-xs text-neutral-400">{c.hint}</div>
                  </div>
                );
              })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-neutral-400" />
              <h3 className="font-medium text-neutral-900">Points flow (last 12 weeks)</h3>
            </div>
            <div className="h-48 flex items-end justify-center text-sm text-neutral-400 border border-dashed border-neutral-200 rounded-lg">
              Chart placeholder — connect a charting library.
            </div>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-neutral-400" />
              <h3 className="font-medium text-neutral-900">Redemptions over time</h3>
            </div>
            <div className="h-48 flex items-end justify-center text-sm text-neutral-400 border border-dashed border-neutral-200 rounded-lg">
              Chart placeholder — connect a charting library.
            </div>
          </div>
        </div>

        {!loading && stats && (
          <div className="rounded-xl border border-neutral-200 bg-white p-6 space-y-3">
            <h3 className="font-medium text-neutral-900">Quick stats</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <div className="text-neutral-500">Active campaigns</div>
                <div className="font-semibold text-neutral-900">{stats.activeCampaigns}</div>
              </div>
              <div>
                <div className="text-neutral-500">Net points outstanding</div>
                <div className="font-semibold text-neutral-900">{Math.max(0, stats.pointsIssued - stats.pointsRedeemed).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-neutral-500">Avg. points / member</div>
                <div className="font-semibold text-neutral-900">
                  {stats.totalMembers > 0 ? Math.round(stats.pointsIssued / stats.totalMembers).toLocaleString() : '0'}
                </div>
              </div>
              <div>
                <div className="text-neutral-500">Breakage rate</div>
                <div className="font-semibold text-neutral-900">{(100 - stats.redemptionRate).toFixed(1)}%</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
