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
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import {
  Award, Sparkles, Gift, Users, Plus, Trash2, Edit2, Loader2, Coins, TrendingUp, ArrowUpRight,
  ArrowDownRight, PlusCircle, MinusCircle, Info, Layers, Rocket,
} from 'lucide-react';
import Link from 'next/link';

type RewardKind = 'discount_percent' | 'discount_amount' | 'free_service' | 'free_product' | 'gift' | 'upgrade';

interface Program {
  id: string;
  name: string;
  is_active: boolean;
  points_per_currency: number;
  points_per_visit: number;
  welcome_bonus: number;
  expiry_days: number;
  redeem_value_per_point: number;
  terms_url: string | null;
  setup_completed?: boolean;
}

interface Tier {
  id: string;
  name: string;
  min_points: number;
  multiplier: number;
  perks: string[];
  color: string;
  sort_order: number;
}

interface Reward {
  id: string;
  name: string;
  description: string | null;
  cost_points: number;
  kind: RewardKind;
  value: number | null;
  service_id: string | null;
  product_id: string | null;
  redemption_limit: number | null;
  is_active: boolean;
}

interface Member {
  id: string;
  full_name: string | null;
  phone: string | null;
  loyalty_points: number;
}

interface LedgerEntry {
  id: string;
  profile_id: string;
  kind: 'earn' | 'redeem' | 'adjust' | 'expire' | 'welcome';
  points: number;
  balance_after: number | null;
  reason: string | null;
  created_at: string;
  profile?: { full_name: string | null };
}

const REWARD_KIND_LABEL: Record<RewardKind, string> = {
  discount_percent: 'Discount (%)',
  discount_amount: 'Discount (amount)',
  free_service: 'Free service',
  free_product: 'Free product',
  gift: 'Gift',
  upgrade: 'Upgrade',
};

const DEFAULT_TIER_COLORS = ['#a8a29e', '#f5f5f4', '#fbbf24', '#f97316', '#8b5cf6'];

