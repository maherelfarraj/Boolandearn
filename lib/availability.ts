import { supabase } from '@/lib/supabase';
import { addMinutes, parse, format, getDay } from 'date-fns';
import type { Service } from '@/lib/types';
import { TIME_SLOTS } from '@/lib/types';

export interface ResourceWindow {
  start: Date;
  end: Date;
}

export interface SlotCandidate {
  timeSlot: string;
  customerStart: Date;
  customerEnd: Date;
  staffId: string | null;
  staffName: string | null;
  roomId: string | null;
  roomName: string | null;
  equipmentId: string | null;
  equipmentName: string | null;
}

interface QualifiedTherapist {
  id: string;
  name: string;
  can_accept_online_booking: boolean;
}

interface CompatibleRoom {
  id: string;
  name: string;
  priority: number;
}

interface CompatibleEquipment {
  id: string;
  name: string;
  quantity: number;
  priority: number;
}

interface BusyInterval {
  resourceId: string;
  start: Date;
  end: Date;
}

interface WorkingHours {
  staffId: string;
  dayOfWeek: number;
  start: Date;
  end: Date;
}

export function parseTimeSlot(dateStr: string, slot: string): Date {
  return parse(`${dateStr} ${slot}`, 'yyyy-MM-dd h:mm a', new Date());
}

export function formatTimeSlot(d: Date): string {
  return format(d, 'h:mm a');
}

export function therapistWindow(service: Service, customerStart: Date): ResourceWindow {
  return {
    start: addMinutes(customerStart, -service.therapist_buffer_before_minutes),
    end: addMinutes(customerStart, service.duration_minutes + service.therapist_buffer_after_minutes),
  };
}

export function roomWindow(service: Service, customerStart: Date): ResourceWindow {
  const before = service.preparation_minutes + service.room_buffer_before_minutes;
  const after = service.cleanup_minutes + service.room_buffer_after_minutes;
  return {
    start: addMinutes(customerStart, -before),
    end: addMinutes(customerStart, service.duration_minutes + after),
  };
}

export function equipmentWindow(service: Service, customerStart: Date): ResourceWindow {
  const before = (service as any).equipment_buffer_before_minutes ?? 0;
  const after = (service as any).equipment_buffer_after_minutes ?? 0;
  return {
    start: addMinutes(customerStart, -before),
    end: addMinutes(customerStart, service.duration_minutes + after),
  };
}

export function customerWindow(service: Service, customerStart: Date): ResourceWindow {
  return {
    start: customerStart,
    end: addMinutes(customerStart, service.duration_minutes),
  };
}

function overlaps(a: ResourceWindow, b: ResourceWindow): boolean {
  return a.start < b.end && b.start < a.end;
}

function contains(outer: ResourceWindow, inner: ResourceWindow): boolean {
  return outer.start <= inner.start && outer.end >= inner.end;
}

async function loadQualifiedTherapists(serviceId: string, preferredStaffId?: string | null): Promise<QualifiedTherapist[]> {
  const { data } = await supabase
    .from('staff_services')
    .select('staff_id, can_accept_online_booking, staff:staff(id, name, is_active)')
    .eq('service_id', serviceId)
    .eq('is_qualified', true);
  if (!data) return [];
  return data
    .map((row: any) => {
      const s = row.staff;
      if (!s || !s.is_active) return null;
      if (preferredStaffId && s.id !== preferredStaffId) return null;
      return { id: s.id as string, name: s.name as string, can_accept_online_booking: row.can_accept_online_booking as boolean };
    })
    .filter((v): v is QualifiedTherapist => v !== null && v.can_accept_online_booking);
}

async function loadCompatibleRooms(serviceId: string): Promise<CompatibleRoom[]> {
  const { data: reqs } = await supabase
    .from('service_room_types')
    .select('room_type_id, priority')
    .eq('service_id', serviceId);

  if (!reqs || reqs.length === 0) {
    const { data: rooms } = await supabase
      .from('rooms')
      .select('id, name')
      .eq('is_active', true)
      .order('name');
    return (rooms ?? []).map((r) => ({ id: r.id as string, name: r.name as string, priority: 99 }));
  }

  const typeIds = reqs.map((r) => r.room_type_id);
  const { data: rooms } = await supabase
    .from('rooms')
    .select('id, name, room_type_id')
    .eq('is_active', true)
    .in('room_type_id', typeIds)
    .order('name');
  if (!rooms) return [];
  const priorityByType = new Map(reqs.map((r) => [r.room_type_id, r.priority]));
  return rooms.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    priority: priorityByType.get(r.room_type_id as string) ?? 99,
  }));
}

