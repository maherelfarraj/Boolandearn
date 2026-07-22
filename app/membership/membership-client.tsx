'use client';

import { useEffect, useState } from 'react';
import { format, parseISO, isValid } from 'date-fns';

function safeFormatDate(value: string | null | undefined, fmt: string): string {
  if (!value) return '—';
  try {
    const d = parseISO(value);
    return isValid(d) ? format(d, fmt) : '—';
  } catch {
    return '—';
  }
}
import { supabase } from '@/lib/supabase';
import { MembershipPlan, CustomerMembership } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { Check, Crown, Star, Zap, ArrowRight, CheckCircle2 } from 'lucide-react';
import AuthModal from '@/components/auth-modal';
import { createCheckoutSession } from '@/lib/stripe';

export default function MembershipClient() {
  const { user, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [activeMembership, setActiveMembership] = useState<CustomerMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  async function load() {
    const { data: planData } = await supabase.from('membership_plans').select('*').eq('is_active', true).order('price_monthly');
    setPlans((planData ?? []) as MembershipPlan[]);

    if (user) {
      const { data: memData } = await supabase
        .from('customer_memberships')
        .select('*, plan:membership_plans(*)')
        .eq('user_id', user.id)
        .eq('membership_status', 'active')
        .maybeSingle();
      setActiveMembership(memData as CustomerMembership | null);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [user]);

  async function joinPlan(planId: string) {
    if (!user) { setAuthOpen(true); return; }
    setJoining(planId);
    const { url, error } = await createCheckoutSession({
      item_type: 'membership',
      item_id: planId,
      success_url: `${window.location.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${window.location.origin}/checkout/cancel`,
    });
    setJoining(null);
    if (error) {
      toast({ title: 'Checkout failed', description: error, variant: 'destructive' });
    } else if (url) {
      window.location.href = url;
    }
  }

  async function cancelMembership() {
    if (!activeMembership) return;
    setCancelling(true);
    const { error } = await supabase.from('customer_memberships').update({ membership_status: 'cancelled', cancelled_at: new Date().toISOString() }).eq('id', activeMembership.id);
    setCancelling(false);
    setConfirmCancel(false);
    if (error) {
      toast({ title: 'Cancellation failed', description: error.message, variant: 'destructive' });
      return;
    }
    setActiveMembership(null);
    toast({ title: 'Membership cancelled', description: 'Your subscription will not renew.' });
  }

  const currentPlanId = (activeMembership?.plan as unknown as MembershipPlan | null)?.id;

  return (
    <div>
      {/* Current membership banner */}
      {activeMembership && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
          <div className="bg-accent/5 border border-accent/20 rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center">
                <Crown className="w-5 h-5 text-accent" />
              </div>
              <div>
                <p className="font-semibold text-foreground">
                  You have an active <span className="text-accent">{(activeMembership.plan as unknown as MembershipPlan)?.name}</span> membership
                </p>
                <p className="text-xs text-muted-foreground">
                  Member since {safeFormatDate(activeMembership.started_at, 'MMMM d, yyyy')} ·{' '}
                  {(activeMembership.plan as unknown as MembershipPlan)?.discount_percent}% off all bookings
                </p>
              </div>
            </div>
            <button
              onClick={() => confirmCancel ? cancelMembership() : setConfirmCancel(true)}
              disabled={cancelling}
              className="text-xs text-muted-foreground hover:text-destructive transition-colors"
            >
              {cancelling ? 'Cancelling...' : confirmCancel ? 'Click again to confirm' : 'Cancel membership'}
            </button>
          </div>
        </div>
      )}

      {/* Plan grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => <div key={i} className="bg-card border border-border rounded-2xl h-80 animate-pulse" />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan, idx) => {
              const isActive = currentPlanId === plan.id;
              const isMid = idx === 1;
              return (
                <div key={plan.id} className={`relative bg-card border rounded-2xl p-6 flex flex-col transition-all ${isMid ? 'border-accent shadow-xl scale-105' : 'border-border hover:shadow-lg'}`}>
                  {isMid && <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-accent text-accent-foreground text-xs font-semibold px-3 py-1 rounded-full">Most Popular</div>}
                  {isActive && <div className="absolute -top-3 right-4 bg-green-500 text-white text-xs font-semibold px-3 py-1 rounded-full flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Active</div>}

                  <div className="mb-4">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-3 h-3 rounded-full" style={{ background: plan.color }} />
                      <h3 className="text-lg font-semibold text-foreground">{plan.name}</h3>
                    </div>
                    {plan.tagline && <p className="text-sm text-muted-foreground">{plan.tagline}</p>}
                  </div>

                  <div className="mb-6">
                    <span className="text-4xl font-bold text-foreground">${plan.price_monthly}</span>
                    <span className="text-muted-foreground text-sm">/month</span>
                  </div>

                  <ul className="space-y-2.5 mb-6 flex-1">
                    {plan.discount_percent > 0 && (
                      <li className="flex items-center gap-2 text-sm">
                        <Check className="w-4 h-4 text-green-500 shrink-0" />
                        <span><span className="font-semibold">{plan.discount_percent}% off</span> all services</span>
                      </li>
                    )}
                    {plan.priority_booking && (
                      <li className="flex items-center gap-2 text-sm">
                        <Check className="w-4 h-4 text-green-500 shrink-0" />Priority booking access
                      </li>
                    )}
                    {plan.free_sessions_monthly > 0 && (
                      <li className="flex items-center gap-2 text-sm">
                        <Star className="w-4 h-4 text-accent shrink-0 fill-accent" />
                        <span><span className="font-semibold">{plan.free_sessions_monthly} free session{plan.free_sessions_monthly > 1 ? 's' : ''}</span> every month</span>
                      </li>
                    )}
                    <li className="flex items-center gap-2 text-sm">
                      <Zap className="w-4 h-4 text-accent shrink-0" />Loyalty points on every visit
                    </li>
                    <li className="flex items-center gap-2 text-sm">
                      <Check className="w-4 h-4 text-green-500 shrink-0" />Cancel anytime, no commitment
                    </li>
                  </ul>

                  <Button
                    onClick={() => joinPlan(plan.id)}
                    disabled={isActive || joining === plan.id}
                    className={`w-full ${isMid ? 'bg-accent text-accent-foreground hover:bg-accent/90' : isActive ? 'bg-green-100 text-green-700 cursor-default' : 'bg-secondary text-foreground hover:bg-muted'}`}
                  >
                    {isActive ? (
                      <><CheckCircle2 className="w-4 h-4 mr-1.5" /> Current Plan</>
                    ) : joining === plan.id ? (
                      'Joining...'
                    ) : (
                      <>Join {plan.name} <ArrowRight className="w-4 h-4 ml-1.5" /></>
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        {/* FAQ */}
        <div className="mt-16 max-w-2xl mx-auto">
          <h2 className="text-2xl font-light text-center text-foreground mb-8">
            Frequently Asked <span className="font-semibold">Questions</span>
          </h2>
          <div className="space-y-4">
            {[
              { q: 'Can I cancel my membership anytime?', a: 'Yes. You can cancel at any time from your dashboard or this page. There are no cancellation fees or commitments.' },
              { q: 'When does my discount apply?', a: 'Your member discount is applied automatically at checkout to every service booking. No code needed.' },
              { q: 'Can I upgrade or downgrade my plan?', a: 'Absolutely. Joining a new plan automatically replaces your current one and takes effect immediately.' },
              { q: 'Do free sessions roll over?', a: 'Free monthly sessions reset each month and do not roll over. Use them or lose them!' },
            ].map((faq) => (
              <details key={faq.q} className="group bg-card border border-border rounded-xl overflow-hidden">
                <summary className="flex items-center justify-between px-5 py-4 cursor-pointer list-none">
                  <span className="font-medium text-sm text-foreground">{faq.q}</span>
                  <span className="text-muted-foreground group-open:rotate-45 transition-transform text-lg leading-none">+</span>
                </summary>
                <div className="px-5 pb-4 text-sm text-muted-foreground leading-relaxed border-t border-border pt-3">{faq.a}</div>
              </details>
            ))}
          </div>
        </div>
      </div>

      <AuthModal open={authOpen} onOpenChange={setAuthOpen} defaultTab="signup" />
    </div>
  );
}
