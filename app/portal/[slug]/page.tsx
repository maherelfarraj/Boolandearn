'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Calendar, Sparkles, Award, Package as PackageIcon, TrendingUp, CalendarClock,
  Loader2, ChevronRight, X, Star, User, Bell, Inbox, Gift,
} from 'lucide-react';

interface GiftCardRow {
  id: string;
  code: string;
  initial_amount: number | string;
  balance: number | string;
  is_active: boolean;
  tenant_id: string | null;
}
interface Tenant { id: string; slug: string; name: string; default_currency: string | null; primary_color: string | null }
interface Profile { id: string; full_name: string | null; phone: string | null; email: string | null }
interface Booking {
  id: string; booking_date: string; time_slot: string; status: string;
  total_price: number | null; notes: string | null;
  service_id: string | null; staff_id: string | null;
  service: { name: string; duration_minutes: number | null } | null;
  staff: { name: string } | null;
}
interface Membership {
  id: string; is_active: boolean; sessions_remaining: number | null; next_billing_at: string | null; started_at: string;
  plan: { name: string; price_monthly: number | null; discount_percent: number | null; badge_color: string | null; sessions_per_month: number | null } | null;
}
interface Pkg {
  id: string; sessions_remaining: number;
  pkg: { name: string; session_count: number; price: number | null; service: { name: string } | null } | null;
}
interface Ledger { id: string; kind: string; points: number; description: string | null; created_at: string }
interface Notification { id: string; kind: string; title: string; body: string | null; action_href: string | null; read_at: string | null; created_at: string; booking_id: string | null }

const STATUS_META: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'bg-amber-50 text-amber-700' },
  confirmed: { label: 'Confirmed', className: 'bg-emerald-50 text-emerald-700' },
  in_progress: { label: 'In progress', className: 'bg-blue-50 text-blue-700' },
  completed: { label: 'Completed', className: 'bg-neutral-100 text-neutral-700' },
  cancelled: { label: 'Cancelled', className: 'bg-red-50 text-red-700' },
  no_show: { label: 'No-show', className: 'bg-red-50 text-red-700' },
};