async function loadCompatibleEquipment(serviceId: string): Promise<CompatibleEquipment[]> {
  const { data: reqs } = await supabase
    .from('service_equipment_types')
    .select('equipment_type_id, quantity_needed, priority')
    .eq('service_id', serviceId);

  if (!reqs || reqs.length === 0) return [];

  const typeIds = reqs.map((r) => r.equipment_type_id);
  const { data: equip } = await supabase
    .from('equipment')
    .select('id, name, equipment_type_id, quantity')
    .eq('is_active', true)
    .in('equipment_type_id', typeIds)
    .order('name');
  if (!equip) return [];
  const priorityByType = new Map(reqs.map((r) => [r.equipment_type_id, r.priority]));
  return equip.map((e) => ({
    id: e.id as string,
    name: e.name as string,
    quantity: e.quantity as number,
    priority: priorityByType.get(e.equipment_type_id as string) ?? 99,
  }));
}

async function loadEquipmentBusyIntervals(equipmentIds: string[], dateStr: string): Promise<BusyInterval[]> {
  if (equipmentIds.length === 0) return [];
  const dayStart = `${dateStr}T00:00:00Z`;
  const dayEnd = `${dateStr}T23:59:59Z`;
  const { data } = await supabase
    .from('appointment_equipment')
    .select('equipment_id, start_at, end_at, booking:bookings(status)')
    .in('equipment_id', equipmentIds)
    .gte('start_at', dayStart)
    .lte('start_at', dayEnd);
  if (!data) return [];
  return data
    .filter((row: any) => {
      const status = row.booking?.status;
      return !status || status === 'confirmed' || status === 'completed';
    })
    .map((row: any) => ({
      resourceId: row.equipment_id as string,
      start: new Date(row.start_at as string),
      end: new Date(row.end_at as string),
    }));
}

function firstFreeEquipment(candidates: CompatibleEquipment[], busy: BusyInterval[], window: ResourceWindow): CompatibleEquipment | null {
  for (const c of candidates) {
    const conflicts = busy.filter((b) => b.resourceId === c.id && overlaps({ start: b.start, end: b.end }, window));
    if (conflicts.length < c.quantity) return c;
  }
  return null;
}

async function loadWorkingHoursForDay(staffIds: string[], date: Date): Promise<Map<string, ResourceWindow[]>> {
  const result = new Map<string, ResourceWindow[]>();
  if (staffIds.length === 0) return result;
  const dayOfWeek = getDay(date);
  const dateStr = format(date, 'yyyy-MM-dd');
  const { data } = await supabase
    .from('staff_working_hours')
    .select('staff_id, day_of_week, start_time, end_time')
    .in('staff_id', staffIds)
    .eq('day_of_week', dayOfWeek)
    .eq('is_active', true);
  if (!data) return result;
  for (const row of data as any[]) {
    const start = parse(`${dateStr} ${row.start_time}`, 'yyyy-MM-dd HH:mm:ss', new Date());
    const end = parse(`${dateStr} ${row.end_time}`, 'yyyy-MM-dd HH:mm:ss', new Date());
    const arr = result.get(row.staff_id as string) ?? [];
    arr.push({ start, end });
    result.set(row.staff_id as string, arr);
  }
  return result;
}

async function loadTimeOffForDay(staffIds: string[], date: Date): Promise<Map<string, ResourceWindow[]>> {
  const result = new Map<string, ResourceWindow[]>();
  if (staffIds.length === 0) return result;
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);
  const { data } = await supabase
    .from('staff_time_off')
    .select('staff_id, start_at, end_at')
    .in('staff_id', staffIds)
    .lt('start_at', dayEnd.toISOString())
    .gt('end_at', dayStart.toISOString());
  if (!data) return result;
  for (const row of data as any[]) {
    const arr = result.get(row.staff_id as string) ?? [];
    arr.push({ start: new Date(row.start_at as string), end: new Date(row.end_at as string) });
    result.set(row.staff_id as string, arr);
  }
  return result;
}

