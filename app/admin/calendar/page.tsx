'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  format,
  startOfWeek,
  addDays,
  subDays,
  parseISO,
  isSameDay,
  addWeeks,
  subWeeks,
  startOfToday,
} from 'date-fns';
import { supabase } from '@/lib/supabase';
import { TIME_SLOTS } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ChevronLeft, ChevronRight, CalendarDays, User, Clock, DollarSign } from 'lucide-react';
import Link from 'next/link';

interface CalendarBooking {
  id: string;
  booking_date: string;
  time_slot: string;
  status: string;
  total_price: number;
  service?: { name: string };
  customerName: string;
  staff_id: string | null;
}

const statusStyle: Record<string, string> = {
  confirmed: 'bg-emerald-100 border-emerald-300 text-emerald-800',
  completed: 'bg-blue-100 border-blue-300 text-blue-800',
  cancelled: 'bg-red-100 border-red-200 text-red-700 opacity-60',
  pending: 'bg-amber-100 border-amber-300 text-amber-800',
  awaiting_payment: 'bg-orange-100 border-orange-300 text-orange-800',
  no_show: 'bg-neutral-200 border-neutral-300 text-neutral-700 opacity-60',
};

export default function AdminCalendarPage() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(startOfToday(), { weekStartsOn: 1 }));
  const [bookings, setBookings] = useState<CalendarBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<CalendarBooking | null>(null);

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const load = useCallback(async () => {
    setLoading(true);
    const from = format(weekStart, 'yyyy-MM-dd');
    const to = format(addDays(weekStart, 6), 'yyyy-MM-dd');

    const [{ data: bData }, { data: profiles }] = await Promise.all([
      supabase
        .from('bookings')
        .select('id, booking_date, time_slot, status, total_price, staff_id, user_id, service:services(name)')
        .gte('booking_date', from)
        .lte('booking_date', to)
        .order('booking_date')
        .order('time_slot'),
      supabase.from('profiles').select('id, full_name'),
    ]);

    const nameMap = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? 'Guest']));

    setBookings(
      (bData ?? []).map((b) => ({
        ...b,
        service: Array.isArray(b.service) ? b.service[0] : b.service,
        customerName: nameMap.get(b.user_id) ?? 'Guest',
      })) as CalendarBooking[]
    );
    setLoading(false);
  }, [weekStart]);

  useEffect(() => { load(); }, [load]);

  const bookingsForSlot = (day: Date, slot: string) =>
    bookings.filter(
      (b) => isSameDay(parseISO(b.booking_date), day) && b.time_slot === slot
    );

  const totalForDay = (day: Date) =>
    bookings.filter((b) => isSameDay(parseISO(b.booking_date), day) && b.status !== 'cancelled').length;

  const today = startOfToday();

  return (
    <div className="p-6 lg:p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Schedule</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {format(weekStart, 'MMMM d')} – {format(addDays(weekStart, 6), 'MMMM d, yyyy')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setWeekStart(startOfWeek(today, { weekStartsOn: 1 }))}
            className="text-xs"
          >
            Today
          </Button>
          <Button variant="outline" size="icon" onClick={() => setWeekStart((w) => subWeeks(w, 1))}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="icon" onClick={() => setWeekStart((w) => addWeeks(w, 1))}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {/* Day headers */}
          <div className="grid grid-cols-[80px_repeat(7,1fr)] border-b border-border">
            <div className="px-2 py-3 border-r border-border" />
            {weekDays.map((day) => {
              const isToday = isSameDay(day, today);
              const count = totalForDay(day);
              return (
                <div
                  key={day.toISOString()}
                  className={`px-2 py-3 text-center border-r border-border last:border-r-0 ${isToday ? 'bg-accent/5' : ''}`}
                >
                  <p className={`text-[10px] font-medium uppercase tracking-widest ${isToday ? 'text-accent' : 'text-muted-foreground'}`}>
                    {format(day, 'EEE')}
                  </p>
                  <p className={`text-sm font-semibold mt-0.5 ${isToday ? 'text-accent' : 'text-foreground'}`}>
                    {format(day, 'd')}
                  </p>
                  {count > 0 && (
                    <span className="inline-flex items-center justify-center mt-1 w-4 h-4 bg-accent/20 text-accent rounded-full text-[9px] font-bold">
                      {count}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Time rows */}
          <div className="divide-y divide-border overflow-y-auto max-h-[calc(100vh-260px)]">
            {TIME_SLOTS.map((slot) => (
              <div key={slot} className="grid grid-cols-[80px_repeat(7,1fr)] min-h-[64px]">
                <div className="px-2 py-2 border-r border-border flex items-start pt-2">
                  <span className="text-[10px] font-medium text-muted-foreground whitespace-nowrap">{slot}</span>
                </div>
                {weekDays.map((day) => {
                  const isToday = isSameDay(day, today);
                  const slotBookings = bookingsForSlot(day, slot);
                  return (
                    <div
                      key={day.toISOString()}
                      className={`p-1 border-r border-border last:border-r-0 ${isToday ? 'bg-accent/5' : ''}`}
                    >
                      {slotBookings.map((b) => (
                        <div
                          key={b.id}
                          onClick={() => setSelected(b)}
                          className={`rounded-lg border px-2 py-1 mb-1 text-xs font-medium leading-tight cursor-pointer hover:shadow-md transition ${statusStyle[b.status] ?? statusStyle.pending}`}
                        >
                          <p className="truncate font-semibold">{b.customerName}</p>
                          <p className="truncate opacity-80">{b.service?.name}</p>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-4 mt-4 text-xs text-muted-foreground">
        <CalendarDays className="w-3.5 h-3.5" />
        <span>Legend:</span>
        {[
          { label: 'Confirmed', style: 'bg-emerald-100 border border-emerald-300 text-emerald-800' },
          { label: 'Completed', style: 'bg-blue-100 border border-blue-300 text-blue-800' },
          { label: 'Pending', style: 'bg-amber-100 border border-amber-300 text-amber-800' },
          { label: 'Cancelled', style: 'bg-red-100 border border-red-200 text-red-700 opacity-60' },
        ].map((l) => (
          <span key={l.label} className={`px-2 py-0.5 rounded-md font-medium ${l.style}`}>{l.label}</span>
        ))}
      </div>

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-muted-foreground" />
              Booking details
            </DialogTitle>
            <DialogDescription>
              {selected ? format(parseISO(selected.booking_date), 'EEEE, MMMM d, yyyy') : ''}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3">
                <User className="w-4 h-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium text-foreground">{selected.customerName}</p>
                  <p className="text-xs text-muted-foreground">Customer</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Clock className="w-4 h-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium text-foreground">{selected.time_slot}</p>
                  <p className="text-xs text-muted-foreground">Time slot</p>
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{selected.service?.name ?? 'N/A'}</p>
                <p className="text-xs text-muted-foreground">Service</p>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <DollarSign className="w-4 h-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium text-foreground tabular-nums">
                      {new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(Number(selected.total_price))}
                    </p>
                    <p className="text-xs text-muted-foreground">Total</p>
                  </div>
                </div>
                <Badge className={`${statusStyle[selected.status] ?? statusStyle.pending} border capitalize`}>
                  {selected.status.replace(/_/g, ' ')}
                </Badge>
              </div>
              <Button asChild className="w-full">
                <Link href={`/admin/bookings?id=${selected.id}`}>View in bookings</Link>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
