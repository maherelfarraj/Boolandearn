'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { writeAudit } from '@/lib/tenant-resolver';
import {
  Star, MessageSquareText, Sparkles, EyeOff, CheckCircle2, Trash2, Send, Loader2, Filter, TrendingUp,
} from 'lucide-react';

type Status = 'pending' | 'approved' | 'hidden';

interface Review {
  id: string;
  tenant_id: string | null;
  user_id: string | null;
  service_id: string | null;
  staff_id: string | null;
  booking_id: string | null;
  rating: number;
  comment: string | null;
  status: Status;
  featured: boolean;
  response: string | null;
  response_at: string | null;
  created_at: string;
  profile?: { full_name: string | null } | null;
  service?: { name: string | null } | null;
  staff?: { name: string | null } | null;
}

const STATUS_META: Record<Status, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'bg-amber-50 text-amber-700' },
  approved: { label: 'Approved', className: 'bg-emerald-50 text-emerald-700' },
  hidden: { label: 'Hidden', className: 'bg-neutral-100 text-neutral-500' },
};

export default function TenantReviewsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [tab, setTab] = useState<Status | 'all'>('pending');
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [respondReview, setRespondReview] = useState<Review | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const { data } = await supabase
      .from('reviews')
      .select(`
        id, tenant_id, user_id, service_id, staff_id, booking_id, rating, comment,
        status, featured, response, response_at, created_at,
        profile:profiles!reviews_user_id_fkey(full_name),
        service:services(name),
        staff:staff(name)
      `)
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    setReviews(((data ?? []) as any[]).map((r) => ({
      ...r,
      profile: Array.isArray(r.profile) ? r.profile[0] ?? null : r.profile,
      service: Array.isArray(r.service) ? r.service[0] ?? null : r.service,
      staff: Array.isArray(r.staff) ? r.staff[0] ?? null : r.staff,
    })) as Review[]);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const list = reviews ?? [];
    const approved = list.filter((r) => r.status === 'approved');
    const avg = approved.length > 0 ? approved.reduce((s, r) => s + r.rating, 0) / approved.length : 0;
    const dist: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const r of approved) dist[r.rating] = (dist[r.rating] ?? 0) + 1;
    return {
      total: list.length,
      approvedCount: approved.length,
      pendingCount: list.filter((r) => r.status === 'pending').length,
      average: avg,
      responseRate: approved.length > 0 ? (approved.filter((r) => r.response).length / approved.length) * 100 : 0,
      distribution: dist,
    };
  }, [reviews]);

  const visible = useMemo(() => {
    let list = reviews ?? [];
    if (tab !== 'all') list = list.filter((r) => r.status === tab);
    if (ratingFilter !== null) list = list.filter((r) => r.rating === ratingFilter);
    return list;
  }, [reviews, tab, ratingFilter]);

  async function updateStatus(review: Review, status: Status) {
    if (!ctx) return;
    const { error } = await supabase.from('reviews').update({ status }).eq('id', review.id);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: `review.${status}`, entityType: 'review', entityId: review.id });
    toast({ title: `Marked ${STATUS_META[status].label.toLowerCase()}` });
    load();
  }

  async function toggleFeatured(review: Review) {
    if (!ctx) return;
    const { error } = await supabase.from('reviews').update({ featured: !review.featured }).eq('id', review.id);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    toast({ title: review.featured ? 'Unfeatured' : 'Featured' });
    load();
  }

  async function deleteReview(review: Review) {
    if (!ctx || !confirm('Permanently delete this review?')) return;
    const { error } = await supabase.from('reviews').delete().eq('id', review.id);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'review.deleted', entityType: 'review', entityId: review.id });
    load();
  }

  if (!ctx || !reviews) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  return (
    <div className="p-8 space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Reputation</p>
        <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Reviews</h1>
        <p className="text-sm text-neutral-500 mt-1">Moderate customer feedback and respond publicly. Featured reviews surface first.</p>
      </header>

      <section className="grid md:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500">Overall rating</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-semibold tabular-nums text-neutral-900">{stats.average.toFixed(1)}</p>
            <StarRow rating={Math.round(stats.average)} size={14} />
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">Across {stats.approvedCount} approved review{stats.approvedCount === 1 ? '' : 's'}</p>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500">Awaiting moderation</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-neutral-900">{stats.pendingCount}</p>
          <p className="text-[11px] text-neutral-500 mt-1">Review to publish or hide</p>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500">Response rate</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-neutral-900">{stats.responseRate.toFixed(0)}%</p>
          <p className="text-[11px] text-neutral-500 mt-1">Published replies to approved reviews</p>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <p className="text-[10px] uppercase tracking-widest text-neutral-500 mb-2">Distribution</p>
          <div className="space-y-1">
            {[5, 4, 3, 2, 1].map((r) => {
              const count = stats.distribution[r] ?? 0;
              const pct = stats.approvedCount > 0 ? (count / stats.approvedCount) * 100 : 0;
              return (
                <div key={r} className="flex items-center gap-2 text-[10px] text-neutral-500">
                  <span className="w-3 tabular-nums">{r}</span>
                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                  <div className="flex-1 h-1 bg-neutral-100 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-4 text-right tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex flex-wrap gap-2">
          {(['pending', 'approved', 'hidden', 'all'] as const).map((s) => {
            const label = s === 'all' ? 'All' : STATUS_META[s].label;
            const count = s === 'all' ? stats.total : (reviews ?? []).filter((r) => r.status === s).length;
            const active = tab === s;
            return (
              <button
                key={s}
                onClick={() => setTab(s)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm border transition ${active ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-300'}`}
              >
                {label}
                <span className={`text-[10px] tabular-nums ${active ? 'text-neutral-300' : 'text-neutral-500'}`}>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="inline-flex items-center gap-2 text-xs">
          <Filter className="w-3 h-3 text-neutral-400" />
          <span className="text-neutral-500">Rating:</span>
          <div className="inline-flex gap-1">
            {[null, 5, 4, 3, 2, 1].map((r) => (
              <button
                key={r ?? 'any'}
                onClick={() => setRatingFilter(r)}
                className={`px-2 py-1 rounded-md text-[11px] tabular-nums transition ${ratingFilter === r ? 'bg-neutral-900 text-white' : 'bg-white border border-neutral-200 text-neutral-600 hover:border-neutral-300'}`}
              >
                {r === null ? 'All' : `${r}★`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl bg-white border border-neutral-200 py-16 text-center text-sm text-neutral-500">
          <MessageSquareText className="w-6 h-6 mx-auto text-neutral-300" />
          <p className="mt-3">No reviews match this filter.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <article key={r.id} className={`rounded-2xl bg-white border p-5 transition ${r.featured ? 'border-amber-200 shadow-sm' : 'border-neutral-200'}`}>
              <header className="flex items-start justify-between gap-4 mb-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <p className="text-sm font-semibold text-neutral-900">{r.profile?.full_name ?? 'Customer'}</p>
                    <StarRow rating={r.rating} size={14} />
                    <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full ${STATUS_META[r.status].className}`}>{STATUS_META[r.status].label}</span>
                    {r.featured && (
                      <span className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 inline-flex items-center gap-1">
                        <Sparkles className="w-2.5 h-2.5" /> Featured
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    {new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    {r.service?.name && <> · {r.service.name}</>}
                    {r.staff?.name && <> · with {r.staff.name}</>}
                  </p>
                </div>
              </header>

              {r.comment && <p className="text-sm text-neutral-700 leading-6">{r.comment}</p>}

              {r.response && (
                <div className="mt-3 rounded-xl bg-neutral-50 border border-neutral-100 p-3">
                  <p className="text-[10px] uppercase tracking-widest text-neutral-500 mb-1">Owner response</p>
                  <p className="text-sm text-neutral-800">{r.response}</p>
                  {r.response_at && <p className="text-[11px] text-neutral-400 mt-1">{new Date(r.response_at).toLocaleDateString()}</p>}
                </div>
              )}

              <div className="mt-3 pt-3 border-t border-neutral-100 flex items-center justify-between flex-wrap gap-2">
                <div className="flex gap-1 flex-wrap">
                  {r.status !== 'approved' && (
                    <button onClick={() => updateStatus(r, 'approved')} className="text-[10px] uppercase tracking-widest text-emerald-700 hover:underline inline-flex items-center gap-1 px-2 py-1">
                      <CheckCircle2 className="w-3 h-3" /> Approve
                    </button>
                  )}
                  {r.status !== 'hidden' && (
                    <button onClick={() => updateStatus(r, 'hidden')} className="text-[10px] uppercase tracking-widest text-neutral-600 hover:underline inline-flex items-center gap-1 px-2 py-1">
                      <EyeOff className="w-3 h-3" /> Hide
                    </button>
                  )}
                  {r.status === 'approved' && (
                    <button onClick={() => toggleFeatured(r)} className="text-[10px] uppercase tracking-widest text-amber-700 hover:underline inline-flex items-center gap-1 px-2 py-1">
                      <Sparkles className="w-3 h-3" /> {r.featured ? 'Unfeature' : 'Feature'}
                    </button>
                  )}
                  <button onClick={() => setRespondReview(r)} className="text-[10px] uppercase tracking-widest text-blue-700 hover:underline inline-flex items-center gap-1 px-2 py-1">
                    <MessageSquareText className="w-3 h-3" /> {r.response ? 'Edit reply' : 'Reply'}
                  </button>
                </div>
                <button onClick={() => deleteReview(r)} className="p-1 rounded text-neutral-400 hover:text-red-600 hover:bg-red-50 transition">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ResponseDialog
        review={respondReview}
        onClose={() => setRespondReview(null)}
        onSaved={() => { setRespondReview(null); load(); }}
      />
    </div>
  );
}

function StarRow({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <div className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={n <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-200'}
          style={{ width: size, height: size }}
        />
      ))}
    </div>
  );
}

function ResponseDialog({ review, onClose, onSaved }: { review: Review | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const { ctx } = useTenant();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { setText(review?.response ?? ''); }, [review]);

  async function save() {
    if (!review || !ctx) return;
    setSaving(true);
    try {
      const { data: sess } = await supabase.auth.getUser();
      const trimmed = text.trim();
      const { error } = await supabase.from('reviews').update({
        response: trimmed || null,
        response_at: trimmed ? new Date().toISOString() : null,
        response_by: trimmed ? (sess.user?.id ?? null) : null,
      }).eq('id', review.id);
      if (error) throw error;
      await writeAudit({ tenantId: ctx.tenantId, action: 'review.response', entityType: 'review', entityId: review.id });
      toast({ title: trimmed ? 'Reply saved' : 'Reply cleared' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  if (!review) return null;
  return (
    <Dialog open={!!review} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Respond to review</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3">
            <div className="flex items-center gap-2 mb-1">
              <p className="text-xs font-medium text-neutral-900">{review.profile?.full_name ?? 'Customer'}</p>
              <StarRow rating={review.rating} size={12} />
            </div>
            {review.comment && <p className="text-sm text-neutral-700">{review.comment}</p>}
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Your reply</span>
            <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Thank the customer, address any concerns, and invite them back." />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Send className="w-3.5 h-3.5 mr-1" />}
              Save reply
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
