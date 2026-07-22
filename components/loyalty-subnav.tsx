'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Settings, Zap, Gift, Crown, Flame, Award,
  Users, Coins, TrendingUp, Bell, FileText, ShieldAlert, ScrollText,
  Target, Heart, Share2, Star, Gamepad2, Repeat, ArrowLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const LOYALTY_NAV = [
  { href: '', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { href: '/settings', label: 'Program Settings', icon: Settings },
  { href: '/earning-rules', label: 'Earning Rules', icon: Zap },
  { href: '/rewards', label: 'Reward Catalog', icon: Gift },
  { href: '/tiers', label: 'Membership Tiers', icon: Crown },
  { href: '/challenges', label: 'Challenges & Streaks', icon: Target },
  { href: '/streaks', label: 'Streaks', icon: Flame },
  { href: '/badges', label: 'Badges', icon: Award },
  { href: '/referrals', label: 'Referrals', icon: Share2 },
  { href: '/reviews', label: 'Reviews & Social', icon: Star },
  { href: '/transfers', label: 'Point Transfers', icon: Repeat },
  { href: '/retention', label: 'Retention Campaigns', icon: Heart },
  { href: '/games', label: 'Games & Gamification', icon: Gamepad2 },
  { href: '/members', label: 'Member Accounts', icon: Users },
  { href: '/ledger', label: 'Points Transactions', icon: Coins },
  { href: '/redemptions', label: 'Redemption Requests', icon: Gift },
  { href: '/analytics', label: 'Loyalty Analytics', icon: TrendingUp },
  { href: '/liability', label: 'Liability & Economics', icon: TrendingUp },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/templates', label: 'Templates', icon: FileText },
  { href: '/fraud', label: 'Fraud & Exceptions', icon: ShieldAlert },
  { href: '/audit', label: 'Audit Log', icon: ScrollText },
];

export function LoyaltySubnav({ baseHref }: { baseHref: string }) {
  const pathname = usePathname();

  function isActive(href: string, exact?: boolean) {
    const full = `${baseHref}${href}`;
    if (exact) return pathname === full;
    if (href === '') return pathname === baseHref;
    return pathname.startsWith(full);
  }

  return (
    <div className="border-b border-neutral-200 bg-white sticky top-0 z-30">
      <div className="px-6 py-3 flex items-center gap-2 overflow-x-auto">
        <Link
          href={baseHref}
          className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-900 transition shrink-0 mr-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Loyalty
        </Link>
        <span className="text-neutral-200 shrink-0">|</span>
        {LOYALTY_NAV.map((item) => {
          const active = isActive(item.href, item.exact);
          const Icon = item.icon;
          return (
            <Link
              key={item.href || 'dashboard'}
              href={`${baseHref}${item.href}`}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0',
                active
                  ? 'bg-neutral-900 text-white'
                  : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
