'use client';

import Link from 'next/link';
import {
  Building2, MapPin, Phone, Globe, Mail, Star, Clock, ChevronRight, Sparkles,
  Calendar, User as UserIcon, Gift, Check,
} from 'lucide-react';
import type { LandingPageBlock, LandingPageTheme } from '@/lib/types';

interface Tenant { id: string; slug: string; name: string; legal_name: string | null; business_type: string | null; email: string | null; phone: string | null; website: string | null; logo_url: string | null; primary_color: string | null; accent_color: string | null; default_currency: string | null; timezone: string | null }
interface Branch { id: string; name: string; address_line_1: string | null; address_line_2: string | null; city: string | null; region: string | null; postal_code: string | null; phone: string | null; email: string | null; latitude: number | null; longitude: number | null; timezone: string | null }
interface Service { id: string; name: string; description: string | null; duration_minutes: number | null; price: number | null; category: string | null; image_url: string | null }
interface Staff { id: string; name: string; bio: string | null; specialties: string[] | null; image_url: string | null }
interface Review { id: string; rating: number; comment: string | null; created_at: string; featured: boolean; user: { full_name: string | null } | null; service: { name: string } | null }
interface PortfolioItem { id: string; image_url: string; caption: string | null; service_id: string | null; sort_order: number }

export interface BlockRenderProps {
  block: LandingPageBlock;
  tenant: Tenant;
  branches: Branch[];
  services: Service[];
  staff: Staff[];
  reviews: Review[];
  portfolio: PortfolioItem[];
  theme: LandingPageTheme;
  brandColor: string;
  accentColor: string;
  currencyFmt: Intl.NumberFormat;
  reviewIdx: number;
  setReviewIdx: (i: number) => void;
  staffModal: Staff | null;
  setStaffModal: (s: Staff | null) => void;
  activeCat: string;
  setActiveCat: (c: string) => void;
}

const SECTION_PADDING: Record<string, string> = {
  compact: 'py-12 lg:py-16',
  comfortable: 'py-20 lg:py-28',
  spacious: 'py-24 lg:py-32',
};

function sectionPadding(theme: LandingPageTheme): string {
  return SECTION_PADDING[theme.spacing ?? 'comfortable'] ?? SECTION_PADDING.comfortable;
}

function borderRadius(theme: LandingPageTheme): string {
  const style = theme.button_style ?? 'pill';
  return style === 'pill' ? '9999px' : style === 'rounded' ? '8px' : '0px';
}

function fontFamily(theme: LandingPageTheme): string | undefined {
  return (theme.font_family ?? 'system') === 'serif' ? 'Georgia, Cambria, "Times New Roman", serif' : undefined;
}

export function renderBlock(props: BlockRenderProps) {
  const { block } = props;
  if (!block.enabled) return null;
  switch (block.type) {
    case 'hero': return <HeroBlock {...props} />;
    case 'services_grid': return <ServicesGridBlock {...props} />;
    case 'featured_services': return <FeaturedServicesBlock {...props} />;
    case 'team': return <TeamBlock {...props} />;
    case 'testimonials': return <TestimonialsBlock {...props} />;
    case 'gallery': return <GalleryBlock {...props} />;
    case 'about': return <AboutBlock {...props} />;
    case 'gift_card_banner': return <GiftCardBannerBlock {...props} />;
    case 'cta_banner': return <CtaBannerBlock {...props} />;
    case 'contact': return <ContactBlock {...props} />;
    case 'faq': return <FaqBlock {...props} />;
    case 'hours': return <HoursBlock {...props} />;
    default: return null;
  }
}

