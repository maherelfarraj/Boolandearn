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
import { Users, Zap, Plus, Trash2, Edit2, Play, Loader2, TrendingUp, MessageSquare, Cake, RefreshCcw, Star, ChevronRight, X, History, Mail } from 'lucide-react';

type SegmentCriteria = {
  min_visits?: number;
  days_since_last_visit_gt?: number;
  total_spend_gt?: number;
  loyalty_points_gt?: number;
  birthday_month?: number;
};

type TriggerKind = 'manual' | 'birthday' | 'win_back' | 'no_show' | 'review_request' | 'membership_expiring';
type Channel = 'email' | 'sms' | 'push' | 'in_app';

interface Segment {
  id: string;
  name: string;
  description: string | null;
  criteria: SegmentCriteria;
  is_active: boolean;
  created_at: string;
}

interface Automation {
  id: string;
  name: string;
  description: string | null;
  trigger: TriggerKind;
  segment_id: string | null;
  channel: Channel;
  template_subject: string | null;
  template_body: string | null;
  is_active: boolean;
  last_run_at: string | null;
}

interface Profile {
  id: string;
  full_name: string | null;
  phone: string | null;
  loyalty_points: number;
  date_of_birth: string | null;
}

interface AudienceRow { profile: Profile; visits: number; last_visit: string | null; total_spend: number }

const TRIGGER_META: Record<TriggerKind, { label: string; icon: React.ElementType; description: string }> = {
  manual: { label: 'Manual send', icon: Zap, description: 'Run on demand for any segment.' },
  birthday: { label: 'Birthday reward', icon: Cake, description: 'Fires monthly for customers with birthdays this month.' },
  win_back: { label: 'Win-back', icon: RefreshCcw, description: 'Target customers who have not visited in a while.' },
  no_show: { label: 'No-show follow-up', icon: MessageSquare, description: 'Reach out to customers who missed appointments.' },
  review_request: { label: 'Review request', icon: Star, description: 'Ask happy customers to leave a review.' },
  membership_expiring: { label: 'Membership expiring', icon: TrendingUp, description: 'Remind members whose plans expire soon.' },
};

const CHANNEL_LABEL: Record<Channel, string> = { email: 'Email', sms: 'SMS', push: 'Push', in_app: 'In-app' };

