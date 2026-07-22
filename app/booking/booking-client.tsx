'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { format, addDays, isBefore, startOfToday, parseISO } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/lib/supabase';
import { computeAvailableSlots, placeBookingHold } from '@/lib/availability';
import { createCheckoutSession } from '@/lib/stripe';
import {
  Service,
  Staff,
  ServiceAddon,
  MembershipPlan,
  CustomerMembership,
  TIME_SLOTS,
  POINTS_PER_DOLLAR,
  POINTS_TO_DOLLAR_RATIO,
  MIN_REDEMPTION_POINTS,
} from '@/lib/types';
import {
  Check,
  ChevronRight,
  ChevronLeft,
  Clock,
  Calendar as CalendarIcon,
  Star,
  Tag,
  X,
  BellPlus,
  Layers,
  Percent,
  User,
  Zap,
} from 'lucide-react';
import AuthModal from '@/components/auth-modal';

const STEPS = ['Treatment', 'Date & Time', 'Review'];

interface BookingState {
  serviceId: string;
  date: Date | undefined;
  timeSlot: string;
  notes: string;
  redeemPoints: boolean;
  giftCardCode: string;
  giftCardDiscount: number;
  giftCardId: string | null;
  usePackageSession: boolean;
  customerPackageId: string | null;
  staffId: string | null;
  selectedAddons: string[];
  promoCode: string;
  promoDiscount: number;
  promoCodeId: string | null;
  assignedStaffId: string | null;
  assignedRoomId: string | null;
}

interface SlotCandidateLite {
  timeSlot: string;
  customerStartISO: string;
  customerEndISO: string;
  staffId: string | null;
  staffName: string | null;
  roomId: string | null;
  roomName: string | null;
  equipmentId: string | null;
  equipmentName: string | null;
}

interface AvailablePackage {
  id: string;
  sessions_remaining: number;
  packageName: string;
}

