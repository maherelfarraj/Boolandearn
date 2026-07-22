'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Building2, MapPin, Phone, Globe, Mail, Star, Clock, ChevronRight, Sparkles,
  ChevronLeft, Calendar, User as UserIcon, ExternalLink, Gift, X,
} from 'lucide-react';
import { renderBlock } from './blocks';
import type { TenantLandingPage, LandingPageTheme } from '@/lib/types';

interface Tenant { id: string; slug: string; name: string; legal_name: string | null; business_type: string | null; email: string | null; phone: string | null; website: string | null; logo_url: string | null; primary_color: string | null; accent_color: string | null; default_currency: string | null; timezone: string | null }
interface Branch { id: string; name: string; address_line_1: string | null; address_line_2: string | null; city: string | null; region: string | null; postal_code: string | null; phone: string | null; email: string | null; latitude: number | null; longitude: number | null; timezone: string | null }
interface Service { id: string; name: string; description: string | null; duration_minutes: number | null; price: number | null; category: string | null; image_url: string | null }
interface Staff { id: string; name: string; bio: string | null; specialties: string[] | null; image_url: string | null }
interface Review { id: string; rating: number; comment: string | null; created_at: string; featured: boolean; user: { full_name: string | null } | null; service: { name: string } | null }
interface PortfolioItem { id: string; image_url: string; caption: string | null; service_id: string | null; sort_order: number }

