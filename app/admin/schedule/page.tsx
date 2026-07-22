'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, ChevronRight, Users, DoorOpen } from 'lucide-react';
import { format, addDays, subDays, startOfToday, parseISO, getDay } from 'date-fns';

interface StaffMember {
  id: string;
  name: string;
  is_active: boolean;
}

interface Room {
  id: string;
  name: string;
  is_active: boolean;
}

interface AppointmentSlot {
  id: string;
  booking_id: string;
  resourceId: string;
  start_at: string;
  end_at: string;
  serviceName: string;
  customerName: string;
  status: string;
}

interface WorkingHours {
  staff_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

interface TimeOff {
  staff_id: string;
  start_at: string;
  end_at: string;
}

const START_HOUR = 8;
const END_HOUR = 22;
const HOUR_PX = 60;

export default function AdminSchedulePage() {
  const [selectedDate, setSelectedDate] = useState<Date>(startOfToday());
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [staffAppts, setStaffAppts] = useState<AppointmentSlot[]>([]);
  const [roomAppts, setRoomAppts] = useState<AppointmentSlot[]>([]);
  const [workingHours, setWorkingHours] = useState<WorkingHours[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOff[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const dayStart = new Date(selectedDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(selectedDate);
    dayEnd.setHours(23, 59, 59, 999);

    const [staffRes, roomsRes, staffApptsRes, roomApptsRes, whRes, toRes] = await Promise.all([
      supabase.from('staff').select('id, name, is_active').eq('is_active', true).order('name'),
      supabase.from('rooms').select('id, name, is_active').eq('is_active', true).order('name'),
      supabase
        .from('appointment_staff')
        .select('id, booking_id, staff_id, start_at, end_at, booking:bookings(status, service:services(name), profile:profiles(full_name))')
        .gte('start_at', dayStart.toISOString())
        .lte('start_at', dayEnd.toISOString()),
      supabase
        .from('appointment_rooms')
        .select('id, booking_id, room_id, start_at, end_at, booking:bookings(status, service:services(name), profile:profiles(full_name))')
        .gte('start_at', dayStart.toISOString())
        .lte('start_at', dayEnd.toISOString()),
      supabase.from('staff_working_hours').select('*').eq('day_of_week', getDay(selectedDate)).eq('is_active', true),
      supabase.from('staff_time_off').select('*').lt('start_at', dayEnd.toISOString()).gt('end_at', dayStart.toISOString()),
    ]);

    setStaffList((staffRes.data ?? []) as StaffMember[]);
    setRooms((roomsRes.data ?? []) as Room[]);
    setWorkingHours((whRes.data ?? []) as WorkingHours[]);
    setTimeOff((toRes.data ?? []) as TimeOff[]);

    setStaffAppts(
      (staffApptsRes.data ?? [])
        .filter((r: any) => r.booking?.status !== 'cancelled')
        .map((r: any) => ({
          id: r.id,
          booking_id: r.booking_id,
          resourceId: r.staff_id,
          start_at: r.start_at,
          end_at: r.end_at,
          serviceName: r.booking?.service?.name ?? 'Booking',
          customerName: r.booking?.profile?.full_name ?? 'Guest',
          status: r.booking?.status ?? 'confirmed',
        })),
    );
    setRoomAppts(
      (roomApptsRes.data ?? [])
        .filter((r: any) => r.booking?.status !== 'cancelled')
        .map((r: any) => ({
          id: r.id,
          booking_id: r.booking_id,
          resourceId: r.room_id,
          start_at: r.start_at,
          end_at: r.end_at,
          serviceName: r.booking?.service?.name ?? 'Booking',
          customerName: r.booking?.profile?.full_name ?? 'Guest',
          status: r.booking?.status ?? 'confirmed',
        })),
    );
    setLoading(false);
  }, [selectedDate]);

  useEffect(() => { load(); }, [load]);

  const hours = useMemo(() => Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i), []);

  function minutesFromStartHour(d: Date): number {
    return (d.getHours() - START_HOUR) * 60 + d.getMinutes();
  }

  function renderResourceColumn(resourceId: string, apps: AppointmentSlot[], isStaff: boolean) {
    const dayStart = new Date(selectedDate);
    dayStart.setHours(START_HOUR, 0, 0, 0);
    const dayEnd = new Date(selectedDate);
    dayEnd.setHours(END_HOUR, 0, 0, 0);

    let workingBands: { top: number; height: number }[] = [];
    let offBands: { top: number; height: number }[] = [];

    if (isStaff) {
      const wh = workingHours.filter((w) => w.staff_id === resourceId);
      for (const w of wh) {
        const [sh, sm] = w.start_time.split(':').map(Number);
        const [eh, em] = w.end_time.split(':').map(Number);
        const topMin = (sh - START_HOUR) * 60 + sm;
        const bottomMin = (eh - START_HOUR) * 60 + em;
        workingBands.push({ top: Math.max(0, topMin), height: Math.max(0, bottomMin - Math.max(0, topMin)) });
      }
      const to = timeOff.filter((t) => t.staff_id === resourceId);
      for (const t of to) {
        const start = new Date(Math.max(new Date(t.start_at).getTime(), dayStart.getTime()));
        const end = new Date(Math.min(new Date(t.end_at).getTime(), dayEnd.getTime()));
        offBands.push({
          top: minutesFromStartHour(start),
          height: minutesFromStartHour(end) - minutesFromStartHour(start),
        });
      }
    }

    const columnAppts = apps.filter((a) => a.resourceId === resourceId);

    return (
      <div className="relative border-l border-border/60" style={{ height: hours.length * HOUR_PX }}>
        {/* Working hours background */}
        {isStaff && workingBands.length === 0 && (
          <div className="absolute inset-0 bg-muted/30" />
        )}
        {isStaff && workingBands.map((band, i) => (
          <div
            key={`wh-${i}`}
            className="absolute inset-x-0 bg-accent/5"
            style={{ top: band.top, height: band.height }}
          />
        ))}
        {/* Time off overlay */}
        {isStaff && offBands.map((band, i) => (
          <div
            key={`off-${i}`}
            className="absolute inset-x-0 bg-destructive/10 border-l-2 border-destructive/40"
            style={{ top: band.top, height: Math.max(2, band.height) }}
          >
            <span className="text-[9px] text-destructive/70 px-1 py-0.5 uppercase tracking-wide">Time off</span>
          </div>
        ))}
        {/* Hour gridlines */}
        {hours.map((h, i) => (
          <div key={h} className="absolute inset-x-0 border-t border-dashed border-border/50" style={{ top: i * HOUR_PX }} />
        ))}
        {/* Appointments */}
        {columnAppts.map((a) => {
          const start = new Date(a.start_at);
          const end = new Date(a.end_at);
          const top = minutesFromStartHour(start);
          const height = Math.max(24, minutesFromStartHour(end) - top);
          if (top < 0 || top > hours.length * 60) return null;
          return (
            <div
              key={a.id}
              className="absolute inset-x-1 rounded-md bg-accent text-accent-foreground p-1.5 shadow-sm overflow-hidden text-[10px] leading-tight hover:z-10 hover:shadow-md transition"
              style={{ top: top + 1, height: height - 2 }}
              title={`${a.customerName} · ${a.serviceName} · ${format(start, 'h:mma')}–${format(end, 'h:mma')}`}
            >
              <p className="font-semibold truncate">{a.customerName}</p>
              <p className="opacity-80 truncate">{a.serviceName}</p>
              <p className="opacity-70 mt-0.5">{format(start, 'h:mm')}–{format(end, 'h:mma')}</p>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 space-y-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Schedule</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Live view of therapist and room reservations for the day.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setSelectedDate((d) => subDays(d, 1))}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSelectedDate(startOfToday())}>Today</Button>
          <div className="px-3 py-1.5 text-sm font-medium text-foreground bg-secondary rounded-md min-w-[180px] text-center">
            {format(selectedDate, 'EEE, MMM d yyyy')}
          </div>
          <Button variant="outline" size="sm" onClick={() => setSelectedDate((d) => addDays(d, 1))}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </header>

      {loading ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <div className="space-y-8">
          {/* Staff column */}
          <section>
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Therapists</h2>
              <span className="text-xs text-muted-foreground">· {staffList.length} active</span>
            </div>
            {staffList.length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No active staff.</p>
            ) : (
              <div className="rounded-2xl border border-border overflow-x-auto bg-card">
                <div className="grid" style={{ gridTemplateColumns: `60px repeat(${staffList.length}, minmax(140px, 1fr))` }}>
                  <div className="border-b border-border bg-secondary/50" />
                  {staffList.map((s) => (
                    <div key={s.id} className="border-b border-l border-border bg-secondary/50 px-2 py-2 text-xs font-medium text-foreground truncate">
                      {s.name}
                    </div>
                  ))}
                  <div className="relative bg-background" style={{ height: hours.length * HOUR_PX }}>
                    {hours.map((h, i) => (
                      <div key={h} className="absolute inset-x-0 text-[10px] text-muted-foreground px-1" style={{ top: i * HOUR_PX }}>
                        {format(new Date(2020, 0, 1, h, 0), 'h a')}
                      </div>
                    ))}
                    {hours.map((h, i) => (
                      <div key={`line-${h}`} className="absolute inset-x-0 border-t border-dashed border-border/50" style={{ top: i * HOUR_PX }} />
                    ))}
                  </div>
                  {staffList.map((s) => (
                    <div key={s.id}>{renderResourceColumn(s.id, staffAppts, true)}</div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center gap-4 mt-3 text-[10px] text-muted-foreground">
              <div className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-accent/10 border border-accent/20" /> Working hours</div>
              <div className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-destructive/10 border border-destructive/30" /> Time off</div>
              <div className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-muted/40 border border-border" /> Not scheduled</div>
            </div>
          </section>

          {/* Rooms */}
          <section>
            <div className="flex items-center gap-2 mb-3">
              <DoorOpen className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Rooms</h2>
              <span className="text-xs text-muted-foreground">· {rooms.length} active</span>
            </div>
            {rooms.length === 0 ? (
              <p className="text-sm text-muted-foreground italic">No active rooms.</p>
            ) : (
              <div className="rounded-2xl border border-border overflow-x-auto bg-card">
                <div className="grid" style={{ gridTemplateColumns: `60px repeat(${rooms.length}, minmax(140px, 1fr))` }}>
                  <div className="border-b border-border bg-secondary/50" />
                  {rooms.map((r) => (
                    <div key={r.id} className="border-b border-l border-border bg-secondary/50 px-2 py-2 text-xs font-medium text-foreground truncate">
                      {r.name}
                    </div>
                  ))}
                  <div className="relative bg-background" style={{ height: hours.length * HOUR_PX }}>
                    {hours.map((h, i) => (
                      <div key={h} className="absolute inset-x-0 text-[10px] text-muted-foreground px-1" style={{ top: i * HOUR_PX }}>
                        {format(new Date(2020, 0, 1, h, 0), 'h a')}
                      </div>
                    ))}
                    {hours.map((h, i) => (
                      <div key={`line-${h}`} className="absolute inset-x-0 border-t border-dashed border-border/50" style={{ top: i * HOUR_PX }} />
                    ))}
                  </div>
                  {rooms.map((r) => (
                    <div key={r.id}>{renderResourceColumn(r.id, roomAppts, false)}</div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
