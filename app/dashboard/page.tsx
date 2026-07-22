'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { format, parseISO, isAfter, startOfToday, addDays, isBefore } from 'date-fns';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/lib/supabase';
import { Booking, LoyaltyTransaction, TIME_SLOTS, POINTS_TO_DOLLAR_RATIO, MembershipPlan, CustomerMembership } from '@/lib/types';
import {
  Calendar as CalendarIcon,
  Star,
  User,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowRight,
  TrendingUp,
  Gift,
  AlertTriangle,
  RefreshCw,
  BellRing,
  MessageSquare,
  Package,
  Layers,
  Crown,
  Copy,
  Check as CheckIcon,
  Sparkles,
} from 'lucide-react';

interface WaitlistEntry {
  id: string;
  service_id: string;
  booking_date: string;
  time_slot: string;
  created_at: string;
  service?: { name: string };
}

interface Review {
  id: string;
  booking_id: string;
  service_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  service?: { name: string };
}

interface CustomerPackageEntry {
  id: string;
  sessions_remaining: number;
  created_at: string;
  package: {
    id: string;
    name: string;
    session_count: number;
    price: number;
    service: { id: string; name: string } | null;
  } | null;
}

export default function DashboardPage() {
  const { user, profile, loading: authLoading, refreshProfile } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [transactions, setTransactions] = useState<LoyaltyTransaction[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [customerPackages, setCustomerPackages] = useState<CustomerPackageEntry[]>([]);
  const [activeMembership, setActiveMembership] = useState<CustomerMembership | null>(null);
  const [referralCount, setReferralCount] = useState(0);
  const [loadingData, setLoadingData] = useState(true);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past' | 'loyalty' | 'waitlist' | 'reviews' | 'packages' | 'membership' | 'profile'>('upcoming');
  const [profileForm, setProfileForm] = useState({ fullName: '', phone: '', skinType: '', allergies: '', medicalNotes: '', preferencesNotes: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Cancel dialog
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Reschedule dialog
  const [rescheduleTarget, setRescheduleTarget] = useState<Booking | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<Date | undefined>(undefined);
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [rescheduling, setRescheduling] = useState(false);

  // Review dialog
  const [reviewTarget, setReviewTarget] = useState<Booking | null>(null);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.push('/');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (profile) setProfileForm({
      fullName: profile.full_name ?? '',
      phone: profile.phone ?? '',
      skinType: (profile as any).skin_type ?? '',
      allergies: (profile as any).allergies ?? '',
      medicalNotes: (profile as any).medical_notes ?? '',
      preferencesNotes: (profile as any).preferences_notes ?? '',
    });
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    async function load() {
      const [{ data: bData }, { data: tData }, { data: wData }, { data: rData }, { data: pkgData }, { data: memData }, { data: refData }] = await Promise.all([
        supabase.from('bookings').select('*, service:services(*)').order('booking_date', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('loyalty_transactions').select('*').order('created_at', { ascending: false }).limit(20),
        supabase.from('waitlist').select('*, service:services(name)').order('created_at', { ascending: false }),
        supabase.from('reviews').select('*, service:services(name)').order('created_at', { ascending: false }),
        supabase.from('customer_packages').select('*, package:service_packages(id, name, session_count, price, service:services(id, name))').order('created_at', { ascending: false }),
        supabase.from('customer_memberships').select('*, plan:membership_plans(*)').eq('membership_status', 'active').maybeSingle(),
        supabase.from('referrals').select('id').eq('referrer_id', user!.id),
      ]);
      setBookings(bData ?? []);
      setTransactions(tData ?? []);
      setWaitlist(wData ?? []);
      setReviews(rData ?? []);
      setCustomerPackages((pkgData ?? []).map((p) => ({
        ...p,
        package: p.package ? {
          ...p.package,
          price: Number(p.package.price),
          service: Array.isArray(p.package.service) ? p.package.service[0] ?? null : p.package.service,
        } : null,
      })) as CustomerPackageEntry[]);
      setActiveMembership(memData as CustomerMembership | null);
      setReferralCount((refData ?? []).length);
      setLoadingData(false);
    }
    load();
  }, [user]);

  useEffect(() => {
    async function fetchSlots() {
      if (!rescheduleTarget || !rescheduleDate) return;
      const dateStr = format(rescheduleDate, 'yyyy-MM-dd');
      const { data } = await supabase
        .from('bookings')
        .select('time_slot')
        .eq('booking_date', dateStr)
        .eq('service_id', rescheduleTarget.service_id)
        .eq('status', 'confirmed')
        .neq('id', rescheduleTarget.id);
      const slotCounts: Record<string, number> = {};
      (data ?? []).forEach((b) => { slotCounts[b.time_slot] = (slotCounts[b.time_slot] ?? 0) + 1; });
      setBookedSlots(Object.entries(slotCounts).filter(([, c]) => c >= 3).map(([s]) => s));
    }
    fetchSlots();
  }, [rescheduleTarget, rescheduleDate]);

  const today = startOfToday();
  const upcoming = bookings.filter((b) => b.status === 'confirmed' && isAfter(parseISO(b.booking_date), today));
  const past = bookings.filter((b) => b.status !== 'confirmed' || !isAfter(parseISO(b.booking_date), today));
  const reviewedBookingIds = new Set(reviews.map((r) => r.booking_id));
  const completedUnreviewed = past.filter((b) => b.status === 'completed' && !reviewedBookingIds.has(b.id));

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    const { error } = await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', cancelTarget.id);
    setCancelling(false);
    setCancelTarget(null);
    if (error) {
      toast({ title: 'Could not cancel', description: error.message, variant: 'destructive' });
    } else {
      setBookings((prev) => prev.map((b) => b.id === cancelTarget.id ? { ...b, status: 'cancelled' } : b));
      toast({ title: 'Booking cancelled' });
    }
  }

  async function confirmReschedule() {
    if (!rescheduleTarget || !rescheduleDate || !rescheduleSlot) return;
    setRescheduling(true);
    const newDate = format(rescheduleDate, 'yyyy-MM-dd');
    const { error } = await supabase.from('bookings').update({ booking_date: newDate, time_slot: rescheduleSlot }).eq('id', rescheduleTarget.id);
    setRescheduling(false);
    if (error) {
      toast({ title: 'Could not reschedule', description: error.message, variant: 'destructive' });
    } else {
      setBookings((prev) => prev.map((b) => b.id === rescheduleTarget.id ? { ...b, booking_date: newDate, time_slot: rescheduleSlot } : b));
      setRescheduleTarget(null);
      setRescheduleDate(undefined);
      setRescheduleSlot('');
      toast({ title: 'Appointment rescheduled', description: `Moved to ${format(rescheduleDate, 'MMM d')} at ${rescheduleSlot}.` });
    }
  }

  async function submitReview() {
    if (!reviewTarget || reviewRating === 0) return;
    setSubmittingReview(true);
    const { data, error } = await supabase
      .from('reviews')
      .insert({
        booking_id: reviewTarget.id,
        service_id: reviewTarget.service_id,
        rating: reviewRating,
        comment: reviewComment.trim() || null,
      })
      .select('*, service:services(name)')
      .single();
    setSubmittingReview(false);
    if (error) {
      toast({ title: 'Could not submit review', description: error.message, variant: 'destructive' });
    } else {
      setReviews((prev) => [data as Review, ...prev]);
      setReviewTarget(null);
      setReviewRating(0);
      setReviewComment('');
      toast({ title: 'Review submitted. Thank you!' });
    }
  }

  async function removeWaitlist(id: string) {
    const { error } = await supabase.from('waitlist').delete().eq('id', id);
    if (!error) setWaitlist((prev) => prev.filter((w) => w.id !== id));
  }

  async function saveProfile() {
    if (!user) return;
    setSavingProfile(true);
    const { error } = await supabase.from('profiles').update({
      full_name: profileForm.fullName,
      phone: profileForm.phone || null,
      skin_type: profileForm.skinType || null,
      allergies: profileForm.allergies || null,
      medical_notes: profileForm.medicalNotes || null,
      preferences_notes: profileForm.preferencesNotes || null,
    }).eq('id', user.id);
    setSavingProfile(false);
    if (error) { toast({ title: 'Could not save', description: error.message, variant: 'destructive' }); }
    else { await refreshProfile(); toast({ title: 'Profile updated!' }); }
  }

  function copyReferralCode() {
    const code = (profile as any)?.referral_code;
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    });
  }

  if (authLoading) return <LoadingScreen />;
  if (!user) return null;

  const loyaltyPoints = profile?.loyalty_points ?? 0;
  const dollarValue = Math.floor(loyaltyPoints / POINTS_TO_DOLLAR_RATIO);

  const tabs = [
    { id: 'upcoming', label: 'Upcoming', icon: CalendarIcon, count: upcoming.length },
    { id: 'past', label: 'Past', icon: RotateCcw, count: completedUnreviewed.length > 0 ? completedUnreviewed.length : undefined },
    { id: 'loyalty', label: 'Loyalty', icon: Star },
    { id: 'packages', label: 'Packages', icon: Package, count: customerPackages.filter((p) => p.sessions_remaining > 0).length > 0 ? customerPackages.filter((p) => p.sessions_remaining > 0).length : undefined },
    { id: 'membership', label: 'Membership', icon: Crown },
    { id: 'waitlist', label: 'Waitlist', icon: BellRing, count: waitlist.length > 0 ? waitlist.length : undefined },
    { id: 'reviews', label: 'Reviews', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ] as const;

  return (
    <div className="min-h-screen">
      <Navbar />

      <div className="bg-primary pt-24 pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-accent text-xs font-semibold uppercase tracking-widest mb-1">My Account</p>
              <h1 className="text-2xl sm:text-3xl font-light text-white">
                Welcome back, <span className="font-semibold">{profile?.full_name?.split(' ')[0] ?? 'there'}</span>
              </h1>
            </div>
            <div className="flex items-center gap-3 bg-white/10 backdrop-blur-sm rounded-xl px-4 py-3">
              <Star className="w-5 h-5 text-accent fill-accent" />
              <div>
                <p className="text-sm font-semibold text-white">{loyaltyPoints.toLocaleString()} pts</p>
                <p className="text-xs text-white/60">≈ ${dollarValue} value</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center gap-1 bg-secondary rounded-xl p-1 mb-8 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
              {'count' in tab && tab.count != null && tab.count > 0 && (
                <span className="bg-accent text-accent-foreground text-xs rounded-full w-5 h-5 flex items-center justify-center">{tab.count}</span>
              )}
            </button>
          ))}
        </div>

        {activeTab === 'upcoming' && (
          <div>
            {loadingData ? <BookingsSkeleton /> : upcoming.length === 0 ? (
              <EmptyState icon={CalendarIcon} title="No upcoming appointments" description="You have no treatments booked. Ready to relax?"
                action={<Button asChild className="bg-accent text-accent-foreground hover:bg-accent/90"><Link href="/booking">Book Now <ArrowRight className="ml-1 w-4 h-4" /></Link></Button>} />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {upcoming.map((b) => (
                  <BookingCard key={b.id} booking={b} onCancel={() => setCancelTarget(b)} onReschedule={() => { setRescheduleTarget(b); setRescheduleDate(undefined); setRescheduleSlot(''); setBookedSlots([]); }} showActions />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'past' && (
          <div>
            {loadingData ? <BookingsSkeleton /> : past.length === 0 ? (
              <EmptyState icon={RotateCcw} title="No past appointments" description="Your completed and cancelled bookings will appear here." />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {past.map((b) => (
                  <BookingCard key={b.id} booking={b} onLeaveReview={b.status === 'completed' && !reviewedBookingIds.has(b.id) ? () => { setReviewTarget(b); setReviewRating(0); setReviewComment(''); } : undefined} />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'loyalty' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-4">
              <div className="bg-card border border-border rounded-2xl p-6 text-center">
                <div className="w-14 h-14 bg-accent/10 rounded-full flex items-center justify-center mx-auto mb-3"><Star className="w-6 h-6 text-accent fill-accent" /></div>
                <p className="text-3xl font-bold text-accent">{loyaltyPoints.toLocaleString()}</p>
                <p className="text-sm text-muted-foreground mt-1">Total Points</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Dollar value</span><span className="font-semibold text-green-600">${dollarValue}</span></div>
                <Separator />
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><Gift className="w-3.5 h-3.5 text-accent" /><span>Redeem 100 points = $1 off</span></div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><TrendingUp className="w-3.5 h-3.5 text-accent" /><span>Earn 10 points per $1 spent</span></div>
              </div>
              <Button asChild className="w-full bg-accent text-accent-foreground hover:bg-accent/90"><Link href="/booking">Book &amp; Earn Points</Link></Button>
            </div>
            <div className="lg:col-span-2 bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border"><h3 className="font-semibold text-foreground text-sm">Points History</h3></div>
              {transactions.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">No transactions yet. Book a treatment to earn points!</div>
              ) : (
                <div className="divide-y divide-border">
                  {transactions.map((t) => (
                    <div key={t.id} className="flex items-center justify-between px-5 py-3">
                      <div><p className="text-sm font-medium text-foreground">{t.description}</p><p className="text-xs text-muted-foreground">{format(parseISO(t.created_at), 'MMM d, yyyy')}</p></div>
                      <span className={`text-sm font-semibold ${t.points > 0 ? 'text-green-600' : 'text-red-500'}`}>{t.points > 0 ? '+' : ''}{t.points.toLocaleString()} pts</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'packages' && (
          <div>
            {loadingData ? <BookingsSkeleton /> : customerPackages.length === 0 ? (
              <EmptyState icon={Package} title="No packages" description="Purchase a session bundle to save on your favourite treatments."
                action={<Button asChild className="bg-accent text-accent-foreground hover:bg-accent/90"><Link href="/packages">Browse Packages <ArrowRight className="ml-1 w-4 h-4" /></Link></Button>} />
            ) : (
              <div className="space-y-6">
                {customerPackages.filter((p) => p.sessions_remaining > 0).length > 0 && (
                  <div>
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Active</h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {customerPackages.filter((p) => p.sessions_remaining > 0).map((cp) => (
                        <PackageCard key={cp.id} entry={cp} />
                      ))}
                    </div>
                  </div>
                )}
                {customerPackages.filter((p) => p.sessions_remaining === 0).length > 0 && (
                  <div className="opacity-60">
                    <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Used Up</h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {customerPackages.filter((p) => p.sessions_remaining === 0).map((cp) => (
                        <PackageCard key={cp.id} entry={cp} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'waitlist' && (
          <div>
            {loadingData ? <BookingsSkeleton /> : waitlist.length === 0 ? (
              <EmptyState icon={BellRing} title="No waitlist entries" description="When a time slot is fully booked, you can join the waitlist from the booking page." action={<Button asChild className="bg-accent text-accent-foreground hover:bg-accent/90"><Link href="/booking">Browse Availability</Link></Button>} />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {waitlist.map((w) => {
                  const svc = w.service as unknown as { name: string } | { name: string }[] | null;
                  const serviceName = Array.isArray(svc) ? svc[0]?.name : svc?.name ?? 'Treatment';
                  const isPast = isBefore(parseISO(w.booking_date), today);
                  return (
                    <div key={w.id} className={`bg-card border border-border rounded-2xl p-5 ${isPast ? 'opacity-60' : ''}`}>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <h4 className="font-semibold text-sm text-foreground">{serviceName}</h4>
                          <p className="text-xs text-muted-foreground mt-0.5">Waitlisted for {w.time_slot}</p>
                        </div>
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${isPast ? 'bg-gray-100 text-gray-500' : 'bg-amber-100 text-amber-700'}`}>
                          {isPast ? 'Expired' : 'Waiting'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-sm mb-4">
                        <CalendarIcon className="w-3.5 h-3.5 text-muted-foreground" />
                        {format(parseISO(w.booking_date), 'EEEE, MMMM d, yyyy')}
                      </div>
                      <Separator className="mb-3" />
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => removeWaitlist(w.id)}>
                        Leave Waitlist
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'reviews' && (
          <div>
            {loadingData ? <BookingsSkeleton /> : reviews.length === 0 ? (
              <EmptyState icon={MessageSquare} title="No reviews yet" description="After completing an appointment, you can leave a review from the Past tab." />
            ) : (
              <div className="space-y-4">
                {reviews.map((r) => {
                  const svc = r.service as unknown as { name: string } | { name: string }[] | null;
                  const serviceName = Array.isArray(svc) ? svc[0]?.name : svc?.name ?? 'Treatment';
                  return (
                    <div key={r.id} className="bg-card border border-border rounded-2xl p-5">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div>
                          <p className="font-semibold text-sm text-foreground">{serviceName}</p>
                          <p className="text-xs text-muted-foreground">{format(parseISO(r.created_at), 'MMMM d, yyyy')}</p>
                        </div>
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star key={n} className={`w-4 h-4 ${n <= r.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/20'}`} />
                          ))}
                        </div>
                      </div>
                      {r.comment && <p className="text-sm text-muted-foreground italic">&ldquo;{r.comment}&rdquo;</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'membership' && (
          <div className="max-w-2xl space-y-6">
            {loadingData ? (
              <div className="bg-card border border-border rounded-2xl h-48 animate-pulse" />
            ) : activeMembership ? (
              <>
                <div className="bg-card border border-accent/20 rounded-2xl p-6">
                  <div className="flex items-start justify-between gap-4 mb-5">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center">
                        <Crown className="w-6 h-6 text-accent" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-foreground text-lg">{(activeMembership.plan as unknown as MembershipPlan)?.name} Member</h3>
                        <p className="text-xs text-muted-foreground">Active membership</p>
                      </div>
                    </div>
                    <span className="text-xs bg-green-100 text-green-700 px-2.5 py-1 rounded-full font-medium">Active</span>
                  </div>
                  <Separator className="mb-5" />
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-5">
                    <div className="bg-secondary/60 rounded-xl p-3 text-center">
                      <p className="text-xl font-bold text-accent">{(activeMembership.plan as unknown as MembershipPlan)?.discount_percent}%</p>
                      <p className="text-xs text-muted-foreground">Off all bookings</p>
                    </div>
                    {(activeMembership.plan as unknown as MembershipPlan)?.free_sessions_monthly > 0 && (
                      <div className="bg-secondary/60 rounded-xl p-3 text-center">
                        <p className="text-xl font-bold text-accent">{(activeMembership.plan as unknown as MembershipPlan)?.free_sessions_monthly}</p>
                        <p className="text-xs text-muted-foreground">Free sessions/mo</p>
                      </div>
                    )}
                    {(activeMembership.plan as unknown as MembershipPlan)?.priority_booking && (
                      <div className="bg-secondary/60 rounded-xl p-3 text-center">
                        <CheckIcon className="w-5 h-5 text-green-500 mx-auto mb-0.5" />
                        <p className="text-xs text-muted-foreground">Priority booking</p>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">Member since {format(parseISO(activeMembership.started_at), 'MMMM d, yyyy')}</p>
                </div>
                <div className="flex items-center justify-between bg-card border border-border rounded-2xl p-4">
                  <div>
                    <p className="text-sm font-medium text-foreground">Explore other plans</p>
                    <p className="text-xs text-muted-foreground">Upgrade or change your membership tier</p>
                  </div>
                  <Button asChild size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90">
                    <Link href="/membership">View Plans <ArrowRight className="ml-1.5 w-3.5 h-3.5" /></Link>
                  </Button>
                </div>
              </>
            ) : (
              <div className="bg-card border border-border rounded-2xl p-8 text-center">
                <div className="w-14 h-14 bg-accent/10 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Crown className="w-7 h-7 text-accent" />
                </div>
                <h3 className="font-semibold text-foreground mb-2">No active membership</h3>
                <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">Join a membership plan to enjoy automatic discounts on every booking, free monthly sessions, and priority access.</p>
                <Button asChild className="bg-accent text-accent-foreground hover:bg-accent/90">
                  <Link href="/membership">Explore Membership Plans <ArrowRight className="ml-1.5 w-4 h-4" /></Link>
                </Button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="max-w-lg space-y-6">
            <div className="bg-card border border-border rounded-2xl p-6 space-y-5">
              <h3 className="font-semibold text-foreground">Personal Information</h3>
              <div><Label htmlFor="p-name">Full name</Label><Input id="p-name" value={profileForm.fullName} onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))} className="mt-1.5" /></div>
              <div><Label htmlFor="p-email">Email address</Label><Input id="p-email" value={user.email ?? ''} disabled className="mt-1.5 opacity-60" /></div>
              <div><Label htmlFor="p-phone">Phone number</Label><Input id="p-phone" value={profileForm.phone} onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))} placeholder="+1 (555) 000-0000" className="mt-1.5" /></div>
            </div>

            <div className="bg-card border border-border rounded-2xl p-6 space-y-5">
              <h3 className="font-semibold text-foreground">Wellness Preferences</h3>
              <p className="text-xs text-muted-foreground -mt-2">Help our therapists give you the best experience.</p>
              <div>
                <Label htmlFor="p-skin">Skin type</Label>
                <Input id="p-skin" value={profileForm.skinType} onChange={(e) => setProfileForm((p) => ({ ...p, skinType: e.target.value }))} placeholder="e.g. Sensitive, Oily, Combination" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="p-allergy">Allergies / sensitivities</Label>
                <Input id="p-allergy" value={profileForm.allergies} onChange={(e) => setProfileForm((p) => ({ ...p, allergies: e.target.value }))} placeholder="e.g. Nut oil, fragrance-free only" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="p-medical">Medical notes</Label>
                <textarea id="p-medical" value={profileForm.medicalNotes} onChange={(e) => setProfileForm((p) => ({ ...p, medicalNotes: e.target.value }))} placeholder="Any conditions we should know about..." className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" rows={2} />
              </div>
              <div>
                <Label htmlFor="p-pref">General preferences</Label>
                <textarea id="p-pref" value={profileForm.preferencesNotes} onChange={(e) => setProfileForm((p) => ({ ...p, preferencesNotes: e.target.value }))} placeholder="Pressure preferences, music, lighting..." className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" rows={2} />
              </div>
            </div>

            {/* Referral */}
            <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-accent" />
                <h3 className="font-semibold text-foreground">Referral Program</h3>
              </div>
              <p className="text-xs text-muted-foreground">Share your code with friends. You earn 500 points when they sign up — they get 250 welcome points too.</p>
              {(profile as any)?.referral_code ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-secondary rounded-lg px-4 py-2.5 font-mono text-sm font-semibold tracking-widest text-foreground">
                    {(profile as any).referral_code}
                  </div>
                  <Button variant="outline" size="sm" onClick={copyReferralCode} className="shrink-0 gap-1.5">
                    {copiedCode ? <><CheckIcon className="w-3.5 h-3.5 text-green-600" />Copied!</> : <><Copy className="w-3.5 h-3.5" />Copy</>}
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">Referral code loading...</p>
              )}
              {referralCount > 0 && (
                <p className="text-xs text-accent font-medium flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {referralCount} successful referral{referralCount !== 1 ? 's' : ''} — {referralCount * 500} points earned
                </p>
              )}
            </div>

            <Button onClick={saveProfile} disabled={savingProfile} className="bg-accent text-accent-foreground hover:bg-accent/90 w-full">{savingProfile ? 'Saving...' : 'Save All Changes'}</Button>
          </div>
        )}
      </div>

      <Footer />

      {/* Cancel dialog */}
      <Dialog open={!!cancelTarget} onOpenChange={(o) => { if (!o) setCancelTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-2"><AlertTriangle className="w-6 h-6 text-red-500" /></div>
            <DialogTitle className="text-center">Cancel appointment?</DialogTitle>
            <DialogDescription className="text-center">
              {cancelTarget && <><span className="font-medium text-foreground">{cancelTarget.service?.name}</span>{' on '}<span className="font-medium text-foreground">{format(parseISO(cancelTarget.booking_date), 'MMMM d')} at {cancelTarget.time_slot}</span>{' will be cancelled.'}</>}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setCancelTarget(null)} className="flex-1" disabled={cancelling}>Keep Appointment</Button>
            <Button variant="destructive" onClick={confirmCancel} className="flex-1" disabled={cancelling}>{cancelling ? 'Cancelling...' : 'Yes, Cancel'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reschedule dialog */}
      <Dialog open={!!rescheduleTarget} onOpenChange={(o) => { if (!o) { setRescheduleTarget(null); setRescheduleDate(undefined); setRescheduleSlot(''); } }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="w-12 h-12 bg-accent/10 rounded-full flex items-center justify-center mx-auto mb-2"><RefreshCw className="w-5 h-5 text-accent" /></div>
            <DialogTitle className="text-center">Reschedule Appointment</DialogTitle>
            <DialogDescription className="text-center">
              {rescheduleTarget && <>Currently booked: <span className="font-medium text-foreground">{format(parseISO(rescheduleTarget.booking_date), 'MMMM d')} at {rescheduleTarget.time_slot}</span></>}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col sm:flex-row gap-6 py-2">
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5"><CalendarIcon className="w-3.5 h-3.5" /> New Date</p>
              <Calendar mode="single" selected={rescheduleDate} onSelect={(d) => { setRescheduleDate(d); setRescheduleSlot(''); }} disabled={(d) => isBefore(d, addDays(today, 1))} className="rounded-xl border border-border" />
            </div>
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Available Times
                {rescheduleDate && <span className="normal-case text-xs font-normal">— {format(rescheduleDate, 'EEE, MMM d')}</span>}
              </p>
              {!rescheduleDate ? (
                <div className="text-center py-10 text-sm text-muted-foreground">Select a date first</div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {TIME_SLOTS.map((slot) => {
                    const isBooked = bookedSlots.includes(slot);
                    return (
                      <button key={slot} disabled={isBooked} onClick={() => setRescheduleSlot(slot)}
                        className={`py-2.5 px-3 rounded-lg text-sm font-medium text-center transition-all ${isBooked ? 'bg-muted text-muted-foreground/40 cursor-not-allowed line-through' : rescheduleSlot === slot ? 'bg-accent text-accent-foreground ring-1 ring-accent' : 'bg-secondary text-foreground hover:bg-accent/10 hover:text-accent'}`}>
                        {slot}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setRescheduleTarget(null)} className="flex-1" disabled={rescheduling}>Cancel</Button>
            <Button onClick={confirmReschedule} disabled={!rescheduleDate || !rescheduleSlot || rescheduling} className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90">{rescheduling ? 'Rescheduling...' : 'Confirm New Time'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review dialog */}
      <Dialog open={!!reviewTarget} onOpenChange={(o) => { if (!o) setReviewTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Leave a Review</DialogTitle>
            <DialogDescription>{reviewTarget?.service?.name ?? 'Your recent treatment'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="mb-2 block">Rating</Label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => setReviewRating(n)} className="p-1 transition-transform hover:scale-110">
                    <Star className={`w-8 h-8 transition-colors ${n <= reviewRating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/30 hover:text-amber-300'}`} />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="review-comment">Comment (optional)</Label>
              <textarea
                id="review-comment"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share your experience..."
                className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                rows={3}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setReviewTarget(null)} className="flex-1">Cancel</Button>
            <Button onClick={submitReview} disabled={reviewRating === 0 || submittingReview} className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90">
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const statusConfig: Record<string, { label: string; color: string; icon: React.ComponentType<{ className?: string }> }> = {
  confirmed: { label: 'Confirmed', color: 'bg-green-100 text-green-800', icon: CheckCircle2 },
  cancelled: { label: 'Cancelled', color: 'bg-red-100 text-red-800', icon: XCircle },
  completed: { label: 'Completed', color: 'bg-blue-100 text-blue-800', icon: CheckCircle2 },
};

function BookingCard({ booking, onCancel, onReschedule, showActions, onLeaveReview }: {
  booking: Booking;
  onCancel?: () => void;
  onReschedule?: () => void;
  showActions?: boolean;
  onLeaveReview?: () => void;
}) {
  const cfg = statusConfig[booking.status] ?? statusConfig.confirmed;
  const StatusIcon = cfg.icon;
  return (
    <div className="bg-card border border-border rounded-2xl p-5 hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h4 className="font-semibold text-foreground text-sm">{booking.service?.name ?? 'Treatment'}</h4>
          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1"><Clock className="w-3 h-3" />{booking.service?.duration_minutes} min</p>
        </div>
        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${cfg.color}`}>
          <StatusIcon className="w-3 h-3" />{cfg.label}
        </span>
      </div>
      <div className="space-y-1.5 text-sm mb-4">
        <div className="flex items-center gap-2"><CalendarIcon className="w-3.5 h-3.5 text-muted-foreground" /><span>{format(parseISO(booking.booking_date), 'EEEE, MMMM d, yyyy')}</span></div>
        <div className="flex items-center gap-2"><Clock className="w-3.5 h-3.5 text-muted-foreground" /><span>{booking.time_slot}</span></div>
      </div>
      <Separator className="mb-3" />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground text-sm">${Number(booking.total_price).toFixed(2)}</span>
          {booking.points_earned > 0 && <span className="text-accent flex items-center gap-1"><Star className="w-3 h-3 fill-accent" />+{booking.points_earned} pts</span>}
        </div>
        <div className="flex items-center gap-2">
          {onLeaveReview && (
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onLeaveReview}>
              <Star className="w-3 h-3" /> Review
            </Button>
          )}
          {showActions && booking.status === 'confirmed' && (
            <>
              <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={onReschedule}><RefreshCw className="w-3 h-3" /> Reschedule</Button>
              <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 h-7 text-xs" onClick={onCancel}>Cancel</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, action }: { icon: React.ComponentType<{ className?: string }>; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="text-center py-20">
      <div className="w-14 h-14 bg-muted rounded-full flex items-center justify-center mx-auto mb-4"><Icon className="w-6 h-6 text-muted-foreground" /></div>
      <h3 className="font-semibold text-foreground mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground mb-6">{description}</p>
      {action}
    </div>
  );
}

function PackageCard({ entry }: { entry: CustomerPackageEntry }) {
  const pkg = entry.package;
  const pct = pkg ? (entry.sessions_remaining / pkg.session_count) * 100 : 0;
  return (
    <div className="bg-card border border-border rounded-2xl p-5 hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h4 className="font-semibold text-foreground text-sm">{pkg?.name ?? 'Package'}</h4>
          <p className="text-xs text-muted-foreground mt-0.5">{pkg?.service?.name ?? '—'}</p>
        </div>
        <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
          <Layers className="w-4 h-4 text-accent" />
        </div>
      </div>
      <div className="mb-3">
        <div className="flex items-center justify-between text-sm mb-1.5">
          <span className="text-muted-foreground">Sessions remaining</span>
          <span className="font-semibold text-foreground">{entry.sessions_remaining} / {pkg?.session_count ?? '—'}</span>
        </div>
        <div className="w-full bg-muted rounded-full h-2">
          <div className="bg-accent h-2 rounded-full transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <Separator className="mb-3" />
      <Button asChild variant="outline" size="sm" className="w-full h-7 text-xs gap-1">
        <Link href={`/booking${pkg?.service?.id ? `?service=${pkg.service.id}` : ''}`}>
          Book a Session <ArrowRight className="w-3 h-3" />
        </Link>
      </Button>
    </div>
  );
}

function BookingsSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {[1, 2, 3].map((i) => (
        <div key={i} className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-28" /><Separator /><Skeleton className="h-3 w-36" /><Skeleton className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    </div>
  );
}
