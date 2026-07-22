import Link from 'next/link';
import { createClient } from '@supabase/supabase-js';
import type { Metadata } from 'next';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import { Badge } from '@/components/ui/badge';
import { Building2, MapPin, ArrowRight, Search } from 'lucide-react';
import DirectoryFilter from './directory-filter';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Business Directory — Book&Earn',
  description: 'Discover and book with wellness businesses, spas, clinics, and studios powered by Book&Earn.',
  openGraph: {
    title: 'Business Directory — Book&Earn',
    description: 'Discover and book with wellness businesses powered by Book&Earn.',
    type: 'website',
  },
};

type Tenant = {
  id: string;
  slug: string;
  name: string;
  business_type: string | null;
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  seo_description: string | null;
  og_image_url: string | null;
};

function humanizeBusinessType(type: string | null): string {
  if (!type) return 'Wellness';
  return type
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: { q?: string; type?: string };
}) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );

  const { data: tenantsData, error } = await supabase
    .from('tenants')
    .select('id, slug, name, business_type, logo_url, primary_color, accent_color, seo_description, og_image_url')
    .in('status', ['active', 'trial'])
    .eq('launch_status', 'live')
    .is('deleted_at', null)
    .order('name');

  const tenants: Tenant[] = (tenantsData ?? []) as Tenant[];

  const q = (searchParams.q ?? '').trim().toLowerCase();
  const typeFilter = (searchParams.type ?? '').trim().toLowerCase();

  const filtered = tenants.filter((t) => {
    if (q) {
      const hay = `${t.name} ${t.business_type ?? ''} ${t.seo_description ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (typeFilter && (t.business_type ?? '').toLowerCase() !== typeFilter) return false;
    return true;
  });

  const businessTypes = Array.from(
    new Set(
      tenants
        .map((t) => t.business_type)
        .filter((v): v is string => Boolean(v && v.trim())),
    ),
  ).sort();

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <section className="pt-32 pb-12 spa-gradient border-b border-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent mb-3">Directory</p>
          <h1 className="text-4xl sm:text-5xl font-light text-foreground mb-3 leading-tight">
            Find and book with <span className="font-semibold italic">wellness businesses</span>
          </h1>
          <p className="text-muted-foreground text-base leading-relaxed max-w-2xl">
            Every business on Book&amp;Earn manages bookings, memberships, and loyalty on our platform.
            Browse below and book directly with the ones near you.
          </p>
        </div>
      </section>

      <section className="py-10 border-b border-border bg-background">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <DirectoryFilter
            initialQuery={searchParams.q ?? ''}
            initialType={searchParams.type ?? ''}
            businessTypes={businessTypes}
          />
        </div>
      </section>

      <section className="py-16 bg-background">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {error ? (
            <div className="text-center py-24">
              <p className="text-muted-foreground">We couldn&rsquo;t load the directory right now. Please try again shortly.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-24">
              <div className="w-16 h-16 rounded-full bg-secondary/60 flex items-center justify-center mx-auto mb-4">
                <Search className="w-6 h-6 text-muted-foreground" />
              </div>
              <p className="text-lg font-semibold text-foreground mb-2">
                {tenants.length === 0 ? 'No businesses yet' : 'No matches found'}
              </p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                {tenants.length === 0
                  ? 'The first wellness businesses will appear here as they launch on Book&Earn.'
                  : 'Try clearing your filters or searching for something else.'}
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground mb-6">
                Showing <span className="font-semibold text-foreground">{filtered.length}</span>{' '}
                {filtered.length === 1 ? 'business' : 'businesses'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filtered.map((t) => (
                  <Link
                    key={t.id}
                    href={`/business/${t.slug}`}
                    className="group bg-card border border-border rounded-2xl overflow-hidden hover:border-accent/50 hover:shadow-lg transition-all duration-300 flex flex-col"
                  >
                    <div
                      className="h-32 flex items-center justify-center relative overflow-hidden"
                      style={{
                        background: t.og_image_url
                          ? `url(${t.og_image_url}) center/cover`
                          : `linear-gradient(135deg, ${t.primary_color ?? 'hsl(var(--primary))'}, ${t.accent_color ?? 'hsl(var(--accent))'})`,
                      }}
                    >
                      {!t.og_image_url && (
                        <div className="absolute inset-0 bg-black/10" />
                      )}
                      {t.logo_url ? (
                        <img
                          src={t.logo_url}
                          alt={t.name}
                          className="relative w-16 h-16 rounded-full bg-white object-cover border-4 border-white shadow-md"
                        />
                      ) : (
                        <div className="relative w-16 h-16 rounded-full bg-white flex items-center justify-center border-4 border-white shadow-md">
                          <Building2 className="w-6 h-6 text-primary" />
                        </div>
                      )}
                    </div>
                    <div className="p-6 flex-1 flex flex-col">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <h3 className="text-lg font-semibold text-foreground group-hover:text-accent transition-colors leading-tight">
                          {t.name}
                        </h3>
                      </div>
                      <Badge variant="secondary" className="w-fit mb-3 text-[10px] tracking-widest uppercase">
                        {humanizeBusinessType(t.business_type)}
                      </Badge>
                      <p className="text-sm text-muted-foreground leading-relaxed flex-1 line-clamp-3">
                        {t.seo_description?.trim() || `Book online with ${t.name} in minutes.`}
                      </p>
                      <div className="mt-4 pt-4 border-t border-border/60 flex items-center justify-between text-sm">
                        <span className="text-muted-foreground flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5" />
                          View storefront
                        </span>
                        <span className="text-accent font-medium flex items-center gap-1 group-hover:gap-2 transition-all">
                          Visit <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="py-24 bg-primary">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-3xl sm:text-4xl font-light text-white mb-4 leading-tight">
            Run a wellness business? <span className="font-semibold italic">List yours here.</span>
          </h2>
          <p className="text-white/70 mb-8 max-w-lg mx-auto leading-relaxed">
            Join the growing community of spas, clinics, and studios using Book&amp;Earn to run bookings, memberships, and loyalty.
          </p>
          <Link
            href="/#demo"
            className="inline-flex items-center gap-2 bg-accent text-accent-foreground hover:bg-accent/90 px-8 h-12 rounded-md text-base font-medium transition-colors"
          >
            Get Listed <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
}