async function loadTherapistBusyIntervals(staffIds: string[], dateStr: string): Promise<BusyInterval[]> {
  if (staffIds.length === 0) return [];
  const dayStart = `${dateStr}T00:00:00Z`;
  const dayEnd = `${dateStr}T23:59:59Z`;
  const { data } = await supabase
    .from('appointment_staff')
    .select('staff_id, start_at, end_at, booking:bookings(status)')
    .in('staff_id', staffIds)
    .gte('start_at', dayStart)
    .lte('start_at', dayEnd);
  if (!data) return [];
  return data
    .filter((row: any) => {
      const status = row.booking?.status;
      return !status || status === 'confirmed' || status === 'completed';
    })
    .map((row: any) => ({
      resourceId: row.staff_id as string,
      start: new Date(row.start_at as string),
      end: new Date(row.end_at as string),
    }));
}

async function loadRoomBusyIntervals(roomIds: string[], dateStr: string): Promise<BusyInterval[]> {
  if (roomIds.length === 0) return [];
  const dayStart = `${dateStr}T00:00:00Z`;
  const dayEnd = `${dateStr}T23:59:59Z`;
  const { data } = await supabase
    .from('appointment_rooms')
    .select('room_id, start_at, end_at, booking:bookings(status)')
    .in('room_id', roomIds)
    .gte('start_at', dayStart)
    .lte('start_at', dayEnd);
  if (!data) return [];
  return data
    .filter((row: any) => {
      const status = row.booking?.status;
      return !status || status === 'confirmed' || status === 'completed';
    })
    .map((row: any) => ({
      resourceId: row.room_id as string,
      start: new Date(row.start_at as string),
      end: new Date(row.end_at as string),
    }));
}

/** Load active (non-expired) holds that block staff or room windows on this day. */
async function loadActiveHolds(staffIds: string[], roomIds: string[], equipmentIds: string[], dateStr: string, excludeSessionToken?: string): Promise<{ staff: BusyInterval[]; room: BusyInterval[]; equipment: BusyInterval[] }> {
  const nowIso = new Date().toISOString();
  const dayStart = `${dateStr}T00:00:00Z`;
  const dayEnd = `${dateStr}T23:59:59Z`;
  let q = supabase
    .from('booking_holds')
    .select('session_token, staff_id, room_id, equipment_id, staff_start, staff_end, room_start, room_end, equipment_start, equipment_end')
    .gt('expires_at', nowIso)
    .or(`and(staff_start.gte.${dayStart},staff_start.lte.${dayEnd}),and(room_start.gte.${dayStart},room_start.lte.${dayEnd}),and(equipment_start.gte.${dayStart},equipment_start.lte.${dayEnd})`);
  const { data } = await q;
  const staff: BusyInterval[] = [];
  const room: BusyInterval[] = [];
  const equipment: BusyInterval[] = [];
  if (!data) return { staff, room, equipment };
  for (const row of data as any[]) {
    if (excludeSessionToken && row.session_token === excludeSessionToken) continue;
    if (row.staff_id && row.staff_start && row.staff_end && staffIds.includes(row.staff_id)) {
      staff.push({ resourceId: row.staff_id, start: new Date(row.staff_start), end: new Date(row.staff_end) });
    }
    if (row.room_id && row.room_start && row.room_end && roomIds.includes(row.room_id)) {
      room.push({ resourceId: row.room_id, start: new Date(row.room_start), end: new Date(row.room_end) });
    }
    if (row.equipment_id && row.equipment_start && row.equipment_end && equipmentIds.includes(row.equipment_id)) {
      equipment.push({ resourceId: row.equipment_id, start: new Date(row.equipment_start), end: new Date(row.equipment_end) });
    }
  }
  return { staff, room, equipment };
}

function isTherapistOffThatWindow(staffId: string, window: ResourceWindow, workingHours: Map<string, ResourceWindow[]>, timeOff: Map<string, ResourceWindow[]>): boolean {
  const hours = workingHours.get(staffId) ?? [];
  const fitsAny = hours.some((h) => contains(h, window));
  if (!fitsAny) return true;
  const off = timeOff.get(staffId) ?? [];
  return off.some((o) => overlaps(o, window));
}