export default function PortalPage() {
  const params = useParams<{ slug: string }>();
  const { toast } = useToast();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [ledger, setLedger] = useState<Ledger[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [giftCards, setGiftCards] = useState<GiftCardRow[]>([]);
  const [points, setPoints] = useState(0);
  const [totalVisits, setTotalVisits] = useState(0);
  const [lifetimeSpend, setLifetimeSpend] = useState(0);
  const [tier, setTier] = useState<{ name: string; color: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'bookings' | 'inbox' | 'wallet' | 'profile'>('overview');
  const [reviewFor, setReviewFor] = useState<Booking | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const tenantRes = await supabase.from('tenants').select('id, slug, name, default_currency, primary_color').eq('slug', params.slug).maybeSingle();
    if (!tenantRes.data) { setLoading(false); return; }
    const t = tenantRes.data as Tenant;
    setTenant(t);

    const [profileRes, bookingsRes, ledgerRes, membershipsRes, packagesRes, notifRes, giftCardsRes] = await Promise.all([
      supabase.from('profiles').select('id, full_name, phone, email').eq('id', user.id).maybeSingle(),
      supabase
        .from('bookings')
        .select(`
          id, booking_date, time_slot, status, total_price, notes,
          service_id, staff_id,
          service:services(name, duration_minutes),
          staff:staff(name)
        `)
        .eq('tenant_id', t.id)
        .eq('user_id', user.id)
        .order('booking_date', { ascending: false })
        .order('time_slot', { ascending: false })
        .limit(50),
      supabase.from('loyalty_ledger')
        .select('id, kind, points, description, created_at')
        .eq('tenant_id', t.id).eq('profile_id', user.id)
        .order('created_at', { ascending: false }).limit(20),
      supabase.from('customer_memberships')
        .select(`
          id, is_active, sessions_remaining, next_billing_at, started_at,
          plan:memberships(name, price_monthly, discount_percent, badge_color, sessions_per_month, tenant_id)
        `)
        .eq('user_id', user.id),
      supabase.from('customer_packages')
        .select(`
          id, sessions_remaining,
          pkg:service_packages(
            name, session_count, price,
            service:services(name, tenant_id)
          )
        `)
        .eq('user_id', user.id),
      supabase.from('customer_notifications')
        .select('id, kind, title, body, action_href, read_at, created_at, booking_id')
        .eq('tenant_id', t.id).eq('profile_id', user.id)
        .order('created_at', { ascending: false }).limit(50),
      supabase.from('gift_cards')
        .select('id, code, initial_amount, balance, is_active, tenant_id')
        .or(`recipient_profile_id.eq.${user.id}`)
        .eq('tenant_id', t.id)
        .order('created_at', { ascending: false }),
    ]);

    setProfile((profileRes.data as any) ?? null);
    setBookings(((bookingsRes.data ?? []) as any[]).map((b) => ({
      ...b,
      service: Array.isArray(b.service) ? b.service[0] ?? null : b.service,
      staff: Array.isArray(b.staff) ? b.staff[0] ?? null : b.staff,
    })) as Booking[]);
    setLedger(((ledgerRes.data ?? []) as any[]));
    setNotifications(((notifRes.data ?? []) as any[]));
    setGiftCards(((giftCardsRes.data ?? []) as any[]));

    const membershipRows = ((membershipsRes.data ?? []) as any[])
      .map((r) => ({ ...r, plan: Array.isArray(r.plan) ? r.plan[0] ?? null : r.plan }))
      .filter((r) => r.plan?.tenant_id === t.id);
    setMemberships(membershipRows as Membership[]);

    const packageRows = ((packagesRes.data ?? []) as any[])
      .map((r) => {
        const pkg = Array.isArray(r.pkg) ? r.pkg[0] ?? null : r.pkg;
        const service = pkg ? (Array.isArray(pkg.service) ? pkg.service[0] ?? null : pkg.service) : null;
        return { ...r, pkg: pkg ? { ...pkg, service } : null };
      })
      .filter((r) => r.pkg?.service?.tenant_id === t.id);
    setPackages(packageRows as Pkg[]);

    const [balRes, tenantCustRes] = await Promise.all([
      supabase.from('loyalty_balances').select('points').eq('tenant_id', t.id).eq('profile_id', user.id).maybeSingle(),
      supabase.from('tenant_customers').select('total_visits, lifetime_spend, tier:loyalty_tiers(name, color)').eq('tenant_id', t.id).eq('profile_id', user.id).maybeSingle(),
    ]);
    setPoints(Number(balRes.data?.points ?? 0));
    const tc: any = tenantCustRes.data;
    setTotalVisits(Number(tc?.total_visits ?? 0));
    setLifetimeSpend(Number(tc?.lifetime_spend ?? 0));
    const tierObj = tc?.tier ? (Array.isArray(tc.tier) ? tc.tier[0] ?? null : tc.tier) : null;
    setTier(tierObj);

    setLoading(false);
  }, [params.slug]);

  useEffect(() => { load(); }, [load]);

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = useMemo(() => bookings.filter((b) => b.booking_date >= today && !['cancelled', 'no_show', 'completed'].includes(b.status)), [bookings, today]);
  const past = useMemo(() => bookings.filter((b) => b.booking_date < today || ['completed', 'cancelled', 'no_show'].includes(b.status)), [bookings, today]);
  const currencyFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency: tenant?.default_currency ?? 'USD' }), [tenant]);
  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const bookingById = useMemo(() => Object.fromEntries(bookings.map((b) => [b.id, b])), [bookings]);

  async function markRead(ids: string[]) {
    if (ids.length === 0) return;
    setNotifications((list) => list.map((n) => ids.includes(n.id) ? { ...n, read_at: new Date().toISOString() } : n));
    await supabase.from('customer_notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
  }

  async function markAllRead() {
    const ids = notifications.filter((n) => !n.read_at).map((n) => n.id);
    await markRead(ids);
  }

  async function cancelBooking(b: Booking) {
    if (!tenant) return;
    if (['completed', 'cancelled', 'no_show'].includes(b.status)) return;
    if (!confirm(`Cancel your ${b.service?.name ?? 'appointment'} on ${b.booking_date}?`)) return;
    const { error } = await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', b.id);
    if (error) { toast({ title: 'Cancel failed', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Booking cancelled' });
    load();
  }

  if (loading) return <Skeleton className="h-96 rounded-2xl" />;
  if (!tenant || !profile) return <p className="text-sm text-neutral-500">Something went wrong loading your account.</p>;

  return (
    <div className="space-y-8">
      <section className="rounded-3xl bg-neutral-900 text-white p-8 lg:p-10 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_top_right,white,transparent_60%)]" />
        <div className="relative flex flex-col md:flex-row md:items-end md:justify-between gap-8">
          <div>
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-400">Welcome back</p>
            <h1 className="mt-2 text-3xl lg:text-4xl font-semibold">{profile.full_name?.split(' ')[0] ?? 'friend'}</h1>
            {tier && (
              <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs uppercase tracking-widest" style={{ backgroundColor: (tier.color ?? '#f5f5f5') + '30', color: tier.color ?? '#fff' }}>
                <Sparkles className="w-3 h-3" />
                <span>{tier.name} member</span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-4 md:min-w-[380px]">
            <PortalStat label="Points" value={points.toLocaleString()} icon={Award} />
            <PortalStat label="Visits" value={totalVisits.toString()} icon={Calendar} />
            <PortalStat label="Spent" value={currencyFmt.format(lifetimeSpend)} icon={TrendingUp} />
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {([['overview', 'Overview'], ['bookings', 'Bookings'], ['inbox', 'Inbox'], ['wallet', 'Wallet'], ['profile', 'Profile']] as const).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-full text-sm border transition inline-flex items-center gap-2 ${tab === k ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-300'}`}
          >
            {l}
            {k === 'inbox' && unreadCount > 0 && (
              <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full ${tab === k ? 'bg-white text-neutral-900' : 'bg-neutral-900 text-white'}`}>{unreadCount}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          {notifications.filter((n) => !n.read_at).slice(0, 3).length > 0 && (
            <section className="rounded-2xl bg-amber-50 border border-amber-100 p-5">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-amber-900 inline-flex items-center gap-2"><Bell className="w-4 h-4" /> New for you</p>
                <button onClick={() => setTab('inbox')} className="text-xs text-amber-900 hover:underline inline-flex items-center gap-1">Open inbox <ChevronRight className="w-3 h-3" /></button>
              </div>
              <ul className="space-y-2">
                {notifications.filter((n) => !n.read_at).slice(0, 3).map((n) => {
                  const b = n.booking_id ? bookingById[n.booking_id] : null;
                  return (
                    <li key={n.id} className="flex items-center justify-between gap-3 bg-white/70 rounded-xl px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-neutral-900 truncate">{n.title}</p>
                        {n.body && <p className="text-xs text-neutral-500 truncate">{n.body}</p>}
                      </div>
                      {n.kind === 'review_request' && b ? (
                        <button onClick={() => { setReviewFor(b); markRead([n.id]); }} className="shrink-0 text-xs bg-neutral-900 text-white rounded-full px-3 py-1.5 hover:bg-neutral-800 transition inline-flex items-center gap-1">
                          <Star className="w-3 h-3" /> Review
                        </button>
                      ) : (
                        <button onClick={() => markRead([n.id])} className="shrink-0 text-xs text-neutral-500 hover:text-neutral-900 transition">Dismiss</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><CalendarClock className="w-4 h-4 text-neutral-400" /> Upcoming</h2>
              <Link href={`/book/${tenant.slug}`} className="text-xs text-neutral-900 hover:underline">Book new</Link>
            </div>
            {upcoming.length === 0 ? (
              <div className="rounded-2xl bg-white border border-neutral-200 py-10 text-center">
                <p className="text-sm text-neutral-500">No upcoming appointments.</p>
                <Link href={`/book/${tenant.slug}`}>
                  <Button className="mt-3 bg-neutral-900 hover:bg-neutral-800 text-white">
                    <Calendar className="w-4 h-4 mr-1" /> Book your next visit
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">
                {upcoming.slice(0, 4).map((b) => <UpcomingCard key={b.id} b={b} onCancel={() => cancelBooking(b)} />)}
              </div>
            )}
          </section>

          <section className="grid md:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white border border-neutral-200 p-5">
              <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2 mb-3"><Award className="w-4 h-4 text-neutral-400" /> Loyalty activity</p>
              {ledger.length === 0 ? (
                <p className="text-sm text-neutral-500">No activity yet. Points accrue on completed visits.</p>
              ) : (
                <ul className="divide-y divide-neutral-50 -mx-2">
                  {ledger.slice(0, 5).map((l) => (
                    <li key={l.id} className="px-2 py-2 flex items-center justify-between text-sm">
                      <div className="min-w-0">
                        <p className="text-neutral-900 truncate">{l.description ?? l.kind.replace('_', ' ')}</p>
                        <p className="text-[11px] text-neutral-500">{new Date(l.created_at).toLocaleDateString()}</p>
                      </div>
                      <span className={`tabular-nums font-semibold ${l.points >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{l.points >= 0 ? '+' : ''}{l.points}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-2xl bg-white border border-neutral-200 p-5">
              <p className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2 mb-3"><PackageIcon className="w-4 h-4 text-neutral-400" /> Wallet</p>
              {memberships.length === 0 && packages.length === 0 ? (
                <p className="text-sm text-neutral-500">No memberships or prepaid packages yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {memberships.filter((m) => m.is_active).map((m) => (
                    <li key={m.id} className="flex items-center justify-between">
                      <span className="text-neutral-900">{m.plan?.name ?? 'Membership'}</span>
                      <span className="text-xs text-neutral-500">{m.sessions_remaining !== null ? `${m.sessions_remaining} left` : 'active'}</span>
                    </li>
                  ))}
                  {packages.filter((p) => p.sessions_remaining > 0).map((p) => (
                    <li key={p.id} className="flex items-center justify-between">
                      <span className="text-neutral-900">{p.pkg?.name ?? 'Package'}</span>
                      <span className="text-xs text-neutral-500">{p.sessions_remaining} of {p.pkg?.session_count} left</span>
                    </li>
                  ))}
                </ul>
              )}
              <button onClick={() => setTab('wallet')} className="mt-4 text-xs text-neutral-900 hover:underline inline-flex items-center gap-1">
                View all <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </section>
        </div>
      )}

      {tab === 'inbox' && (
        <section className="rounded-2xl bg-white border border-neutral-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Inbox className="w-4 h-4 text-neutral-400" /> Inbox</h2>
            {unreadCount > 0 && (
              <button onClick={markAllRead} className="text-xs text-neutral-600 hover:text-neutral-900 transition">Mark all as read</button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-neutral-500 py-8 text-center">No messages yet. Reminders and review invitations will appear here.</p>
          ) : (
            <ul className="divide-y divide-neutral-100 -mx-2">
              {notifications.map((n) => {
                const b = n.booking_id ? bookingById[n.booking_id] : null;
                const isReview = n.kind === 'review_request';
                const isReminder = n.kind === 'reminder';
                return (
                  <li key={n.id} className={`px-2 py-3 flex items-start gap-3 ${!n.read_at ? '' : 'opacity-60'}`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${isReview ? 'bg-amber-50 text-amber-700' : isReminder ? 'bg-blue-50 text-blue-700' : 'bg-neutral-100 text-neutral-500'}`}>
                      {isReview ? <Star className="w-3.5 h-3.5" /> : isReminder ? <Bell className="w-3.5 h-3.5" /> : <Inbox className="w-3.5 h-3.5" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-neutral-900">{n.title}</p>
                        {!n.read_at && <span className="w-1.5 h-1.5 rounded-full bg-neutral-900" />}
                      </div>
                      {n.body && <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">{n.body}</p>}
                      <p className="text-[10px] uppercase tracking-widest text-neutral-400 mt-1">{new Date(n.created_at).toLocaleString()}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isReview && b && (
                        <button onClick={() => { setReviewFor(b); markRead([n.id]); }} className="text-xs bg-neutral-900 text-white rounded-full px-3 py-1.5 hover:bg-neutral-800 transition inline-flex items-center gap-1">
                          <Star className="w-3 h-3" /> Leave review
                        </button>
                      )}
                      {isReminder && b && (
                        <button onClick={() => { setTab('bookings'); markRead([n.id]); }} className="text-xs text-neutral-900 border border-neutral-200 rounded-full px-3 py-1.5 hover:bg-neutral-100 transition inline-flex items-center gap-1">
                          View <ChevronRight className="w-3 h-3" />
                        </button>
                      )}
                      {!n.read_at && !isReview && (
                        <button onClick={() => markRead([n.id])} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:text-neutral-900 transition">Mark read</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {tab === 'bookings' && (
        <BookingsPanel upcoming={upcoming} past={past} onCancel={cancelBooking} onReview={setReviewFor} currencyFmt={currencyFmt} tenantSlug={tenant.slug} />
      )}

      {tab === 'wallet' && (
        <WalletPanel memberships={memberships} packages={packages} ledger={ledger} points={points} currencyFmt={currencyFmt} giftCards={giftCards} />
      )}

      {tab === 'profile' && (
        <ProfilePanel profile={profile} onSaved={load} />
      )}

      <ReviewDialog
        booking={reviewFor}
        tenantId={tenant.id}
        onClose={() => setReviewFor(null)}
        onSaved={() => { setReviewFor(null); toast({ title: 'Review submitted' }); load(); }}
      />
    </div>
  );
}

function PortalStat({ label, value, icon: Icon }: { label: string; value: string; icon: React.ElementType }) {
  return (
    <div className="rounded-2xl bg-white/10 border border-white/10 backdrop-blur px-4 py-3">
      <div className="flex items-center gap-2 text-white/70">
        <Icon className="w-3 h-3" />
        <p className="text-[10px] uppercase tracking-widest">{label}</p>
      </div>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function UpcomingCard({ b, onCancel }: { b: Booking; onCancel: () => void }) {
  const dateObj = new Date(b.booking_date + 'T' + (b.time_slot || '09:00'));
  const meta = STATUS_META[b.status] ?? STATUS_META.pending;
  return (
    <div className="rounded-2xl bg-white border border-neutral-200 p-5 hover:border-neutral-300 hover:shadow-sm transition">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-neutral-900">{b.service?.name ?? 'Service'}</p>
          {b.staff?.name && <p className="text-xs text-neutral-500">with {b.staff.name}</p>}
        </div>
        <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full ${meta.className}`}>{meta.label}</span>
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm text-neutral-800">
        <Calendar className="w-3.5 h-3.5 text-neutral-400" />
        {dateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
        <span className="text-neutral-400">·</span>
        <span className="tabular-nums">{b.time_slot}</span>
        {b.service?.duration_minutes && <span className="text-neutral-400 text-xs">({b.service.duration_minutes}m)</span>}
      </div>
      <div className="mt-4 pt-3 border-t border-neutral-100 flex items-center justify-end">
        {b.status !== 'cancelled' && b.status !== 'completed' && b.status !== 'no_show' && (
          <button onClick={onCancel} className="text-[10px] uppercase tracking-widest text-red-600 hover:underline inline-flex items-center gap-1">
            <X className="w-3 h-3" /> Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function BookingsPanel({ upcoming, past, onCancel, onReview, currencyFmt, tenantSlug }: {
  upcoming: Booking[]; past: Booking[]; onCancel: (b: Booking) => void; onReview: (b: Booking) => void; currencyFmt: Intl.NumberFormat; tenantSlug: string;
}) {
  function rebookHref(b: Booking) {
    const params = new URLSearchParams();
    if (b.service_id) params.set('service', b.service_id);
    if (b.staff_id) params.set('staff', b.staff_id);
    const q = params.toString();
    return `/book/${tenantSlug}${q ? `?${q}` : ''}`;
  }
  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-sm font-semibold text-neutral-900 mb-3">Upcoming ({upcoming.length})</h2>
        {upcoming.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 py-10 text-center text-sm text-neutral-500">No upcoming appointments.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {upcoming.map((b) => <UpcomingCard key={b.id} b={b} onCancel={() => onCancel(b)} />)}
          </div>
        )}
      </section>
      <section>
        <h2 className="text-sm font-semibold text-neutral-900 mb-3">Past visits ({past.length})</h2>
        {past.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 py-10 text-center text-sm text-neutral-500">No past visits yet.</div>
        ) : (
          <div className="rounded-2xl bg-white border border-neutral-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Date</th>
                  <th className="text-left px-5 py-3 font-medium">Service</th>
                  <th className="text-left px-5 py-3 font-medium">With</th>
                  <th className="text-right px-5 py-3 font-medium">Amount</th>
                  <th className="text-right px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {past.slice(0, 40).map((b) => {
                  const meta = STATUS_META[b.status] ?? STATUS_META.completed;
                  return (
                    <tr key={b.id} className="border-t border-neutral-50">
                      <td className="px-5 py-3 tabular-nums text-neutral-800 text-xs">{b.booking_date}</td>
                      <td className="px-5 py-3 text-neutral-900">{b.service?.name ?? '—'}</td>
                      <td className="px-5 py-3 text-neutral-600 text-xs">{b.staff?.name ?? '—'}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-neutral-800">{b.total_price ? currencyFmt.format(Number(b.total_price)) : '—'}</td>
                      <td className="px-5 py-3 text-right"><span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full ${meta.className}`}>{meta.label}</span></td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-3">
                          {b.service_id && (
                            <Link href={rebookHref(b)} className="text-[10px] uppercase tracking-widest text-neutral-900 hover:underline inline-flex items-center gap-1">
                              <CalendarClock className="w-3 h-3" /> Book again
                            </Link>
                          )}
                          {b.status === 'completed' && (
                            <button onClick={() => onReview(b)} className="text-[10px] uppercase tracking-widest text-amber-700 hover:underline inline-flex items-center gap-1">
                              <Star className="w-3 h-3" /> Review
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function WalletPanel({ memberships, packages, ledger, points, currencyFmt, giftCards }: {
  memberships: Membership[]; packages: Pkg[]; ledger: Ledger[]; points: number; currencyFmt: Intl.NumberFormat; giftCards: GiftCardRow[];
}) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white border border-neutral-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-neutral-900 inline-flex items-center gap-2"><Award className="w-4 h-4 text-neutral-400" /> Loyalty balance</h2>
          <span className="text-2xl font-semibold tabular-nums text-neutral-900">{points.toLocaleString()}<span className="text-sm text-neutral-500 font-normal ml-1">pts</span></span>
        </div>
        {ledger.length === 0 ? (
          <p className="text-sm text-neutral-500">Points appear here after your first visit.</p>
        ) : (
          <ul className="divide-y divide-neutral-50 -mx-2">
            {ledger.map((l) => (
              <li key={l.id} className="px-2 py-2 flex items-center justify-between text-sm">
                <div className="min-w-0">
                  <p className="text-neutral-900 truncate">{l.description ?? l.kind.replace('_', ' ')}</p>
                  <p className="text-[11px] text-neutral-500">{new Date(l.created_at).toLocaleDateString()} · {l.kind.replace('_', ' ')}</p>
                </div>
                <span className={`tabular-nums font-semibold ${l.points >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{l.points >= 0 ? '+' : ''}{l.points}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-neutral-900 mb-3">Memberships</h2>
        {memberships.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 py-10 text-center text-sm text-neutral-500">No active memberships.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {memberships.map((m) => (
              <div key={m.id} className={`rounded-2xl bg-white border p-5 ${m.is_active ? 'border-neutral-200' : 'border-neutral-100 opacity-60'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-neutral-900">{m.plan?.name ?? 'Membership'}</p>
                    {m.plan?.discount_percent && <p className="text-xs text-neutral-500">{m.plan.discount_percent}% off services</p>}
                  </div>
                  <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full ${m.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>
                    {m.is_active ? 'Active' : 'Ended'}
                  </span>
                </div>
                <div className="mt-3 pt-3 border-t border-neutral-100 text-xs text-neutral-500 grid grid-cols-2 gap-2">
                  {m.sessions_remaining !== null && <div><p className="uppercase tracking-widest text-[10px]">Sessions left</p><p className="text-neutral-900 tabular-nums">{m.sessions_remaining}</p></div>}
                  {m.plan?.price_monthly && <div><p className="uppercase tracking-widest text-[10px]">Monthly</p><p className="text-neutral-900 tabular-nums">{currencyFmt.format(Number(m.plan.price_monthly))}</p></div>}
                  {m.next_billing_at && <div className="col-span-2"><p className="uppercase tracking-widest text-[10px]">Next billing</p><p className="text-neutral-900">{new Date(m.next_billing_at).toLocaleDateString()}</p></div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-neutral-900 mb-3">Packages</h2>
        {packages.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 py-10 text-center text-sm text-neutral-500">No prepaid packages yet.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {packages.map((p) => {
              const pct = p.pkg ? Math.max(0, Math.min(100, (p.sessions_remaining / p.pkg.session_count) * 100)) : 0;
              return (
                <div key={p.id} className="rounded-2xl bg-white border border-neutral-200 p-5">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="text-sm font-semibold text-neutral-900">{p.pkg?.name ?? 'Package'}</p>
                      {p.pkg?.service?.name && <p className="text-xs text-neutral-500">{p.pkg.service.name}</p>}
                    </div>
                    <p className="text-sm tabular-nums text-neutral-900">{p.sessions_remaining} / {p.pkg?.session_count ?? 0}</p>
                  </div>
                  <div className="h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                    <div className="h-full bg-neutral-900 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-neutral-900 mb-3">Gift cards</h2>
        {giftCards.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 py-10 text-center text-sm text-neutral-500">No gift cards yet.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {giftCards.map((gc) => {
              const pct = Number(gc.initial_amount) > 0 ? (Number(gc.balance) / Number(gc.initial_amount)) * 100 : 0;
              return (
                <div key={gc.id} className="rounded-2xl bg-white border border-neutral-200 p-5">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <Gift className="w-4 h-4 text-neutral-400" />
                      <code className="text-sm font-mono font-semibold text-neutral-900">{gc.code}</code>
                    </div>
                    <span className={`text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full ${gc.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>
                      {gc.is_active ? 'Active' : 'Void'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-neutral-500">Balance</span>
                    <span className="tabular-nums font-semibold text-neutral-900">{currencyFmt.format(Number(gc.balance))}</span>
                  </div>
                  <div className="mt-2 h-1.5 bg-neutral-100 rounded-full overflow-hidden">
                    <div className="h-full bg-neutral-900 rounded-full transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function ProfilePanel({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(profile.full_name ?? '');
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() || null, phone: phone.trim() || null }).eq('id', profile.id);
    setSaving(false);
    if (error) { toast({ title: 'Save failed', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Profile updated' });
    onSaved();
  }

  return (
    <section className="rounded-2xl bg-white border border-neutral-200 p-6 max-w-xl">
      <h2 className="text-sm font-semibold text-neutral-900 mb-4 inline-flex items-center gap-2"><User className="w-4 h-4 text-neutral-400" /> Your details</h2>
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-widest text-neutral-500">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-widest text-neutral-500">Phone</span>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Contact number" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] uppercase tracking-widest text-neutral-500">Email</span>
          <Input value={profile.email ?? ''} disabled className="bg-neutral-50" />
        </label>
      </div>
      <div className="flex justify-end mt-4 pt-4 border-t border-neutral-100">
        <Button onClick={save} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
          {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
          Save changes
        </Button>
      </div>
    </section>
  );
}

function ReviewDialog({ booking, tenantId, onClose, onSaved }: { booking: Booking | null; tenantId: string; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (booking) { setRating(5); setComment(''); } }, [booking]);

  if (!booking) return null;

  async function submit() {
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in to leave a review');
      const { error } = await supabase.from('reviews').insert({
        tenant_id: tenantId,
        user_id: user.id,
        booking_id: booking!.id,
        rating,
        comment: comment.trim() || null,
        status: 'pending',
      });
      if (error) throw error;
      onSaved();
    } catch (err: any) {
      toast({ title: 'Could not submit', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={!!booking} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>How was your visit?</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-sm">
            <p className="font-medium text-neutral-900">{booking.service?.name}</p>
            {booking.staff?.name && <p className="text-xs text-neutral-500">with {booking.staff.name}</p>}
            <p className="text-xs text-neutral-500 tabular-nums">{booking.booking_date}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-neutral-500 mb-2">Rating</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => setRating(n)} className="p-1">
                  <Star className={`w-6 h-6 transition ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Your thoughts (optional)</span>
            <Textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What made your visit memorable?" />
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={submit} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Star className="w-3.5 h-3.5 mr-1" />}
              Submit review
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
