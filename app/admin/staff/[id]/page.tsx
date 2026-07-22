'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Plus, Trash2, Clock, Calendar as CalendarIcon, GraduationCap, Save } from 'lucide-react';
import { Service, StaffWorkingHours, StaffTimeOff } from '@/lib/types';
import { format, parseISO } from 'date-fns';

interface StaffMember {
  id: string;
  name: string;
  specialties: string[];
  is_active: boolean;
}

interface QualificationRow {
  service_id: string;
  is_qualified: boolean;
  can_accept_online_booking: boolean;
  experience_level: string | null;
  custom_duration_minutes: number | null;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function AdminStaffDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const staffId = params.id;

  const [staff, setStaff] = useState<StaffMember | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<StaffWorkingHours[]>([]);
  const [timeOff, setTimeOff] = useState<StaffTimeOff[]>([]);
  const [qualifications, setQualifications] = useState<Record<string, QualificationRow>>({});
  const [loading, setLoading] = useState(true);
  const [savingQuals, setSavingQuals] = useState(false);

  const [newHours, setNewHours] = useState<{ day: number; start: string; end: string }>({ day: 1, start: '09:00', end: '18:00' });
  const [newTimeOff, setNewTimeOff] = useState<{ start: string; end: string; reason: string }>({ start: '', end: '', reason: '' });

  const load = useCallback(async () => {
    const [staffRes, servicesRes, hoursRes, timeOffRes, qualsRes] = await Promise.all([
      supabase.from('staff').select('id, name, specialties, is_active').eq('id', staffId).maybeSingle(),
      supabase.from('services').select('*').order('category').order('name'),
      supabase.from('staff_working_hours').select('*').eq('staff_id', staffId).order('day_of_week').order('start_time'),
      supabase.from('staff_time_off').select('*').eq('staff_id', staffId).order('start_at'),
      supabase.from('staff_services').select('*').eq('staff_id', staffId),
    ]);
    setStaff(staffRes.data as StaffMember | null);
    setServices((servicesRes.data ?? []) as Service[]);
    setHours((hoursRes.data ?? []) as StaffWorkingHours[]);
    setTimeOff((timeOffRes.data ?? []) as StaffTimeOff[]);
    const qmap: Record<string, QualificationRow> = {};
    for (const q of (qualsRes.data ?? []) as any[]) {
      qmap[q.service_id] = {
        service_id: q.service_id,
        is_qualified: q.is_qualified,
        can_accept_online_booking: q.can_accept_online_booking,
        experience_level: q.experience_level,
        custom_duration_minutes: q.custom_duration_minutes,
      };
    }
    setQualifications(qmap);
    setLoading(false);
  }, [staffId]);

  useEffect(() => { load(); }, [load]);

  async function addHours() {
    if (!newHours.start || !newHours.end || newHours.end <= newHours.start) {
      toast({ title: 'Invalid time range', variant: 'destructive' });
      return;
    }
    const { error } = await supabase.from('staff_working_hours').insert({
      staff_id: staffId,
      day_of_week: newHours.day,
      start_time: newHours.start,
      end_time: newHours.end,
    });
    if (error) toast({ title: 'Failed', description: error.message, variant: 'destructive' });
    else await load();
  }

  async function removeHours(id: string) {
    const { error } = await supabase.from('staff_working_hours').delete().eq('id', id);
    if (error) toast({ title: 'Failed', description: error.message, variant: 'destructive' });
    else setHours((prev) => prev.filter((h) => h.id !== id));
  }

  async function addTimeOff() {
    if (!newTimeOff.start || !newTimeOff.end || newTimeOff.end <= newTimeOff.start) {
      toast({ title: 'Invalid range', variant: 'destructive' });
      return;
    }
    const { error } = await supabase.from('staff_time_off').insert({
      staff_id: staffId,
      start_at: new Date(newTimeOff.start).toISOString(),
      end_at: new Date(newTimeOff.end).toISOString(),
      reason: newTimeOff.reason || null,
    });
    if (error) toast({ title: 'Failed', description: error.message, variant: 'destructive' });
    else {
      setNewTimeOff({ start: '', end: '', reason: '' });
      await load();
    }
  }

