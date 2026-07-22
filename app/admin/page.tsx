'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format, startOfMonth, startOfToday, parseISO } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Booking, Service } from '@/lib/types';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Calendar,
  DollarSign,
  Users,
  TrendingUp,
  ArrowRight,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

interface Stats {
  todayBookings: number;
  monthlyRevenue: number;
  totalCustomers: number;
  upcomingCount: number;
}

interface RecentBooking extends Booking {
  service: Service;
  customerName: string;
}

export default function AdminOverviewPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const today = format(startOfToday(), 'yyyy-MM-dd');
      const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');

      const [
        { count: todayCount },
        { data: revenueData },
        { count: customerCount },
        { count: upcomingCount },
        { data: bookingsData },
        { data: profilesData },
      ] = await Promise.all([
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('booking_date', today),
        supabase.from('bookings').select('total_price').gte('created_at', monthStart).in('status', ['confirmed', 'completed']),
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('status', 'confirmed').gt('booking_date', today),
        supabase.from('bookings').select('*, service:services(*)').order('created_at', { ascending: false }).limit(8),
        supabase.from('profiles').select('id, full_name'),
      ]);

      const monthlyRevenue = (revenueData ?? []).reduce((s, b) => s + Number(b.total_price), 0);

      const profileMap = new Map((profilesData ?? []).map((p) => [p.id, p.full_name ?? 'Guest']));

      const recent: RecentBooking[] = (bookingsData ?? []).map((b) => ({
        ...b,
        customerName: profileMap.get(b.user_id) ?? 'Guest',
      })) as RecentBooking[];

      setStats({
        todayBookings: todayCount ?? 0,
        monthlyRevenue,
        totalCustomers: customerCount ?? 0,
        upcomingCount: upcomingCount ?? 0,
      });
      setRecentBookings(recent);
      setLoading(false);
    }
    load();
  }, []);

  const statCards = [
    {
      label: "Today's Bookings",
      value: stats?.todayBookings ?? 0,
      icon: Calendar,
      color: 'bg-blue-50 text-blue-600',
      format: (v: number) => v.toString(),
    },
    {
      label: 'Revenue This Month',
      value: stats?.monthlyRevenue ?? 0,
      icon: DollarSign,
      color: 'bg-green-50 text-green-600',
      format: (v: number) => `$${v.toFixed(0)}`,
    },
    {
      label: 'Total Customers',
      value: stats?.totalCustomers ?? 0,
      icon: Users,
      color: 'bg-amber-50 text-amber-600',
      format: (v: number) => v.toString(),
    },
    {
      label: 'Upcoming Appointments',
      value: stats?.upcomingCount ?? 0,
      icon: TrendingUp,
      color: 'bg-rose-50 text-rose-600',
      format: (v: number) => v.toString(),
    },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-foreground">Overview</h1>
        <p className="text-sm text-muted-foreground mt-1">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        {statCards.map((card) => (
          <div key={card.label} className="bg-card border border-border rounded-2xl p-5">
            <div className="flex items-start justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${card.color}`}>
                <card.icon className="w-4 h-4" />
              </div>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <p className="text-2xl font-bold text-foreground">{card.format(card.value)}</p>
            )}
          </div>
        ))}
      </div>

      {/* Recent Bookings */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between border-b border-border">
          <h2 className="font-semibold text-foreground text-sm">Recent Bookings</h2>
          <Button asChild variant="ghost" size="sm" className="text-accent hover:text-accent text-xs">
            <Link href="/admin/bookings">
              View all <ArrowRight className="ml-1 w-3 h-3" />
            </Link>
          </Button>
        </div>

        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-20 ml-auto" />
              </div>
            ))}
          </div>
        ) : recentBookings.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">No bookings yet.</div>
        ) : (
          <div className="divide-y divide-border">
            {recentBookings.map((b) => (
              <div key={b.id} className="flex items-center gap-4 px-5 py-3 hover:bg-secondary/30 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{b.customerName}</p>
                  <p className="text-xs text-muted-foreground">{b.service?.name}</p>
                </div>
                <div className="hidden sm:flex items-center gap-1 text-xs text-muted-foreground">
                  <Calendar className="w-3 h-3" />
                  {format(parseISO(b.booking_date), 'MMM d')}
                  <Clock className="w-3 h-3 ml-2" />
                  {b.time_slot}
                </div>
                <StatusBadge status={b.status} />
                <span className="text-sm font-semibold text-foreground ml-2">${Number(b.total_price).toFixed(2)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    confirmed: { label: 'Confirmed', className: 'bg-green-100 text-green-700' },
    cancelled: { label: 'Cancelled', className: 'bg-red-100 text-red-700' },
    completed: { label: 'Completed', className: 'bg-blue-100 text-blue-700' },
  };
  const cfg = map[status] ?? map.confirmed;
  return (
    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${cfg.className}`}>
      {cfg.label}
    </span>
  );
}