export default function BookingClient({ services }: { services: Service[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, profile, refreshProfile } = useAuth();
  const { toast } = useToast();

  const [step, setStep] = useState(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [fullSlots, setFullSlots] = useState<string[]>([]);
  const [slotMap, setSlotMap] = useState<Record<string, SlotCandidateLite>>({});
  const [blockedDates, setBlockedDates] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedBookingId, setConfirmedBookingId] = useState<string | null>(null);
  const [validatingGiftCard, setValidatingGiftCard] = useState(false);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [joinedWaitlist, setJoinedWaitlist] = useState<string | null>(null);
  const [availablePackage, setAvailablePackage] = useState<AvailablePackage | null>(null);
  const sessionTokenRef = useRef<string>(
    typeof window !== 'undefined' && window.crypto?.randomUUID ? window.crypto.randomUUID() : `sess-${Date.now()}-${Math.random()}`
  );

  // Step 0 extras
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [serviceAddons, setServiceAddons] = useState<ServiceAddon[]>([]);
  const [activeMembership, setActiveMembership] = useState<CustomerMembership | null>(null);

  const [state, setState] = useState<BookingState>({
    serviceId: searchParams.get('service') ?? '',
    date: undefined,
    timeSlot: '',
    notes: '',
    redeemPoints: false,
    giftCardCode: '',
    giftCardDiscount: 0,
    giftCardId: null,
    usePackageSession: false,
    customerPackageId: null,
    staffId: null,
    selectedAddons: [],
    promoCode: '',
    promoDiscount: 0,
    promoCodeId: null,
    assignedStaffId: null,
    assignedRoomId: null,
  });

  const selectedService = services.find((s) => s.id === state.serviceId);
  const loyaltyPoints = profile?.loyalty_points ?? 0;

  const addonsTotal = state.selectedAddons.reduce((sum, id) => {
    const addon = serviceAddons.find((a) => a.id === id);
    return sum + (addon ? Number(addon.price) : 0);
  }, 0);
  const basePrice = (selectedService?.price ?? 0) + addonsTotal;
  const activePlan = activeMembership?.plan as unknown as MembershipPlan | null;
  const membershipDiscountPct = activePlan?.discount_percent ?? 0;
  const membershipDiscount = state.usePackageSession ? 0 : Math.round(basePrice * membershipDiscountPct) / 100;
  const priceAfterMembership = Math.max(0, basePrice - membershipDiscount);
  const priceAfterPromo = Math.max(0, priceAfterMembership - state.promoDiscount);
  const pointsDiscount = state.redeemPoints && !state.usePackageSession
    ? Math.min(Math.floor(loyaltyPoints / POINTS_TO_DOLLAR_RATIO), Math.floor(priceAfterPromo * 0.5))
    : 0;
  const priceAfterPoints = Math.max(0, priceAfterPromo - pointsDiscount);
  const finalPrice = state.usePackageSession ? addonsTotal : Math.max(0, priceAfterPoints - state.giftCardDiscount);

  useEffect(() => {
    supabase.from('blocked_dates').select('blocked_date').then(({ data }) => {
      setBlockedDates((data ?? []).map((d) => d.blocked_date));
    });
    supabase.from('staff').select('*').eq('is_active', true).order('name').then(({ data }) => {
      setStaffList((data ?? []) as Staff[]);
    });
  }, []);

  // Load active membership when user is known
  useEffect(() => {
    if (!user) { setActiveMembership(null); return; }
    supabase
      .from('customer_memberships')
      .select('*, plan:membership_plans(*)')
      .eq('membership_status', 'active')
      .maybeSingle()
      .then(({ data }) => setActiveMembership(data as CustomerMembership | null));
  }, [user]);

  // Loyalty program config + active campaigns
  const [loyaltyConfig, setLoyaltyConfig] = useState<{ pointsPerCurrency: number; activeMultiplier: number; campaignName: string | null } | null>(null);

  useEffect(() => {
    async function loadLoyalty() {
      const { data: tenant } = await supabase
        .from('tenants')
        .select('id')
        .limit(1)
        .maybeSingle();
      if (!tenant) return;

      const { data: program } = await supabase
        .from('loyalty_programs')
        .select('id, points_per_currency, is_active')
        .eq('tenant_id', tenant.id)
        .eq('is_active', true)
        .maybeSingle();
      if (!program) return;

      const now = new Date().toISOString();
      const { data: campaigns } = await supabase
        .from('loyalty_campaigns')
        .select('id, name, multiplier, bonus_points')
        .eq('tenant_id', tenant.id)
        .eq('is_active', true)
        .lte('start_date', now)
        .gte('end_date', now);

      const activeCampaign = (campaigns ?? []).find((c: { multiplier?: number; bonus_points?: number }) => (c.multiplier ?? 1) > 1);
      const multiplier = activeCampaign?.multiplier ?? 1;
      const bonusPoints = activeCampaign?.bonus_points ?? 0;
      setLoyaltyConfig({
        pointsPerCurrency: program.points_per_currency ?? POINTS_PER_DOLLAR,
        activeMultiplier: multiplier,
        campaignName: activeCampaign?.name ?? null,
      });
      void bonusPoints;
    }
    loadLoyalty();
  }, []);

  const pointsToEarn = state.usePackageSession ? 0 : Math.floor(finalPrice * (loyaltyConfig?.pointsPerCurrency ?? POINTS_PER_DOLLAR) * (loyaltyConfig?.activeMultiplier ?? 1));

  // Load add-ons when service changes
  useEffect(() => {
    if (!state.serviceId) { setServiceAddons([]); return; }
    supabase
      .from('service_addons')
      .select('*')
      .eq('service_id', state.serviceId)
      .eq('is_active', true)
      .order('price')
      .then(({ data }) => setServiceAddons((data ?? []) as ServiceAddon[]));
  }, [state.serviceId]);

  const fetchBookedSlots = useCallback(async () => {
    if (!state.date || !state.serviceId) return;
    const service = services.find((s) => s.id === state.serviceId);
    if (!service) return;
    const candidates = await computeAvailableSlots({
      service,
      date: state.date,
      preferredStaffId: state.staffId,
      sessionToken: sessionTokenRef.current,
    });
    const availableMap: Record<string, SlotCandidateLite> = {};
    for (const c of candidates) {
      availableMap[c.timeSlot] = {
        timeSlot: c.timeSlot,
        customerStartISO: c.customerStart.toISOString(),
        customerEndISO: c.customerEnd.toISOString(),
        staffId: c.staffId,
        staffName: c.staffName,
        roomId: c.roomId,
        roomName: c.roomName,
        equipmentId: c.equipmentId ?? null,
        equipmentName: c.equipmentName ?? null,
      };
    }
    setSlotMap(availableMap);
    const full = TIME_SLOTS.filter((s) => !availableMap[s]);
    setFullSlots(full);
  }, [state.date, state.serviceId, state.staffId, services]);

  useEffect(() => { fetchBookedSlots(); }, [fetchBookedSlots]);

  // Load customer package when reaching review step
  useEffect(() => {
    if (step !== 2 || !user || !state.serviceId) { setAvailablePackage(null); return; }
    async function loadPackage() {
      const { data: pkgDefs } = await supabase
        .from('service_packages')
        .select('id, name')
        .eq('service_id', state.serviceId)
        .eq('is_active', true);
      if (!pkgDefs?.length) { setAvailablePackage(null); return; }
      const { data: custPkg } = await supabase
        .from('customer_packages')
        .select('id, sessions_remaining, package_id')
        .in('package_id', pkgDefs.map((p) => p.id))
        .gt('sessions_remaining', 0)
        .maybeSingle();
      if (!custPkg) { setAvailablePackage(null); return; }
      const pkgDef = pkgDefs.find((p) => p.id === custPkg.package_id);
      setAvailablePackage({ id: custPkg.id, sessions_remaining: custPkg.sessions_remaining, packageName: pkgDef?.name ?? 'Package' });
    }
    loadPackage();
  }, [step, user, state.serviceId]);

  async function applyGiftCard() {
    const code = state.giftCardCode.trim().toUpperCase();
    if (!code) return;
    setValidatingGiftCard(true);
    const { data } = await supabase.from('gift_cards').select('id, balance, is_active, expires_at').eq('code', code).maybeSingle();
    setValidatingGiftCard(false);
    if (!data) { toast({ title: 'Invalid gift card', variant: 'destructive' }); return; }
    if (!data.is_active) { toast({ title: 'Gift card voided', variant: 'destructive' }); return; }
    if (data.expires_at && isBefore(parseISO(data.expires_at), new Date())) { toast({ title: 'Gift card expired', variant: 'destructive' }); return; }
    if (Number(data.balance) <= 0) { toast({ title: 'No balance remaining', variant: 'destructive' }); return; }
    const discount = Math.min(Number(data.balance), priceAfterPoints);
    setState((p) => ({ ...p, giftCardDiscount: discount, giftCardId: data.id }));
    toast({ title: 'Gift card applied!', description: `$${discount.toFixed(2)} discount applied.` });
  }

  function removeGiftCard() { setState((p) => ({ ...p, giftCardCode: '', giftCardDiscount: 0, giftCardId: null })); }

  async function applyPromoCode() {
    const code = state.promoCode.trim().toUpperCase();
    if (!code) return;
    setValidatingPromo(true);
    const { data } = await supabase
      .from('promo_codes')
      .select('id, code, type, value, min_purchase, max_uses, used_count, expires_at, is_active')
      .eq('code', code)
      .maybeSingle();
    setValidatingPromo(false);
    if (!data) { toast({ title: 'Invalid promo code', variant: 'destructive' }); return; }
    if (!data.is_active) { toast({ title: 'Promo code inactive', variant: 'destructive' }); return; }
    if (data.expires_at && isBefore(parseISO(data.expires_at), new Date())) { toast({ title: 'Promo code expired', variant: 'destructive' }); return; }
    if (data.max_uses !== null && data.used_count >= data.max_uses) { toast({ title: 'Promo code used up', variant: 'destructive' }); return; }
    if (basePrice < Number(data.min_purchase)) {
      toast({ title: `Minimum purchase $${data.min_purchase} required`, variant: 'destructive' });
      return;
    }
    const discount = data.type === 'percent'
      ? Math.min(priceAfterMembership, priceAfterMembership * (Number(data.value) / 100))
      : Math.min(priceAfterMembership, Number(data.value));
    setState((p) => ({ ...p, promoDiscount: discount, promoCodeId: data.id }));
    toast({ title: 'Promo code applied!', description: `$${discount.toFixed(2)} discount applied.` });
  }

  function removePromoCode() { setState((p) => ({ ...p, promoCode: '', promoDiscount: 0, promoCodeId: null })); }

  async function joinWaitlist(slot: string) {
    if (!user) { setAuthModalOpen(true); return; }
    if (!state.date || !state.serviceId) return;
    const dateStr = format(state.date, 'yyyy-MM-dd');
    const { error } = await supabase.from('waitlist').insert({ service_id: state.serviceId, booking_date: dateStr, time_slot: slot });
    if (error) { toast({ title: 'Could not join waitlist', description: error.message, variant: 'destructive' }); }
    else { setJoinedWaitlist(slot); toast({ title: "You're on the waitlist!", description: `We'll notify you if a spot opens for ${slot}.` }); }
  }

  function canProceed(): boolean {
    if (step === 0) return !!state.serviceId;
    if (step === 1) return !!state.date && !!state.timeSlot;
    if (step === 2) return true;
    return false;
  }

  function handleNext() {
    if (step === 2 && !user) { setAuthModalOpen(true); return; }
    if (step < STEPS.length - 1) setStep(step + 1);
  }

  async function handleConfirm() {
    if (!user || !selectedService || !state.date || !state.timeSlot) return;
    setSubmitting(true);

    const candidate = slotMap[state.timeSlot];
    if (!candidate) {
      toast({ title: 'Please pick a time slot', variant: 'destructive' });
      setSubmitting(false);
      return;
    }
    const customerStart = new Date(candidate.customerStartISO);
    const chosenStaffId = candidate.staffId ?? state.assignedStaffId ?? state.staffId ?? null;
    const chosenRoomId = candidate.roomId ?? state.assignedRoomId ?? null;
    const chosenEquipmentId = candidate.equipmentId ?? null;

    // Step 1: Atomically place a hold on the chosen combination via RPC.
    const hold = await placeBookingHold({
      service: selectedService,
      sessionToken: sessionTokenRef.current,
      customerStart,
      staffId: chosenStaffId,
      roomId: chosenRoomId,
      equipmentId: chosenEquipmentId,
    });
    if ('error' in hold) {
      const msg = hold.error.includes('conflict') || hold.error.includes('hold_conflict')
        ? 'That therapist and room combination was just booked. Please pick a new time.'
        : hold.error;
      toast({ title: 'Slot just filled up', description: msg, variant: 'destructive' });
      setSubmitting(false);
      setStep(1);
      await fetchBookedSlots();
      return;
    }

    const pointsRedeemed = state.redeemPoints && !state.usePackageSession
      ? Math.min(loyaltyPoints, pointsDiscount * POINTS_TO_DOLLAR_RATIO)
      : 0;

    // Step 2: Convert hold to real booking via the confirm-booking edge function.
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      toast({ title: 'Please sign in again', variant: 'destructive' });
      setSubmitting(false);
      return;
    }

    const fnUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/confirm-booking`;
    const response = await fetch(fnUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        hold_id: hold.id,
        time_slot: state.timeSlot,
        total_price: finalPrice,
        notes: state.notes || null,
        points_earned: pointsToEarn,
        points_redeemed: pointsRedeemed,
        promo_code_id: state.promoCodeId || null,
      }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const errMsg = (body?.error as string) || 'Please try again.';
      const raced = errMsg.includes('conflict') || errMsg.includes('expired');
      toast({
        title: raced ? 'Slot just filled up' : 'Booking failed',
        description: raced ? 'Please pick a new time.' : errMsg,
        variant: 'destructive',
      });
      setSubmitting(false);
      if (raced) {
        setStep(1);
        await fetchBookedSlots();
      }
      return;
    }

    const { booking } = (await response.json()) as { booking: { id: string } };
    if (!booking?.id) {
      toast({ title: 'Booking failed', description: 'Please try again.', variant: 'destructive' });
      setSubmitting(false);
      return;
    }

    // Save booking add-ons
    if (state.selectedAddons.length > 0) {
      const addonRows = state.selectedAddons.map((addonId) => {
        const addon = serviceAddons.find((a) => a.id === addonId);
        return { booking_id: booking.id, addon_id: addonId, price_at_booking: addon ? Number(addon.price) : 0 };
      });
      await supabase.from('booking_addons').insert(addonRows);
    }

    // Deduct package session
    if (state.usePackageSession && state.customerPackageId) {
      const { data: cp } = await supabase.from('customer_packages').select('sessions_remaining').eq('id', state.customerPackageId).maybeSingle();
      if (cp && cp.sessions_remaining > 0) {
        await supabase.from('customer_packages').update({ sessions_remaining: cp.sessions_remaining - 1 }).eq('id', state.customerPackageId);
      }
    }

    // Deduct gift card balance
    if (state.giftCardId && state.giftCardDiscount > 0) {
      const { data: gc } = await supabase.from('gift_cards').select('balance').eq('id', state.giftCardId).maybeSingle();
      if (gc) {
        const newBalance = Math.max(0, Number(gc.balance) - state.giftCardDiscount);
        await supabase.from('gift_cards').update({ balance: newBalance, is_active: newBalance > 0 }).eq('id', state.giftCardId);
      }
    }

    // Increment promo code usage
    if (state.promoCodeId) {
      const { data: pc } = await supabase.from('promo_codes').select('used_count').eq('id', state.promoCodeId).maybeSingle();
      if (pc) await supabase.from('promo_codes').update({ used_count: pc.used_count + 1 }).eq('id', state.promoCodeId);
    }

    if (pointsToEarn > 0) {
      await supabase.from('loyalty_transactions').insert({ booking_id: booking.id, points: pointsToEarn, transaction_type: 'earned', description: `Earned for ${selectedService.name}` });
      const netPoints = pointsToEarn - pointsRedeemed;
      await supabase.from('profiles').update({ loyalty_points: Math.max(0, loyaltyPoints + netPoints) }).eq('id', user.id);
    }

    if (state.redeemPoints && pointsRedeemed > 0) {
      await supabase.from('loyalty_transactions').insert({ booking_id: booking.id, points: -pointsRedeemed, transaction_type: 'redeemed', description: `Redeemed for ${selectedService.name}` });
    }

    if (finalPrice > 0 && !state.usePackageSession) {
      const { url, error: checkoutError } = await createCheckoutSession({
        item_type: 'booking',
        item_id: booking.id,
        success_url: `${window.location.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${window.location.origin}/checkout/cancel`,
      });
      if (checkoutError) {
        toast({ title: 'Payment setup failed', description: checkoutError, variant: 'destructive' });
      } else if (url) {
        window.location.href = url;
        return;
      }
    }

    await refreshProfile();
    setConfirmedBookingId(booking.id);
    setSubmitting(false);
  }

  if (confirmedBookingId) {
    const selectedStaff = staffList.find((s) => s.id === state.staffId);
    return <ConfirmationScreen service={selectedService!} state={state} finalPrice={finalPrice} pointsEarned={pointsToEarn} staffName={selectedStaff?.name} onDashboard={() => router.push('/dashboard')} />;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-10">
        {STEPS.map((label, idx) => (
          <div key={label} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold transition-colors ${idx < step ? 'bg-accent text-accent-foreground' : idx === step ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                {idx < step ? <Check className="w-4 h-4" /> : idx + 1}
              </div>
              <span className={`text-xs hidden sm:block ${idx === step ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>{label}</span>
            </div>
            {idx < STEPS.length - 1 && <div className={`flex-1 h-px mx-2 ${idx < step ? 'bg-accent' : 'bg-border'}`} />}
          </div>
        ))}
      </div>

      <div className="bg-card border border-border rounded-2xl p-6 sm:p-8">
        {step === 0 && (
          <StepService
            services={services}
            selected={state.serviceId}
            staffList={staffList}
            staffId={state.staffId}
            serviceAddons={serviceAddons}
            selectedAddons={state.selectedAddons}
            onSelect={(id) => setState((p) => ({ ...p, serviceId: id, timeSlot: '', usePackageSession: false, customerPackageId: null, selectedAddons: [], promoDiscount: 0, promoCodeId: null, promoCode: '', giftCardDiscount: 0, giftCardId: null, giftCardCode: '' }))}
            onStaffChange={(id) => setState((p) => ({ ...p, staffId: id }))}
            onAddonToggle={(id) => setState((p) => ({
              ...p,
              selectedAddons: p.selectedAddons.includes(id)
                ? p.selectedAddons.filter((a) => a !== id)
                : [...p.selectedAddons, id],
            }))}
          />
        )}
        {step === 1 && (
          <StepDateTime
            date={state.date} timeSlot={state.timeSlot} fullSlots={fullSlots} blockedDates={blockedDates} joinedWaitlist={joinedWaitlist}
            onDateChange={(d) => setState((p) => ({ ...p, date: d, timeSlot: '' }))}
            onSlotChange={(s) => setState((p) => {
              const candidate = slotMap[s];
              return {
                ...p,
                timeSlot: s,
                assignedStaffId: candidate?.staffId ?? p.staffId ?? null,
                assignedRoomId: candidate?.roomId ?? null,
              };
            })}
            onJoinWaitlist={joinWaitlist}
          />
        )}
        {step === 2 && (
          <StepReview
            service={selectedService!} state={state} finalPrice={finalPrice} basePrice={basePrice}
            pointsDiscount={pointsDiscount} pointsToEarn={pointsToEarn} loyaltyPoints={loyaltyPoints} loyaltyConfig={loyaltyConfig}
            user={user} validatingGiftCard={validatingGiftCard} validatingPromo={validatingPromo}
            availablePackage={availablePackage} serviceAddons={serviceAddons} priceAfterPromo={priceAfterPromo}
            membershipDiscount={membershipDiscount} membershipPlanName={activePlan?.name ?? null}
            onNotesChange={(n) => setState((p) => ({ ...p, notes: n }))}
            onRedeemToggle={() => setState((p) => ({ ...p, redeemPoints: !p.redeemPoints }))}
            onGiftCardCodeChange={(c) => setState((p) => ({ ...p, giftCardCode: c }))}
            onApplyGiftCard={applyGiftCard}
            onRemoveGiftCard={removeGiftCard}
            onPromoCodeChange={(c) => setState((p) => ({ ...p, promoCode: c }))}
            onApplyPromo={applyPromoCode}
            onRemovePromo={removePromoCode}
            onUsePackageToggle={() => setState((p) => ({
              ...p,
              usePackageSession: !p.usePackageSession,
              customerPackageId: !p.usePackageSession ? (availablePackage?.id ?? null) : null,
              giftCardDiscount: 0,
              giftCardId: null,
              giftCardCode: '',
              redeemPoints: false,
              promoDiscount: 0,
              promoCodeId: null,
              promoCode: '',
            }))}
          />
        )}

        <div className="flex items-center justify-between mt-8 pt-6 border-t border-border">
          <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={step === 0}>
            <ChevronLeft className="w-4 h-4 mr-1" /> Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={handleNext} disabled={!canProceed()} className="bg-accent text-accent-foreground hover:bg-accent/90">
              Continue <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={handleConfirm} disabled={!canProceed() || submitting} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {submitting ? 'Confirming...' : 'Confirm Booking'}
            </Button>
          )}
        </div>
      </div>

      <AuthModal open={authModalOpen} onOpenChange={setAuthModalOpen} defaultTab="login" />
    </div>
  );
}

