'use client';

import { ReactNode, useEffect, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { TenantProvider, useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { NotificationsBell } from '@/components/notifications-bell';
import {
  LayoutDashboard,
  Calendar,
  Settings,
  ChevronDown,
  LogOut,
  Building2,
  ShieldAlert,
  Check,
  Wrench,
  Users,
  Sparkles,
  UserCircle,
  MapPin,
  FileSpreadsheet,
  Receipt,
  BarChart3,
  Package,
  Megaphone,
  Wallet,
  Award,
  FileText,
  ClipboardList,
  Star,
  Images,
  Dumbbell,
  Crown,
  LayoutTemplate,
} from 'lucide-react';

const TENANT_NAV = [
  { key: 'dashboard', href: '', label: 'Dashboard', icon: LayoutDashboard, module: null },
  { key: 'bookings', href: '/bookings', label: 'Bookings', icon: Calendar, module: 'bookings' },
  { key: 'waitlist', href: '/waitlist', label: 'Waitlist', icon: ClipboardList, module: null },
  { key: 'pos', href: '/pos', label: 'POS', icon: Receipt, module: null },
  { key: 'services', href: '/services', label: 'Services', icon: Sparkles, module: 'services' },
  { key: 'equipment', href: '/equipment', label: 'Equipment', icon: Dumbbell, module: 'services' },
  { key: 'offers', href: '/offers', label: 'Offers', icon: Megaphone, module: null },
  { key: 'inventory', href: '/inventory', label: 'Inventory', icon: Package, module: null },
  { key: 'memberships', href: '/memberships', label: 'Memberships', icon: Crown, module: null },
  { key: 'landing_page', href: '/landing-page', label: 'Landing Page', icon: LayoutTemplate, module: null },
  { key: 'customers', href: '/customers', label: 'Customers', icon: Users, module: 'customers' },
  { key: 'reviews', href: '/reviews', label: 'Reviews', icon: Star, module: null },
  { key: 'portfolio', href: '/portfolio', label: 'Portfolio', icon: Images, module: null },
  { key: 'loyalty', href: '/loyalty', label: 'Loyalty', icon: Award, module: null },
  { key: 'marketing', href: '/marketing', label: 'Marketing', icon: Megaphone, module: null },
  { key: 'analytics', href: '/analytics', label: 'Analytics', icon: BarChart3, module: null },
  { key: 'reports', href: '/reports', label: 'Reports', icon: FileText, module: null },
  { key: 'staff', href: '/staff', label: 'Staff', icon: UserCircle, module: 'staff' },
  { key: 'commissions', href: '/commissions', label: 'Commissions', icon: Wallet, module: null },
  { key: 'team', href: '/team', label: 'Team', icon: Users, module: null },
  { key: 'data', href: '/data', label: 'Data', icon: FileSpreadsheet, module: null },
  { key: 'settings', href: '/settings', label: 'Settings', icon: Settings, module: null },
];

export default function TenantLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ slug: string }>();
  return (
    <TenantProvider tenantSlug={params.slug}>
      <TenantShell>{children}</TenantShell>
    </TenantProvider>
  );
}

