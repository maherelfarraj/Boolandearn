'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Sparkles, Clock, ArrowRight, MapPin, Phone, Mail, Star, ImageOff, Building2, Loader2 } from 'lucide-react';

interface Tenant {
  id: string;
  name: string;
  slug: string;
  business_type: string;
  primary_color: string | null;
  accent_color: string | null;
  logo_url: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  default_currency: string;
  status: string;
}

interface Branch {
  id: string;
  name: string;
  city: string | null;
  address_line_1: string | null;
  address_line_2: string | null;
  region: string | null;
  postal_code: string | null;
  phone: string | null;
  email: string | null;
}

interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  category: string | null;
  image_url: string | null;
}

export default function PublicBookingPage() {
  const params = useParams<{ tenantSlug: string }>();
  const { toast } = useToast();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [request, setRequest] = useState<{ service: Service } | null>(null);
  const [requestForm, setRequestForm] = useState({ name: '', email: '', phone: '', notes: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: t } = await supabase
        .from('tenants')
        .select('id, name, slug, business_type, primary_color, accent_color, logo_url, email, phone, website, default_currency, status')
        .eq('slug', params.tenantSlug)
        .maybeSingle();
      if (!t) { setNotFound(true); return; }
      setTenant(t as Tenant);
      const [brRes, svcRes] = await Promise.all([
        supabase
          .from('branches')
          .select('id, name, city, address_line_1, address_line_2, region, postal_code, phone, email')
          .eq('tenant_id', t.id)
          .eq('is_active', true)
          .eq('booking_enabled', true)
          .order('name'),
        supabase
          .from('services')
          .select('id, name, description, duration_minutes, price, category, image_url')
          .eq('tenant_id', t.id)
          .eq('online_booking_enabled', true)
          .order('name'),
      ]);
      setBranches((brRes.data ?? []) as Branch[]);
      setServices((svcRes.data ?? []) as Service[]);
    })();
  }, [params.tenantSlug]);

  async function submitRequest() {
    if (!request || !tenant) return;
    if (!requestForm.name.trim() || !requestForm.email.trim()) {
      toast({ title: 'Missing details', description: 'Please provide your name and email.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.from('booking_requests').insert({
        tenant_id: tenant.id,
        service_id: request.service.id,
        contact_name: requestForm.name.trim(),
        contact_email: requestForm.email.trim(),
        contact_phone: requestForm.phone.trim() || null,
        notes: requestForm.notes.trim() || null,
      });
      if (error) throw error;
      toast({ title: 'Request received', description: `${tenant.name} will reach out shortly.` });
      setRequest(null);
      setRequestForm({ name: '', email: '', phone: '', notes: '' });
    } catch (err: any) {
      toast({ title: 'Could not submit request', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-3">
          <h1 className="text-2xl font-semibold text-neutral-900">Not found</h1>
          <p className="text-sm text-neutral-600">This workspace doesn&apos;t exist yet or isn&apos;t open for bookings.</p>
          <Link href="/" className="text-neutral-900 underline underline-offset-4">Back to Book&amp;Earn</Link>
        </div>
      </div>
    );
  }

  if (!tenant) {
    return (
      <div className="min-h-screen bg-neutral-50">
        <div className="max-w-5xl mx-auto px-6 py-16 space-y-6">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  const primary = tenant.primary_color ?? '#0f172a';
  const accent = tenant.accent_color ?? '#d97706';
  const isSeedTenant = tenant.slug === 'aurea-spa';
  const grouped = groupServices(services);
  const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: tenant.default_currency || 'USD' });

  function bookHref(svc: Service): string | null {
    if (isSeedTenant) return `/booking?service=${svc.id}`;
    return null;
  }

  return (
    <div className="min-h-screen bg-neutral-50" style={{ '--brand': primary, '--accent': accent } as React.CSSProperties}>
      <header
        className="relative overflow-hidden text-white"
        style={{ background: `linear-gradient(135deg, ${primary} 0%, ${primary} 55%, ${accent} 140%)` }}
      >
        <div className="absolute inset-0 opacity-10 pointer-events-none" style={{
          backgroundImage: 'radial-gradient(circle at 20% 20%, white 0.5px, transparent 0.5px), radial-gradient(circle at 80% 40%, white 0.5px, transparent 0.5px)',
          backgroundSize: '32px 32px',
        }} />
        <div className="relative max-w-5xl mx-auto px-6 py-14 md:py-20">
          <div className="flex items-start gap-5">
            <div className="w-16 h-16 rounded-2xl bg-white/95 shadow-xl overflow-hidden shrink-0 flex items-center justify-center">
              {tenant.logo_url ? (
                <img src={tenant.logo_url} alt={tenant.name} className="w-full h-full object-cover" />
              ) : (
                <Building2 className="w-6 h-6" style={{ color: primary }} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.3em] opacity-70 mb-2">Booking</p>
              <h1 className="text-3xl md:text-5xl font-semibold tracking-tight">{tenant.name}</h1>
              <p className="mt-2 text-sm md:text-base opacity-80 capitalize">{tenant.business_type.replace('_', ' ')}</p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {isSeedTenant ? (
              <Link
                href="/booking"
                className="inline-flex items-center gap-2 rounded-full bg-white text-neutral-900 px-5 py-2.5 text-sm font-medium hover:bg-white/90 transition shadow-lg"
              >
                Book an appointment <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <button
                onClick={() => services[0] && setRequest({ service: services[0] })}
                disabled={services.length === 0}
                className="inline-flex items-center gap-2 rounded-full bg-white text-neutral-900 px-5 py-2.5 text-sm font-medium hover:bg-white/90 transition shadow-lg disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Request appointment <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {tenant.website && (
              <a
                href={tenant.website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 hover:border-white/60 text-white/90 hover:text-white px-5 py-2.5 text-sm transition"
              >
                Visit website
              </a>
            )}
          </div>

          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-xs opacity-80">
            {tenant.phone && <span className="inline-flex items-center gap-1.5"><Phone className="w-3 h-3" /> {tenant.phone}</span>}
            {tenant.email && <span className="inline-flex items-center gap-1.5"><Mail className="w-3 h-3" /> {tenant.email}</span>}
            {branches[0]?.city && <span className="inline-flex items-center gap-1.5"><MapPin className="w-3 h-3" /> {branches.map(b => b.city).filter(Boolean).join(' · ')}</span>}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-12 md:py-16">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500">Services</p>
            <h2 className="text-2xl font-semibold text-neutral-900 mt-1">Explore what we offer</h2>
          </div>
          <div className="hidden md:flex items-center gap-1 text-xs text-neutral-500">
            <Star className="w-3.5 h-3.5" style={{ color: accent }} /> Curated by our team
          </div>
        </div>

        {services.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
            <Sparkles className="w-6 h-6 text-neutral-400 mx-auto" />
            <p className="mt-3 text-sm text-neutral-600">This location is preparing its services. Please check back shortly.</p>
          </div>
        ) : (
          <div className="space-y-10">
            {Object.entries(grouped).map(([category, list]) => (
              <section key={category}>
                <p className="text-[11px] uppercase tracking-[0.2em] text-neutral-400 mb-3">{category}</p>
                <div className="grid md:grid-cols-2 gap-4">
                  {list.map((svc) => (
                    <article
                      key={svc.id}
                      className="group rounded-2xl bg-white border border-neutral-200 hover:border-neutral-300 hover:shadow-xl transition overflow-hidden flex flex-col"
                    >
                      <div className="h-40 bg-neutral-100 border-b border-neutral-100 relative overflow-hidden">
                        {svc.image_url ? (
                          <img
                            src={svc.image_url}
                            alt={svc.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ImageOff className="w-6 h-6 text-neutral-300" />
                          </div>
                        )}
                        <div className="absolute top-3 right-3 rounded-full bg-white/90 backdrop-blur px-3 py-1 text-xs font-semibold tabular-nums shadow" style={{ color: primary }}>
                          {currencyFmt.format(Number(svc.price))}
                        </div>
                      </div>
                      <div className="p-5 flex-1 flex flex-col">
                        <h3 className="text-base font-semibold text-neutral-900">{svc.name}</h3>
                        {svc.description && (
                          <p className="mt-1 text-sm text-neutral-600 line-clamp-3 leading-relaxed">{svc.description}</p>
                        )}
                        <div className="mt-3 flex items-center gap-3 text-xs text-neutral-500">
                          <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {svc.duration_minutes} min</span>
                        </div>
                        <div className="mt-4 pt-4 border-t border-neutral-100 flex items-center justify-between">
                          <span className="text-lg font-semibold tabular-nums" style={{ color: primary }}>
                            {currencyFmt.format(Number(svc.price))}
                          </span>
                          {bookHref(svc) ? (
                            <Link
                              href={bookHref(svc)!}
                              className="inline-flex items-center gap-1 rounded-full px-4 py-2 text-xs font-medium text-white transition hover:opacity-90"
                              style={{ background: primary }}
                            >
                              Book <ArrowRight className="w-3 h-3" />
                            </Link>
                          ) : (
                            <button
                              onClick={() => setRequest({ service: svc })}
                              className="inline-flex items-center gap-1 rounded-full px-4 py-2 text-xs font-medium text-white transition hover:opacity-90"
                              style={{ background: primary }}
                            >
                              Request <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {branches.length > 0 && (
          <section className="mt-16">
            <p className="text-xs uppercase tracking-widest text-neutral-500 mb-3">Locations</p>
            <div className="grid md:grid-cols-2 gap-3">
              {branches.map((b) => {
                const addressLines = [b.address_line_1, b.address_line_2].filter(Boolean);
                const cityLine = [b.city, b.region, b.postal_code].filter(Boolean).join(', ');
                return (
                  <div key={b.id} className="rounded-2xl bg-white border border-neutral-200 p-5">
                    <p className="text-sm font-semibold text-neutral-900">{b.name}</p>
                    <div className="mt-2 space-y-1 text-xs text-neutral-500">
                      {addressLines.map((line, i) => <p key={i}>{line}</p>)}
                      {cityLine && <p className="inline-flex items-center gap-1.5"><MapPin className="w-3 h-3" /> {cityLine}</p>}
                      {b.phone && <p className="inline-flex items-center gap-1.5"><Phone className="w-3 h-3" /> {b.phone}</p>}
                      {b.email && <p className="inline-flex items-center gap-1.5"><Mail className="w-3 h-3" /> {b.email}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-neutral-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-8 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
          <p>&copy; {new Date().getFullYear()} {tenant.name}. All rights reserved.</p>
          <p>Powered by <Link href="/" className="text-neutral-900 font-medium">Book<span style={{ color: accent }}>&amp;</span>Earn</Link></p>
        </div>
      </footer>

      <Dialog open={!!request} onOpenChange={(o) => !o && setRequest(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request an appointment</DialogTitle>
          </DialogHeader>
          {request && (
            <div className="space-y-4 text-sm">
              <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-widest text-neutral-500">Service</p>
                  <p className="text-sm font-medium text-neutral-900">{request.service.name}</p>
                </div>
                <p className="text-sm font-semibold tabular-nums" style={{ color: primary }}>{currencyFmt.format(Number(request.service.price))}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs uppercase tracking-widest text-neutral-500 col-span-2 space-y-1">
                  Full name
                  <Input value={requestForm.name} onChange={(e) => setRequestForm({ ...requestForm, name: e.target.value })} className="mt-1 normal-case tracking-normal" />
                </label>
                <label className="text-xs uppercase tracking-widest text-neutral-500 space-y-1">
                  Email
                  <Input type="email" value={requestForm.email} onChange={(e) => setRequestForm({ ...requestForm, email: e.target.value })} className="mt-1 normal-case tracking-normal" />
                </label>
                <label className="text-xs uppercase tracking-widest text-neutral-500 space-y-1">
                  Phone
                  <Input value={requestForm.phone} onChange={(e) => setRequestForm({ ...requestForm, phone: e.target.value })} className="mt-1 normal-case tracking-normal" />
                </label>
                <label className="text-xs uppercase tracking-widest text-neutral-500 col-span-2 space-y-1">
                  Preferred date & notes
                  <Textarea rows={3} value={requestForm.notes} onChange={(e) => setRequestForm({ ...requestForm, notes: e.target.value })} className="mt-1 normal-case tracking-normal" placeholder="Anything the team should know…" />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
                <Button variant="ghost" onClick={() => setRequest(null)}>Cancel</Button>
                <Button onClick={submitRequest} disabled={submitting} style={{ background: primary }}>
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                  Send request
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function groupServices(list: Service[]): Record<string, Service[]> {
  const grouped: Record<string, Service[]> = {};
  for (const svc of list) {
    const cat = svc.category ?? 'Featured';
    grouped[cat] = grouped[cat] ?? [];
    grouped[cat].push(svc);
  }
  return grouped;
}
