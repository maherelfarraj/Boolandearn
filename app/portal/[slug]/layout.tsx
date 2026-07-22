'use client';

import { ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { LogOut, Building2, Home, ChevronRight } from 'lucide-react';

export default function PortalLayout({ children, params }: { children: ReactNode; params: { slug: string } }) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [tenant, setTenant] = useState<{ name: string; slug: string; logo_url: string | null; primary_color: string | null } | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push('/'); return; }
      setAuthed(true);
      const { data } = await supabase
        .from('tenants')
        .select('name, slug, logo_url, primary_color')
        .eq('slug', params.slug)
        .maybeSingle();
      if (!data) setNotFound(true);
      else setTenant(data);
      setChecking(false);
    })();
  }, [params.slug, router]);

  if (checking) {
    return <div className="min-h-screen bg-neutral-50 p-8"><Skeleton className="max-w-3xl h-96 rounded-2xl" /></div>;
  }

  if (notFound || !tenant) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-xl font-semibold text-neutral-900">Business not found</h1>
          <p className="text-sm text-neutral-500">The link you followed may be out of date.</p>
          <Link href="/" className="inline-flex items-center text-sm text-neutral-900 underline underline-offset-4">Back home</Link>
        </div>
      </div>
    );
  }

  if (!authed) return null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-neutral-50 to-white">
      <header className="border-b border-neutral-200 bg-white/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href={`/portal/${tenant.slug}`} className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-neutral-100 overflow-hidden flex items-center justify-center">
              {tenant.logo_url ? <img src={tenant.logo_url} alt="" className="w-full h-full object-cover" /> : <Building2 className="w-4 h-4 text-neutral-500" />}
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-widest text-neutral-500">Your account</p>
              <p className="text-sm font-semibold text-neutral-900 group-hover:text-neutral-700 transition" style={tenant.primary_color ? { color: tenant.primary_color } : undefined}>{tenant.name}</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <Link href={`/book/${tenant.slug}`} className="text-xs text-neutral-600 hover:text-neutral-900 transition inline-flex items-center gap-1 rounded-lg px-3 py-1.5 hover:bg-neutral-100">
              <Home className="w-3.5 h-3.5" /> Book again <ChevronRight className="w-3 h-3" />
            </Link>
            <button
              onClick={async () => { await supabase.auth.signOut(); router.push('/'); }}
              className="text-xs text-neutral-600 hover:text-neutral-900 transition inline-flex items-center gap-1 rounded-lg px-3 py-1.5 hover:bg-neutral-100"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-6 py-10">{children}</main>
    </div>
  );
}