function firstFreeTherapist(
  candidates: QualifiedTherapist[],
  busy: BusyInterval[],
  window: ResourceWindow,
  workingHours: Map<string, ResourceWindow[]>,
  timeOff: Map<string, ResourceWindow[]>,
): QualifiedTherapist | null {
  for (const c of candidates) {
    if (isTherapistOffThatWindow(c.id, window, workingHours, timeOff)) continue;
    const conflict = busy.some((b) => b.resourceId === c.id && overlaps({ start: b.start, end: b.end }, window));
    if (!conflict) return c;
  }
  return null;
}

function firstFreeRoom(candidates: CompatibleRoom[], busy: BusyInterval[], window: ResourceWindow): CompatibleRoom | null {
  for (const c of candidates) {
    const conflict = busy.some((b) => b.resourceId === c.id && overlaps({ start: b.start, end: b.end }, window));
    if (!conflict) return c;
  }
  return null;
}

export async function computeAvailableSlots(params: {
  service: Service;
  date: Date;
  preferredStaffId?: string | null;
  sessionToken?: string;
}): Promise<SlotCandidate[]> {
  const { service, date, preferredStaffId, sessionToken } = params;
  const dateStr = format(date, 'yyyy-MM-dd');
  const mode = service.booking_resource_mode;

  const needsTherapist = mode === 'therapist_only' || mode === 'therapist_and_room' || mode === 'therapist_or_room' || mode === 'therapist_and_equipment' || mode === 'therapist_room_and_equipment';
  const needsRoom = mode === 'room_only' || mode === 'therapist_and_room' || mode === 'therapist_or_room' || mode === 'room_and_equipment' || mode === 'therapist_room_and_equipment';
  const needsEquipment = mode === 'equipment_only' || mode === 'therapist_and_equipment' || mode === 'room_and_equipment' || mode === 'therapist_room_and_equipment';

  const [therapists, rooms, equipment] = await Promise.all([
    needsTherapist ? loadQualifiedTherapists(service.id, preferredStaffId) : Promise.resolve([]),
    needsRoom ? loadCompatibleRooms(service.id) : Promise.resolve([]),
    needsEquipment ? loadCompatibleEquipment(service.id) : Promise.resolve([]),
  ]);

  const staffIds = therapists.map((t) => t.id);
  const roomIds = rooms.map((r) => r.id);
  const equipmentIds = equipment.map((e) => e.id);

  const [therapistBusy, roomBusy, equipBusy, workingHours, timeOff, holds] = await Promise.all([
    loadTherapistBusyIntervals(staffIds, dateStr),
    loadRoomBusyIntervals(roomIds, dateStr),
    loadEquipmentBusyIntervals(equipmentIds, dateStr),
    loadWorkingHoursForDay(staffIds, date),
    loadTimeOffForDay(staffIds, date),
    loadActiveHolds(staffIds, roomIds, equipmentIds, dateStr, sessionToken),
  ]);

  const combinedTherapistBusy = [...therapistBusy, ...holds.staff];
  const combinedRoomBusy = [...roomBusy, ...holds.room];
  const combinedEquipBusy = [...equipBusy, ...holds.equipment];
  const roomsSorted = [...rooms].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  const equipmentSorted = [...equipment].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

  const results: SlotCandidate[] = [];
  for (const slot of TIME_SLOTS) {
    const customerStart = parseTimeSlot(dateStr, slot);
    const tWin = therapistWindow(service, customerStart);
    const rWin = roomWindow(service, customerStart);
    const eWin = equipmentWindow(service, customerStart);

    const availableTherapist = needsTherapist
      ? firstFreeTherapist(therapists, combinedTherapistBusy, tWin, workingHours, timeOff)
      : null;
    const availableRoom = needsRoom ? firstFreeRoom(roomsSorted, combinedRoomBusy, rWin) : null;
    const availableEquipment = needsEquipment ? firstFreeEquipment(equipmentSorted, combinedEquipBusy, eWin) : null;

    let ok = false;
    if (mode === 'no_resource') ok = true;
    else if (mode === 'therapist_only') ok = !!availableTherapist;
    else if (mode === 'room_only') ok = !!availableRoom;
    else if (mode === 'equipment_only') ok = !!availableEquipment;
    else if (mode === 'therapist_and_room') ok = !!availableTherapist && !!availableRoom;
    else if (mode === 'therapist_or_room') ok = !!availableTherapist || !!availableRoom;
    else if (mode === 'therapist_and_equipment') ok = !!availableTherapist && !!availableEquipment;
    else if (mode === 'room_and_equipment') ok = !!availableRoom && !!availableEquipment;
    else if (mode === 'therapist_room_and_equipment') ok = !!availableTherapist && !!availableRoom && !!availableEquipment;

    if (ok) {
      results.push({
        timeSlot: slot,
        customerStart,
        customerEnd: addMinutes(customerStart, service.duration_minutes),
        staffId: availableTherapist?.id ?? null,
        staffName: availableTherapist?.name ?? null,
        roomId: availableRoom?.id ?? null,
        roomName: availableRoom?.name ?? null,
        equipmentId: availableEquipment?.id ?? null,
        equipmentName: availableEquipment?.name ?? null,
      });
    }
  }

  return results;
}

