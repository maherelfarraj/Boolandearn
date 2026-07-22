'use client';

import { ReactNode, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import {
  LayoutDashboard,
  Building2,
  Package,
  CreditCard,
  Globe,
  ShieldAlert,
  Activity,
  FileText,
  LogOut,
  ArrowLeft,
} from 'lucide-react';

const NAV = [
  { href: '/platform', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { href: '/platform/tenants', label: 'Tenants', icon: Building2 },
  { href: '/platform/plans', label: 'Plans', icon: Package },
  { href: '/platform/subscriptions', label: 'Subscriptions', icon: CreditCard },
  { href: '/platform/domains', label: 'Domains', icon: Globe },
  { href: '/platform/audit', label: 'Audit', icon: FileText },
  { href: '/platform/system-health', label: 'Health', icon: Activity },
];

export default function PlatformLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) { router.push('/'); return; }
    (async () => {
      const [{ data }, { data: prof }] = await Promise.all([
        supabase.from('platform_admins').select('id').eq('profile_id', user.id).maybeSingle(),
        supabase.from('profiles').select('must_change_password').eq('id', user.id).maybeSingle(),
      ]);
      if (prof?.must_change_password) { router.replace('/account/change-password'); return; }
      setIsAdmin(!!data);
    })();
  }, [user, loading, router]);

  if (loading || isAdmin === null) {
    return <div className="min-h-screen bg-neutral-950 p-8"><Skeleton className="h-96 rounded-2xl bg-white/5" /></div>;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-red-400" />
          </div>
          <h1 className="text-xl font-semibold text-white">Platform access required</h1>
          <p className="text-sm text-white/60">This portal is restricted to Book&amp;Earn platform administrators.</p>
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition">
            <ArrowLeft className="w-4 h-4" /> Back to Book&amp;Earn
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-neutral-950 text-white">
      <aside className="w-64 border-r border-white/10 flex flex-col bg-neutral-950/80 backdrop-blur">
        <div className="px-5 py-6 border-b border-white/10">
          <p className="text-[10px] uppercase tracking-[0.2em] text-white/40">Platform</p>
          <p className="text-lg font-semibold text-white mt-1">Book<span className="text-amber-400">&amp;</span>Earn</p>
        </div>
        <nav className="flex-1 py-3 px-2 space-y-0.5">
          {NAV.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition ${
                  active ? 'bg-white/10 text-white' : 'text-white/60 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-1">
          <Link href="/" className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-white/60 hover:text-white hover:bg-white/5 transition">
            <ArrowLeft className="w-3.5 h-3.5" /> Exit platform
          </Link>
          <button
            onClick={async () => { await supabase.auth.signOut(); router.push('/'); }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-white/60 hover:text-white hover:bg-white/5 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
