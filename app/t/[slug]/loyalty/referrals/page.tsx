'use client';

import { useCallback, useEffect, useState } from 'react';
import { Share2, Users, Gift, TrendingUp } from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';

interface ReferralStat {
  profile_id: string;
  profile?: { full_name: string | null }[] | null;
  total_points: number;
  referral_count: number;
}

export default function ReferralsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [stats, setStats] = useState<ReferralStat[]>([]);
  const [totals, setTotals] = useState({ referrers: 0, points: 0, referrals: 0 });
  const [loading, setLoading] = useState(true);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_ledger')
      .select('profile_id, points, reason, profile:profiles(full_name)')
      .eq('tenant_id', ctx.tenantId)
      .eq('kind', 'earn')
      .ilike('reason', '%referral%');
    if (error) {
      toast({ title: 'Error loading referrals', description: error.message, variant: 'destructive' });
      setLoading(false);
      return;
    }
    // Aggregate per referrer
    const map = new Map<string, ReferralStat>();
    let totalPoints = 0;
    let totalReferrals = 0;
    (data ?? []).forEach((r) => {
      const existing = map.get(r.profile_id);
      const pts = Math.abs(r.points);
      if (existing) {
        existing.total_points += pts;
        existing.referral_count += 1;
      } else {
        map.set(r.profile_id, {
          profile_id: r.profile_id,
          profile: r.profile,
          total_points: pts,
          referral_count: 1,
        });
      }
      totalPoints += pts;
      totalReferrals += 1;
    });
    const arr = Array.from(map.values()).sort((a, b) => b.total_points - a.total_points);
    setStats(arr);
    setTotals({ referrers: arr.length, points: totalPoints, referrals: totalReferrals });
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  const cards = [
    { label: 'Total Referrers', value: totals.referrers.toLocaleString(), icon: Users, hint: 'Members who referred' },
    { label: 'Referrals Made', value: totals.referrals.toLocaleString(), icon: Share2, hint: 'Total referral events' },
    { label: 'Points Awarded', value: totals.points.toLocaleString(), icon: Gift, hint: 'From referral bonuses' },
  ];

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Referrals</h1>
          <p className="text-sm text-neutral-500">Referral activity from loyalty ledger and program configuration.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {loading
            ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)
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

        <div className="rounded-xl border border-neutral-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-neutral-400" />
            <h3 className="font-medium text-neutral-900">Referral Configuration</h3>
            <Badge variant="outline" className="ml-auto text-xs">Placeholder</Badge>
          </div>
          <p className="text-sm text-neutral-500">
            Configure referral reward amounts and rules. These settings will be wired to earning rules in a future update.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Referrer bonus (points)</Label>
              <Input type="number" defaultValue={100} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Referee bonus (points)</Label>
              <Input type="number" defaultValue={50} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Trigger on</Label>
              <Input defaultValue="First completed visit" disabled />
            </div>
            <label className="flex items-center gap-2 text-sm text-neutral-700 pt-6">
              <Switch disabled /> Double-sided rewards
            </label>
          </div>
          <div>
            <Button disabled>Save configuration</Button>
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 m-3" />
            ))}
          </div>
        ) : stats.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Share2 className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No referral activity yet</h3>
            <p className="text-sm text-neutral-500 mt-1">Referral earnings will appear here once members start referring.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Referrer</TableHead>
                  <TableHead>Referrals</TableHead>
                  <TableHead>Points earned</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.map((s) => (
                  <TableRow key={s.profile_id}>
                    <TableCell className="font-medium text-neutral-900">{s.profile?.[0]?.full_name ?? 'Unknown'}</TableCell>
                    <TableCell>{s.referral_count}</TableCell>
                    <TableCell className="font-medium text-green-600">+{s.total_points}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
