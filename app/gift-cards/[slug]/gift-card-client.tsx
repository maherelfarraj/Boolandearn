'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { createCheckoutSession } from '@/lib/stripe';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AuthModal from '@/components/auth-modal';
import { Gift, Loader2, ChevronRight, Building2, Sparkles } from 'lucide-react';

interface Tenant {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  default_currency: string | null;
}

const PRESET_AMOUNTS = [25, 50, 100, 150, 250];

export function GiftCardClient({ tenant }: { tenant: Tenant }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [amount, setAmount] = useState<number>(50);
  const [customAmount, setCustomAmount] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const brandColor = tenant.primary_color || '#0f172a';
  const accentColor = tenant.accent_color || brandColor;
  const currencyFmt = useMemo(() => {
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: tenant.default_currency ?? 'USD' }); }
    catch { return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }); }
  }, [tenant.default_currency]);

  const finalAmount = customAmount ? parseFloat(customAmount) : amount;

  async function handlePurchase() {
    if (!user) { setAuthOpen(true); return; }
    const amt = customAmount ? parseFloat(customAmount) : amount;
    if (!amt || amt < 1) { toast({ title: 'Please enter a valid amount (minimum $1)', variant: 'destructive' }); return; }

    setLoading(true);
    const { error, url } = await createCheckoutSession({
      item_type: 'gift_card',
      item_id: 'gift_card',
      tenant_id: tenant.id,
      amount: amt,
      recipient_email: recipientEmail || undefined,
      success_url: `${window.location.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${window.location.origin}/gift-cards/${tenant.slug}`,
    });
    setLoading(false);

    if (error || !url) {
      toast({ title: 'Could not start checkout', description: error ?? 'Please try again.', variant: 'destructive' });
      return;
    }
    window.location.href = url;
  }

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      <nav className="sticky top-0 z-40 bg-white/85 backdrop-blur border-b border-neutral-100">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href={`/business/${tenant.slug}`} className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center bg-neutral-100">
              {tenant.logo_url ? <img src={tenant.logo_url} alt="" className="w-full h-full object-cover" /> : <Building2 className="w-4 h-4 text-neutral-500" />}
            </div>
            <span className="text-sm font-semibold" style={{ color: brandColor }}>{tenant.name}</span>
          </Link>
          <Link href={`/book/${tenant.slug}`} className="inline-flex items-center gap-1.5 rounded-full text-sm font-medium px-4 py-2 text-white transition hover:opacity-90" style={{ backgroundColor: brandColor }}>
            Book <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </nav>

      <div className="relative overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{ background: `radial-gradient(60% 60% at 80% 0%, ${accentColor}, transparent 70%), radial-gradient(50% 50% at 10% 100%, ${brandColor}, transparent 70%)` }} />
        <div className="relative max-w-4xl mx-auto px-6 py-16 lg:py-24">
          <div className="text-center max-w-2xl mx-auto">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] uppercase tracking-widest text-neutral-600" style={{ borderColor: brandColor + '30', color: brandColor }}>
              <Sparkles className="w-3 h-3" /> The perfect gift
            </span>
            <h1 className="mt-5 text-4xl lg:text-5xl font-semibold tracking-tight">
              Gift a moment of <span style={{ color: brandColor }}>wellness.</span>
            </h1>
            <p className="mt-4 text-lg text-neutral-600 leading-relaxed">
              Give someone special a {tenant.name} gift card. Delivered instantly, redeemable at checkout.
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-6 pb-24">
        <div className="rounded-3xl bg-white border border-neutral-200 shadow-sm p-8 lg:p-10 space-y-8">
          <div>
            <Label className="text-sm font-semibold text-neutral-900">Choose an amount</Label>
            <div className="mt-4 grid grid-cols-3 sm:grid-cols-5 gap-3">
              {PRESET_AMOUNTS.map((a) => (
                <button
                  key={a}
                  onClick={() => { setAmount(a); setCustomAmount(''); }}
                  className={`rounded-xl border py-3 text-sm font-semibold transition ${!customAmount && amount === a ? 'text-white border-transparent shadow-sm' : 'text-neutral-700 border-neutral-200 hover:border-neutral-300'}`}
                  style={!customAmount && amount === a ? { backgroundColor: brandColor } : undefined}
                >
                  {currencyFmt.format(a)}
                </button>
              ))}
            </div>
            <div className="mt-4">
              <Label className="text-xs text-neutral-500">Or enter a custom amount</Label>
              <div className="mt-1.5 relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 text-sm">$</span>
                <Input
                  type="number"
                  min="1"
                  step="0.01"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="pl-7"
                />
              </div>
            </div>
          </div>

          <div>
            <Label className="text-sm font-semibold text-neutral-900">Recipient email (optional)</Label>
            <p className="text-xs text-neutral-500 mt-1">We'll send the gift card code to this email after purchase. Leave blank to send to yourself.</p>
            <Input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="friend@example.com"
              className="mt-2"
            />
          </div>

          <div className="rounded-2xl bg-neutral-50 border border-neutral-100 p-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: brandColor + '15' }}>
                <Gift className="w-5 h-5" style={{ color: brandColor }} />
              </div>
              <div>
                <p className="text-sm font-semibold text-neutral-900">{finalAmount > 0 ? currencyFmt.format(finalAmount) : '—'} gift card</p>
                <p className="text-xs text-neutral-500">Delivered instantly via email</p>
              </div>
            </div>
            <p className="text-lg font-bold tabular-nums" style={{ color: brandColor }}>{finalAmount > 0 ? currencyFmt.format(finalAmount) : '—'}</p>
          </div>

          <Button
            onClick={handlePurchase}
            disabled={loading || !(finalAmount >= 1)}
            className="w-full rounded-full py-6 text-base font-medium text-white hover:opacity-90 transition"
            style={{ backgroundColor: brandColor }}
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Gift className="w-5 h-5 mr-2" />}
            {user ? 'Purchase gift card' : 'Sign in to purchase'}
          </Button>

          <p className="text-center text-xs text-neutral-500">
            Redeemable at checkout when booking with {tenant.name}. No expiry unless noted.
          </p>
        </div>

        <div className="mt-8 text-center">
          <Link href={`/business/${tenant.slug}`} className="text-sm text-neutral-500 hover:text-neutral-900 transition">
            Back to {tenant.name}
          </Link>
        </div>
      </div>

      <AuthModal open={authOpen} onOpenChange={setAuthOpen} />
    </div>
  );
}
