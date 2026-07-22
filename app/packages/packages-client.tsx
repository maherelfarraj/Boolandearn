'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import {
  Package,
  Layers,
  Check,
  ArrowRight,
  ShoppingBag,
  Loader2,
} from 'lucide-react';
import AuthModal from '@/components/auth-modal';
import { createCheckoutSession } from '@/lib/stripe';

interface ServicePackageWithService {
  id: string;
  name: string;
  session_count: number;
  price: number;
  is_active: boolean;
  service: {
    id: string;
    name: string;
    price: number;
    duration_minutes: number;
    category: string;
  } | null;
}

interface OwnedPackage {
  id: string;
  package_id: string;
  sessions_remaining: number;
}

export default function PackagesClient({ packages }: { packages: ServicePackageWithService[] }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [ownedPackages, setOwnedPackages] = useState<OwnedPackage[]>([]);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    if (!user) { setOwnedPackages([]); return; }
    supabase
      .from('customer_packages')
      .select('id, package_id, sessions_remaining')
      .eq('user_id', user.id)
      .gt('sessions_remaining', 0)
      .then(({ data, error }) => {
        if (error) { toast({ title: 'Could not load your packages', variant: 'destructive' }); return; }
        setOwnedPackages(data ?? []);
      });
  }, [user]);

  async function handlePurchase(pkg: ServicePackageWithService) {
    if (!user) { setAuthModalOpen(true); return; }
    setPurchasing(pkg.id);
    const { url, error } = await createCheckoutSession({
      item_type: 'package',
      item_id: pkg.id,
      success_url: `${window.location.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${window.location.origin}/checkout/cancel`,
    });
    setPurchasing(null);
    if (error) {
      toast({ title: 'Checkout failed', description: error, variant: 'destructive' });
    } else if (url) {
      window.location.href = url;
    }
  }

  const ownedMap = new Map(ownedPackages.map((op) => [op.package_id, op]));

  return (
    <section className="py-14 bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {packages.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground text-sm">No packages available right now. Check back soon.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {packages.map((pkg) => {
              const singlePrice = pkg.service ? pkg.service.price * pkg.session_count : 0;
              const savings = singlePrice - pkg.price;
              const savingsPct = singlePrice > 0 ? Math.round((savings / singlePrice) * 100) : 0;
              const owned = ownedMap.get(pkg.id);
              const isLoading = purchasing === pkg.id;

              return (
                <div key={pkg.id} className="group bg-card border border-border rounded-2xl overflow-hidden hover:shadow-xl hover:border-accent/20 transition-all duration-300 flex flex-col">
                  {/* Savings banner */}
                  {savingsPct > 0 && (
                    <div className="bg-green-500 text-white text-xs font-semibold text-center py-1.5 px-3">
                      Save {savingsPct}% vs. individual sessions
                    </div>
                  )}

                  <div className="p-6 flex flex-col flex-1">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <h3 className="font-semibold text-foreground text-lg">{pkg.name}</h3>
                        <p className="text-sm text-muted-foreground mt-0.5">{pkg.service?.name ?? 'Treatment'}</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                        <Package className="w-5 h-5 text-accent" />
                      </div>
                    </div>

                    <div className="my-4">
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-accent">${pkg.price}</span>
                        {singlePrice > 0 && (
                          <span className="text-sm text-muted-foreground line-through">${singlePrice}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{pkg.session_count > 0 ? `${Math.round(pkg.price / pkg.session_count)} per session` : 'Flexible sessions'}</p>
                    </div>

                    <div className="space-y-2 mb-5 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <Layers className="w-4 h-4 text-accent shrink-0" />
                        <span className="text-foreground font-medium">{pkg.session_count} sessions</span>
                      </div>
                      {pkg.service && (
                        <div className="flex items-center gap-2 text-sm">
                          <Check className="w-4 h-4 text-green-500 shrink-0" />
                          <span className="text-muted-foreground">{pkg.service.duration_minutes} min per session</span>
                        </div>
                      )}
                      {savings > 0 && (
                        <div className="flex items-center gap-2 text-sm">
                          <Check className="w-4 h-4 text-green-500 shrink-0" />
                          <span className="text-muted-foreground">Save ${savings.toFixed(0)} total</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-sm">
                        <Check className="w-4 h-4 text-green-500 shrink-0" />
                        <span className="text-muted-foreground">Use one session per booking</span>
                      </div>
                    </div>

                    <Separator className="mb-4" />

                    {owned ? (
                      <div className="space-y-2">
                        <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-2.5 text-center">
                          <p className="text-sm font-semibold text-green-700">{owned.sessions_remaining} sessions remaining</p>
                          <p className="text-xs text-green-600 mt-0.5">Apply when booking {pkg.service?.name}</p>
                        </div>
                        <Button asChild variant="outline" className="w-full gap-2">
                          <Link href={pkg.service ? `/booking?service=${pkg.service.id}` : '/booking'}>
                            Book a Session <ArrowRight className="w-4 h-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          className="w-full text-sm text-muted-foreground hover:text-foreground gap-2"
                          onClick={() => handlePurchase(pkg)}
                          disabled={isLoading}
                        >
                          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingBag className="w-4 h-4" />}
                          Add More Sessions
                        </Button>
                      </div>
                    ) : (
                      <Button
                        onClick={() => handlePurchase(pkg)}
                        disabled={isLoading}
                        className="w-full bg-accent text-accent-foreground hover:bg-accent/90 gap-2"
                      >
                        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingBag className="w-4 h-4" />}
                        Purchase Package
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AuthModal open={authModalOpen} onOpenChange={setAuthModalOpen} defaultTab="login" />
    </section>
  );
}