function HeroBlock({ block, tenant, branches, reviews, theme, brandColor, accentColor }: BlockRenderProps) {
  const cfg = block.config;
  const layout = theme.hero_layout ?? 'split';
  const avg = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const radius = borderRadius(theme);

  const heroContent = (
    <div>
      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[10px] uppercase tracking-widest text-neutral-600" style={{ borderColor: brandColor + '30', color: brandColor }}>
        <Sparkles className="w-3 h-3" />
        {tenant.business_type ? tenant.business_type.replace('_', ' ') : 'Book online'}
      </span>
      <h1 className="mt-5 text-4xl lg:text-6xl font-semibold leading-tight tracking-tight">
        {cfg.headline || 'A visit worth coming back for.'}
      </h1>
      <p className="mt-5 text-lg text-neutral-600 max-w-xl leading-relaxed">
        {cfg.subheadline || `Welcome to ${tenant.name}. Browse services, pick a time that works for you, and we'll take care of the rest.`}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Link href={`/book/${tenant.slug}`} className="inline-flex items-center gap-2 px-6 py-3 text-white text-sm font-medium hover:opacity-90 shadow-sm transition" style={{ backgroundColor: brandColor, borderRadius: radius }}>
          <Calendar className="w-4 h-4" /> Book an appointment
        </Link>
        <a href="#services" className="inline-flex items-center gap-1 text-sm text-neutral-700 hover:text-neutral-900 px-4 py-3 border border-neutral-200 hover:border-neutral-300 transition" style={{ borderRadius: radius }}>
          View services <ChevronRight className="w-3.5 h-3.5" />
        </a>
      </div>
      {cfg.show_rating && reviews.length >= 3 && (
        <div className="mt-8 flex items-center gap-4 text-sm text-neutral-600">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-4 h-4 ${n <= Math.round(avg) ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />)}
          </div>
          <span><span className="font-semibold text-neutral-900">{avg.toFixed(1)}</span> · {reviews.length} verified reviews</span>
        </div>
      )}
    </div>
  );

  const heroImage = (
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
  );

  if (layout === 'centered') {
    return (
      <header id="top" className="relative overflow-hidden">
        <div className="absolute inset-0 opacity-10" style={{ background: `radial-gradient(60% 60% at 50% 0%, ${accentColor}, transparent 70%)` }} />
        <div className="relative max-w-3xl mx-auto px-6 py-24 lg:py-32 text-center">
          {heroContent}
        </div>
      </header>
    );
  }

  if (layout === 'full_bleed') {
    return (
      <header id="top" className="relative overflow-hidden min-h-[60vh] flex items-center">
        <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, ${brandColor} 0%, ${accentColor} 100%)` }} />
        <div className="absolute inset-0 opacity-20" style={{ background: `radial-gradient(40% 60% at 80% 20%, white, transparent 70%)` }} />
        <div className="relative max-w-6xl mx-auto px-6 py-24 lg:py-32 text-white">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/30 text-[10px] uppercase tracking-widest">
            <Sparkles className="w-3 h-3" />
            {tenant.business_type ? tenant.business_type.replace('_', ' ') : 'Book online'}
          </span>
          <h1 className="mt-5 text-4xl lg:text-6xl font-semibold leading-tight tracking-tight">{cfg.headline || 'A visit worth coming back for.'}</h1>
          <p className="mt-5 text-lg text-white/80 max-w-xl leading-relaxed">{cfg.subheadline || `Welcome to ${tenant.name}.`}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={`/book/${tenant.slug}`} className="inline-flex items-center gap-2 bg-white px-6 py-3 text-neutral-900 text-sm font-medium hover:bg-neutral-100 shadow-sm transition" style={{ borderRadius: radius }}>
              <Calendar className="w-4 h-4" /> Book an appointment
            </Link>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header id="top" className="relative overflow-hidden">
      <div className="absolute inset-0 opacity-10" style={{ background: `radial-gradient(60% 60% at 80% 0%, ${accentColor}, transparent 70%), radial-gradient(50% 50% at 10% 100%, ${brandColor}, transparent 70%)` }} />
      <div className="relative max-w-6xl mx-auto px-6 py-24 lg:py-32 grid lg:grid-cols-2 gap-12 items-center">
        {heroContent}
        {heroImage}
      </div>
    </header>
  );
}

function ServicesGridBlock({ block, tenant, services, theme, brandColor, currencyFmt, activeCat, setActiveCat }: BlockRenderProps) {
  const cfg = block.config;
  const categories = Array.from(new Set(services.map((s) => s.category ?? 'Other')));
  const filtered = activeCat === 'All' ? services : services.filter((s) => (s.category ?? 'Other') === activeCat);
  const max = cfg.max_items ?? 12;
  const radius = borderRadius(theme);
  const padding = sectionPadding(theme);

  return (
    <section id="services" className={`max-w-6xl mx-auto px-6 ${padding}`}>
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10">
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Services</p>
          <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">What we do best.</h2>
        </div>
        {cfg.show_categories && categories.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {['All', ...categories].map((c) => (
              <button
                key={c}
                onClick={() => setActiveCat(c)}
                className={`text-xs uppercase tracking-widest px-3 py-1.5 border transition ${activeCat === c ? 'text-white border-transparent' : 'text-neutral-600 border-neutral-200 hover:border-neutral-300'}`}
                style={activeCat === c ? { backgroundColor: brandColor, borderRadius: radius } : { borderRadius: radius }}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-neutral-50 border border-neutral-100 py-20 text-center text-sm text-neutral-500">Services coming soon.</div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.slice(0, max).map((s) => (
            <Link key={s.id} href={`/book/${tenant.slug}?service=${s.id}`} className="group rounded-2xl bg-white border border-neutral-100 hover:border-neutral-300 hover:shadow-lg p-6 transition">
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
  );
}

function FeaturedServicesBlock({ block, tenant, services, theme, brandColor, currencyFmt }: BlockRenderProps) {
  const cfg = block.config;
  const featured = cfg.service_ids?.length ? services.filter((s) => cfg.service_ids.includes(s.id)) : services.slice(0, 3);
  const padding = sectionPadding(theme);
  const radius = borderRadius(theme);
  return (
    <section className={`max-w-6xl mx-auto px-6 ${padding}`}>
      <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Featured</p>
      <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'Popular treatments.'}</h2>
      <div className="mt-8 grid md:grid-cols-3 gap-4">
        {featured.map((s) => (
          <Link key={s.id} href={`/book/${tenant.slug}?service=${s.id}`} className="group rounded-2xl bg-white border border-neutral-100 hover:shadow-lg p-6 transition">
            <h3 className="text-lg font-semibold text-neutral-900">{s.name}</h3>
            {s.description && <p className="mt-2 text-sm text-neutral-600 line-clamp-2">{s.description}</p>}
            <div className="mt-4 pt-4 border-t border-neutral-100 flex items-center justify-between text-sm">
              <span className="text-neutral-500">{s.duration_minutes ?? '—'} min</span>
              <span className="font-semibold" style={{ color: brandColor }}>{s.price != null ? currencyFmt.format(Number(s.price)) : 'Inquire'}</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function TeamBlock({ block, tenant, staff, theme, setStaffModal }: BlockRenderProps) {
  const cfg = block.config;
  const max = cfg.max_items ?? 8;
  const padding = sectionPadding(theme);
  if (staff.length === 0) return null;
  return (
    <section id="team" className="bg-neutral-50 border-y border-neutral-100">
      <div className={`max-w-6xl mx-auto px-6 ${padding}`}>
        <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Team</p>
        <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'Meet your practitioners.'}</h2>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {staff.slice(0, max).map((m) => (
            <button key={m.id} onClick={() => setStaffModal(m)} className="text-left rounded-2xl bg-white border border-neutral-100 hover:border-neutral-300 hover:shadow-md p-4 transition">
              <div className="aspect-square rounded-xl overflow-hidden mb-3 bg-neutral-100">
                {m.image_url ? <img src={m.image_url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-neutral-300"><UserIcon className="w-12 h-12" /></div>}
              </div>
              <p className="text-sm font-semibold text-neutral-900">{m.name}</p>
              {m.specialties && m.specialties.length > 0 && <p className="text-[10px] uppercase tracking-widest text-neutral-500 mt-1 truncate">{m.specialties.slice(0, 2).join(' · ')}</p>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function TestimonialsBlock({ block, reviews, theme, reviewIdx, setReviewIdx }: BlockRenderProps) {
  const cfg = block.config;
  const max = cfg.max_items ?? 6;
  const visible = reviews.slice(0, max);
  const padding = sectionPadding(theme);
  if (visible.length === 0) return null;
  const avg = visible.reduce((sum, r) => sum + r.rating, 0) / visible.length;
  return (
    <section id="reviews" className={`max-w-6xl mx-auto px-6 ${padding}`}>
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10">
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Reviews</p>
          <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'Loved by our clients.'}</h2>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-5 h-5 ${n <= Math.round(avg) ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'}`} />)}
          </div>
          <p className="text-sm text-neutral-600"><span className="font-semibold text-neutral-900 text-lg">{avg.toFixed(1)}</span> from {visible.length}</p>
        </div>
      </div>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.slice(reviewIdx * 3, reviewIdx * 3 + 3).map((r) => (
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
    </section>
  );
}

