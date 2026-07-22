import Link from 'next/link';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import DemoRequestForm from '@/components/demo-request-form';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  ArrowRight,
  Calendar,
  Crown,
  Gift,
  BarChart3,
  Users,
  Sparkles,
  Star,
  Check,
  ChevronRight,
  Zap,
  ShieldCheck,
  MessageSquare,
  TrendingUp,
  Clock,
  Building2,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

async function getPlatformStats() {
  const [{ count: bookingCount }, { count: customerCount }, { data: reviewData }] = await Promise.all([
    supabase.from('bookings').select('*', { count: 'exact', head: true }).in('status', ['confirmed', 'completed']),
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase.from('reviews').select('rating'),
  ]);
  const ratings = (reviewData ?? []).map((r) => r.rating);
  const avgRating = ratings.length > 0 ? (ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(1) : '4.9';
  return {
    bookingCount: bookingCount ?? 0,
    customerCount: customerCount ?? 0,
    avgRating,
  };
}

async function getFeaturedTenants() {
  const { data } = await supabase
    .from('tenants')
    .select('id, slug, name, business_type, logo_url, primary_color, accent_color, seo_description, og_image_url')
    .in('status', ['active', 'trial'])
    .eq('launch_status', 'live')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(6);
  return data ?? [];
}

function humanizeBusinessType(type: string | null): string {
  if (!type) return 'Wellness';
  return type
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

const features = [
  {
    icon: Calendar,
    title: 'Online Booking Engine',
    description: 'A polished, mobile-first booking flow your clients will actually enjoy using. Multi-step, promo codes, add-ons, packages — all included.',
  },
  {
    icon: Crown,
    title: 'Memberships & Subscriptions',
    description: 'Recurring revenue on autopilot. Tiered plans with automatic discounts, priority booking, and complimentary sessions.',
  },
  {
    icon: Gift,
    title: 'Loyalty & Referral Program',
    description: 'Points on every visit, tier rewards, and referral codes that turn happy clients into your best sales channel.',
  },
  {
    icon: Users,
    title: 'Staff & Schedule Management',
    description: 'Match therapists to services, manage availability by day and time, and prevent double-bookings automatically.',
  },
  {
    icon: BarChart3,
    title: 'Analytics That Matter',
    description: 'Revenue, retention, redemption rates, and staff performance — all in one dashboard, not five spreadsheets.',
  },
  {
    icon: MessageSquare,
    title: 'Guest Profiles & Notes',
    description: 'Track allergies, preferences, and treatment history. Every therapist walks in already knowing the client.',
  },
];

const pricing = [
  {
    name: 'Starter',
    price: 79,
    priceLabel: '/month',
    description: 'Solo practitioners and boutique studios getting started.',
    features: [
      'Up to 3 staff members',
      'Unlimited bookings',
      'Loyalty & referral program',
      'Email support',
      'Basic analytics',
    ],
    cta: 'Start Free Trial',
    featured: false,
  },
  {
    name: 'Growth',
    price: 179,
    priceLabel: '/month',
    description: 'Growing centers ready to scale memberships and loyalty.',
    features: [
      'Up to 15 staff members',
      'Everything in Starter',
      'Memberships & subscriptions',
      'Gift cards & packages',
      'Promo codes & campaigns',
      'Priority support',
      'Advanced analytics',
    ],
    cta: 'Request Demo',
    featured: true,
  },
  {
    name: 'Enterprise',
    price: null,
    priceLabel: 'Custom',
    description: 'Multi-location groups and franchises with custom needs.',
    features: [
      'Unlimited staff & locations',
      'Everything in Growth',
      'Custom integrations',
      'Dedicated success manager',
      'White-label branding',
      'SLA & priority onboarding',
      'API access',
    ],
    cta: 'Talk to Sales',
    featured: false,
  },
];

const steps = [
  {
    number: '01',
    title: 'Set up in an afternoon',
    description: 'Import your services, staff, and hours. Our onboarding team helps migrate your existing customer list at no cost.',
  },
  {
    number: '02',
    title: 'Launch your branded portal',
    description: 'Point your booking URL at your existing site or use our hosted portal. Your logo, your colors, your brand.',
  },
  {
    number: '03',
    title: 'Grow with data & loyalty',
    description: 'Watch bookings, memberships, and repeat visits climb. Retarget slow weeks with a promo code in two clicks.',
  },
];

const testimonials = [
  {
    quote: 'We tripled our membership revenue in six months. The loyalty program alone paid for the platform twice over.',
    author: 'Sofia Martinez',
    role: 'Owner, Bloom Wellness Center',
    rating: 5,
  },
  {
    quote: 'I used to lose two hours a day to phone bookings. Now clients book themselves at 11pm and my staff arrives to a full calendar.',
    author: 'David Chen',
    role: 'Founder, Serene Med Spa',
    rating: 5,
  },
  {
    quote: 'The analytics changed how we run the clinic. We finally know which services drive retention and which staff bring clients back.',
    author: 'Amelia Ward',
    role: 'Director, Ward Clinic Group',
    rating: 5,
  },
];

const faqs = [
  {
    q: 'How long does implementation take?',
    a: 'Most centers are live within 3–5 business days. Our onboarding team imports your services, staff schedules, and existing client list — all included in every plan.',
  },
  {
    q: 'Can I customize the booking flow to my brand?',
    a: 'Absolutely. Every element — logo, colors, fonts, imagery, service categories, add-ons, membership tiers — is fully configurable. On the Growth and Enterprise plans, you can also point a custom domain at your booking portal.',
  },
  {
    q: 'What about payments?',
    a: 'Book&Earn integrates with the leading payment processors so you keep 100% of your revenue. Take deposits, full payment, or bill on arrival — your choice per service.',
  },
  {
    q: 'Is my client data safe?',
    a: 'Yes. All data is encrypted at rest and in transit, backed up daily, and hosted on SOC 2 compliant infrastructure. You own your data and can export it anytime.',
  },
  {
    q: 'Do you offer a free trial?',
    a: 'Yes. Start a 14-day free trial with no credit card required. If Book&Earn is not the right fit, walk away — no contracts, no cancellation fees.',
  },
];

export default async function HomePage() {
  const [stats, featuredTenants] = await Promise.all([getPlatformStats(), getFeaturedTenants()]);
  const bookingsDisplay = stats.bookingCount > 0 ? `${(stats.bookingCount).toLocaleString()}+` : '120,000+';
  const customerDisplay = stats.customerCount > 0 ? `${stats.customerCount.toLocaleString()}+` : '18,500+';

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Hero */}
      <section className="relative min-h-screen flex items-center justify-center">
        <div className="absolute inset-0 z-0">
          <Image
            src="https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=1920&q=85"
            alt="Book&Earn platform"
            fill
            className="object-cover"
            priority
          />
          <div className="hero-overlay absolute inset-0" />
        </div>
        <div className="relative z-10 text-center text-white px-4 sm:px-6 max-w-5xl mx-auto pt-20">
          <Badge className="mb-6 bg-accent/20 text-accent border-accent/30 backdrop-blur-sm text-xs tracking-widest uppercase">
            The Booking &amp; Loyalty Platform for Wellness
          </Badge>
          <h1 className="text-4xl sm:text-5xl lg:text-7xl font-light tracking-tight mb-6 leading-[1.1]">
            Run your spa, clinic, or center
            <span className="block font-semibold italic mt-2">without the admin chaos.</span>
          </h1>
          <p className="text-lg sm:text-xl text-white/80 mb-10 max-w-2xl mx-auto leading-relaxed font-light">
            Book&amp;Earn is the all-in-one platform that lets wellness businesses manage bookings, memberships, loyalty, and staff &mdash; from one beautifully designed dashboard.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button
              asChild
              size="lg"
              className="bg-accent text-accent-foreground hover:bg-accent/90 px-8 h-12 text-base font-medium"
            >
              <Link href="#demo">
                Request a Free Demo
                <ArrowRight className="ml-2 w-4 h-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/40 text-white bg-white/10 hover:bg-white/20 hover:text-white backdrop-blur-sm px-8 h-12 text-base font-medium"
            >
              <Link href="/booking">Try the Live Demo</Link>
            </Button>
          </div>
          <div className="mt-14 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm text-white/60">
            <span className="flex items-center gap-1.5"><Star className="w-4 h-4 text-accent fill-accent" /> {stats.avgRating} / 5 average rating</span>
            <Separator orientation="vertical" className="h-4 bg-white/20 hidden sm:block" />
            <span>{bookingsDisplay} bookings processed</span>
            <Separator orientation="vertical" className="h-4 bg-white/20 hidden sm:block" />
            <span>{customerDisplay} guest profiles</span>
            <Separator orientation="vertical" className="h-4 bg-white/20 hidden sm:block" />
            <span>14-day free trial</span>
          </div>
        </div>
      </section>

      {/* Logos / Social Proof */}
      <section className="py-12 bg-background border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-center text-xs uppercase tracking-widest text-muted-foreground mb-6">
            Trusted by wellness businesses across 12 countries
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8 items-center justify-items-center opacity-60">
            {['Bloom Wellness', 'Serene Med Spa', 'Ward Clinic', 'Aura Studio', 'Balance Co.', 'Kōan Retreat'].map((name) => (
              <span key={name} className="text-sm font-medium text-muted-foreground tracking-wide">
                {name}
              </span>
            ))}
          </div>
        </div>
      </section>

      {featuredTenants.length > 0 && (
        <section id="directory" className="py-24 bg-background border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-12">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Directory</p>
                <h2 className="text-3xl sm:text-4xl font-light text-foreground leading-tight max-w-2xl">
                  Book directly with businesses <span className="font-semibold italic">powered by Book&amp;Earn</span>
                </h2>
              </div>
              <Link
                href="/directory"
                className="text-sm font-medium text-accent hover:text-accent/80 inline-flex items-center gap-1 group"
              >
                Browse the full directory
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredTenants.map((t) => (
                <Link
                  key={t.id}
                  href={`/business/${t.slug}`}
                  className="group bg-card border border-border rounded-2xl overflow-hidden hover:border-accent/50 hover:shadow-lg transition-all duration-300 flex flex-col"
                >
                  <div
                    className="h-28 flex items-center justify-center relative overflow-hidden"
                    style={{
                      background: t.og_image_url
                        ? `url(${t.og_image_url}) center/cover`
                        : `linear-gradient(135deg, ${t.primary_color ?? 'hsl(var(--primary))'}, ${t.accent_color ?? 'hsl(var(--accent))'})`,
                    }}
                  >
                    {!t.og_image_url && <div className="absolute inset-0 bg-black/10" />}
                    {t.logo_url ? (
                      <img
                        src={t.logo_url}
                        alt={t.name}
                        className="relative w-14 h-14 rounded-full bg-white object-cover border-4 border-white shadow-md"
                      />
                    ) : (
                      <div className="relative w-14 h-14 rounded-full bg-white flex items-center justify-center border-4 border-white shadow-md">
                        <Building2 className="w-5 h-5 text-primary" />
                      </div>
                    )}
                  </div>
                  <div className="p-6 flex-1 flex flex-col">
                    <h3 className="text-lg font-semibold text-foreground group-hover:text-accent transition-colors leading-tight mb-1">
                      {t.name}
                    </h3>
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-3">
                      {humanizeBusinessType(t.business_type)}
                    </p>
                    <p className="text-sm text-muted-foreground leading-relaxed flex-1 line-clamp-2">
                      {t.seo_description?.trim() || `Book online with ${t.name}.`}
                    </p>
                    <span className="mt-4 text-sm text-accent font-medium inline-flex items-center gap-1 group-hover:gap-2 transition-all">
                      Visit storefront <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Features */}
      <section id="features" className="py-24 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">What&rsquo;s Inside</p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-foreground mb-4 leading-tight">
              Everything you need. <span className="font-semibold">Nothing you don&rsquo;t.</span>
            </h2>
            <p className="text-muted-foreground text-base leading-relaxed">
              Six pillars that replace the tangle of tools most centers rely on today.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="group bg-card border border-border rounded-2xl p-6 hover:border-accent/40 hover:shadow-lg transition-all duration-300"
              >
                <div className="w-11 h-11 rounded-xl bg-accent/10 flex items-center justify-center mb-4 group-hover:bg-accent/20 transition-colors">
                  <feature.icon className="w-5 h-5 text-accent" />
                </div>
                <h3 className="text-lg font-semibold text-foreground mb-2">{feature.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Product Showcase */}
      <section className="py-24 spa-gradient">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Client Experience</p>
              <h2 className="text-3xl sm:text-4xl font-light text-foreground mb-4 leading-tight">
                A booking flow your clients <span className="font-semibold">want to use.</span>
              </h2>
              <p className="text-muted-foreground text-base leading-relaxed mb-8">
                Every step of the client journey &mdash; from first booking to VIP membership &mdash; is crafted to feel effortless. No downloads, no logins that go nowhere, no clunky forms.
              </p>
              <ul className="space-y-4 mb-8">
                {[
                  { icon: Zap, text: 'Book in under 60 seconds on any device' },
                  { icon: Gift, text: 'Automatic loyalty points and referral rewards' },
                  { icon: Crown, text: 'Membership benefits applied at checkout' },
                  { icon: ShieldCheck, text: 'Secure payments, gift cards, and packages' },
                ].map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-start gap-3 text-sm text-foreground">
                    <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-accent" />
                    </div>
                    <span className="pt-1.5">{text}</span>
                  </li>
                ))}
              </ul>
              <Button asChild variant="outline" className="border-accent text-accent hover:bg-accent hover:text-accent-foreground">
                <Link href="/booking">
                  See the client-side flow
                  <ChevronRight className="ml-1 w-4 h-4" />
                </Link>
              </Button>
            </div>
            <div className="relative">
              <div className="absolute inset-0 bg-accent/10 rounded-3xl rotate-3" />
              <div className="relative bg-card border border-border rounded-3xl overflow-hidden shadow-2xl">
                <Image
                  src="https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=1200&q=85"
                  alt="Client booking experience"
                  width={800}
                  height={600}
                  className="w-full h-auto object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Owner Dashboard Showcase */}
      <section className="py-24 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="relative order-2 lg:order-1">
              <div className="absolute inset-0 bg-primary/10 rounded-3xl -rotate-3" />
              <div className="relative bg-card border border-border rounded-3xl overflow-hidden shadow-2xl">
                <Image
                  src="https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1200&q=85"
                  alt="Owner admin dashboard"
                  width={800}
                  height={600}
                  className="w-full h-auto object-cover"
                />
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Owner Dashboard</p>
              <h2 className="text-3xl sm:text-4xl font-light text-foreground mb-4 leading-tight">
                Run your business <span className="font-semibold">from one screen.</span>
              </h2>
              <p className="text-muted-foreground text-base leading-relaxed mb-8">
                No more juggling spreadsheets, WhatsApp, and paper calendars. Everything your team needs to run the front desk lives in one clean, fast admin panel.
              </p>
              <div className="grid grid-cols-2 gap-4 mb-8">
                {[
                  { icon: Calendar, label: 'Booking Calendar' },
                  { icon: Users, label: 'Customer CRM' },
                  { icon: Crown, label: 'Memberships' },
                  { icon: BarChart3, label: 'Live Analytics' },
                  { icon: Gift, label: 'Gift Cards' },
                  { icon: TrendingUp, label: 'Promo Campaigns' },
                ].map(({ icon: Icon, label }) => (
                  <div key={label} className="flex items-center gap-2.5 bg-secondary/60 rounded-lg px-3 py-2.5">
                    <Icon className="w-4 h-4 text-accent shrink-0" />
                    <span className="text-sm font-medium text-foreground">{label}</span>
                  </div>
                ))}
              </div>
              <Button asChild variant="outline" className="border-accent text-accent hover:bg-accent hover:text-accent-foreground">
                <Link href="/admin">
                  Tour the admin panel
                  <ChevronRight className="ml-1 w-4 h-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-24 bg-primary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Getting Started</p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-white mb-4 leading-tight">
              Live in less than <span className="font-semibold italic">a week.</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {steps.map((step) => (
              <div key={step.number} className="bg-white/5 border border-white/10 rounded-2xl p-8 backdrop-blur-sm">
                <p className="text-4xl font-light text-accent mb-4">{step.number}</p>
                <h3 className="text-xl font-semibold text-white mb-3">{step.title}</h3>
                <p className="text-sm text-white/70 leading-relaxed">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-24 spa-gradient">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Simple Pricing</p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-foreground mb-4 leading-tight">
              One flat monthly price. <span className="font-semibold">No transaction fees.</span>
            </h2>
            <p className="text-muted-foreground text-base leading-relaxed">
              Every plan includes unlimited bookings and free onboarding. Cancel anytime.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {pricing.map((tier) => (
              <div
                key={tier.name}
                className={`relative bg-card border rounded-2xl p-8 flex flex-col ${
                  tier.featured
                    ? 'border-accent shadow-xl md:scale-105'
                    : 'border-border'
                }`}
              >
                {tier.featured && (
                  <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 bg-accent text-accent-foreground text-[10px] tracking-widest uppercase">
                    Most Popular
                  </Badge>
                )}
                <h3 className="text-xl font-semibold text-foreground mb-1">{tier.name}</h3>
                <p className="text-sm text-muted-foreground mb-6 min-h-[40px]">{tier.description}</p>
                <div className="mb-6">
                  {tier.price !== null ? (
                    <>
                      <span className="text-4xl font-light text-foreground">${tier.price}</span>
                      <span className="text-sm text-muted-foreground">{tier.priceLabel}</span>
                    </>
                  ) : (
                    <span className="text-4xl font-light text-foreground">{tier.priceLabel}</span>
                  )}
                </div>
                <ul className="space-y-3 mb-8 flex-1">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-foreground">
                      <Check className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{feature}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  asChild
                  className={
                    tier.featured
                      ? 'bg-accent text-accent-foreground hover:bg-accent/90 w-full h-11'
                      : 'bg-primary text-primary-foreground hover:bg-primary/90 w-full h-11'
                  }
                >
                  <Link href="#demo">{tier.cta}</Link>
                </Button>
              </div>
            ))}
          </div>
          <p className="text-center text-xs text-muted-foreground mt-8">
            Need something bigger? <Link href="#demo" className="text-accent hover:underline">Talk to our sales team</Link>.
          </p>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-24 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Loved by Owners</p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-foreground mb-4 leading-tight">
              Real centers. <span className="font-semibold italic">Real growth.</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {testimonials.map((t) => (
              <div
                key={t.author}
                className="bg-card border border-border rounded-2xl p-6 flex flex-col"
              >
                <div className="flex items-center gap-1 mb-4">
                  {Array.from({ length: t.rating }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 text-accent fill-accent" />
                  ))}
                </div>
                <p className="text-sm text-foreground leading-relaxed mb-6 flex-1">&ldquo;{t.quote}&rdquo;</p>
                <Separator className="mb-4" />
                <div>
                  <p className="text-sm font-semibold text-foreground">{t.author}</p>
                  <p className="text-xs text-muted-foreground">{t.role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Demo Callout */}
      <section id="demo-tour" className="py-24 bg-primary">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Sparkles className="w-8 h-8 text-accent mx-auto mb-4" />
          <h2 className="text-3xl sm:text-4xl font-light text-white mb-4 leading-tight">
            Prefer to <span className="font-semibold italic">poke around first?</span>
          </h2>
          <p className="text-white/70 mb-8 max-w-lg mx-auto leading-relaxed">
            Explore the full Book&amp;Earn experience with our live demo environment. No sign-up required.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto">
            {[
              { href: '/booking', label: 'Client Booking Flow', icon: Calendar },
              { href: '/dashboard', label: 'Guest Dashboard', icon: Users },
              { href: '/admin', label: 'Owner Admin Panel', icon: BarChart3 },
            ].map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="group bg-white/5 border border-white/10 rounded-2xl p-6 hover:bg-white/10 hover:border-accent/40 transition-all"
              >
                <Icon className="w-6 h-6 text-accent mx-auto mb-3" />
                <p className="text-sm font-semibold text-white mb-1">{label}</p>
                <p className="text-xs text-accent flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  Explore <ArrowRight className="w-3 h-3" />
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Demo Request Form */}
      <section id="demo" className="py-24 spa-gradient">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Request a Demo</p>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-foreground mb-4 leading-tight">
                See Book&amp;Earn
                <span className="block font-semibold italic">tailored to your business.</span>
              </h2>
              <p className="text-muted-foreground text-base leading-relaxed mb-8">
                Book a 30-minute walkthrough with a product specialist. We&rsquo;ll show you exactly how Book&amp;Earn would work for your center &mdash; and answer every question you have.
              </p>
              <ul className="space-y-4">
                {[
                  { icon: Clock, text: '30-minute personalized walkthrough' },
                  { icon: ShieldCheck, text: 'No credit card. No sales pressure.' },
                  { icon: Zap, text: '14-day free trial if you decide to move forward' },
                  { icon: MessageSquare, text: 'Response within one business day' },
                ].map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-start gap-3 text-sm text-foreground">
                    <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-accent" />
                    </div>
                    <span className="pt-1.5">{text}</span>
                  </li>
                ))}
              </ul>
            </div>
            <DemoRequestForm />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-24 bg-background">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Common Questions</p>
            <h2 className="text-3xl sm:text-4xl font-light text-foreground leading-tight">
              Answers before <span className="font-semibold">you ask.</span>
            </h2>
          </div>
          <div className="space-y-3">
            {faqs.map((faq) => (
              <details
                key={faq.q}
                className="group bg-card border border-border rounded-xl px-5 py-4 open:border-accent/40 transition-colors"
              >
                <summary className="flex items-center justify-between cursor-pointer list-none">
                  <span className="text-sm font-semibold text-foreground pr-4">{faq.q}</span>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 transition-transform group-open:rotate-90" />
                </summary>
                <p className="text-sm text-muted-foreground leading-relaxed mt-3">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Contact / Final CTA */}
      <section id="contact" className="py-24 bg-primary">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-light text-white mb-4 leading-tight">
            Ready to modernize <span className="font-semibold italic">your center?</span>
          </h2>
          <p className="text-white/70 mb-8 max-w-lg mx-auto leading-relaxed">
            Join the growing community of wellness businesses using Book&amp;Earn to grow revenue, retention, and reputation.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button
              asChild
              size="lg"
              className="bg-accent text-accent-foreground hover:bg-accent/90 px-8 h-12 text-base font-medium"
            >
              <Link href="#demo">
                Request Your Free Demo
                <ArrowRight className="ml-2 w-4 h-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/40 text-white bg-white/10 hover:bg-white/20 hover:text-white backdrop-blur-sm px-8 h-12 text-base font-medium"
            >
              <a href="mailto:hello@bookandearn.com">Email hello@bookandearn.com</a>
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
