'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import {
  Award, Gift, Star, Flame, TrendingUp, Coins, Share2, Heart,
  ArrowRight, Sparkles, Trophy, Zap, Gamepad2,
} from 'lucide-react';

interface PortalData {
  profile: {
    id: string;
    full_name: string | null;
    loyalty_points: number;
    loyalty_enrolled_at: string | null;
  } | null;
  program: {
    id: string;
    name: string;
    points_display_name: string;
    points_label_plural: string;
    is_active: boolean;
    redeem_value_per_point: number;
  } | null;
  tier: {
    name: string;
    min_points: number;
    multiplier: number;
    color: string;
    perks: string[];
  } | null;
  nextTier: {
    name: string;
    min_points: number;
    perks: string[];
  } | null;
  rewards: Array<{
    id: string;
    name: string;
    description: string | null;
    cost_points: number;
    kind: string;
    image_url: string | null;
  }>;
  badges: Array<{
    id: string;
    badge_id: string;
    badge: { name: string; icon: string; description: string | null } | null;
  }>;
  ledger: Array<{
    id: string;
    kind: string;
    points: number;
    reason: string | null;
    status: string;
    created_at: string;
  }>;
  challenges: Array<{
    id: string;
    challenge_id: string;
    progress: number;
    target: number;
    is_completed: boolean;
    challenge: { name: string; description: string | null; bonus_points: number } | null;
  }>;
  games: Array<{
    id: string;
    name: string;
    game_type: string;
    max_plays: number | null;
    start_date: string;
    end_date: string;
    is_active: boolean;
  }>;
  gamePlays: Array<{ game_campaign_id: string }>;
  tenantId: string;
}