  async function removeTimeOff(id: string) {
    const { error } = await supabase.from('staff_time_off').delete().eq('id', id);
    if (error) toast({ title: 'Failed', description: error.message, variant: 'destructive' });
    else setTimeOff((prev) => prev.filter((t) => t.id !== id));
  }

  function toggleQualification(serviceId: string, field: 'is_qualified' | 'can_accept_online_booking') {
    setQualifications((prev) => {
      const current = prev[serviceId] ?? {
        service_id: serviceId,
        is_qualified: false,
        can_accept_online_booking: true,
        experience_level: null,
        custom_duration_minutes: null,
      };
      return { ...prev, [serviceId]: { ...current, [field]: !current[field] } };
    });
  }

  function setCustomDuration(serviceId: string, value: string) {
    setQualifications((prev) => {
      const current = prev[serviceId] ?? {
        service_id: serviceId,
        is_qualified: true,
        can_accept_online_booking: true,
        experience_level: null,
        custom_duration_minutes: null,
      };
      const parsed = value === '' ? null : parseInt(value);
      return { ...prev, [serviceId]: { ...current, custom_duration_minutes: parsed && !isNaN(parsed) ? parsed : null } };
    });
  }

  async function saveQualifications() {
    setSavingQuals(true);
    const rows = Object.values(qualifications).map((q) => ({
      staff_id: staffId,
      service_id: q.service_id,
      is_qualified: q.is_qualified,
      can_accept_online_booking: q.can_accept_online_booking,
      experience_level: q.experience_level,
      custom_duration_minutes: q.custom_duration_minutes,
    }));
    const { error } = await supabase.from('staff_services').upsert(rows, { onConflict: 'staff_id,service_id' });
    setSavingQuals(false);
    if (error) toast({ title: 'Save failed', description: error.message, variant: 'destructive' });
    else toast({ title: 'Qualifications saved' });
  }