export default function TenantLoyaltyPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [program, setProgram] = useState<Program | null>(null);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [tierDialog, setTierDialog] = useState(false);
  const [editingTier, setEditingTier] = useState<Tier | null>(null);
  const [rewardDialog, setRewardDialog] = useState(false);
  const [editingReward, setEditingReward] = useState<Reward | null>(null);
  const [adjustDialog, setAdjustDialog] = useState(false);
  const [adjustMember, setAdjustMember] = useState<Member | null>(null);

  const currency = ctx?.tenant.default_currency ?? 'USD';
  const currencyFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency }), [currency]);

  const load = useCallback(async () => {
    if (!ctx) return;
    setLoading(true);
    let currentProgram: Program | null = null;
    const { data: existing } = await supabase.from('loyalty_programs').select('*').eq('tenant_id', ctx.tenantId).maybeSingle();
    if (existing) {
      currentProgram = existing as Program;
    } else {
      const { data: created } = await supabase.from('loyalty_programs').insert({ tenant_id: ctx.tenantId }).select('*').single();
      currentProgram = (created ?? null) as Program | null;
    }
    setProgram(currentProgram);

    if (currentProgram) {
      const [tiersRes, rewardsRes, membersRes, ledgerRes] = await Promise.all([
        supabase.from('loyalty_tiers').select('*').eq('program_id', currentProgram.id).order('min_points'),
        supabase.from('loyalty_rewards').select('*').eq('program_id', currentProgram.id).order('cost_points'),
        supabase
          .from('tenant_customers')
          .select('profile:profiles(id, full_name, phone, loyalty_points)')
          .eq('tenant_id', ctx.tenantId)
          .limit(200),
        supabase
          .from('loyalty_ledger')
          .select('id, profile_id, kind, points, balance_after, reason, created_at, profile:profiles(full_name)')
          .eq('tenant_id', ctx.tenantId)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      setTiers(((tiersRes.data ?? []) as any[]).map((t) => ({ ...t, perks: Array.isArray(t.perks) ? t.perks : [] })));
      setRewards((rewardsRes.data ?? []) as Reward[]);
      const memberRows: Member[] = [];
      for (const row of (membersRes.data ?? []) as any[]) {
        if (row.profile) memberRows.push(row.profile as Member);
      }
      memberRows.sort((a, b) => (b.loyalty_points ?? 0) - (a.loyalty_points ?? 0));
      setMembers(memberRows);
      setLedger(((ledgerRes.data ?? []) as any[]).map((r) => ({
        ...r,
        profile: Array.isArray(r.profile) ? r.profile[0] ?? null : r.profile,
      })) as LedgerEntry[]);
    }
    setLoading(false);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const totalPoints = members.reduce((s, m) => s + Number(m.loyalty_points ?? 0), 0);
    const activeMembers = members.filter((m) => (m.loyalty_points ?? 0) > 0).length;
    const outstandingValue = program ? totalPoints * Number(program.redeem_value_per_point) : 0;
    return { totalPoints, activeMembers, outstandingValue };
  }, [members, program]);

  const tierFor = useCallback((points: number): Tier | null => {
    if (tiers.length === 0) return null;
    const sorted = [...tiers].sort((a, b) => b.min_points - a.min_points);
    return sorted.find((t) => points >= t.min_points) ?? null;
  }, [tiers]);

  async function saveProgram(updates: Partial<Program>) {
    if (!ctx || !program) return;
    const { error } = await supabase.from('loyalty_programs').update(updates).eq('id', program.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'loyalty.program.updated', entityType: 'loyalty_program', entityId: program.id, after: updates });
    load();
  }

  async function deleteTier(id: string) {
    if (!ctx || !confirm('Delete this tier?')) return;
    const { error } = await supabase.from('loyalty_tiers').delete().eq('id', id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  async function deleteReward(id: string) {
    if (!ctx || !confirm('Delete this reward?')) return;
    const { error } = await supabase.from('loyalty_rewards').delete().eq('id', id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  async function toggleReward(reward: Reward) {
    if (!ctx) return;
    const { error } = await supabase.from('loyalty_rewards').update({ is_active: !reward.is_active }).eq('id', reward.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  if (!ctx || loading || !program) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const baseHref = `/t/${ctx.tenant.slug}/loyalty`;

  return (
    <div className="min-h-screen">
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        {!program.setup_completed && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Rocket className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-amber-900">Complete Loyalty Setup</p>
                <p className="text-xs text-amber-700 mt-0.5">Configure your earning rules, tiers, and rewards to activate your loyalty program.</p>
              </div>
            </div>
            <Link href={`${baseHref}/settings`} className="text-xs font-medium text-amber-900 underline underline-offset-2 shrink-0">
              Set up now →
            </Link>
          </div>
        )}
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Retention</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Loyalty Dashboard</h1>
          <p className="text-sm text-neutral-500 mt-1">Reward customers for every visit and every dollar spent.</p>
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <span className="text-xs text-neutral-600">{program.is_active ? 'Active' : 'Paused'}</span>
          <span className="relative inline-flex h-6 w-11 items-center rounded-full transition" style={{ backgroundColor: program.is_active ? '#059669' : '#d4d4d8' }}>
            <span onClick={() => saveProgram({ is_active: !program.is_active })} className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${program.is_active ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </span>
        </label>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={Users} label="Members" value={totals.activeMembers.toString()} />
        <StatCard icon={Coins} label="Total points outstanding" value={totals.totalPoints.toLocaleString()} />
        <StatCard icon={TrendingUp} label="Liability at redeem rate" value={currencyFmt.format(totals.outstandingValue)} />
        <StatCard icon={Gift} label="Active rewards" value={rewards.filter((r) => r.is_active).length.toString()} />
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5">
        <p className="text-sm font-semibold text-neutral-900 mb-3">Earning rules</p>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          <NumberField label={`Points per ${currency}`} value={program.points_per_currency} step={0.1} onSave={(v) => saveProgram({ points_per_currency: v })} help="How many points a customer earns per unit spent." />
          <NumberField label="Points per visit" value={program.points_per_visit} step={1} onSave={(v) => saveProgram({ points_per_visit: v })} help="Flat bonus per completed booking (in addition to spend)." />
          <NumberField label="Welcome bonus" value={program.welcome_bonus} step={1} onSave={(v) => saveProgram({ welcome_bonus: v })} help="Points granted on first sign-up." />
          <NumberField label={`Redeem value per point (${currency})`} value={program.redeem_value_per_point} step={0.001} onSave={(v) => saveProgram({ redeem_value_per_point: v })} help="Used to display cash value of a customer's balance." />
          <NumberField label="Points expire after (days)" value={program.expiry_days} step={1} onSave={(v) => saveProgram({ expiry_days: v })} help="0 means points never expire." />
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Program name</span>
            <Input defaultValue={program.name} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== program.name && saveProgram({ name: e.target.value.trim() })} />
          </label>
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Layers className="w-4 h-4 text-neutral-400" /> Tiers</p>
            <p className="text-xs text-neutral-500 mt-0.5">Customers move up automatically as their lifetime points grow.</p>
          </div>
          <Button onClick={() => { setEditingTier(null); setTierDialog(true); }} size="sm" className="bg-neutral-900 hover:bg-neutral-800 text-white">
            <Plus className="w-3.5 h-3.5 mr-1" /> New tier
          </Button>
        </div>
        {tiers.length === 0 ? (
          <p className="text-center py-6 text-sm text-neutral-500">Add tiers to reward loyalty milestones.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tiers.map((tier) => (
              <div key={tier.id} className="rounded-xl border border-neutral-200 p-4 flex-1 min-w-[240px] max-w-sm">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tier.color }} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-900 truncate">{tier.name}</p>
                      <p className="text-[11px] text-neutral-500 tabular-nums">{tier.min_points.toLocaleString()}+ pts · {tier.multiplier}× earning</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditingTier(tier); setTierDialog(true); }} className="p-1 rounded text-neutral-400 hover:text-neutral-800"><Edit2 className="w-3 h-3" /></button>
                    <button onClick={() => deleteTier(tier.id)} className="p-1 rounded text-neutral-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>
                {tier.perks.length > 0 && (
                  <ul className="space-y-1 mt-3">
                    {tier.perks.map((p, i) => (
                      <li key={i} className="text-xs text-neutral-600 flex items-start gap-1.5">
                        <Sparkles className="w-3 h-3 text-amber-500 shrink-0 mt-0.5" />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Gift className="w-4 h-4 text-neutral-400" /> Rewards catalog</p>
            <p className="text-xs text-neutral-500 mt-0.5">Customers see these on their portal and can redeem points at the point of sale.</p>
          </div>
          <Button onClick={() => { setEditingReward(null); setRewardDialog(true); }} size="sm" className="bg-neutral-900 hover:bg-neutral-800 text-white">
            <Plus className="w-3.5 h-3.5 mr-1" /> New reward
          </Button>
        </div>
        {rewards.length === 0 ? (
          <p className="text-center py-6 text-sm text-neutral-500">Add rewards so customers have something to redeem.</p>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
            {rewards.map((r) => (
              <div key={r.id} className={`rounded-xl border p-4 transition ${r.is_active ? 'border-neutral-200 bg-white' : 'border-neutral-100 bg-neutral-50 opacity-60'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 truncate">{r.name}</p>
                    <p className="text-[11px] uppercase tracking-widest text-neutral-500 mt-0.5">{REWARD_KIND_LABEL[r.kind]}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><Coins className="w-3 h-3" /> {r.cost_points.toLocaleString()}</p>
                    {r.value !== null && r.value !== undefined && (
                      <p className="text-[10px] text-neutral-500 mt-0.5 tabular-nums">
                        {r.kind === 'discount_percent' ? `${Number(r.value)}% off` : currencyFmt.format(Number(r.value))}
                      </p>
                    )}
                  </div>
                </div>
                {r.description && <p className="text-xs text-neutral-600 mt-2 line-clamp-2">{r.description}</p>}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-neutral-100">
                  <button onClick={() => toggleReward(r)} className={`text-[10px] uppercase tracking-widest px-2 py-1 rounded-md ${r.is_active ? 'text-emerald-700 bg-emerald-50' : 'text-neutral-600 bg-neutral-100'}`}>
                    {r.is_active ? 'Active' : 'Off'}
                  </button>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditingReward(r); setRewardDialog(true); }} className="p-1 rounded text-neutral-400 hover:text-neutral-800"><Edit2 className="w-3 h-3" /></button>
                    <button onClick={() => deleteReward(r.id)} className="p-1 rounded text-neutral-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 rounded-2xl bg-white border border-neutral-200">
          <div className="p-5 border-b border-neutral-100">
            <p className="text-sm font-semibold text-neutral-900">Top members by points</p>
            <p className="text-xs text-neutral-500 mt-0.5">Click a customer to adjust their balance.</p>
          </div>
          {members.length === 0 ? (
            <p className="text-center py-10 text-sm text-neutral-500">No customers have earned points yet.</p>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              {members.slice(0, 30).map((m) => {
                const tier = tierFor(m.loyalty_points ?? 0);
                return (
                  <button
                    key={m.id}
                    onClick={() => { setAdjustMember(m); setAdjustDialog(true); }}
                    className="w-full text-left px-5 py-3 hover:bg-neutral-50 flex items-center justify-between border-b border-neutral-50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-neutral-900 truncate">{m.full_name ?? 'Customer'}</p>
                      <p className="text-[11px] text-neutral-500">{m.phone ?? '—'}</p>
                    </div>
                    <div className="text-right ml-4">
                      <p className="text-sm font-semibold tabular-nums text-neutral-900">{(m.loyalty_points ?? 0).toLocaleString()} pts</p>
                      {tier && (
                        <p className="text-[10px] uppercase tracking-widest inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tier.color }} />
                          {tier.name}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-white border border-neutral-200">
          <div className="p-5 border-b border-neutral-100">
            <p className="text-sm font-semibold text-neutral-900">Recent activity</p>
            <p className="text-xs text-neutral-500 mt-0.5">Points earned, redeemed, or adjusted.</p>
          </div>
          {ledger.length === 0 ? (
            <p className="text-center py-10 text-sm text-neutral-500">Nothing yet.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {ledger.map((entry) => {
                const positive = entry.points >= 0;
                const Icon = positive ? ArrowUpRight : ArrowDownRight;
                return (
                  <li key={entry.id} className="px-5 py-3 flex items-center justify-between border-b border-neutral-50 text-sm">
                    <div className="min-w-0">
                      <p className="text-neutral-900 truncate">{entry.profile?.full_name ?? 'Customer'}</p>
                      <p className="text-[11px] text-neutral-500 truncate">{entry.reason ?? entry.kind}</p>
                    </div>
                    <div className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${positive ? 'text-emerald-700' : 'text-red-600'}`}>
                      <Icon className="w-3 h-3" />
                      {positive ? '+' : ''}{entry.points}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <TierDialog
        open={tierDialog}
        onClose={() => setTierDialog(false)}
        editing={editingTier}
        tenantId={ctx.tenantId}
        programId={program.id}
        onSaved={() => { setTierDialog(false); load(); }}
      />

      <RewardDialog
        open={rewardDialog}
        onClose={() => setRewardDialog(false)}
        editing={editingReward}
        tenantId={ctx.tenantId}
        programId={program.id}
        onSaved={() => { setRewardDialog(false); load(); }}
      />

      <AdjustDialog
        open={adjustDialog}
        member={adjustMember}
        onClose={() => setAdjustDialog(false)}
        tenantId={ctx.tenantId}
        onSaved={() => { setAdjustDialog(false); load(); }}
      />
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white border border-neutral-200 p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</p>
        <Icon className="w-3.5 h-3.5 text-neutral-400" />
      </div>
      <p className="mt-2 text-xl font-semibold text-neutral-900 tabular-nums">{value}</p>
    </div>
  );
}

function NumberField({ label, value, step, onSave, help }: { label: string; value: number; step: number; onSave: (v: number) => void; help?: string }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  return (
    <label className="block space-y-1">
      <span className="text-[10px] uppercase tracking-widest text-neutral-500 flex items-center gap-1">
        {label}
        {help && (
          <span className="relative group inline-block">
            <Info className="w-3 h-3 text-neutral-400" />
            <span className="pointer-events-none absolute left-0 top-4 z-10 opacity-0 group-hover:opacity-100 transition bg-neutral-900 text-white text-[10px] normal-case tracking-normal px-2 py-1 rounded whitespace-normal w-56">
              {help}
            </span>
          </span>
        )}
      </span>
      <Input
        type="number"
        step={step}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const n = Number(draft);
          if (Number.isFinite(n) && n !== value) onSave(Math.max(0, n));
        }}
      />
    </label>
  );
}

function TierDialog({
  open, onClose, editing, tenantId, programId, onSaved,
}: {
  open: boolean; onClose: () => void; editing: Tier | null;
  tenantId: string; programId: string; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [minPoints, setMinPoints] = useState('0');
  const [multiplier, setMultiplier] = useState('1');
  const [color, setColor] = useState(DEFAULT_TIER_COLORS[0]);
  const [perks, setPerks] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name); setMinPoints(String(editing.min_points));
      setMultiplier(String(editing.multiplier)); setColor(editing.color);
      setPerks(editing.perks.join('\n'));
    } else {
      setName(''); setMinPoints('0'); setMultiplier('1');
      setColor(DEFAULT_TIER_COLORS[0]); setPerks('');
    }
  }, [open, editing]);

  async function save() {
    if (!name.trim()) { toast({ title: 'Name required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const perkList = perks.split('\n').map((p) => p.trim()).filter(Boolean);
      const payload = {
        tenant_id: tenantId,
        program_id: programId,
        name: name.trim(),
        min_points: Math.max(0, parseInt(minPoints, 10) || 0),
        multiplier: Math.max(0.1, Number(multiplier) || 1),
        color,
        perks: perkList,
      };
      if (editing) {
        const { error } = await supabase.from('loyalty_tiers').update(payload).eq('id', editing.id).eq('tenant_id', tenantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('loyalty_tiers').insert(payload);
        if (error) throw error;
      }
      toast({ title: editing ? 'Tier updated' : 'Tier created' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{editing ? 'Edit tier' : 'New tier'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gold, Platinum" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Min points</span>
              <Input type="number" min={0} step={1} value={minPoints} onChange={(e) => setMinPoints(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Earning multiplier</span>
              <Input type="number" min={0.1} step={0.1} value={multiplier} onChange={(e) => setMultiplier(e.target.value)} />
            </label>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-widest text-neutral-500 block mb-1">Color</span>
            <div className="flex gap-2">
              {DEFAULT_TIER_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-8 h-8 rounded-full border-2 transition ${color === c ? 'border-neutral-900 scale-110' : 'border-neutral-200'}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Perks (one per line)</span>
            <Textarea rows={4} value={perks} onChange={(e) => setPerks(e.target.value)} placeholder={'Priority booking\nComplimentary aromatherapy\nBirthday gift'} />
          </label>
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

function RewardDialog({
  open, onClose, editing, tenantId, programId, onSaved,
}: {
  open: boolean; onClose: () => void; editing: Reward | null;
  tenantId: string; programId: string; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [costPoints, setCostPoints] = useState('100');
  const [kind, setKind] = useState<RewardKind>('discount_amount');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name); setDescription(editing.description ?? '');
      setCostPoints(String(editing.cost_points)); setKind(editing.kind);
      setValue(editing.value !== null && editing.value !== undefined ? String(editing.value) : '');
    } else {
      setName(''); setDescription(''); setCostPoints('100');
      setKind('discount_amount'); setValue('10');
    }
  }, [open, editing]);

  async function save() {
    if (!name.trim()) { toast({ title: 'Name required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const payload = {
        tenant_id: tenantId,
        program_id: programId,
        name: name.trim(),
        description: description.trim() || null,
        cost_points: Math.max(0, parseInt(costPoints, 10) || 0),
        kind,
        value: value === '' ? null : Number(value),
      };
      if (editing) {
        const { error } = await supabase.from('loyalty_rewards').update(payload).eq('id', editing.id).eq('tenant_id', tenantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('loyalty_rewards').insert(payload);
        if (error) throw error;
      }
      toast({ title: editing ? 'Reward updated' : 'Reward created' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{editing ? 'Edit reward' : 'New reward'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="$10 off any service" />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Description</span>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Type</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as RewardKind)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                {Object.entries(REWARD_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Cost (points)</span>
              <Input type="number" min={0} step={1} value={costPoints} onChange={(e) => setCostPoints(e.target.value)} />
            </label>
          </div>
          {(kind === 'discount_percent' || kind === 'discount_amount') && (
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">
                {kind === 'discount_percent' ? 'Discount %' : 'Discount amount'}
              </span>
              <Input type="number" min={0} step={0.01} value={value} onChange={(e) => setValue(e.target.value)} />
            </label>
          )}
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

function AdjustDialog({
  open, member, onClose, tenantId, onSaved,
}: {
  open: boolean; member: Member | null; onClose: () => void; tenantId: string; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [delta, setDelta] = useState('0');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDelta('0'); setReason('');
  }, [open]);

  async function save() {
    if (!member) return;
    const points = parseInt(delta, 10);
    if (!Number.isFinite(points) || points === 0) {
      toast({ title: 'Enter a non-zero adjustment', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const { error } = await supabase.from('loyalty_ledger').insert({
        tenant_id: tenantId,
        profile_id: member.id,
        kind: 'adjust',
        points,
        reason: reason.trim() || null,
        created_by: sess.user?.id ?? null,
      });
      if (error) throw error;
      toast({ title: 'Balance updated', description: `${points > 0 ? '+' : ''}${points} points for ${member.full_name ?? 'customer'}.` });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Adjust failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  if (!member) return null;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Adjust points</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-neutral-500">Customer</p>
              <p className="text-sm font-medium text-neutral-900">{member.full_name ?? 'Customer'}</p>
            </div>
            <p className="text-sm tabular-nums text-neutral-900">
              Balance: <span className="font-semibold">{(member.loyalty_points ?? 0).toLocaleString()}</span>
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setDelta(String((parseInt(delta, 10) || 0) - 50))} className="rounded-lg border border-neutral-200 py-2 text-sm hover:bg-neutral-50 inline-flex items-center justify-center gap-1"><MinusCircle className="w-3 h-3" /> Remove 50</button>
            <button onClick={() => setDelta(String((parseInt(delta, 10) || 0) + 50))} className="rounded-lg border border-neutral-200 py-2 text-sm hover:bg-neutral-50 inline-flex items-center justify-center gap-1"><PlusCircle className="w-3 h-3" /> Add 50</button>
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Change (positive to add, negative to remove)</span>
            <Input type="number" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Reason (optional)</span>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Goodwill, corrections, etc." />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              Apply
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
