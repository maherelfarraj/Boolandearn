'use client';

import { useEffect, useState } from 'react';
import { format, subDays, startOfDay, parseISO, eachDayOfInterval } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { TrendingUp, Clock, Layers } from 'lucide-react';

interface DailyRevenue {
  date: string;
  revenue: number;
  bookings: number;
}

interface ServiceBreakdown {
  name: string;
  bookings: number;
  revenue: number;
}

interface HourBreakdown {
  hour: string;
  bookings: number;
}

interface AnalyticsData {
  dailyRevenue: DailyRevenue[];
  serviceBreakdown: ServiceBreakdown[];
  peakHours: HourBreakdown[];
  totalRevenue: number;
  totalBookings: number;
  avgBookingValue: number;
}

const ACCENT = '#b08c6b';
const ACCENT_LIGHT = 'rgba(176,140,107,0.15)';

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const thirtyDaysAgo = format(subDays(new Date(), 29), 'yyyy-MM-dd');

      const { data: bookings } = await supabase
        .from('bookings')
        .select('booking_date, time_slot, total_price, status, service:services(name)')
        .gte('booking_date', thirtyDaysAgo)
        .in('status', ['confirmed', 'completed']);

      if (!bookings) {
        setLoading(false);
        return;
      }

      // Daily revenue — fill every day in range with 0s
      const interval = eachDayOfInterval({
        start: subDays(new Date(), 29),
        end: new Date(),
      });

      const dayMap = new Map<string, { revenue: number; bookings: number }>();
      for (const d of interval) {
        dayMap.set(format(d, 'yyyy-MM-dd'), { revenue: 0, bookings: 0 });
      }

      for (const b of bookings) {
        const key = b.booking_date;
        const existing = dayMap.get(key);
        if (existing) {
          existing.revenue += Number(b.total_price);
          existing.bookings += 1;
        }
      }

      const dailyRevenue: DailyRevenue[] = Array.from(dayMap.entries()).map(([date, v]) => ({
        date: format(parseISO(date), 'MMM d'),
        revenue: v.revenue,
        bookings: v.bookings,
      }));

      // Service breakdown
      const serviceMap = new Map<string, { bookings: number; revenue: number }>();
      for (const b of bookings) {
        const svc = b.service as unknown as { name: string } | { name: string }[] | null;
        const name = Array.isArray(svc) ? (svc[0]?.name ?? 'Unknown') : (svc?.name ?? 'Unknown');
        const existing = serviceMap.get(name) ?? { bookings: 0, revenue: 0 };
        existing.bookings += 1;
        existing.revenue += Number(b.total_price);
        serviceMap.set(name, existing);
      }

      const serviceBreakdown: ServiceBreakdown[] = Array.from(serviceMap.entries())
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.bookings - a.bookings)
        .slice(0, 8);

      // Peak hours
      const hourMap = new Map<string, number>();
      for (const b of bookings) {
        const slot = b.time_slot;
        hourMap.set(slot, (hourMap.get(slot) ?? 0) + 1);
      }

      const allSlots = [
        '9:00 AM','10:00 AM','11:00 AM','12:00 PM',
        '1:00 PM','2:00 PM','3:00 PM','4:00 PM',
        '5:00 PM','6:00 PM','7:00 PM',
      ];

      const peakHours: HourBreakdown[] = allSlots.map((h) => ({
        hour: h,
        bookings: hourMap.get(h) ?? 0,
      }));

      const totalRevenue = bookings.reduce((s, b) => s + Number(b.total_price), 0);
      const totalBookings = bookings.length;

      setData({
        dailyRevenue,
        serviceBreakdown,
        peakHours,
        totalRevenue,
        totalBookings,
        avgBookingValue: totalBookings > 0 ? totalRevenue / totalBookings : 0,
      });
      setLoading(false);
    }
    load();
  }, []);

  const summaryCards = [
    {
      label: '30-Day Revenue',
      value: data ? `$${data.totalRevenue.toFixed(0)}` : '—',
      icon: TrendingUp,
      color: 'bg-green-50 text-green-600',
    },
    {
      label: '30-Day Bookings',
      value: data ? data.totalBookings.toString() : '—',
      icon: Layers,
      color: 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Avg. Booking Value',
      value: data ? `$${data.avgBookingValue.toFixed(0)}` : '—',
      icon: Clock,
      color: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-foreground">Analytics</h1>
        <p className="text-sm text-muted-foreground mt-1">Last 30 days — confirmed &amp; completed bookings</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        {summaryCards.map((card) => (
          <div key={card.label} className="bg-card border border-border rounded-2xl p-5">
            <div className="flex items-start justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${card.color}`}>
                <card.icon className="w-4 h-4" />
              </div>
            </div>
            {loading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p className="text-2xl font-bold text-foreground">{card.value}</p>
            )}
          </div>
        ))}
      </div>

      {/* Revenue over time */}
      <div className="bg-card border border-border rounded-2xl p-6 mb-6">
        <h2 className="text-sm font-semibold text-foreground mb-5">Revenue Over Time</h2>
        {loading ? (
          <Skeleton className="h-52 w-full" />
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={data?.dailyRevenue ?? []} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={ACCENT} stopOpacity={0.25} />
                  <stop offset="95%" stopColor={ACCENT} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={false}
                interval={4}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `$${v}`}
              />
              <Tooltip
                contentStyle={{
                  background: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(value: number) => [`$${value.toFixed(0)}`, 'Revenue']}
                labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 600 }}
                cursor={{ stroke: ACCENT, strokeWidth: 1, strokeDasharray: '4 2' }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke={ACCENT}
                strokeWidth={2}
                fill="url(#revenueGradient)"
                dot={false}
                activeDot={{ r: 4, fill: ACCENT, stroke: 'hsl(var(--card))', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bookings by service */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-foreground mb-5">Bookings by Service</h2>
          {loading ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={data?.serviceBreakdown ?? []}
                layout="vertical"
                margin={{ top: 0, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  width={110}
                />
                <Tooltip
                  contentStyle={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: number) => [value, 'Bookings']}
                  labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 600 }}
                  cursor={{ fill: ACCENT_LIGHT }}
                />
                <Bar dataKey="bookings" fill={ACCENT} radius={[0, 4, 4, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Peak hours */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-foreground mb-5">Peak Hours</h2>
          {loading ? (
            <Skeleton className="h-52 w-full" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={data?.peakHours ?? []}
                margin={{ top: 4, right: 4, left: -24, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="hour"
                  tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  angle={-35}
                  textAnchor="end"
                  height={40}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    background: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: number) => [value, 'Bookings']}
                  labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 600 }}
                  cursor={{ fill: ACCENT_LIGHT }}
                />
                <Bar dataKey="bookings" fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