function GalleryBlock({ block, portfolio, theme }: BlockRenderProps) {
  const cfg = block.config;
  const max = cfg.max_items ?? 12;
  const padding = sectionPadding(theme);
  if (portfolio.length === 0) return null;
  return (
    <section id="portfolio" className={`max-w-6xl mx-auto px-6 ${padding} border-t border-neutral-100`}>
      <div className="mb-10">
        <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Portfolio</p>
        <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'Recent work.'}</h2>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {portfolio.slice(0, max).map((item) => (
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
  );
}

function AboutBlock({ block, theme }: BlockRenderProps) {
  const cfg = block.config;
  const padding = sectionPadding(theme);
  return (
    <section className={`max-w-4xl mx-auto px-6 ${padding} text-center`}>
      <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">About</p>
      <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'About us.'}</h2>
      {cfg.body && <p className="mt-6 text-lg text-neutral-600 leading-relaxed">{cfg.body}</p>}
    </section>
  );
}

function GiftCardBannerBlock({ block, tenant, theme, brandColor, accentColor }: BlockRenderProps) {
  const cfg = block.config;
  const radius = borderRadius(theme);
  return (
    <section className="max-w-6xl mx-auto px-6 py-12 lg:py-16">
      <div className="rounded-3xl overflow-hidden relative" style={{ background: `linear-gradient(135deg, ${brandColor} 0%, ${accentColor} 100%)` }}>
        <div className="relative p-8 lg:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="text-white">
            <p className="text-[10px] uppercase tracking-[0.25em] text-white/70">Gift cards</p>
            <h3 className="mt-2 text-2xl lg:text-3xl font-semibold leading-tight">{cfg.headline || 'Give the gift of a great visit.'}</h3>
            <p className="mt-2 text-sm text-white/80 max-w-md">{cfg.subheadline || 'Instant delivery. Redeemable at checkout for any service.'}</p>
          </div>
          <Link href={`/gift-cards/${tenant.slug}`} className="inline-flex items-center gap-2 bg-white text-neutral-900 px-6 py-3 text-sm font-medium hover:bg-neutral-100 transition shrink-0" style={{ borderRadius: radius }}>
            <Gift className="w-4 h-4" /> Buy a gift card <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function CtaBannerBlock({ block, tenant, theme, brandColor }: BlockRenderProps) {
  const cfg = block.config;
  const radius = borderRadius(theme);
  return (
    <section className="max-w-6xl mx-auto px-6 py-12 lg:py-16">
      <div className="rounded-3xl border-2 p-8 lg:p-12 text-center" style={{ borderColor: brandColor }}>
        <h3 className="text-2xl lg:text-3xl font-semibold leading-tight text-neutral-900">{cfg.headline || 'Ready to get started?'}</h3>
        <p className="mt-2 text-sm text-neutral-600">{cfg.subheadline || 'Book your first session today.'}</p>
        <Link href={`/book/${tenant.slug}`} className="mt-6 inline-flex items-center gap-2 px-6 py-3 text-white text-sm font-medium hover:opacity-90 transition" style={{ backgroundColor: brandColor, borderRadius: radius }}>
          <Calendar className="w-4 h-4" /> Book now
        </Link>
      </div>
    </section>
  );
}

function ContactBlock({ block, tenant, branches, theme }: BlockRenderProps) {
  const cfg = block.config;
  const padding = sectionPadding(theme);
  return (
    <section id="visit" className="bg-neutral-900 text-white">
      <div className={`max-w-6xl mx-auto px-6 ${padding} grid lg:grid-cols-2 gap-12`}>
        <div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-400">Visit us</p>
          <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || `Find your closest ${tenant.name}.`}</h2>
          <div className="mt-8 space-y-4">
            {branches.map((b) => (
              <div key={b.id} className="border-t border-white/10 pt-4">
                <p className="font-semibold">{b.name}</p>
                {b.address_line_1 && <p className="text-sm text-white/60 mt-1">{b.address_line_1}{b.address_line_2 ? `, ${b.address_line_2}` : ''}</p>}
                <p className="text-sm text-white/60">{[b.city, b.region, b.postal_code].filter(Boolean).join(', ')}</p>
                {b.phone && <p className="text-sm text-white/60 flex items-center gap-1.5 mt-1"><Phone className="w-3.5 h-3.5" /> {b.phone}</p>}
                {b.email && <p className="text-sm text-white/60 flex items-center gap-1.5 mt-1"><Mail className="w-3.5 h-3.5" /> {b.email}</p>}
              </div>
            ))}
          </div>
          {tenant.website && <a href={tenant.website} className="mt-6 inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white"><Globe className="w-4 h-4" /> {tenant.website}</a>}
        </div>
        <div className="flex items-center justify-center">
          <Link href={`/book/${tenant.slug}`} className="inline-flex items-center gap-2 bg-white text-neutral-900 px-8 py-4 rounded-2xl text-base font-medium hover:bg-neutral-100 transition">
            <Calendar className="w-5 h-5" /> Book an appointment
          </Link>
        </div>
      </div>
    </section>
  );
}

function FaqBlock({ block, theme }: BlockRenderProps) {
  const cfg = block.config;
  const padding = sectionPadding(theme);
  const items: { question: string; answer: string }[] = cfg.items ?? [];
  if (items.length === 0) return null;
  return (
    <section className={`max-w-3xl mx-auto px-6 ${padding}`}>
      <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">FAQ</p>
      <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'Questions? We have answers.'}</h2>
      <div className="mt-8 space-y-3">
        {items.map((item, i) => (
          <details key={i} className="rounded-xl border border-neutral-200 p-4 group">
            <summary className="cursor-pointer font-medium text-neutral-900 flex items-center justify-between">
              {item.question}
              <ChevronRight className="w-4 h-4 text-neutral-400 group-open:rotate-90 transition" />
            </summary>
            <p className="mt-3 text-sm text-neutral-600 leading-relaxed">{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function HoursBlock({ block, branches, theme }: BlockRenderProps) {
  const cfg = block.config;
  const padding = sectionPadding(theme);
  return (
    <section className={`max-w-6xl mx-auto px-6 ${padding} text-center`}>
      <p className="text-[10px] uppercase tracking-[0.25em] text-neutral-500">Hours</p>
      <h2 className="mt-2 text-3xl lg:text-4xl font-semibold tracking-tight">{cfg.headline || 'Opening hours.'}</h2>
      <div className="mt-8 max-w-md mx-auto space-y-2">
        {branches.map((b) => (
          <div key={b.id} className="flex items-center justify-between text-sm text-neutral-600 border-b border-neutral-100 pb-2">
            <span className="font-medium text-neutral-900">{b.name}</span>
            <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {b.timezone ?? 'See booking'}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
