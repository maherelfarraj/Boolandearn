import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { StorefrontClient } from './storefront-client';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data } = await supabase
    .from('tenants')
    .select('name, seo_title, seo_description, og_image_url, logo_url')
    .eq('slug', params.slug)
    .maybeSingle();
  if (!data) return { title: 'Not found' };
  const title = data.seo_title?.trim() || `${data.name} — book online`;
  const description = data.seo_description?.trim() || `Book with ${data.name} in minutes.`;
  const image = data.og_image_url?.trim() || data.logo_url?.trim() || undefined;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: image ? [{ url: image }] : undefined,
      type: 'website',
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function StorefrontPage({ params }: { params: { slug: string } }) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, slug, name, legal_name, business_type, email, phone, website, logo_url, primary_color, accent_color, default_currency, timezone, landing_page_enabled')
    .eq('slug', params.slug)
    .maybeSingle();

  if (!tenant) notFound();

  const [branchesRes, servicesRes, staffRes, reviewsRes, portfolioRes, landingPageRes] = await Promise.all([
    supabase.from('branches')
      .select('id, name, address_line_1, address_line_2, city, region, postal_code, phone, email, latitude, longitude, timezone')
      .eq('tenant_id', tenant.id).eq('is_active', true).eq('booking_enabled', true)
      .order('created_at'),
    supabase.from('services')
      .select('id, name, description, duration_minutes, price, category, image_url')
      .eq('tenant_id', tenant.id).eq('online_booking_enabled', true)
      .order('category', { nullsFirst: false }).order('name'),
    supabase.from('staff')
      .select('id, name, bio, specialties, image_url')
      .eq('tenant_id', tenant.id).eq('is_active', true)
      .order('name'),
    supabase.from('reviews')
      .select('id, rating, comment, created_at, featured, user:profiles!reviews_user_id_fkey(full_name), service:services(name)')
      .eq('tenant_id', tenant.id).eq('status', 'approved')
      .order('featured', { ascending: false }).order('created_at', { ascending: false })
      .limit(24),
    supabase.from('portfolio_items')
      .select('id, image_url, caption, service_id, sort_order')
      .eq('tenant_id', tenant.id).eq('is_active', true)
      .order('sort_order').order('created_at', { ascending: false })
      .limit(24),
    supabase.from('tenant_landing_pages')
      .select('id, template_key, is_published, blocks, theme, seo_overrides')
      .eq('tenant_id', tenant.id)
      .eq('is_published', true)
      .maybeSingle(),
  ]);

  return (
    <StorefrontClient
      tenant={tenant as any}
      branches={(branchesRes.data ?? []) as any[]}
      services={(servicesRes.data ?? []) as any[]}
      staff={(staffRes.data ?? []) as any[]}
      reviews={(reviewsRes.data ?? []) as any[]}
      portfolio={(portfolioRes.data ?? []) as any[]}
      landingPage={(landingPageRes.data as any) ?? null}
    />
  );
}