export default function TenantMarketingPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const [automations, setAutomations] = useState<Automation[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [bookings, setBookings] = useState<Array<{ user_id: string; booking_date: string; total_price: number | null }>>([]);
  const [editingSegment, setEditingSegment] = useState<Segment | null>(null);
  const [segmentDialog, setSegmentDialog] = useState(false);
  const [previewSegment, setPreviewSegment] = useState<Segment | null>(null);
  const [blastSegment, setBlastSegment] = useState<Segment | null>(null);
  const [editingAutomation, setEditingAutomation] = useState<Automation | null>(null);
  const [automationDialog, setAutomationDialog] = useState(false);
  const [tab, setTab] = useState<'segments' | 'automations'>('segments');
  const [runningId, setRunningId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [segRes, autoRes, profileRes, bookingRes] = await Promise.all([
      supabase.from('customer_segments').select('*').eq('tenant_id', ctx.tenantId).order('name'),
      supabase.from('automations').select('*').eq('tenant_id', ctx.tenantId).order('name'),
      supabase
        .from('bookings')
        .select('user_id, profile:profiles(id, full_name, phone, loyalty_points, date_of_birth)')
        .eq('tenant_id', ctx.tenantId),
      supabase.from('bookings').select('user_id, booking_date, total_price').eq('tenant_id', ctx.tenantId),
    ]);
    setSegments(((segRes.data ?? []) as any[]).map((s) => ({ ...s, criteria: s.criteria ?? {} })));
    setAutomations((autoRes.data ?? []) as Automation[]);
    const profileMap = new Map<string, Profile>();
    for (const b of (profileRes.data ?? []) as any[]) {
      const p = b.profile;
      if (p && !profileMap.has(p.id)) profileMap.set(p.id, p);
    }
    setProfiles(Array.from(profileMap.values()));
    setBookings((bookingRes.data ?? []) as any[]);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  const audienceByProfile = useMemo(() => {
    const map = new Map<string, AudienceRow>();
    for (const p of profiles) map.set(p.id, { profile: p, visits: 0, last_visit: null, total_spend: 0 });
    for (const b of bookings) {
      if (!b.user_id) continue;
      const row = map.get(b.user_id);
      if (!row) continue;
      row.visits += 1;
      row.total_spend += Number(b.total_price ?? 0);
      if (!row.last_visit || b.booking_date > row.last_visit) row.last_visit = b.booking_date;
    }
    return map;
  }, [profiles, bookings]);

  const matchSegment = useCallback((criteria: SegmentCriteria): AudienceRow[] => {
    const now = new Date();
    return Array.from(audienceByProfile.values()).filter((row) => {
      if (criteria.min_visits && row.visits < criteria.min_visits) return false;
      if (criteria.total_spend_gt !== undefined && row.total_spend <= criteria.total_spend_gt) return false;
      if (criteria.loyalty_points_gt !== undefined && row.profile.loyalty_points <= criteria.loyalty_points_gt) return false;
      if (criteria.days_since_last_visit_gt !== undefined) {
        if (!row.last_visit) return true;
        const diff = (now.getTime() - new Date(row.last_visit).getTime()) / (1000 * 60 * 60 * 24);
        if (diff <= criteria.days_since_last_visit_gt) return false;
      }
      if (criteria.birthday_month !== undefined) {
        if (!row.profile.date_of_birth) return false;
        const month = new Date(row.profile.date_of_birth).getMonth() + 1;
        if (month !== criteria.birthday_month) return false;
      }
      return true;
    });
  }, [audienceByProfile]);

  async function deleteSegment(id: string) {
    if (!ctx) return;
    if (!confirm('Delete this segment? Automations tied to it will lose their audience.')) return;
    const { error } = await supabase.from('customer_segments').delete().eq('id', id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  async function deleteAutomation(id: string) {
    if (!ctx) return;
    if (!confirm('Delete this automation?')) return;
    const { error } = await supabase.from('automations').delete().eq('id', id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  async function runAutomation(a: Automation) {
    if (!ctx) return;
    const seg = a.segment_id ? segments?.find((s) => s.id === a.segment_id) : null;
    const audience = seg ? matchSegment(seg.criteria) : Array.from(audienceByProfile.values());
    setRunningId(a.id);
    try {
      const { data: sess } = await supabase.auth.getUser();
      await supabase.from('automation_runs').insert({
        tenant_id: ctx.tenantId,
        automation_id: a.id,
        audience_count: audience.length,
        notes: seg ? `Segment: ${seg.name}` : 'Full customer list',
        run_by: sess.user?.id ?? null,
      });
      await supabase.from('automations').update({ last_run_at: new Date().toISOString() }).eq('id', a.id);
      const audienceIds = audience.map((r) => r.profile.id).filter(Boolean);
      if (audienceIds.length > 0) {
        if (a.channel === 'in_app') {
          await supabase.from('notifications').insert(audienceIds.map((profile_id) => ({
            tenant_id: ctx.tenantId,
            profile_id,
            kind: 'marketing.' + a.trigger,
            title: a.template_subject ?? a.name,
            body: a.template_body ?? '',
            entity_type: 'automation',
            entity_id: a.id,
            severity: 'info',
          })));
        } else {
          const actionHref = `/book/${ctx.tenant.slug}`;
          await supabase.from('customer_notifications').insert(audienceIds.map((profile_id) => ({
            tenant_id: ctx.tenantId,
            profile_id,
            kind: 'marketing.' + a.trigger,
            title: a.template_subject ?? a.name,
            body: a.template_body ?? '',
            action_href: actionHref,
          })));
        }
      }
      await writeAudit({ tenantId: ctx.tenantId, action: 'automation.run', entityType: 'automation', entityId: a.id, after: { audience: audience.length, channel: a.channel } });
      toast({ title: 'Automation queued', description: `${audience.length} recipient${audience.length === 1 ? '' : 's'} via ${CHANNEL_LABEL[a.channel]}.` });
      load();
    } catch (err: any) {
      toast({ title: 'Run failed', description: err.message, variant: 'destructive' });
    } finally {
      setRunningId(null);
    }
  }

  if (!ctx || !segments || !automations) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const totalCustomers = profiles.length;

  return (
    <div className="p-8 space-y-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">CRM</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Marketing</h1>
          <p className="text-sm text-neutral-500 mt-1">Build customer segments and trigger automations across email, SMS, push, and in-app.</p>
        </div>
        <div className="inline-flex rounded-full border border-neutral-200 bg-white p-1 text-sm">
          <button onClick={() => setTab('segments')} className={`px-3 py-1 rounded-full transition inline-flex items-center gap-1.5 ${tab === 'segments' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}>
            <Users className="w-3.5 h-3.5" /> Segments ({segments.length})
          </button>
          <button onClick={() => setTab('automations')} className={`px-3 py-1 rounded-full transition inline-flex items-center gap-1.5 ${tab === 'automations' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'}`}>
            <Zap className="w-3.5 h-3.5" /> Automations ({automations.length})
          </button>
        </div>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Reachable customers" value={totalCustomers.toString()} />
        <StatCard label="Segments" value={segments.length.toString()} />
        <StatCard label="Active automations" value={automations.filter((a) => a.is_active).length.toString()} />
        <StatCard label="Last 30d runs" value={automations.filter((a) => a.last_run_at && new Date(a.last_run_at).getTime() > Date.now() - 30 * 86400000).length.toString()} />
      </section>

      <WinbackCard />

      {tab === 'segments' ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-neutral-500">Rules-based audiences. Change criteria and the audience recalculates instantly.</p>
            <Button onClick={() => { setEditingSegment(null); setSegmentDialog(true); }} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              <Plus className="w-4 h-4 mr-1" /> New segment
            </Button>
          </div>
          {segments.length === 0 ? (
            <div className="text-center py-16 rounded-2xl bg-white border border-dashed border-neutral-200 text-sm text-neutral-500">
              <Users className="w-6 h-6 mx-auto text-neutral-300" />
              <p className="mt-3">No segments yet. Create your first audience.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
              {segments.map((seg) => {
                const audience = matchSegment(seg.criteria);
                return (
                  <div key={seg.id} className="rounded-2xl bg-white border border-neutral-200 p-5 hover:shadow-sm transition">
                    <div className="flex items-start justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-neutral-900 truncate">{seg.name}</p>
                        {seg.description && <p className="text-xs text-neutral-500 mt-0.5 line-clamp-2">{seg.description}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => { setEditingSegment(seg); setSegmentDialog(true); }} className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => deleteSegment(seg.id)} className="p-1.5 rounded-lg text-neutral-500 hover:text-red-600 hover:bg-red-50 transition">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-4 flex items-end justify-between">
                      <div>
                        <p className="text-[10px] uppercase tracking-widest text-neutral-500">Audience</p>
                        <p className="text-2xl font-semibold text-neutral-900 tabular-nums">{audience.length}</p>
                        <p className="text-[11px] text-neutral-500">of {totalCustomers} customers</p>
                      </div>
                      <button onClick={() => setPreviewSegment(seg)} className="text-xs text-neutral-900 inline-flex items-center gap-1 hover:underline underline-offset-4">
                        Preview <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        onClick={() => setBlastSegment(seg)}
                        disabled={audience.length === 0}
                        className="text-xs inline-flex items-center gap-1 rounded-full bg-neutral-900 text-white px-3 py-1 hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
                      >
                        <Mail className="w-3 h-3" /> Send message
                      </button>
                    </div>
                    <div className="mt-4 pt-3 border-t border-neutral-100 flex flex-wrap gap-1">
                      {formatCriteria(seg.criteria).map((chip, i) => (
                        <span key={i} className="text-[10px] uppercase tracking-widest bg-neutral-100 text-neutral-700 rounded-full px-2 py-0.5">{chip}</span>
                      ))}
                      {formatCriteria(seg.criteria).length === 0 && (
                        <span className="text-[10px] uppercase tracking-widest text-neutral-400">Matches everyone</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-neutral-500">Fire outreach based on customer behavior or on demand.</p>
            <Button onClick={() => { setEditingAutomation(null); setAutomationDialog(true); }} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              <Plus className="w-4 h-4 mr-1" /> New automation
            </Button>
          </div>
          {automations.length === 0 ? (
            <div className="text-center py-16 rounded-2xl bg-white border border-dashed border-neutral-200 text-sm text-neutral-500">
              <Zap className="w-6 h-6 mx-auto text-neutral-300" />
              <p className="mt-3">No automations yet. Create one to reach customers automatically.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {automations.map((a) => {
                const meta = TRIGGER_META[a.trigger];
                const Icon = meta.icon;
                const seg = a.segment_id ? segments.find((s) => s.id === a.segment_id) ?? null : null;
                const audience = seg ? matchSegment(seg.criteria).length : totalCustomers;
                const running = runningId === a.id;
                return (
                  <div key={a.id} className="rounded-2xl bg-white border border-neutral-200 p-5 hover:shadow-sm transition">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-neutral-100 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-neutral-700" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 truncate">{a.name}</p>
                          <p className="text-[11px] text-neutral-500 mt-0.5">{meta.label} · {CHANNEL_LABEL[a.channel]}</p>
                          {seg && <p className="text-[11px] text-neutral-500">→ {seg.name}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => { setEditingAutomation(a); setAutomationDialog(true); }} className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => deleteAutomation(a.id)} className="p-1.5 rounded-lg text-neutral-500 hover:text-red-600 hover:bg-red-50 transition">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-neutral-600 mt-3 line-clamp-2 min-h-[32px]">{a.template_body || a.description || meta.description}</p>
                    <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-between">
                      <div className="text-[11px] text-neutral-500 inline-flex items-center gap-1">
                        <History className="w-3 h-3" />
                        {a.last_run_at ? `Last: ${new Date(a.last_run_at).toLocaleDateString()}` : 'Never run'}
                        <span className="mx-1">·</span>
                        <span className="tabular-nums text-neutral-900 font-medium">{audience}</span> recipients
                      </div>
                      <Button size="sm" onClick={() => runAutomation(a)} disabled={running} variant="outline" className="h-7 text-xs">
                        {running ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Play className="w-3 h-3 mr-1" />}
                        Run now
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <SegmentDialog
        open={segmentDialog}
        onClose={() => setSegmentDialog(false)}
        editing={editingSegment}
        tenantId={ctx.tenantId}
        matchSegment={matchSegment}
        totalCustomers={totalCustomers}
        onSaved={() => { setSegmentDialog(false); load(); }}
      />

      <AutomationDialog
        open={automationDialog}
        onClose={() => setAutomationDialog(false)}
        editing={editingAutomation}
        tenantId={ctx.tenantId}
        segments={segments}
        onSaved={() => { setAutomationDialog(false); load(); }}
      />

      <Dialog open={!!previewSegment} onOpenChange={(o) => !o && setPreviewSegment(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{previewSegment?.name}</DialogTitle></DialogHeader>
          {previewSegment && (() => {
            const audience = matchSegment(previewSegment.criteria);
            return (
              <div className="space-y-3">
                <p className="text-xs text-neutral-500">{audience.length} of {totalCustomers} customers match this segment.</p>
                <div className="max-h-80 overflow-y-auto space-y-1">
                  {audience.slice(0, 50).map((row) => (
                    <div key={row.profile.id} className="flex items-center justify-between text-sm py-1.5 border-b border-neutral-50">
                      <div className="min-w-0">
                        <p className="text-neutral-900 truncate">{row.profile.full_name ?? 'Customer'}</p>
                        <p className="text-[11px] text-neutral-500">{row.profile.phone ?? '—'}</p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="text-neutral-900 tabular-nums">{row.visits} visit{row.visits === 1 ? '' : 's'}</p>
                        <p className="text-neutral-500 tabular-nums">{row.profile.loyalty_points} pts</p>
                      </div>
                    </div>
                  ))}
                  {audience.length === 0 && <p className="text-sm text-neutral-500 text-center py-8">No customers match yet.</p>}
                  {audience.length > 50 && <p className="text-xs text-neutral-500 text-center pt-2">…and {audience.length - 50} more</p>}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <SegmentBlastDialog
        segment={blastSegment}
        audience={blastSegment ? matchSegment(blastSegment.criteria) : []}
        tenantId={ctx?.tenantId ?? null}
        tenantSlug={ctx?.tenant.slug ?? ''}
        onClose={() => setBlastSegment(null)}
      />
    </div>
  );
}

function formatCriteria(c: SegmentCriteria): string[] {
  const out: string[] = [];
  if (c.min_visits) out.push(`≥${c.min_visits} visits`);
  if (c.days_since_last_visit_gt !== undefined) out.push(`Inactive ${c.days_since_last_visit_gt}d+`);
  if (c.total_spend_gt !== undefined) out.push(`Spend > ${c.total_spend_gt}`);
  if (c.loyalty_points_gt !== undefined) out.push(`Pts > ${c.loyalty_points_gt}`);
  if (c.birthday_month) out.push(`Bday ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][c.birthday_month - 1]}`);
  return out;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white border border-neutral-200 p-4">
      <p className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums text-neutral-900">{value}</p>
    </div>
  );
}

function SegmentDialog({
  open, onClose, editing, tenantId, matchSegment, totalCustomers, onSaved,
}: {
  open: boolean; onClose: () => void; editing: Segment | null; tenantId: string;
  matchSegment: (c: SegmentCriteria) => AudienceRow[]; totalCustomers: number; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [criteria, setCriteria] = useState<SegmentCriteria>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name); setDescription(editing.description ?? '');
      setCriteria(editing.criteria ?? {});
    } else {
      setName(''); setDescription(''); setCriteria({});
    }
  }, [open, editing]);

  const audience = matchSegment(criteria).length;

  async function save() {
    if (!name.trim()) { toast({ title: 'Name required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const payload = { tenant_id: tenantId, name: name.trim(), description: description.trim() || null, criteria };
      if (editing) {
        const { error } = await supabase.from('customer_segments').update(payload).eq('id', editing.id).eq('tenant_id', tenantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('customer_segments').insert(payload);
        if (error) throw error;
      }
      toast({ title: editing ? 'Segment updated' : 'Segment created' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  function setCriterion<K extends keyof SegmentCriteria>(key: K, value: SegmentCriteria[K] | null) {
    setCriteria((prev) => {
      const next = { ...prev };
      if (value === null || value === undefined || Number.isNaN(value)) delete next[key];
      else next[key] = value;
      return next;
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editing ? 'Edit segment' : 'New segment'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Description</span>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>

          <div className="rounded-xl border border-neutral-200 p-4 space-y-3">
            <p className="text-[10px] uppercase tracking-widest text-neutral-500">Match customers where…</p>
            <CriterionInput label="Total visits (at least)" value={criteria.min_visits} onChange={(v) => setCriterion('min_visits', v)} />
            <CriterionInput label="Days since last visit (greater than)" value={criteria.days_since_last_visit_gt} onChange={(v) => setCriterion('days_since_last_visit_gt', v)} />
            <CriterionInput label="Total spend (greater than)" value={criteria.total_spend_gt} onChange={(v) => setCriterion('total_spend_gt', v)} />
            <CriterionInput label="Loyalty points (greater than)" value={criteria.loyalty_points_gt} onChange={(v) => setCriterion('loyalty_points_gt', v)} />
            <label className="flex items-center justify-between gap-3">
              <span className="text-xs text-neutral-600">Birthday month</span>
              <select
                value={criteria.birthday_month ?? ''}
                onChange={(e) => setCriterion('birthday_month', e.target.value ? Number(e.target.value) : null)}
                className="h-8 rounded-md border border-neutral-200 bg-white text-xs px-2 w-40"
              >
                <option value="">Any</option>
                {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between">
            <p className="text-xs text-neutral-500">Live audience preview</p>
            <p className="text-sm font-semibold text-neutral-900 tabular-nums">{audience} <span className="text-xs text-neutral-500 font-normal">/ {totalCustomers}</span></p>
          </div>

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

function CriterionInput({ label, value, onChange }: { label: string; value: number | undefined; onChange: (n: number | null) => void }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-xs text-neutral-600 flex-1">{label}</span>
      <div className="flex items-center gap-1 w-40">
        <Input
          type="number"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          className="h-8"
        />
        {value !== undefined && (
          <button onClick={() => onChange(null)} className="p-1 rounded text-neutral-400 hover:text-neutral-700">
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    </label>
  );
}

function AutomationDialog({
  open, onClose, editing, tenantId, segments, onSaved,
}: {
  open: boolean; onClose: () => void; editing: Automation | null;
  tenantId: string; segments: Segment[]; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [trigger, setTrigger] = useState<TriggerKind>('manual');
  const [segmentId, setSegmentId] = useState<string>('');
  const [channel, setChannel] = useState<Channel>('email');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name); setDescription(editing.description ?? '');
      setTrigger(editing.trigger); setSegmentId(editing.segment_id ?? '');
      setChannel(editing.channel); setSubject(editing.template_subject ?? ''); setBody(editing.template_body ?? '');
    } else {
      setName(''); setDescription(''); setTrigger('manual'); setSegmentId('');
      setChannel('email'); setSubject(''); setBody('');
    }
  }, [open, editing]);

  async function save() {
    if (!name.trim()) { toast({ title: 'Name required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const payload = {
        tenant_id: tenantId,
        name: name.trim(),
        description: description.trim() || null,
        trigger,
        segment_id: segmentId || null,
        channel,
        template_subject: subject.trim() || null,
        template_body: body.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('automations').update(payload).eq('id', editing.id).eq('tenant_id', tenantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('automations').insert(payload);
        if (error) throw error;
      }
      toast({ title: editing ? 'Automation updated' : 'Automation created' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editing ? 'Edit automation' : 'New automation'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Description</span>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Trigger</span>
              <select value={trigger} onChange={(e) => setTrigger(e.target.value as TriggerKind)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                {Object.entries(TRIGGER_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Channel</span>
              <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                {Object.entries(CHANNEL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Target segment</span>
            <select value={segmentId} onChange={(e) => setSegmentId(e.target.value)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
              <option value="">All customers</option>
              {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Subject / Title</span>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Happy birthday from {tenant}!" />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Message</span>
            <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="We hope to see you soon…" />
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

function WinbackCard() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [days, setDays] = useState<number>(60);
  const [preview, setPreview] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  async function runPreview() {
    if (!ctx) return;
    setPreview(null);
    const { data, error } = await supabase.rpc("run_customer_winback", {
      p_tenant_id: ctx.tenantId,
      p_days_since: days,
      p_dry_run: true,
    });
    if (error) {
      toast({ title: "Preview failed", description: error.message, variant: "destructive" });
      return;
    }
    setPreview(Number(data ?? 0));
  }

  async function runSend() {
    if (!ctx) return;
    setRunning(true);
    const { data, error } = await supabase.rpc("run_customer_winback", {
      p_tenant_id: ctx.tenantId,
      p_days_since: days,
      p_dry_run: false,
    });
    setRunning(false);
    if (error) {
      toast({ title: "Winback failed", description: error.message, variant: "destructive" });
      return;
    }
    const n = Number(data ?? 0);
    toast({
      title: n > 0 ? `Queued ${n} winback message${n === 1 ? "" : "s"}` : "No customers to nudge",
      description: n > 0 ? "Notifications will be sent by the customer notifier." : "Everyone has been active or already messaged recently.",
    });
    setPreview(0);
  }

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-neutral-900 font-semibold">
            <RefreshCcw className="w-4 h-4" />
            Winback silent customers
          </div>
          <p className="text-xs text-neutral-500 mt-1">Send a personalised nudge to customers who haven\u2019t booked in a while.</p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-neutral-600 flex items-center gap-1.5">
            Silent for
            <Input type="number" min={7} max={365} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 60))} className="w-20 h-8" />
            days
          </label>
          <Button variant="outline" size="sm" onClick={runPreview} className="gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            Preview
          </Button>
          <Button size="sm" onClick={runSend} disabled={running} className="gap-1.5 bg-neutral-900 hover:bg-neutral-800 text-white">
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
            {running ? "Sending\u2026" : "Send winback"}
          </Button>
        </div>
      </div>
      {preview !== null && (
        <p className="mt-3 text-xs text-neutral-700 border-t border-neutral-100 pt-3">
          <span className="font-medium text-neutral-900">{preview}</span> customer{preview === 1 ? "" : "s"} will receive a winback when you send.
        </p>
      )}
    </section>
  );
}

function SegmentBlastDialog({ segment, audience, tenantId, tenantSlug, onClose }: {
  segment: Segment | null;
  audience: AudienceRow[];
  tenantId: string | null;
  tenantSlug: string;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [href, setHref] = useState("");
  const [kind, setKind] = useState<"promo" | "general" | "reminder">("promo");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (segment) {
      setTitle("");
      setBody("");
      setHref(tenantSlug ? `/book/${tenantSlug}` : "");
      setKind("promo");
    }
  }, [segment, tenantSlug]);

  async function send() {
    if (!tenantId || !segment || audience.length === 0) return;
    if (!title.trim() || !body.trim()) {
      toast({ title: "Title and message required", variant: "destructive" });
      return;
    }
    setSending(true);
    const rows = audience.map((a) => ({
      tenant_id: tenantId,
      profile_id: a.profile.id,
      kind,
      title: title.trim(),
      body: body.trim(),
      action_href: href.trim() || null,
    }));
    const chunkSize = 500;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error } = await supabase.from("customer_notifications").insert(chunk);
      if (error) {
        setSending(false);
        toast({ title: "Send failed", description: error.message, variant: "destructive" });
        return;
      }
    }
    setSending(false);
    toast({ title: `Queued ${rows.length} message${rows.length === 1 ? "" : "s"}`, description: `Sent to \u201c${segment.name}\u201d.` });
    onClose();
  }

  return (
    <Dialog open={!!segment} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Message {segment?.name}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-xs text-neutral-700 flex items-center justify-between">
            <span>{audience.length} recipient{audience.length === 1 ? "" : "s"}</span>
            <span className="text-neutral-500">Delivered as in-app notification</span>
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Kind</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as any)} className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm">
              <option value="promo">Promo</option>
              <option value="general">General</option>
              <option value="reminder">Reminder</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Title</span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekend special \u2014 200ff facials" />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Message</span>
            <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Book by Sunday and use code SPA20 at checkout." />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Action link (optional)</span>
            <Input value={href} onChange={(e) => setHref(e.target.value)} placeholder="/book/your-tenant" />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={send} disabled={sending || audience.length === 0} className="bg-neutral-900 hover:bg-neutral-800 text-white gap-1.5">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              {sending ? "Sending\u2026" : `Send to ${audience.length}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
