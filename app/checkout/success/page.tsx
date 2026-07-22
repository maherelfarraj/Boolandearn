'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

function SuccessContent() {
  const params = useSearchParams();
  const router = useRouter();
  const sessionId = params.get('session_id');
  const [status, setStatus] = useState<'loading' | 'paid' | 'pending' | 'error'>('loading');
  const [itemType, setItemType] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) { setStatus('error'); return; }
    let attempts = 0;
    const poll = setInterval(async () => {
      attempts++;
      const { data } = await supabase
        .from('stripe_checkout_sessions')
        .select('status, item_type')
        .eq('stripe_session_id', sessionId)
        .maybeSingle();
      if (data?.status === 'paid') {
        setStatus('paid');
        setItemType(data.item_type);
        clearInterval(poll);
      } else if (attempts > 10) {
        setStatus('pending');
        clearInterval(poll);
      }
    }, 1500);
    return () => clearInterval(poll);
  }, [sessionId]);

  const redirectLabel = itemType === 'package' ? 'View my packages'
    : itemType === 'membership' ? 'View my membership'
    : itemType === 'booking' ? 'View my bookings'
    : itemType === 'gift_card' ? 'View my gift cards'
    : 'Go home';

  const redirectHref = itemType === 'package' ? '/packages'
    : itemType === 'membership' ? '/membership'
    : itemType === 'booking' ? '/dashboard'
    : itemType === 'gift_card' ? '/dashboard'
    : '/';

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center">
        {status === 'loading' && (
          <>
            <Loader2 className="w-12 h-12 text-accent animate-spin mx-auto" />
            <h1 className="text-xl font-semibold text-foreground mt-6">Confirming your payment…</h1>
            <p className="text-sm text-muted-foreground mt-2">Please wait while we verify your transaction.</p>
          </>
        )}
        {status === 'paid' && (
          <>
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-green-600" />
            </div>
            <h1 className="text-2xl font-semibold text-foreground mt-6">Payment successful!</h1>
            <p className="text-sm text-muted-foreground mt-2">
              {itemType === 'package' && 'Your package sessions are now available.'}
              {itemType === 'membership' && 'Your membership is now active.'}
              {itemType === 'booking' && 'Your booking is confirmed.'}
              {itemType === 'gift_card' && 'Your gift card has been created and is ready to use.'}
            </p>
            <Button onClick={() => router.push(redirectHref)} className="mt-6 w-full">
              {redirectLabel}
            </Button>
          </>
        )}
        {status === 'pending' && (
          <>
            <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 text-amber-600" />
            </div>
            <h1 className="text-2xl font-semibold text-foreground mt-6">Payment is processing</h1>
            <p className="text-sm text-muted-foreground mt-2">Your payment was received but is still being confirmed. We will notify you once it completes.</p>
            <Button onClick={() => router.push('/')} className="mt-6 w-full">Go home</Button>
          </>
        )}
        {status === 'error' && (
          <>
            <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8 text-red-600" />
            </div>
            <h1 className="text-2xl font-semibold text-foreground mt-6">Something went wrong</h1>
            <p className="text-sm text-muted-foreground mt-2">We could not verify your payment. Please contact support if you were charged.</p>
            <Button onClick={() => router.push('/')} className="mt-6 w-full">Go home</Button>
          </>
        )}
      </div>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] flex items-center justify-center"><Loader2 className="w-8 h-8 text-accent animate-spin" /></div>}>
      <SuccessContent />
    </Suspense>
  );
}
