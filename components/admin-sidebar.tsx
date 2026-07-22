'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Sparkles,
  Users,
  Leaf,
  ArrowLeft,
  ChevronRight,
  BarChart2,
  UserCog,
  CalendarOff,
  BellRing,
  Gift,
  Package,
  Star,
  Percent,
  Zap,
  Crown,
  DoorOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/auth-context';
import { Separator } from '@/components/ui/separator';

const navSections = [
  {
    label: 'Overview',
    items: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
      { href: '/admin/analytics', label: 'Analytics', icon: BarChart2 },
    ],
  },
  {
    label: 'Operations',
    items: [
      { href: '/admin/schedule', label: 'Schedule', icon: CalendarDays },
      { href: '/admin/calendar', label: 'Weekly Calendar', icon: Calendar },
      { href: '/admin/bookings', label: 'Bookings', icon: Calendar },
      { href: '/admin/availability', label: 'Availability', icon: CalendarOff },
      { href: '/admin/waitlist', label: 'Waitlist', icon: BellRing },
      { href: '/admin/staff', label: 'Staff', icon: UserCog },
      { href: '/admin/rooms', label: 'Rooms', icon: DoorOpen },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { href: '/admin/services', label: 'Services', icon: Sparkles },
      { href: '/admin/packages', label: 'Packages', icon: Package },
      { href: '/admin/addons', label: 'Add-ons', icon: Zap },
      { href: '/admin/promo-codes', label: 'Promo Codes', icon: Percent },
      { href: '/admin/memberships', label: 'Memberships', icon: Crown },
    ],
  },
  {
    label: 'Customers',
    items: [
      { href: '/admin/customers', label: 'Customers', icon: Users },
      { href: '/admin/reviews', label: 'Reviews', icon: Star },
      { href: '/admin/gift-cards', label: 'Gift Cards', icon: Gift },
    ],
  },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const { profile } = useAuth();

  function isActive(href: string, exact?: boolean) {
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  }

  return (
    <aside className="w-60 shrink-0 bg-primary flex flex-col h-full border-r border-white/10">
      {/* Brand */}
      <div className="px-5 py-5 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
          <Leaf className="w-4 h-4 text-accent" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white leading-none">Book&amp;Earn</p>
          <p className="text-[10px] text-white/40 uppercase tracking-widest mt-0.5">Admin</p>
        </div>
      </div>

      <Separator className="bg-white/10" />

      {/* Nav */}
      <nav className="flex-1 px-3 py-3 overflow-y-auto space-y-4">
        {navSections.map((section) => (
          <div key={section.label}>
            <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-white/30 px-3 mb-1">{section.label}</p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active = isActive(item.href, 'exact' in item ? item.exact : undefined);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all group',
                      active
                        ? 'bg-accent/20 text-accent'
                        : 'text-white/60 hover:text-white hover:bg-white/8'
                    )}
                  >
                    <item.icon className={cn('w-4 h-4 shrink-0', active ? 'text-accent' : 'text-white/40 group-hover:text-white/80')} />
                    {item.label}
                    {active && <ChevronRight className="w-3 h-3 ml-auto text-accent/60" />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <Separator className="bg-white/10" />

      {/* Back to site + user */}
      <div className="px-3 py-4 space-y-1">
        <Link
          href="/"
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:text-white hover:bg-white/8 transition-all"
        >
          <ArrowLeft className="w-4 h-4 shrink-0 text-white/40" />
          Back to Site
        </Link>
        <div className="flex items-center gap-2.5 px-3 py-2.5 mt-1">
          <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center text-xs font-semibold text-accent shrink-0">
            {(profile?.full_name ?? 'A')[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-white/80 truncate">{profile?.full_name ?? 'Admin'}</p>
            <p className="text-[10px] text-white/40">Administrator</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