function StepService({ services, selected, staffList, staffId, serviceAddons, selectedAddons, onSelect, onStaffChange, onAddonToggle }: {
  services: Service[];
  selected: string;
  staffList: Staff[];
  staffId: string | null;
  serviceAddons: ServiceAddon[];
  selectedAddons: string[];
  onSelect: (id: string) => void;
  onStaffChange: (id: string | null) => void;
  onAddonToggle: (id: string) => void;
}) {
  const categories = ['Body', 'Face', 'Wellness'] as const;
  return (
    <div>
      <h2 className="text-xl font-semibold text-foreground mb-1">Choose Your Treatment</h2>
      <p className="text-sm text-muted-foreground mb-6">Select the service you would like to book.</p>
      {categories.map((cat) => {
        const catServices = services.filter((s) => s.category === cat);
        return (
          <div key={cat} className="mb-6">
            <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">{cat}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catServices.map((s) => (
                <button key={s.id} onClick={() => onSelect(s.id)} className={`text-left p-4 rounded-xl border transition-all ${selected === s.id ? 'border-accent bg-accent/5 ring-1 ring-accent' : 'border-border hover:border-accent/30 hover:bg-secondary/50'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm text-foreground truncate">{s.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1"><Clock className="w-3 h-3" />{s.duration_minutes} min</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold text-accent">${s.price}</span>
                      {selected === s.id && <div className="w-5 h-5 rounded-full bg-accent flex items-center justify-center"><Check className="w-3 h-3 text-accent-foreground" /></div>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {/* Extras section — shown only when a service is selected */}
      {selected && (
        <div className="mt-2 space-y-5">
          <Separator />

          {/* Therapist preference */}
          {staffList.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> Therapist Preference
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => onStaffChange(null)}
                  className={`px-4 py-2 rounded-xl border text-sm font-medium transition-all ${staffId === null ? 'border-accent bg-accent/5 ring-1 ring-accent text-accent' : 'border-border text-muted-foreground hover:border-accent/30 hover:text-foreground'}`}
                >
                  Any Available
                </button>
                {staffList.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onStaffChange(s.id)}
                    className={`px-4 py-2 rounded-xl border text-sm font-medium transition-all ${staffId === s.id ? 'border-accent bg-accent/5 ring-1 ring-accent text-accent' : 'border-border text-muted-foreground hover:border-accent/30 hover:text-foreground'}`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Add-ons */}
          {serviceAddons.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" /> Optional Add-ons
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {serviceAddons.map((a) => {
                  const isSelected = selectedAddons.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      onClick={() => onAddonToggle(a.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all ${isSelected ? 'border-accent bg-accent/5 ring-1 ring-accent' : 'border-border hover:border-accent/30 hover:bg-secondary/50'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm text-foreground truncate">{a.name}</p>
                          {a.duration_minutes > 0 && (
                            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                              <Clock className="w-3 h-3" />+{a.duration_minutes} min
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-semibold text-accent">+${Number(a.price).toFixed(0)}</span>
                          {isSelected && <div className="w-5 h-5 rounded-full bg-accent flex items-center justify-center"><Check className="w-3 h-3 text-accent-foreground" /></div>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StepDateTime({ date, timeSlot, fullSlots, blockedDates, joinedWaitlist, onDateChange, onSlotChange, onJoinWaitlist }: {
  date: Date | undefined; timeSlot: string; fullSlots: string[]; blockedDates: string[]; joinedWaitlist: string | null;
  onDateChange: (d: Date | undefined) => void; onSlotChange: (s: string) => void; onJoinWaitlist: (s: string) => void;
}) {
  const today = startOfToday();
  const blockedDateObjects = blockedDates.map((d) => parseISO(d));
  return (
    <div>
      <h2 className="text-xl font-semibold text-foreground mb-1">Select Date &amp; Time</h2>
      <p className="text-sm text-muted-foreground mb-6">Choose when you would like your appointment.</p>
      <div className="flex flex-col lg:flex-row gap-8">
        <div className="flex-1">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5"><CalendarIcon className="w-3.5 h-3.5" /> Date</h3>
          <Calendar mode="single" selected={date} onSelect={onDateChange} disabled={(d) => isBefore(d, addDays(today, 1)) || blockedDates.includes(format(d, 'yyyy-MM-dd'))} modifiers={{ blocked: blockedDateObjects }} modifiersClassNames={{ blocked: 'line-through opacity-40' }} className="rounded-xl border border-border" />
        </div>
        <div className="flex-1">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" /> Available Times
            {date && <span className="normal-case text-xs font-normal">— {format(date, 'EEE, MMM d')}</span>}
          </h3>
          {!date ? (
            <div className="text-center py-10 text-sm text-muted-foreground">Please select a date first</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
              {TIME_SLOTS.map((slot) => {
                const isFull = fullSlots.includes(slot);
                const isSelected = timeSlot === slot;
                const hasJoined = joinedWaitlist === slot;
                return (
                  <div key={slot} className="relative">
                    <button disabled={isFull} onClick={() => !isFull && onSlotChange(slot)} className={`w-full py-2.5 px-3 rounded-lg text-sm font-medium text-center transition-all ${isFull ? 'bg-muted text-muted-foreground/40 cursor-not-allowed' : isSelected ? 'bg-accent text-accent-foreground ring-1 ring-accent' : 'bg-secondary text-foreground hover:bg-accent/10 hover:text-accent'}`}>
                      {slot}
                      {isFull && <span className="block text-[10px] leading-none mt-0.5">Full</span>}
                    </button>
                    {isFull && !hasJoined && <button onClick={() => onJoinWaitlist(slot)} className="absolute -top-1 -right-1 w-5 h-5 bg-accent rounded-full flex items-center justify-center" title="Join waitlist"><BellPlus className="w-2.5 h-2.5 text-accent-foreground" /></button>}
                    {hasJoined && <div className="absolute -top-1 -right-1 w-5 h-5 bg-green-500 rounded-full flex items-center justify-center"><Check className="w-2.5 h-2.5 text-white" /></div>}
                  </div>
                );
              })}
            </div>
          )}
          {date && fullSlots.length > 0 && <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1"><BellPlus className="w-3 h-3 text-accent" /> Tap the bell on a full slot to join its waitlist.</p>}
        </div>
      </div>
    </div>
  );
}

function StepReview({ service, state, finalPrice, basePrice, pointsDiscount, pointsToEarn, loyaltyPoints, loyaltyConfig, user, validatingGiftCard, validatingPromo, availablePackage, serviceAddons, priceAfterPromo, membershipDiscount, membershipPlanName, onNotesChange, onRedeemToggle, onGiftCardCodeChange, onApplyGiftCard, onRemoveGiftCard, onPromoCodeChange, onApplyPromo, onRemovePromo, onUsePackageToggle }: {
  service: Service; state: BookingState; finalPrice: number; basePrice: number; pointsDiscount: number; pointsToEarn: number;
  loyaltyPoints: number; loyaltyConfig: { pointsPerCurrency: number; activeMultiplier: number; campaignName: string | null } | null; user: { id: string } | null; validatingGiftCard: boolean; validatingPromo: boolean;
  availablePackage: AvailablePackage | null; serviceAddons: ServiceAddon[]; priceAfterPromo: number;
  membershipDiscount: number; membershipPlanName: string | null;
  onNotesChange: (n: string) => void; onRedeemToggle: () => void;
  onGiftCardCodeChange: (c: string) => void; onApplyGiftCard: () => void; onRemoveGiftCard: () => void;
  onPromoCodeChange: (c: string) => void; onApplyPromo: () => void; onRemovePromo: () => void;
  onUsePackageToggle: () => void;
}) {
  const canRedeem = !!user && loyaltyPoints >= MIN_REDEMPTION_POINTS && !state.usePackageSession;
  const selectedAddonItems = serviceAddons.filter((a) => state.selectedAddons.includes(a.id));

  return (
    <div>
      <h2 className="text-xl font-semibold text-foreground mb-1">Review Your Booking</h2>
      <p className="text-sm text-muted-foreground mb-6">Confirm the details below before booking your appointment.</p>
      <div className="bg-secondary/50 rounded-xl p-5 mb-6 space-y-3">
        <Row label="Treatment" value={service.name} />
        <Row label="Duration" value={`${service.duration_minutes} minutes`} />
        <Row label="Date" value={state.date ? format(state.date, 'EEEE, MMMM d, yyyy') : ''} />
        <Row label="Time" value={state.timeSlot} />
        <Separator className="my-1" />
        <Row label="Service price" value={`$${service.price.toFixed(2)}`} />
        {selectedAddonItems.map((a) => (
          <Row key={a.id} label={a.name} value={`+$${Number(a.price).toFixed(2)}`} className="text-muted-foreground" />
        ))}
        {selectedAddonItems.length > 0 && <Row label="Subtotal" value={`$${basePrice.toFixed(2)}`} />}
        {state.usePackageSession && <Row label="Package Session" value="FREE" className="text-green-600 font-semibold" />}
        {!state.usePackageSession && membershipDiscount > 0 && <Row label={`${membershipPlanName} Member Discount`} value={`-$${membershipDiscount.toFixed(2)}`} className="text-green-600" />}
        {!state.usePackageSession && state.promoDiscount > 0 && <Row label="Promo Code" value={`-$${state.promoDiscount.toFixed(2)}`} className="text-green-600" />}
        {!state.usePackageSession && state.redeemPoints && pointsDiscount > 0 && <Row label="Points Discount" value={`-$${pointsDiscount.toFixed(2)}`} className="text-green-600" />}
        {!state.usePackageSession && state.giftCardDiscount > 0 && <Row label="Gift Card" value={`-$${state.giftCardDiscount.toFixed(2)}`} className="text-green-600" />}
        <Row label="Total" value={`$${finalPrice.toFixed(2)}`} className="font-semibold text-base" />
      </div>

      {/* Package Session */}
      {availablePackage && (
        <div className={`rounded-xl border p-4 mb-5 transition-colors ${state.usePackageSession ? 'border-green-300 bg-green-50' : 'border-accent/30 bg-accent/5'}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent" />
              <div>
                <p className="text-sm font-medium text-foreground">{availablePackage.packageName}</p>
                <p className="text-xs text-muted-foreground">{availablePackage.sessions_remaining} session{availablePackage.sessions_remaining !== 1 ? 's' : ''} remaining — use one to pay nothing</p>
              </div>
            </div>
            <button onClick={onUsePackageToggle} className={`w-11 h-6 rounded-full transition-colors relative ${state.usePackageSession ? 'bg-green-500' : 'bg-muted'}`}>
              <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${state.usePackageSession ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>
        </div>
      )}

      {/* Promo code — disabled when using package */}
      {!state.usePackageSession && (
        <div className="rounded-xl border border-border bg-card p-4 mb-5">
          <p className="text-sm font-medium text-foreground flex items-center gap-2 mb-3"><Percent className="w-4 h-4 text-accent" /> Promo Code</p>
          {state.promoCodeId ? (
            <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-green-600" /><span className="text-sm text-green-700 font-medium font-mono">{state.promoCode} — ${state.promoDiscount.toFixed(2)} off</span></div>
              <button onClick={onRemovePromo} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input value={state.promoCode} onChange={(e) => onPromoCodeChange(e.target.value.toUpperCase())} placeholder="Enter promo code" className="font-mono text-sm" onKeyDown={(e) => e.key === 'Enter' && onApplyPromo()} />
              <Button variant="outline" onClick={onApplyPromo} disabled={!state.promoCode || validatingPromo} className="shrink-0">{validatingPromo ? '...' : 'Apply'}</Button>
            </div>
          )}
        </div>
      )}

      {/* Gift Card — disabled when using package */}
      {!state.usePackageSession && (
        <div className="rounded-xl border border-border bg-card p-4 mb-5">
          <p className="text-sm font-medium text-foreground flex items-center gap-2 mb-3"><Tag className="w-4 h-4 text-accent" /> Gift Card</p>
          {state.giftCardId ? (
            <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <div className="flex items-center gap-2"><Check className="w-4 h-4 text-green-600" /><span className="text-sm text-green-700 font-medium">{state.giftCardCode} — ${state.giftCardDiscount.toFixed(2)} off</span></div>
              <button onClick={onRemoveGiftCard} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input value={state.giftCardCode} onChange={(e) => onGiftCardCodeChange(e.target.value.toUpperCase())} placeholder="Enter code (e.g. ABCD-EFGH-1234)" className="font-mono text-sm" onKeyDown={(e) => e.key === 'Enter' && onApplyGiftCard()} />
              <Button variant="outline" onClick={onApplyGiftCard} disabled={!state.giftCardCode || validatingGiftCard} className="shrink-0">{validatingGiftCard ? '...' : 'Apply'}</Button>
            </div>
          )}
        </div>
      )}

      {/* Loyalty Points — disabled when using package */}
      {!state.usePackageSession && (
        <div className={`rounded-xl border p-4 mb-5 ${canRedeem ? 'border-accent/30 bg-accent/5' : 'border-border bg-muted/50'}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-accent" />
              <div>
                <p className="text-sm font-medium text-foreground">{canRedeem ? 'Redeem Loyalty Points' : 'Loyalty Points'}</p>
                <p className="text-xs text-muted-foreground">{user ? `You have ${loyaltyPoints.toLocaleString()} points${canRedeem ? ` — worth up to $${Math.floor(loyaltyPoints / POINTS_TO_DOLLAR_RATIO)} off` : ''}` : 'Sign in to use loyalty points'}</p>
              </div>
            </div>
            {canRedeem && (
              <button onClick={onRedeemToggle} className={`w-11 h-6 rounded-full transition-colors relative ${state.redeemPoints ? 'bg-accent' : 'bg-muted'}`}>
                <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${state.redeemPoints ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </button>
            )}
          </div>
          {user && !state.usePackageSession && <p className="text-xs text-muted-foreground mt-2">You will earn <span className="font-semibold text-accent">{pointsToEarn.toLocaleString()} points</span> with this booking.{loyaltyConfig?.activeMultiplier && loyaltyConfig.activeMultiplier > 1 && <span className="text-accent font-medium"> ({loyaltyConfig.activeMultiplier}× bonus from {loyaltyConfig.campaignName}!)</span>}</p>}
        </div>
      )}

      <div>
        <Label htmlFor="notes" className="text-xs font-medium text-muted-foreground mb-1.5 block">Special requests or notes (optional)</Label>
        <textarea id="notes" value={state.notes} onChange={(e) => onNotesChange(e.target.value)} placeholder="Any allergies, preferences, or special requests..." className="w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" rows={3} />
      </div>
    </div>
  );
}

function ConfirmationScreen({ service, state, finalPrice, pointsEarned, staffName, onDashboard }: {
  service: Service; state: BookingState; finalPrice: number; pointsEarned: number; staffName?: string; onDashboard: () => void;
}) {
  return (
    <div className="bg-card border border-border rounded-2xl p-8 sm:p-12 text-center">
      <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5"><Check className="w-8 h-8 text-green-600" /></div>
      <h2 className="text-2xl font-semibold text-foreground mb-2">Booking Confirmed!</h2>
      <p className="text-muted-foreground text-sm mb-8 max-w-md mx-auto">Your appointment has been reserved. A confirmation has been sent to your email.</p>
      <div className="bg-secondary/50 rounded-xl p-5 text-left max-w-sm mx-auto space-y-3 mb-8">
        <Row label="Treatment" value={service.name} />
        <Row label="Date" value={state.date ? format(state.date, 'EEEE, MMMM d, yyyy') : ''} />
        <Row label="Time" value={state.timeSlot} />
        {staffName && <Row label="Therapist" value={staffName} />}
        <Separator />
        <Row label="Total" value={state.usePackageSession && finalPrice === 0 ? 'Package Session' : `$${finalPrice.toFixed(2)}`} className="font-semibold" />
        {pointsEarned > 0 && <Row label="Points Earned" value={`+${pointsEarned.toLocaleString()} pts`} className="text-accent" />}
      </div>
      <Button onClick={onDashboard} className="bg-accent text-accent-foreground hover:bg-accent/90">View My Bookings <ChevronRight className="ml-1 w-4 h-4" /></Button>
    </div>
  );
}

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={`text-foreground font-medium ${className ?? ''}`}>{value}</span>
    </div>
  );
}
