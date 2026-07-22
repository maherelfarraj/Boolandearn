import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { GiftCardClient } from './gift-card-client';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data } = await supabase
    .from('tenants')
    .select('name, logo_url')
    .eq('slug', params.slug)
    .maybeSingle();
  if (!data) return { title: 'Gift Card' };
  return { title: `${data.name} — Gift Cards` };
}

export default async function GiftCardPage({ params }: { params: { slug: string } }) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, slug, name, logo_url, primary_color, accent_color, default_currency')
    .eq('slug', params.slug)
    .maybeSingle();

  if (!tenant) notFound();

  return <GiftCardClient tenant={tenant as any} />;
}