export default function PortalLoyaltyPage() {
  const params = useParams<{ slug: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [redeemDialog, setRedeemDialog] = useState<{ rewardId: string; name: string; cost: number } | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) { setLoading(false); return; }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, full_name, loyalty_points, loyalty_enrolled_at')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (!profile) { setLoading(false); return; }

    const { data: tenant } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', params.slug)
      .maybeSingle();

    if (!tenant) { setLoading(false); return; }

    const { data: program } = await supabase
      .from('loyalty_programs')
      .select('id, name, points_display_name, points_label_plural, is_active, redeem_value_per_point')
      .eq('tenant_id', tenant.id)
      .maybeSingle();

    const { data: tiers } = await supabase
      .from('loyalty_tiers')
      .select('name, min_points, multiplier, color, perks, sort_order')
      .eq('tenant_id', tenant.id)
      .order('min_points', { ascending: true });

    let currentTier = null;
    let nextTier = null;
    if (tiers && tiers.length > 0) {
      for (let i = 0; i < tiers.length; i++) {
        if (profile.loyalty_points >= tiers[i].min_points) {
          currentTier = tiers[i];
          nextTier = tiers[i + 1] ?? null;
        }
      }
    }

    const { data: rewards } = await supabase
      .from('loyalty_rewards')
      .select('id, name, description, cost_points, kind, image_url')
      .eq('tenant_id', tenant.id)
      .eq('is_active', true)
      .order('cost_points', { ascending: true });

    const { data: badges } = await supabase
      .from('loyalty_member_badges')
      .select('id, badge_id, badge:loyalty_badges(name, icon, description)')
      .eq('profile_id', profile.id)
      .eq('tenant_id', tenant.id);

    const { data: ledger } = await supabase
      .from('loyalty_ledger')
      .select('id, kind, points, reason, status, created_at')
      .eq('profile_id', profile.id)
      .eq('tenant_id', tenant.id)
      .order('created_at', { ascending: false })
      .limit(20);

    const { data: challenges } = await supabase
      .from('loyalty_challenge_progress')
      .select('id, challenge_id, progress, target, is_completed, challenge:loyalty_challenges(name, description, bonus_points)')
      .eq('profile_id', profile.id)
      .eq('tenant_id', tenant.id)
      .eq('is_completed', false);

    const now = new Date().toISOString();
    const { data: games } = await supabase
      .from('loyalty_game_campaigns')
      .select('id, name, game_type, max_plays, start_date, end_date, is_active')
      .eq('tenant_id', tenant.id)
      .eq('is_active', true)
      .eq('status', 'active')
      .lte('start_date', now)
      .gte('end_date', now)
      .order('created_at', { ascending: false });

    const { data: gamePlayRows } = await supabase
      .from('loyalty_game_plays')
      .select('game_campaign_id')
      .eq('profile_id', profile.id)
      .eq('tenant_id', tenant.id);

    setData({
      profile,
      program: program as PortalData['program'],
      tier: currentTier as PortalData['tier'],
      nextTier: nextTier as PortalData['nextTier'],
      rewards: (rewards as unknown as PortalData['rewards']) ?? [],
      badges: ((badges as any[]) ?? []).map((b) => ({ ...b, badge: Array.isArray(b.badge) ? b.badge[0] : b.badge })),
      ledger: (ledger as unknown as PortalData['ledger']) ?? [],
      challenges: ((challenges as any[]) ?? []).map((c) => ({ ...c, challenge: Array.isArray(c.challenge) ? c.challenge[0] : c.challenge })),
      games: (games as unknown as PortalData['games']) ?? [],
      gamePlays: gamePlayRows ?? [],
      tenantId: tenant.id,
    });
    setLoading(false);
  }, [params.slug]);

  useEffect(() => { load(); }, [load]);

  async function handlePlayGame(gameCampaignId: string) {
    if (!data?.profile) return;
    setPlaying(gameCampaignId);
    try {
      const { data: session } = await supabase.auth.getSession();
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/play-game`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.session?.access_token ?? ''}`,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
        },
        body: JSON.stringify({ gameCampaignId, profileId: data.profile.id }),
      });
      const result = await res.json();
      if (!res.ok) {
        toast({ title: 'Game play failed', description: result.error ?? 'Something went wrong.', variant: 'destructive' });
      } else {
        toast({
          title: 'You won!',
          description: `Prize: ${result.prize?.name ?? '—'} · +${result.pointsAwarded ?? 0} ${data.program?.points_label_plural ?? 'points'}`,
        });
        load();
      }
    } catch (err) {
      toast({ title: 'Game play failed', description: 'Network error. Please try again.', variant: 'destructive' });
    } finally {
      setPlaying(null);
    }
  }

  async function handleRedeem() {
    if (!redeemDialog || !data?.profile || !data?.program) return;
    setRedeeming(true);
    const { error } = await supabase
      .from('loyalty_redemptions')
      .insert({
        profile_id: data.profile.id,
        tenant_id: data.tenantId,
        reward_id: redeemDialog.rewardId,
        cost_points: redeemDialog.cost,
        status: 'pending',
      });
    setRedeeming(false);
    if (error) {
      toast({ title: 'Redemption failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Redemption submitted', description: `Your ${redeemDialog.name} redemption request has been submitted for approval.` });
      setRedeemDialog(null);
      load();
    }
  }

  if (loading) return (
    <div className="min-h-screen bg-neutral-50 p-6">
      <Skeleton className="h-32 rounded-2xl mb-4" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );

  if (!data?.profile || !data?.program) return (
    <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <Award className="w-12 h-12 text-neutral-300 mx-auto" />
        <p className="text-sm text-neutral-500">Loyalty program is not available.</p>
        <Link href={`/portal/${params.slug}`}>
          <Button variant="outline" size="sm">Back to portal</Button>
        </Link>
      </div>
    </div>
  );

  const pts = data.profile.loyalty_points ?? 0;
  const tierProgress = data.nextTier
    ? Math.min(100, Math.round((pts / data.nextTier.min_points) * 100))
    : 100;
  const pointsToNext = data.nextTier ? Math.max(0, data.nextTier.min_points - pts) : 0;
  const ptsLabel = data.program.points_label_plural;

  return (
    <div className="min-h-screen bg-neutral-50">
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Link href={`/portal/${params.slug}`} className="text-sm text-neutral-500 hover:text-neutral-900 transition">
            ← Back to portal
          </Link>
        </div>

        {/* Balance Card */}
        <Card className="overflow-hidden border-0 bg-gradient-to-br from-neutral-900 to-neutral-800 text-white">
          <CardContent className="p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-xs uppercase tracking-widest text-white/50">{data.program.name}</p>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-4xl font-bold">{pts.toLocaleString()}</span>
                  <span className="text-sm text-white/60">{ptsLabel}</span>
                </div>
              </div>
              {data.tier && (
                <div className="text-right">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-1" style={{ background: data.tier.color + '33' }}>
                    <Trophy className="w-6 h-6" style={{ color: data.tier.color }} />
                  </div>
                  <p className="text-sm font-semibold" style={{ color: data.tier.color }}>{data.tier.name}</p>
                </div>
              )}
            </div>

            {data.nextTier && (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs text-white/60 mb-1.5">
                  <span>Progress to {data.nextTier.name}</span>
                  <span>{pointsToNext} {ptsLabel} to go</span>
                </div>
                <Progress value={tierProgress} className="h-2 bg-white/10" />
              </div>
            )}

            <div className="flex items-center gap-2 mt-4">
              <p className="text-xs text-white/50">
                Estimated value: {(pts * data.program.redeem_value_per_point).toFixed(2)} {''}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <ActionButton icon={Gift} label="Redeem" href="#rewards" />
          <ActionButton icon={Share2} label="Refer Friend" href="#referral" />
          <ActionButton icon={Heart} label="Donate" href="#donate" />
          <ActionButton icon={Sparkles} label="Earn More" href="#earn" />
        </div>

        {/* Tabs */}
        <Tabs defaultValue="rewards">
          <TabsList className="w-full justify-start">
            <TabsTrigger value="rewards">Rewards</TabsTrigger>
            <TabsTrigger value="badges">Badges</TabsTrigger>
            <TabsTrigger value="challenges">Challenges</TabsTrigger>
            <TabsTrigger value="games">Games</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>

          {/* Rewards Tab */}
          <TabsContent value="rewards" id="rewards" className="space-y-3 mt-4">
            <h2 className="text-lg font-semibold text-neutral-900">Available Rewards</h2>
            {data.rewards.length === 0 ? (
              <EmptyState icon={Gift} text="No rewards available yet." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.rewards.map((reward) => {
                  const canRedeem = pts >= reward.cost_points;
                  return (
                    <Card key={reward.id} className={`rounded-xl ${canRedeem ? 'border-neutral-200' : 'border-neutral-100 opacity-60'}`}>
                      <CardContent className="p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 truncate">{reward.name}</p>
                          {reward.description && <p className="text-xs text-neutral-500 mt-0.5 line-clamp-2">{reward.description}</p>}
                          <div className="flex items-center gap-1 mt-2">
                            <Coins className="w-3.5 h-3.5 text-amber-600" />
                            <span className="text-sm font-semibold text-amber-700">{reward.cost_points.toLocaleString()}</span>
                            <span className="text-xs text-neutral-400">{ptsLabel}</span>
                          </div>
                        </div>
                        <Button size="sm" disabled={!canRedeem} onClick={() => canRedeem && setRedeemDialog({ rewardId: reward.id, name: reward.name, cost: reward.cost_points })}>
                          {canRedeem ? 'Redeem' : 'Locked'}
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* Badges Tab */}
          <TabsContent value="badges" className="space-y-3 mt-4">
            <h2 className="text-lg font-semibold text-neutral-900">Earned Badges</h2>
            {data.badges.length === 0 ? (
              <EmptyState icon={Award} text="No badges earned yet. Complete challenges to earn badges!" />
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {data.badges.map((b) => (
                  <Card key={b.id} className="rounded-xl text-center">
                    <CardContent className="p-4">
                      <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center mx-auto mb-2">
                        <Award className="w-6 h-6 text-amber-600" />
                      </div>
                      <p className="text-sm font-semibold text-neutral-900">{b.badge?.name ?? 'Badge'}</p>
                      {b.badge?.description && <p className="text-xs text-neutral-500 mt-0.5">{b.badge.description}</p>}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Challenges Tab */}
          <TabsContent value="challenges" className="space-y-3 mt-4">
            <h2 className="text-lg font-semibold text-neutral-900">Active Challenges</h2>
            {data.challenges.length === 0 ? (
              <EmptyState icon={Flame} text="No active challenges right now. Check back soon!" />
            ) : (
              <div className="space-y-3">
                {data.challenges.map((c) => {
                  const pct = Math.min(100, Math.round((c.progress / c.target) * 100));
                  return (
                    <Card key={c.id} className="rounded-xl">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-semibold text-neutral-900">{c.challenge?.name ?? 'Challenge'}</p>
                          <Badge variant="secondary" className="text-xs">+{c.challenge?.bonus_points ?? 0} pts</Badge>
                        </div>
                        {c.challenge?.description && <p className="text-xs text-neutral-500 mb-3">{c.challenge.description}</p>}
                        <div className="flex items-center justify-between text-xs text-neutral-500 mb-1.5">
                          <span>{c.progress} of {c.target}</span>
                          <span>{pct}%</span>
                        </div>
                        <Progress value={pct} className="h-2" />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* Games Tab */}
          <TabsContent value="games" className="space-y-3 mt-4">
            <h2 className="text-lg font-semibold text-neutral-900">Play Games</h2>
            {data.games.length === 0 ? (
              <EmptyState icon={Gamepad2} text="No active games right now. Check back soon!" />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.games.map((game) => {
                  const gameTypeLabel = game.game_type === 'scratch' ? 'Scratch Card' : 'Spin to Win';
                  const myPlays = data.gamePlays.filter((p) => p.game_campaign_id === game.id).length;
                  const playsRemaining = game.max_plays != null
                    ? Math.max(0, game.max_plays - myPlays)
                    : null;
                  const noPlaysLeft = playsRemaining != null && playsRemaining <= 0;
                  const isPlaying = playing === game.id;
                  return (
                    <Card key={game.id} className="rounded-xl">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Gamepad2 className="w-4 h-4 text-neutral-700 shrink-0" />
                              <p className="text-sm font-semibold text-neutral-900 truncate">{game.name}</p>
                            </div>
                            <p className="text-xs text-neutral-500 mt-1">{gameTypeLabel}</p>
                            <p className="text-xs text-neutral-400 mt-0.5">
                              {playsRemaining != null
                                ? `${playsRemaining} play${playsRemaining === 1 ? '' : 's'} remaining`
                                : 'Unlimited plays'}
                            </p>
                          </div>
                          <Button size="sm" disabled={noPlaysLeft || isPlaying} onClick={() => handlePlayGame(game.id)}>
                            {isPlaying && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                            {noPlaysLeft ? 'No plays left' : 'Play'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
                }
              </div>
            )}
          </TabsContent>

          {/* History Tab */}
          <TabsContent value="history" className="space-y-3 mt-4">
            <h2 className="text-lg font-semibold text-neutral-900">Points History</h2>
            {data.ledger.length === 0 ? (
              <EmptyState icon={Coins} text="No transactions yet." />
            ) : (
              <div className="space-y-2">
                {data.ledger.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between rounded-lg border border-neutral-200 bg-white p-3">
                    <div className="min-w-0">
                      <p className="text-sm text-neutral-900 truncate">{entry.reason ?? entry.kind}</p>
                      <p className="text-xs text-neutral-400">{new Date(entry.created_at).toLocaleDateString()}</p>
                    </div>
                    <span className={`text-sm font-semibold ${entry.points > 0 ? 'text-emerald-600' : 'text-neutral-500'}`}>
                      {entry.points > 0 ? '+' : ''}{entry.points}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={!!redeemDialog} onOpenChange={(v) => !v && setRedeemDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Redeem Reward</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-sm text-neutral-600">You are about to redeem <span className="font-semibold text-neutral-900">{redeemDialog?.name}</span> for <span className="font-semibold text-amber-700">{redeemDialog?.cost.toLocaleString()} {data?.program?.points_label_plural}</span>.</p>
            <p className="text-xs text-neutral-400">Your request will be submitted for approval. Points will be deducted once approved.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRedeemDialog(null)}>Cancel</Button>
            <Button onClick={handleRedeem} disabled={redeeming}>
              {redeeming && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
              Confirm Redemption
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActionButton({ icon: Icon, label, href }: { icon: React.ElementType; label: string; href: string }) {
  return (
    <a href={href}>
      <Card className="rounded-xl hover:border-neutral-300 transition cursor-pointer">
        <CardContent className="p-3 flex flex-col items-center gap-1.5">
          <Icon className="w-5 h-5 text-neutral-700" />
          <span className="text-xs font-medium text-neutral-700">{label}</span>
        </CardContent>
      </Card>
    </a>
  );
}

function EmptyState({ icon: Icon, text }: { icon: React.ElementType; text: string }) {
  return (
    <div className="text-center py-12 rounded-2xl border border-dashed border-neutral-200">
      <Icon className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
      <p className="text-sm text-neutral-500">{text}</p>
    </div>
  );
}