  if (loading) {
    return (
      <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (!staff) {
    return (
      <div className="p-6 lg:p-8 max-w-5xl mx-auto text-center py-20 text-sm text-muted-foreground">
        Staff member not found.
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-8">
      <div>
        <Link href="/admin/staff" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-accent transition mb-3">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to staff
        </Link>
        <h1 className="text-2xl font-semibold text-foreground">{staff.name}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {staff.specialties.length > 0 ? staff.specialties.join(' · ') : 'No specialties set'}
          {!staff.is_active && ' · Inactive'}
        </p>
      </div>

      <Separator />

      {/* Working hours */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-accent" />
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Working hours</h2>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">
          Recurring weekly schedule. Availability lookups only offer slots where the therapist's full block fits inside one of these ranges.
        </p>

        <div className="grid grid-cols-7 gap-2">
          {DAY_LABELS.map((label, idx) => {
            const dayHours = hours.filter((h) => h.day_of_week === idx);
            return (
              <div key={idx} className="rounded-xl border border-border/60 bg-secondary/30 p-2.5 min-h-[110px]">
                <p className="text-xs font-semibold text-foreground text-center mb-2">{label}</p>
                <div className="space-y-1.5">
                  {dayHours.length === 0 && <p className="text-[10px] text-muted-foreground/70 text-center italic py-1">Off</p>}
                  {dayHours.map((h) => (
                    <div key={h.id} className="group text-[11px] text-foreground bg-background border border-border/60 rounded-md px-2 py-1 flex items-center justify-between">
                      <span>{h.start_time.slice(0, 5)}–{h.end_time.slice(0, 5)}</span>
                      <button onClick={() => removeHours(h.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-end gap-2 rounded-xl border border-dashed border-border p-3">
          <div className="flex-1">
            <Label className="text-xs">Day</Label>
            <select
              value={newHours.day}
              onChange={(e) => setNewHours((p) => ({ ...p, day: parseInt(e.target.value) }))}
              className="mt-1 w-full text-sm rounded-lg border border-input bg-background px-3 py-2"
            >
              {DAY_LABELS.map((l, i) => <option key={i} value={i}>{l}</option>)}
            </select>
          </div>
          <div className="flex-1">
            <Label className="text-xs">Start</Label>
            <Input type="time" value={newHours.start} onChange={(e) => setNewHours((p) => ({ ...p, start: e.target.value }))} className="mt-1" />
          </div>
          <div className="flex-1">
            <Label className="text-xs">End</Label>
            <Input type="time" value={newHours.end} onChange={(e) => setNewHours((p) => ({ ...p, end: e.target.value }))} className="mt-1" />
          </div>
          <Button size="sm" onClick={addHours} className="bg-accent text-accent-foreground hover:bg-accent/90">
            <Plus className="w-4 h-4 mr-1" /> Add
          </Button>
        </div>
      </section>

      <Separator />

      {/* Time off */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-accent" />
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Time off</h2>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">
          One-off unavailability (vacation, sick, training). Overlapping ranges block bookings for that therapist.
        </p>

        {timeOff.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">No time off scheduled.</p>
        ) : (
          <div className="space-y-2">
            {timeOff.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-border bg-secondary/30 p-3 group">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {format(parseISO(t.start_at), 'MMM d, yyyy h:mm a')} → {format(parseISO(t.end_at), 'MMM d, yyyy h:mm a')}
                  </p>
                  {t.reason && <p className="text-xs text-muted-foreground mt-0.5">{t.reason}</p>}
                </div>
                <button onClick={() => removeTimeOff(t.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition p-1.5 rounded-md hover:bg-destructive/10">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 rounded-xl border border-dashed border-border p-3">
          <div>
            <Label className="text-xs">Start</Label>
            <Input type="datetime-local" value={newTimeOff.start} onChange={(e) => setNewTimeOff((p) => ({ ...p, start: e.target.value }))} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">End</Label>
            <Input type="datetime-local" value={newTimeOff.end} onChange={(e) => setNewTimeOff((p) => ({ ...p, end: e.target.value }))} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Reason (optional)</Label>
            <Input value={newTimeOff.reason} onChange={(e) => setNewTimeOff((p) => ({ ...p, reason: e.target.value }))} placeholder="Vacation" className="mt-1" />
          </div>
          <div className="flex items-end">
            <Button onClick={addTimeOff} className="w-full bg-accent text-accent-foreground hover:bg-accent/90">
              <Plus className="w-4 h-4 mr-1" /> Add
            </Button>
          </div>
        </div>
      </section>

      <Separator />

      {/* Service qualifications */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Service qualifications</h2>
          </div>
          <Button size="sm" onClick={saveQualifications} disabled={savingQuals} className="bg-accent text-accent-foreground hover:bg-accent/90">
            <Save className="w-4 h-4 mr-1" /> {savingQuals ? 'Saving...' : 'Save qualifications'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">
          Availability only offers this therapist for services they are qualified for. Uncheck online booking to keep them for in-house bookings only.
        </p>

        <div className="space-y-2">
          {services.map((svc) => {
            const q = qualifications[svc.id];
            const qualified = q?.is_qualified ?? false;
            const online = q?.can_accept_online_booking ?? true;
            return (
              <div key={svc.id} className={`flex items-center gap-3 rounded-lg border p-3 transition ${qualified ? 'border-accent/40 bg-accent/5' : 'border-border bg-secondary/20'}`}>
                <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                  <input type="checkbox" className="accent-accent" checked={qualified} onChange={() => toggleQualification(svc.id, 'is_qualified')} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{svc.name}</p>
                    <p className="text-xs text-muted-foreground">{svc.category} · {svc.duration_minutes} min · ${svc.price}</p>
                  </div>
                </label>
                {qualified && (
                  <>
                    <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer whitespace-nowrap">
                      <input type="checkbox" className="accent-accent" checked={online} onChange={() => toggleQualification(svc.id, 'can_accept_online_booking')} />
                      Online booking
                    </label>
                    <div className="flex items-center gap-1">
                      <Label className="text-xs text-muted-foreground whitespace-nowrap">Override min:</Label>
                      <Input
                        type="number"
                        min="0"
                        value={q?.custom_duration_minutes ?? ''}
                        onChange={(e) => setCustomDuration(svc.id, e.target.value)}
                        placeholder={String(svc.duration_minutes)}
                        className="w-20 h-8 text-xs"
                      />
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
