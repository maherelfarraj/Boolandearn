'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { writeAudit } from '@/lib/tenant-resolver';
import {
  ClipboardList, Plus, Loader2, Clock, Bell, CheckCircle2, XCircle, Trash2, ArrowRight, User, Phone,
} from 'lucide-react';

type Status = 'waiting' | 'notified' | 'converted' | 'cancelled';

interface WaitEntry {
  id: string;
  tenant_id: string;
  user_id: string | null;
  service_id: string | null;
  staff_id: string | null;
  booking_date: string | null;
  time_slot: string | null;
  notes: string | null;
  status: Status;
  priority: number;
  created_at: string;
  notified_at: string | null;
  profile?: { full_name: string | null; phone: string | null } | null;
  service?: { name: string | null; duration_minutes: number | null; price: number | null } | null;
  staff?: { name: string | null } | null;
}

interface Customer { id: string; full_name: string | null; phone: string | null }
interface Service { id: string; name: string; duration_minutes: number; price: number }
interface StaffOption { id: string; name: string }

const STATUS_META: Record<Status, { label: string; className: string; icon: React.ElementType }> = {
  waiting: { label: 'Waiting', className: 'bg-amber-50 text-amber-700', icon: Clock },
  notified: { label: 'Notified', className: 'bg-blue-50 text-blue-700', icon: Bell },
  converted: { label: 'Booked', className: 'bg-emerald-50 text-emerald-700', icon: CheckCircle2 },
  cancelled: { label: 'Cancelled', className: 'bg-neutral-100 text-neutral-500', icon: XCircle },
};