function TenantShell({ children }: { children: ReactNode }) {
  const { ctx, tenants, loading, switchTenant, switchBranch } = useTenant();
  const params = useParams<{ slug: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) return;
      const { data } = await supabase.from('profiles').select('must_change_password').eq('id', uid).maybeSingle();
      if (data?.must_change_password) router.replace('/account/change-password');
    })();
  }, [router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 p-8">
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (!ctx) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-red-600" />
          </div>
          <h1 className="text-xl font-semibold text-neutral-900">No access to this tenant</h1>
          <p className="text-sm text-neutral-600">You&apos;re signed in, but this workspace isn&apos;t linked to your account.</p>
          <Link href="/" className="inline-flex items-center text-sm text-neutral-900 underline underline-offset-4">
            Back to Book&amp;Earn
          </Link>
        </div>
      </div>
    );
  }

  const base = `/t/${params.slug}`;
  const brandStyle = ctx.tenant.primary_color ? { color: ctx.tenant.primary_color } : undefined;

  return (
    <div className="min-h-screen flex bg-neutral-50">
      <aside className="w-64 border-r border-neutral-200 bg-white flex flex-col">
        <div className="relative border-b border-neutral-200">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="w-full px-4 py-4 flex items-center gap-3 hover:bg-neutral-50 transition text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-neutral-900 text-white flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] uppercase tracking-widest text-neutral-500">Workspace</p>
              <p className="text-sm font-semibold text-neutral-900 truncate" style={brandStyle}>
                {ctx.tenant.name}
              </p>
            </div>
            <ChevronDown className={`w-4 h-4 text-neutral-400 transition ${menuOpen ? 'rotate-180' : ''}`} />
          </button>
          {menuOpen && tenants.length > 0 && (
            <div className="absolute left-3 right-3 top-full mt-1 z-20 bg-white border border-neutral-200 rounded-xl shadow-xl overflow-hidden">
              <ul className="max-h-64 overflow-y-auto">
                {tenants.map((t) => (
                  <li key={t.tenantId}>
                    <button
                      onClick={() => { setMenuOpen(false); switchTenant(t.tenantSlug); }}
                      className={`w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-2 hover:bg-neutral-50 transition ${
                        t.tenantSlug === ctx.tenant.slug ? 'bg-neutral-50' : ''
                      }`}
                    >
                      <span className="text-neutral-900 truncate">{t.tenantName}</span>
                      {t.tenantSlug === ctx.tenant.slug && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="border-t border-neutral-100 p-2">
                <Link href="/onboarding" className="block px-2 py-2 text-xs text-neutral-500 hover:text-neutral-900 transition">
                  + Create a new workspace
                </Link>
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
          {TENANT_NAV.map((item) => {
            if (item.module && !ctx.enabledModules.includes(item.module)) return null;
            const href = `${base}${item.href}`;
            const active = pathname === href || (item.href && pathname.startsWith(href));
            const Icon = item.icon;
            return (
              <Link
                key={item.key}
                href={href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition ${
                  active
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-200 space-y-1">
          <Link href="/admin" className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition">
            <Wrench className="w-3.5 h-3.5" /> Classic admin
          </Link>
          {ctx.isPlatformAdmin && (
            <Link href="/platform" className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition">
              <ShieldAlert className="w-3.5 h-3.5" /> Platform
            </Link>
          )}
          <button
            onClick={async () => { await supabase.auth.signOut(); router.push('/'); }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <div className="h-14 border-b border-neutral-200 bg-white/80 backdrop-blur px-6 flex items-center justify-between">
          <div className="text-xs text-neutral-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {ctx.tenant.status === 'active' ? 'Live' : ctx.tenant.status.replace('_', ' ')}
            {ctx.plan && <span className="text-neutral-300">·</span>}
            {ctx.plan && <span>{ctx.plan.name} plan</span>}
          </div>
          <div className="flex items-center gap-3">
          {ctx.branch && (
            <div className="relative">
              <button
                onClick={() => setBranchMenuOpen((v) => !v)}
                className="text-xs text-neutral-600 hover:text-neutral-900 transition inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 hover:border-neutral-300 bg-white px-3 py-1.5"
              >
                <MapPin className="w-3.5 h-3.5 text-neutral-400" />
                <span>Branch:</span>
                <span className="text-neutral-900 font-medium">{ctx.branch.name}</span>
                {ctx.branches.length > 1 && <ChevronDown className={`w-3 h-3 text-neutral-400 transition ${branchMenuOpen ? 'rotate-180' : ''}`} />}
              </button>
              {branchMenuOpen && ctx.branches.length > 1 && (
                <div className="absolute right-0 top-full mt-1 z-20 min-w-[220px] bg-white border border-neutral-200 rounded-xl shadow-xl overflow-hidden">
                  <ul className="max-h-64 overflow-y-auto">
                    {ctx.branches.map((b) => (
                      <li key={b.id}>
                        <button
                          onClick={() => { setBranchMenuOpen(false); switchBranch(b.id); }}
                          className={`w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-2 hover:bg-neutral-50 transition ${
                            b.id === ctx.branch?.id ? 'bg-neutral-50' : ''
                          }`}
                        >
                          <div>
                            <p className="text-neutral-900 font-medium">{b.name}</p>
                            {b.city && <p className="text-[11px] text-neutral-500">{b.city}</p>}
                          </div>
                          {b.id === ctx.branch?.id && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          <NotificationsBell tenantId={ctx.tenantId} branchId={ctx.branchId ?? null} />
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