export function StorefrontClient({ tenant, branches, services, staff, reviews, portfolio = [], landingPage = null }: {
  tenant: Tenant; branches: Branch[]; services: Service[]; staff: Staff[]; reviews: Review[]; portfolio?: PortfolioItem[]; landingPage?: TenantLandingPage | null;
}) {
  const currencyFmt = useMemo(() => {
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: tenant.default_currency ?? 'USD' }); }
    catch { return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }); }
  }, [tenant.default_currency]);
  const brandColor = tenant.primary_color || landingPage?.theme?.primary_color || '#0f172a';
  const accentColor = tenant.accent_color || landingPage?.theme?.accent_color || brandColor;
  const theme: LandingPageTheme = landingPage?.theme ?? {};
  const fontStack = fontFamily(theme);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const cats: string[] = [];
    services.forEach((s) => { const c = s.category ?? 'Other'; if (!seen.has(c)) { seen.add(c); cats.push(c); } });
    return cats;
  }, [services]);
  const [activeCat, setActiveCat] = useState<string>('All');
  const filteredServices = activeCat === 'All' ? services : services.filter((s) => (s.category ?? 'Other') === activeCat);

  const avg = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const [reviewIdx, setReviewIdx] = useState(0);
  const [staffModal, setStaffModal] = useState<Staff | null>(null);

  // If a landing page config exists, render blocks dynamically.
  if (landingPage && landingPage.blocks) {
    const blockProps = {
      tenant, branches, services, staff, reviews, portfolio, theme,
      brandColor, accentColor, currencyFmt, reviewIdx, setReviewIdx,
      staffModal, setStaffModal, activeCat, setActiveCat,
    };
    return (
      <div className="min-h-screen bg-white text-neutral-900" style={fontStack ? { fontFamily: fontStack } : undefined}>
        <StorefrontNav tenant={tenant} brandColor={brandColor} radius={borderRadius(theme)} />
        {landingPage.blocks.map((block, i) => (
          <div key={i}>{renderBlock({ ...blockProps, block })}</div>
        ))}
        <StorefrontFooter tenant={tenant} />
        {staffModal && <StaffModal staff={staffModal} onClose={() => setStaffModal(null)} brandColor={brandColor} tenant={tenant} />}
      </div>
    );
  }

  // Legacy fallback: render the original hard-coded layout.
  return (
    <div className="min-h-screen bg-white text-neutral-900">
      <nav className="sticky top-0 z-40 bg-white/85 backdrop-blur border-b border-neutral-100">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="#top" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center bg-neutral-100">
              {tenant.logo_url ? <img src={tenant.logo_url} alt="" className="w-full h-full object-cover" /> : <Building2 className="w-4 h-4 text-neutral-500" />}
            </div>
            <span className="text-sm font-semibold" style={{ color: brandColor }}>{tenant.name}</span>
          </Link>
          <div className="hidden md:flex items-center gap-6 text-xs uppercase tracking-widest text-neutral-500">
            <a href="#services" className="hover:text-neutral-900 transition">Services</a>
            <a href="#team" className="hover:text-neutral-900 transition">Team</a>
            {reviews.length > 0 && <a href="#reviews" className="hover:text-neutral-900 transition">Reviews</a>}
            {portfolio.length > 0 && <a href="#portfolio" className="hover:text-neutral-900 transition">Portfolio</a>}
            <a href="#visit" className="hover:text-neutral-900 transition">Visit</a>
          </div>
          <Link
            href={`/book/${tenant.slug}`}
            className="inline-flex items-center gap-1.5 rounded-full text-sm font-medium px-4 py-2 text-white transition hover:opacity-90 shadow-sm"
            style={{ backgroundColor: brandColor }}
          >
            Book <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </nav>

      <header id="top" className="relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-10"
          style={{ background: `radial-gradient(60% 60% at 80% 0%, ${accentColor}, transparent 70%), radial-gradient(50% 50% at 10% 100%, ${brandColor}, transparent 70%)` }}
        />
        <div className="relative max-w-6xl mx-auto px-6 py-24 lg:py-32 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] uppercase tracking-widest text-neutral-600" style={{ borderColor: brandColor + '30', color: brandColor }}>
              <Sparkles className="w-3 h-3" />
              {tenant.business_type ? tenant.business_type.replace('_', ' ') : 'Book online'}
            </span>
            <h1 className="mt-5 text-4xl lg:text-6xl font-semibold leading-tight tracking-tight">
              A visit worth <span style={{ color: brandColor }}>coming back for.</span>
            </h1>
            <p className="mt-5 text-lg text-neutral-600 max-w-xl leading-relaxed">
              Welcome to {tenant.name}. Browse services, pick a time that works for you, and we&apos;ll take care of the rest.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={`/book/${tenant.slug}`}
                className="inline-flex items-center gap-2 rounded-full px-6 py-3 text-white text-sm font-medium hover:opacity-90 shadow-sm transition"
                style={{ backgroundColor: brandColor }}
              >
                <Calendar className="w-4 h-4" /> Book an appointment
              </Link>
              <a href="#services" className="inline-flex items-center gap-1 text-sm text-neutral-700 hover:text-neutral-900 px-4 py-3 rounded-full border border-neutral-200 hover:border-neutral-300 transition">
                View services <ChevronRight className="w-3.5 h-3.5" />
              </a>
            </div>
            {reviews.length >= 3 && (
              <div className="mt-8 flex items-center gap-4 text-sm text-neutral-600">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-4 h-4 ${n <= Math.round(avg) ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />)}
                </div>
                <span><span className="font-semibold text-neutral-900">{avg.toFixed(1)}</span> · {reviews.length} verified reviews</span>
              </div>
            )}
          </div>
          <div className="relative">
            <div className="aspect-[4/5] rounded-3xl overflow-hidden shadow-2xl border border-neutral-100 relative bg-neutral-100">
              {tenant.logo_url ? (
                <img src={tenant.logo_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${brandColor} 0%, ${accentColor} 100%)` }}>
                  <Building2 className="w-24 h-24 text-white/40" />
                </div>
              )}
            </div>
            {branches[0] && (
              <div className="absolute -bottom-4 -left-4 bg-white rounded-2xl shadow-xl border border-neutral-100 p-4 max-w-[240px]">
                <p className="text-[10px] uppercase tracking-widest text-neutral-500">Now booking</p>
                <p className="mt-1 text-sm font-semibold">{branches[0].name}</p>
                {branches[0].city && <p className="text-xs text-neutral-500 flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" /> {branches[0].city}</p>}
              </div>
            )}
          </div>
        </div>
      </header>

      <section id="services" className="max-w-6xl mx-auto px-6 py-20 lg:py-28">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10">
          <div>
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Services</p>
            <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">What we do best.</h2>
          </div>
          {categories.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {['All', ...categories].map((c) => (
                <button
                  key={c}
                  onClick={() => setActiveCat(c)}
                  className={`text-xs uppercase tracking-widest px-3 py-1.5 rounded-full border transition ${activeCat === c ? 'text-white border-transparent' : 'text-neutral-600 border-neutral-200 hover:border-neutral-300'}`}
                  style={activeCat === c ? { backgroundColor: brandColor } : undefined}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>
        {filteredServices.length === 0 ? (
          <div className="rounded-2xl bg-neutral-50 border border-neutral-100 py-20 text-center text-sm text-neutral-500">Services coming soon.</div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredServices.map((s) => (
              <Link
                key={s.id}
                href={`/book/${tenant.slug}?service=${s.id}`}
                className="group rounded-2xl bg-white border border-neutral-100 hover:border-neutral-300 hover:shadow-lg p-6 transition"
              >
                {s.image_url && (
                  <div className="aspect-[16/9] rounded-xl overflow-hidden mb-4 bg-neutral-100">
                    <img src={s.image_url} alt="" className="w-full h-full object-cover group-hover:scale-105 transition" />
                  </div>
                )}
                {s.category && <p className="text-[10px] uppercase tracking-widest text-neutral-400">{s.category}</p>}
                <h3 className="mt-1 text-lg font-semibold text-neutral-900">{s.name}</h3>
                {s.description && <p className="mt-2 text-sm text-neutral-600 line-clamp-2 leading-relaxed">{s.description}</p>}
                <div className="mt-4 pt-4 border-t border-neutral-100 flex items-center justify-between text-sm">
                  <span className="text-neutral-500 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{s.duration_minutes ?? '—'} min</span>
                  <span className="font-semibold" style={{ color: brandColor }}>{s.price != null ? currencyFmt.format(Number(s.price)) : 'Inquire'}</span>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium opacity-0 group-hover:opacity-100 transition" style={{ color: brandColor }}>
                  Book this <ChevronRight className="w-3 h-3" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="max-w-6xl mx-auto px-6 py-12 lg:py-16">
        <div className="rounded-3xl overflow-hidden relative" style={{ background: `linear-gradient(135deg, ${brandColor} 0%, ${accentColor} 100%)` }}>
          <div className="relative p-8 lg:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="text-white">
              <p className="text-[10px] uppercase tracking-[0.25em] text-white/70">Gift cards</p>
              <h3 className="mt-2 text-2xl lg:text-3xl font-semibold leading-tight">Give the gift of a great visit.</h3>
              <p className="mt-2 text-sm text-white/80 max-w-md">Instant delivery. Redeemable at checkout for any service.</p>
            </div>
            <Link
              href={`/gift-cards/${tenant.slug}`}
              className="inline-flex items-center gap-2 rounded-full bg-white text-neutral-900 px-6 py-3 text-sm font-medium hover:bg-neutral-100 transition shrink-0"
            >
              <Gift className="w-4 h-4" /> Buy a gift card <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {staff.length > 0 && (
        <section id="team" className="bg-neutral-50 border-y border-neutral-100">
          <div className="max-w-6xl mx-auto px-6 py-20 lg:py-28">
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Team</p>
            <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">Meet your practitioners.</h2>
            <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {staff.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setStaffModal(m)}
                  className="text-left rounded-2xl bg-white border border-neutral-100 hover:border-neutral-300 hover:shadow-md p-4 transition"
                >
                  <div className="aspect-square rounded-xl overflow-hidden mb-3 bg-neutral-100">
                    {m.image_url ? <img src={m.image_url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-neutral-300"><UserIcon className="w-12 h-12" /></div>}
                  </div>
                  <p className="text-sm font-semibold text-neutral-900">{m.name}</p>
                  {m.specialties && m.specialties.length > 0 && (
                    <p className="text-[10px] uppercase tracking-widest text-neutral-500 mt-1 truncate">{m.specialties.slice(0, 2).join(' · ')}</p>
                  )}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {portfolio.length > 0 && (
        <section id="portfolio" className="max-w-6xl mx-auto px-6 py-20 lg:py-28 border-t border-neutral-100">
          <div className="mb-10">
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Portfolio</p>
            <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">Recent work.</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {portfolio.map((item) => (
              <figure key={item.id} className="group relative overflow-hidden rounded-xl bg-neutral-100 aspect-square">
                <img src={item.image_url} alt={item.caption ?? 'Portfolio image'} loading="lazy" className="w-full h-full object-cover transition duration-500 group-hover:scale-105" />
                {item.caption && (
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-3 text-[11px] text-white opacity-0 group-hover:opacity-100 transition">
                    {item.caption}
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      {reviews.length > 0 && (
        <section id="reviews" className="max-w-6xl mx-auto px-6 py-20 lg:py-28">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10">
            <div>
              <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Reviews</p>
              <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">Loved by our clients.</h2>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-5 h-5 ${n <= Math.round(avg) ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />)}
              </div>
              <p className="text-sm text-neutral-600"><span className="font-semibold text-neutral-900 text-lg">{avg.toFixed(1)}</span> from {reviews.length}</p>
            </div>
          </div>
          <div className="relative">
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {reviews.slice(reviewIdx * 3, reviewIdx * 3 + 3).map((r) => (
                <blockquote key={r.id} className="rounded-2xl bg-white border border-neutral-100 p-6 shadow-sm">
                  <div className="flex items-center gap-1 mb-3">
                    {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-3.5 h-3.5 ${n <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-200'}`} />)}
                  </div>
                  {r.comment && <p className="text-neutral-800 leading-relaxed">&ldquo;{r.comment}&rdquo;</p>}
                  <footer className="mt-4 pt-4 border-t border-neutral-100 text-xs text-neutral-500 flex items-center justify-between">
                    <span className="font-medium text-neutral-900">{r.user?.full_name ?? 'Client'}</span>
                    {r.service?.name && <span>{r.service.name}</span>}
                  </footer>
                </blockquote>
              ))}
            </div>
            {reviews.length > 3 && (
              <div className="flex items-center justify-center gap-2 mt-8">
                <button
                  onClick={() => setReviewIdx((i) => Math.max(0, i - 1))}
                  disabled={reviewIdx === 0}
                  className="w-9 h-9 rounded-full border border-neutral-200 hover:border-neutral-300 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs tabular-nums text-neutral-500 w-16 text-center">{reviewIdx + 1} of {Math.ceil(reviews.length / 3)}</span>
                <button
                  onClick={() => setReviewIdx((i) => Math.min(Math.ceil(reviews.length / 3) - 1, i + 1))}
                  disabled={reviewIdx >= Math.ceil(reviews.length / 3) - 1}
                  className="w-9 h-9 rounded-full border border-neutral-200 hover:border-neutral-300 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      <section id="visit" className="bg-neutral-900 text-white">
        <div className="max-w-6xl mx-auto px-6 py-20 lg:py-28 grid lg:grid-cols-2 gap-12">
          <div>
            <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Visit us</p>
            <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">Find your closest {tenant.name}.</h2>
            <div className="mt-8 space-y-4">
              {branches.length === 0 ? (
                <p className="text-sm text-neutral-400">Locations coming soon.</p>
              ) : branches.map((b) => (
                <div key={b.id} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <p className="text-sm font-semibold">{b.name}</p>
                  {(b.address_line_1 || b.city) && (
                    <p className="text-xs text-neutral-400 mt-1 flex items-start gap-1">
                      <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
                      <span>
                        {b.address_line_1}{b.address_line_2 ? `, ${b.address_line_2}` : ''}
                        {b.city ? <><br />{b.city}{b.region ? `, ${b.region}` : ''} {b.postal_code ?? ''}</> : null}
                      </span>
                    </p>
                  )}
                  {b.phone && <p className="text-xs text-neutral-400 mt-2 flex items-center gap-1"><Phone className="w-3 h-3" /> {b.phone}</p>}
                  {(b.latitude != null && b.longitude != null) && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${b.latitude},${b.longitude}`}
                      target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white mt-3 border-t border-white/10 pt-3 w-full"
                    >
                      Open in Maps <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col justify-between gap-8">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Contact</p>
              <ul className="mt-4 space-y-3 text-sm">
                {tenant.email && <li className="flex items-center gap-2"><Mail className="w-4 h-4 text-neutral-500" /><a href={`mailto:${tenant.email}`} className="hover:underline">{tenant.email}</a></li>}
                {tenant.phone && <li className="flex items-center gap-2"><Phone className="w-4 h-4 text-neutral-500" /><a href={`tel:${tenant.phone}`} className="hover:underline">{tenant.phone}</a></li>}
                {tenant.website && <li className="flex items-center gap-2"><Globe className="w-4 h-4 text-neutral-500" /><a href={tenant.website} target="_blank" rel="noopener noreferrer" className="hover:underline">{tenant.website.replace(/^https?:\/\//, '')}</a></li>}
              </ul>
            </div>
            <div className="rounded-3xl p-8 lg:p-10 relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${brandColor} 0%, ${accentColor} 100%)` }}>
              <div className="relative">
                <p className="text-[10px] uppercase tracking-[0.25em] text-white/70">Ready?</p>
                <h3 className="mt-2 text-2xl lg:text-3xl font-semibold leading-tight">Book your first visit.</h3>
                <p className="mt-2 text-sm text-white/80 max-w-sm">Real-time availability. Instant confirmation. No account required to book.</p>
                <Link href={`/book/${tenant.slug}`} className="mt-6 inline-flex items-center gap-2 rounded-full bg-white text-neutral-900 px-6 py-3 text-sm font-medium hover:bg-neutral-100 transition">
                  <Calendar className="w-4 h-4" /> Book online
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-white border-t border-neutral-100">
        <div className="max-w-6xl mx-auto px-6 py-10 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <span>© {new Date().getFullYear()} {tenant.legal_name ?? tenant.name}. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <Link href={`/portal/${tenant.slug}`} className="hover:text-neutral-900 transition">Customer account</Link>
            <span>Powered by Book&amp;Earn</span>
          </div>
        </div>
      </footer>

      {staffModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setStaffModal(null)}>
          <div className="max-w-md w-full bg-white rounded-3xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="aspect-[16/10] bg-neutral-100">
              {staffModal.image_url ? <img src={staffModal.image_url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-neutral-300"><UserIcon className="w-16 h-16" /></div>}
            </div>
            <div className="p-6">
              <h3 className="text-xl font-semibold text-neutral-900">{staffModal.name}</h3>
              {staffModal.specialties && staffModal.specialties.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {staffModal.specialties.map((s) => <span key={s} className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600">{s}</span>)}
                </div>
              )}
              {staffModal.bio && <p className="mt-4 text-sm text-neutral-700 leading-relaxed whitespace-pre-wrap">{staffModal.bio}</p>}
              <div className="mt-6 flex justify-end gap-2 pt-4 border-t border-neutral-100">
                <button onClick={() => setStaffModal(null)} className="text-sm text-neutral-600 hover:text-neutral-900 px-4 py-2">Close</button>
                <Link
                  href={`/book/${tenant.slug}?staff=${staffModal.id}`}
                  className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-white text-sm font-medium hover:opacity-90 transition"
                  style={{ backgroundColor: brandColor }}
                >
                  Book with {staffModal.name.split(' ')[0]} <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function borderRadius(theme: LandingPageTheme): string {
  const style = theme.button_style ?? 'pill';
  return style === 'pill' ? '9999px' : style === 'rounded' ? '8px' : '0px';
}

function fontFamily(theme: LandingPageTheme): string | undefined {
  return (theme.font_family ?? 'system') === 'serif' ? 'Georgia, Cambria, "Times New Roman", serif' : undefined;
}

function StorefrontNav({ tenant, brandColor, radius }: { tenant: Tenant; brandColor: string; radius: string }) {
  return (
    <nav className="sticky top-0 z-40 bg-white/85 backdrop-blur border-b border-neutral-100">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link href="#top" className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center bg-neutral-100">
            {tenant.logo_url ? <img src={tenant.logo_url} alt="" className="w-full h-full object-cover" /> : <Building2 className="w-4 h-4 text-neutral-500" />}
          </div>
          <span className="text-sm font-semibold" style={{ color: brandColor }}>{tenant.name}</span>
        </Link>
        <Link
          href={`/book/${tenant.slug}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium px-4 py-2 text-white transition hover:opacity-90 shadow-sm"
          style={{ backgroundColor: brandColor, borderRadius: radius }}
        >
          Book <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </nav>
  );
}

function StorefrontFooter({ tenant }: { tenant: Tenant }) {
  return (
    <footer className="bg-white border-t border-neutral-100">
      <div className="max-w-6xl mx-auto px-6 py-10 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
        <span>© {new Date().getFullYear()} {tenant.legal_name ?? tenant.name}. All rights reserved.</span>
        <div className="flex items-center gap-4">
          <Link href={`/portal/${tenant.slug}`} className="hover:text-neutral-900 transition">Customer account</Link>
          <span>Powered by Book&amp;Earn</span>
        </div>
      </div>
    </footer>
  );
}

function StaffModal({ staff, onClose, brandColor, tenant }: { staff: Staff; onClose: () => void; brandColor: string; tenant: Tenant }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="max-w-md w-full bg-white rounded-3xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="aspect-[16/10] bg-neutral-100">
          {staff.image_url ? <img src={staff.image_url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-neutral-300"><UserIcon className="w-16 h-16" /></div>}
        </div>
        <div className="p-6">
          <div className="flex items-start justify-between">
            <h3 className="text-xl font-semibold text-neutral-900">{staff.name}</h3>
            <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600"><X className="w-5 h-5" /></button>
          </div>
          {staff.specialties && staff.specialties.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {staff.specialties.map((s) => <span key={s} className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600">{s}</span>)}
            </div>
          )}
          {staff.bio && <p className="mt-4 text-sm text-neutral-700 leading-relaxed whitespace-pre-wrap">{staff.bio}</p>}
          <div className="mt-6 flex justify-end pt-4 border-t border-neutral-100">
            <Link
              href={`/book/${tenant.slug}?staff=${staff.id}`}
              className="inline-flex items-center gap-2 px-4 py-2 text-white text-sm font-medium hover:opacity-90 transition"
              style={{ backgroundColor: brandColor }}
            >
              Book with {staff.name.split(' ')[0]} <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