export async function revalidateBookingCombination(params: {
  service: Service;
  customerStart: Date;
  staffId: string | null;
  roomId: string | null;
  equipmentId?: string | null;
}): Promise<boolean> {
  const { service, customerStart, staffId, roomId, equipmentId } = params;
  const dateStr = format(customerStart, 'yyyy-MM-dd');

  if (staffId) {
    const tWin = therapistWindow(service, customerStart);
    const busy = await loadTherapistBusyIntervals([staffId], dateStr);
    if (busy.some((b) => overlaps({ start: b.start, end: b.end }, tWin))) return false;
    const [wh, off] = await Promise.all([
      loadWorkingHoursForDay([staffId], customerStart),
      loadTimeOffForDay([staffId], customerStart),
    ]);
    if (isTherapistOffThatWindow(staffId, tWin, wh, off)) return false;
  }
  if (roomId) {
    const rWin = roomWindow(service, customerStart);
    const busy = await loadRoomBusyIntervals([roomId], dateStr);
    if (busy.some((b) => overlaps({ start: b.start, end: b.end }, rWin))) return false;
  }
  if (equipmentId) {
    const eWin = equipmentWindow(service, customerStart);
    const busy = await loadEquipmentBusyIntervals([equipmentId], dateStr);
    if (busy.some((b) => overlaps({ start: b.start, end: b.end }, eWin))) return false;
  }
  return true;
}

/** Ask the DB to atomically place a hold on the chosen combination. */
export async function placeBookingHold(params: {
  service: Service;
  sessionToken: string;
  customerStart: Date;
  staffId: string | null;
  roomId: string | null;
  equipmentId?: string | null;
}): Promise<{ id: string } | { error: string }> {
  const { service, sessionToken, customerStart, staffId, roomId, equipmentId } = params;
  const customerEnd = addMinutes(customerStart, service.duration_minutes);
  const tWin = staffId ? therapistWindow(service, customerStart) : null;
  const rWin = roomId ? roomWindow(service, customerStart) : null;
  const eWin = equipmentId ? equipmentWindow(service, customerStart) : null;

  const { data, error } = await supabase.rpc('create_booking_hold', {
    p_session_token: sessionToken,
    p_service_id: service.id,
    p_customer_start: customerStart.toISOString(),
    p_customer_end: customerEnd.toISOString(),
    p_staff_id: staffId,
    p_staff_start: tWin?.start.toISOString() ?? null,
    p_staff_end: tWin?.end.toISOString() ?? null,
    p_room_id: roomId,
    p_room_start: rWin?.start.toISOString() ?? null,
    p_room_end: rWin?.end.toISOString() ?? null,
    p_equipment_id: equipmentId ?? null,
    p_equipment_type_id: null,
    p_equipment_start: eWin?.start.toISOString() ?? null,
    p_equipment_end: eWin?.end.toISOString() ?? null,
  });
  if (error) return { error: error.message };
  if (!data) return { error: 'hold_creation_failed' };
  const row = Array.isArray(data) ? data[0] : data;
  return { id: row.id as string };
}