export default function TenantWaitlistPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [entries, setEntries] = useState<WaitEntry[] | null>(null);
  const [tab, setTab] = useState<Status>('waiting');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [entRes, svcRes, staffRes, custRes] = await Promise.all([
      supabase
        .from('waitlist')
        .select(`
          id, tenant_id, user_id, service_id, staff_id, booking_date, time_slot,
          notes, status, priority, created_at, notified_at,
          profile:profiles!waitlist_user_id_fkey(full_name, phone),
          service:services(name, duration_minutes, price),
          staff:staff(name)
        `)
        .eq('tenant_id', ctx.tenantId)
        .order('priority', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('services').select('id, name, duration_minutes, price').eq('tenant_id', ctx.tenantId).order('name'),
      supabase.from('staff').select('id, name').eq('tenant_id', ctx.tenantId).eq('is_active', true).order('name'),
      supabase
        .from('tenant_customers')
        .select('profile:profiles(id, full_name, phone)')
        .eq('tenant_id', ctx.tenantId)
        .limit(500),
    ]);
    setEntries(((entRes.data ?? []) as any[]).map((e) => ({
      ...e,
      profile: Array.isArray(e.profile) ? e.profile[0] ?? null : e.profile,
      service: Array.isArray(e.service) ? e.service[0] ?? null : e.service,
      staff: Array.isArray(e.staff) ? e.staff[0] ?? null : e.staff,
    })) as WaitEntry[]);
    setServices((svcRes.data ?? []) as Service[]);
    setStaff((staffRes.data ?? []) as StaffOption[]);
    const custList: Customer[] = [];
    for (const row of (custRes.data ?? []) as any[]) if (row.profile) custList.push(row.profile);
    custList.sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? ''));
    setCustomers(custList);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c: Record<Status, number> = { waiting: 0, notified: 0, converted: 0, cancelled: 0 };
    for (const e of entries ?? []) c[e.status] += 1;
    return c;
  }, [entries]);

  const visible = useMemo(() => (entries ?? []).filter((e) => e.status === tab), [entries, tab]);

  useEffect(() => { setSelected(new Set()); }, [tab]);

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      if (prev.size === visible.length) return new Set();
      return new Set(visible.map((e) => e.id));
    });
  }

  async function bulkUpdate(status: Status) {
    if (!ctx || selected.size === 0) return;
    setBulkBusy(true);
    const patch: any = { status };
    if (status === 'notified') {
      const { data: sess } = await supabase.auth.getUser();
      patch.notified_at = new Date().toISOString();
      patch.notified_by = sess.user?.id ?? null;
    }
    const ids = Array.from(selected);
    const { error } = await supabase.from('waitlist').update(patch).in('id', ids).eq('tenant_id', ctx.tenantId);
    setBulkBusy(false);
    if (error) { toast({ title: 'Bulk update failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: `waitlist.bulk_${status}`, entityType: 'waitlist', after: { count: ids.length } });
    toast({ title: `Updated ${ids.length} entr${ids.length === 1 ? 'y' : 'ies'}`, description: `Marked ${STATUS_META[status].label.toLowerCase()}.` });
    setSelected(new Set());
    load();
  }

  async function bulkDelete() {
    if (!ctx || selected.size === 0 || !confirm(`Remove ${selected.size} waitlist entr${selected.size === 1 ? 'y' : 'ies'}?`)) return;
    setBulkBusy(true);
    const ids = Array.from(selected);
    const { error } = await supabase.from('waitlist').delete().in('id', ids).eq('tenant_id', ctx.tenantId);
    setBulkBusy(false);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'waitlist.bulk_delete', entityType: 'waitlist', after: { count: ids.length } });
    toast({ title: `Removed ${ids.length} entr${ids.length === 1 ? 'y' : 'ies'}` });
    setSelected(new Set());
    load();
  }

  async function updateStatus(entry: WaitEntry, status: Status) {
    if (!ctx) return;
    const patch: any = { status };
    if (status === 'notified' && !entry.notified_at) {
      const { data: sess } = await supabase.auth.getUser();
      patch.notified_at = new Date().toISOString();
      patch.notified_by = sess.user?.id ?? null;
    }
    const { error } = await supabase.from('waitlist').update(patch).eq('id', entry.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: `waitlist.${status}`, entityType: 'waitlist', entityId: entry.id });
    toast({ title: `Marked ${STATUS_META[status].label.toLowerCase()}` });
    load();
  }

  async function promoteToBooking(entry: WaitEntry) {
    if (!ctx || !entry.user_id || !entry.service_id || !entry.booking_date || !entry.time_slot) {
      toast({ title: 'Missing details', description: 'Need customer, service, date and time to book.', variant: 'destructive' });
      return;
    }
    const service = services.find((s) => s.id === entry.service_id);
    const { data: booking, error } = await supabase.from('bookings').insert({
      tenant_id: ctx.tenantId,
      user_id: entry.user_id,
      service_id: entry.service_id,
      staff_id: entry.staff_id,
      booking_date: entry.booking_date,
      time_slot: entry.time_slot,
      status: 'confirmed',
      total_price: service?.price ?? 0,
      notes: entry.notes,
    }).select('id').single();
    if (error) { toast({ title: 'Booking failed', description: error.message, variant: 'destructive' }); return; }
    await supabase.from('waitlist').update({
      status: 'converted',
      converted_booking_id: booking.id,
    }).eq('id', entry.id).eq('tenant_id', ctx.tenantId);
    await writeAudit({ tenantId: ctx.tenantId, action: 'waitlist.converted', entityType: 'waitlist', entityId: entry.id, after: { booking_id: booking.id } });
    toast({ title: 'Booking created', description: `${entry.booking_date} at ${entry.time_slot}` });
    load();
  }

  async function remove(entry: WaitEntry) {
    if (!ctx || !confirm('Remove this waitlist entry?')) return;
    const { error } = await supabase.from('waitlist').delete().eq('id', entry.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  if (!ctx || !entries) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  return (
    <div className="p-8 space-y-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Demand</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Waitlist</h1>
          <p className="text-sm text-neutral-500 mt-1">Turn missed slots into bookings — track who's waiting and promote when a spot opens.</p>
        </div>
        <Button onClick={() => setAddOpen(true)} className="bg-neutral-900 hover:bg-neutral-800 text-white">
          <Plus className="w-4 h-4 mr-1" /> Add to waitlist
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        {(['waiting', 'notified', 'converted', 'cancelled'] as Status[]).map((s) => {
          const meta = STATUS_META[s];
          const Icon = meta.icon;
          const active = tab === s;
          return (
            <button
              key={s}
              onClick={() => setTab(s)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm border transition ${active ? 'bg-neutral-900 border-neutral-900 text-white' : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-300'}`}
            >
              <Icon className="w-3.5 h-3.5" />
              {meta.label}
              <span className={`ml-1 text-[10px] tabular-nums ${active ? 'text-neutral-300' : 'text-neutral-500'}`}>{counts[s]}</span>
            </button>
          );
        })}
      </div>

      <section className="rounded-2xl bg-white border border-neutral-200 overflow-hidden">
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-neutral-200 bg-neutral-50 text-xs">
            <span className="font-medium text-neutral-900">{selected.size} selected</span>
            <span className="text-neutral-500">·</span>
            {tab === 'waiting' && (
              <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => bulkUpdate('notified')} className="h-7 text-xs">Notify</Button>
            )}
            {tab !== 'converted' && tab !== 'cancelled' && (
              <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => bulkUpdate('cancelled')} className="h-7 text-xs">Cancel</Button>
            )}
            <Button size="sm" variant="outline" disabled={bulkBusy} onClick={bulkDelete} className="h-7 text-xs text-red-700 border-red-200 hover:bg-red-50">Remove</Button>
            <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => setSelected(new Set())} className="h-7 text-xs ml-auto">Clear</Button>
          </div>
        )}
        {visible.length === 0 ? (
          <div className="py-16 text-center text-sm text-neutral-500">
            <ClipboardList className="w-6 h-6 mx-auto text-neutral-300" />
            <p className="mt-3">Nothing in <span className="lowercase">{STATUS_META[tab].label}</span>.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
              <tr>
                <th className="px-3 py-3 w-8">
                  <input type="checkbox" checked={selected.size > 0 && selected.size === visible.length} onChange={toggleAll} aria-label="Select all" className="h-3.5 w-3.5 rounded border-neutral-300" />
                </th>
                <th className="text-left px-5 py-3 font-medium">Customer</th>
                <th className="text-left px-5 py-3 font-medium">Service</th>
                <th className="text-left px-5 py-3 font-medium">Requested</th>
                <th className="text-left px-5 py-3 font-medium">Staff</th>
                <th className="text-left px-5 py-3 font-medium">Notes</th>
                <th className="text-right px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <tr key={e.id} className={`border-t border-neutral-50 transition ${selected.has(e.id) ? 'bg-neutral-50' : 'hover:bg-neutral-50/50'}`}>
                  <td className="px-3 py-3">
                    <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleOne(e.id)} aria-label="Select entry" className="h-3.5 w-3.5 rounded border-neutral-300" />
                  </td>
                  <td className="px-5 py-3">
                    <p className="text-neutral-900">{e.profile?.full_name ?? 'Customer'}</p>
                    {e.profile?.phone && <p className="text-[11px] text-neutral-500">{e.profile.phone}</p>}
                  </td>
                  <td className="px-5 py-3 text-neutral-800">{e.service?.name ?? '—'}</td>
                  <td className="px-5 py-3">
                    {e.booking_date ? (
                      <>
                        <p className="text-neutral-900 tabular-nums text-xs">{e.booking_date}</p>
                        <p className="text-[11px] text-neutral-500 tabular-nums">{e.time_slot ?? 'Any time'}</p>
                      </>
                    ) : (
                      <span className="text-neutral-400 text-xs">Flexible</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-neutral-600 text-xs">{e.staff?.name ?? 'Any'}</td>
                  <td className="px-5 py-3 text-xs text-neutral-500 max-w-[240px] truncate">{e.notes ?? '—'}</td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex gap-1">
                      {e.status === 'waiting' && (
                        <>
                          <button onClick={() => updateStatus(e, 'notified')} className="text-[10px] uppercase tracking-widest text-blue-700 hover:underline px-2">Notify</button>
                          <button onClick={() => promoteToBooking(e)} className="text-[10px] uppercase tracking-widest text-emerald-700 hover:underline inline-flex items-center gap-0.5 px-2">Book <ArrowRight className="w-2.5 h-2.5" /></button>
                          <button onClick={() => updateStatus(e, 'cancelled')} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:underline px-2">Cancel</button>
                        </>
                      )}
                      {e.status === 'notified' && (
                        <>
                          <button onClick={() => promoteToBooking(e)} className="text-[10px] uppercase tracking-widest text-emerald-700 hover:underline inline-flex items-center gap-0.5 px-2">Book <ArrowRight className="w-2.5 h-2.5" /></button>
                          <button onClick={() => updateStatus(e, 'waiting')} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:underline px-2">Re-queue</button>
                          <button onClick={() => updateStatus(e, 'cancelled')} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:underline px-2">Cancel</button>
                        </>
                      )}
                      {(e.status === 'converted' || e.status === 'cancelled') && (
                        <button onClick={() => remove(e)} className="p-1 rounded text-neutral-400 hover:text-red-600 hover:bg-red-50 transition"><Trash2 className="w-3 h-3" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <AddDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        tenantId={ctx.tenantId}
        services={services}
        staff={staff}
        customers={customers}
        onSaved={() => { setAddOpen(false); load(); }}
      />
    </div>
  );
}

function AddDialog({ open, onClose, tenantId, services, staff, customers, onSaved }: {
  open: boolean; onClose: () => void; tenantId: string;
  services: Service[]; staff: StaffOption[]; customers: Customer[]; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [userId, setUserId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState('0');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setUserId(''); setServiceId(''); setStaffId('');
    setDate(''); setTime(''); setNotes(''); setPriority('0'); setSearch('');
  }, [open]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers.slice(0, 20);
    return customers.filter((c) => (c.full_name ?? '').toLowerCase().includes(q) || (c.phone ?? '').includes(q)).slice(0, 20);
  }, [customers, search]);

  async function save() {
    if (!userId || !serviceId) { toast({ title: 'Customer and service required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const { error } = await supabase.from('waitlist').insert({
        tenant_id: tenantId,
        user_id: userId,
        service_id: serviceId,
        staff_id: staffId || null,
        booking_date: date || null,
        time_slot: time || null,
        notes: notes.trim() || null,
        priority: parseInt(priority, 10) || 0,
        status: 'waiting',
      });
      if (error) throw error;
      toast({ title: 'Added to waitlist' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }

  const selectedCustomer = customers.find((c) => c.id === userId);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Add to waitlist</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <span className="text-[10px] uppercase tracking-widest text-neutral-500 block mb-1">Customer</span>
            {selectedCustomer ? (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-900">{selectedCustomer.full_name ?? 'Customer'}</p>
                  {selectedCustomer.phone && <p className="text-xs text-neutral-500">{selectedCustomer.phone}</p>}
                </div>
                <button onClick={() => setUserId('')} className="text-[10px] uppercase tracking-widest text-neutral-500 hover:underline">Change</button>
              </div>
            ) : (
              <>
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or phone" className="mb-1" />
                <div className="rounded-lg border border-neutral-200 max-h-40 overflow-y-auto">
                  {filteredCustomers.length === 0 ? (
                    <p className="text-center py-3 text-xs text-neutral-500">No customers.</p>
                  ) : filteredCustomers.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setUserId(c.id)}
                      className="w-full text-left px-3 py-2 hover:bg-neutral-50 border-b border-neutral-50 text-sm flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <User className="w-3 h-3 text-neutral-400 shrink-0" />
                        <span className="truncate">{c.full_name ?? 'Customer'}</span>
                      </span>
                      {c.phone && <span className="text-[11px] text-neutral-500 tabular-nums inline-flex items-center gap-1 shrink-0"><Phone className="w-2.5 h-2.5" />{c.phone}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Service</span>
              <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="">Select service…</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Staff (optional)</span>
              <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-full h-10 rounded-md border border-neutral-200 bg-white text-sm px-2">
                <option value="">Any</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Preferred date</span>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Preferred time</span>
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Priority</span>
              <Input type="number" min={0} step={1} value={priority} onChange={(e) => setPriority(e.target.value)} />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Notes</span>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Allergies, preferences, flexibility on time…" />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              Add
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
