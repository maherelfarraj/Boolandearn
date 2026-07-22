'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { Service, ServiceCategory, RoomType, BookingResourceMode } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Plus, Pencil, Trash2, Clock, Settings2 } from 'lucide-react';

type ServiceForm = {
  name: string;
  description: string;
  category: ServiceCategory;
  duration_minutes: number;
  price: string;
  image_url: string;
  booking_resource_mode: BookingResourceMode;
  preparation_minutes: number;
  cleanup_minutes: number;
  therapist_buffer_before_minutes: number;
  therapist_buffer_after_minutes: number;
  room_buffer_before_minutes: number;
  room_buffer_after_minutes: number;
  allow_customer_select_therapist: boolean;
  allow_customer_select_room: boolean;
  allow_automatic_assignment: boolean;
  max_simultaneous_bookings: number;
  online_booking_enabled: boolean;
  room_type_ids: string[];
};

const EMPTY_FORM: ServiceForm = {
  name: '',
  description: '',
  category: 'Body',
  duration_minutes: 60,
  price: '',
  image_url: '',
  booking_resource_mode: 'therapist_and_room',
  preparation_minutes: 10,
  cleanup_minutes: 15,
  therapist_buffer_before_minutes: 0,
  therapist_buffer_after_minutes: 0,
  room_buffer_before_minutes: 0,
  room_buffer_after_minutes: 5,
  allow_customer_select_therapist: true,
  allow_customer_select_room: false,
  allow_automatic_assignment: true,
  max_simultaneous_bookings: 1,
  online_booking_enabled: true,
  room_type_ids: [],
};

const RESOURCE_MODE_OPTIONS: { value: BookingResourceMode; label: string; description: string }[] = [
  { value: 'therapist_only', label: 'Therapist only', description: 'Bookable when at least one qualified therapist is free.' },
  { value: 'room_only', label: 'Room only', description: 'Bookable when at least one compatible room is free.' },
  { value: 'therapist_and_room', label: 'Therapist and room', description: 'Both a qualified therapist and a compatible room must be free.' },
  { value: 'therapist_or_room', label: 'Therapist or room', description: 'Either resource being free is enough (use sparingly).' },
  { value: 'no_resource', label: 'No resource', description: 'Bookable at any operating hour with no resource check.' },
];

function resourceSummary(form: ServiceForm, roomTypes: RoomType[]): string {
  const roomTypeNames = form.room_type_ids
    .map((id) => roomTypes.find((rt) => rt.id === id)?.name)
    .filter(Boolean)
    .join(', ');
  const totalRoomBlock = form.duration_minutes + form.preparation_minutes + form.cleanup_minutes + form.room_buffer_after_minutes + form.room_buffer_before_minutes;
  const totalStaffBlock = form.duration_minutes + form.therapist_buffer_before_minutes + form.therapist_buffer_after_minutes;
  switch (form.booking_resource_mode) {
    case 'therapist_only':
      return `Bookable when at least one qualified therapist is free for ${totalStaffBlock} minutes.`;
    case 'room_only':
      return `Bookable when at least one ${roomTypeNames || 'compatible'} room is free for ${totalRoomBlock} minutes.`;
    case 'therapist_and_room':
      return `Bookable only when a qualified therapist (${totalStaffBlock} min block) AND a ${roomTypeNames || 'compatible'} room (${totalRoomBlock} min block) are both free.`;
    case 'therapist_or_room':
      return `Bookable when either a qualified therapist or a ${roomTypeNames || 'compatible'} room is free.`;
    case 'no_resource':
      return 'Bookable at any operating hour with no resource requirement.';
    case 'equipment_only':
      return `Bookable when the required equipment is free for ${form.duration_minutes} minutes.`;
    case 'therapist_and_equipment':
      return `Bookable only when a qualified therapist AND the required equipment are both free.`;
    case 'room_and_equipment':
      return `Bookable only when a ${roomTypeNames || 'compatible'} room AND the required equipment are both free.`;
    case 'therapist_room_and_equipment':
      return `Bookable only when a qualified therapist, a ${roomTypeNames || 'compatible'} room, AND the required equipment are all free.`;
    default:
      return 'Bookable when required resources are available.';
  }
}

const DURATION_OPTIONS = [15, 30, 45, 60, 75, 90, 120];
const CATEGORY_OPTIONS: ServiceCategory[] = ['Body', 'Face', 'Wellness'];

const categoryStyle: Record<ServiceCategory, string> = {
  Body: 'bg-amber-100 text-amber-800',
  Face: 'bg-rose-100 text-rose-800',
  Wellness: 'bg-teal-100 text-teal-800',
};

export default function AdminServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    const [servicesRes, roomTypesRes] = await Promise.all([
      supabase.from('services').select('*').order('category').order('name'),
      supabase.from('room_types').select('*').order('name'),
    ]);
    setServices((servicesRes.data ?? []) as Service[]);
    setRoomTypes((roomTypesRes.data ?? []) as RoomType[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  async function openEdit(s: Service) {
    setEditingId(s.id);
    const { data: srt } = await supabase
      .from('service_room_types')
      .select('room_type_id')
      .eq('service_id', s.id);
    setForm({
      name: s.name,
      description: s.description ?? '',
      category: s.category as ServiceCategory,
      duration_minutes: s.duration_minutes,
      price: String(s.price),
      image_url: s.image_url ?? '',
      booking_resource_mode: s.booking_resource_mode,
      preparation_minutes: s.preparation_minutes,
      cleanup_minutes: s.cleanup_minutes,
      therapist_buffer_before_minutes: s.therapist_buffer_before_minutes,
      therapist_buffer_after_minutes: s.therapist_buffer_after_minutes,
      room_buffer_before_minutes: s.room_buffer_before_minutes,
      room_buffer_after_minutes: s.room_buffer_after_minutes,
      allow_customer_select_therapist: s.allow_customer_select_therapist,
      allow_customer_select_room: s.allow_customer_select_room,
      allow_automatic_assignment: s.allow_automatic_assignment,
      max_simultaneous_bookings: s.max_simultaneous_bookings,
      online_booking_enabled: s.online_booking_enabled,
      room_type_ids: (srt ?? []).map((r) => r.room_type_id as string),
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.name || !form.price) {
      toast({ title: 'Required fields missing', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name,
      description: form.description || null,
      category: form.category,
      duration_minutes: form.duration_minutes,
      price: parseFloat(form.price),
      image_url: form.image_url || null,
      booking_resource_mode: form.booking_resource_mode,
      preparation_minutes: form.preparation_minutes,
      cleanup_minutes: form.cleanup_minutes,
      therapist_buffer_before_minutes: form.therapist_buffer_before_minutes,
      therapist_buffer_after_minutes: form.therapist_buffer_after_minutes,
      room_buffer_before_minutes: form.room_buffer_before_minutes,
      room_buffer_after_minutes: form.room_buffer_after_minutes,
      allow_customer_select_therapist: form.allow_customer_select_therapist,
      allow_customer_select_room: form.allow_customer_select_room,
      allow_automatic_assignment: form.allow_automatic_assignment,
      max_simultaneous_bookings: form.max_simultaneous_bookings,
      online_booking_enabled: form.online_booking_enabled,
    };

    let serviceId = editingId;
    if (editingId) {
      const { error } = await supabase.from('services').update(payload).eq('id', editingId);
      if (error) {
        toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
        setSaving(false);
        return;
      }
    } else {
      const { data, error } = await supabase.from('services').insert(payload).select().maybeSingle();
      if (error || !data) {
        toast({ title: 'Create failed', description: error?.message ?? 'Please try again.', variant: 'destructive' });
        setSaving(false);
        return;
      }
      serviceId = data.id as string;
    }

    if (serviceId) {
      await supabase.from('service_room_types').delete().eq('service_id', serviceId);
      if (form.room_type_ids.length > 0) {
        await supabase.from('service_room_types').insert(
          form.room_type_ids.map((rtId, idx) => ({ service_id: serviceId, room_type_id: rtId, priority: idx + 1 }))
        );
      }
    }

    toast({ title: editingId ? 'Service updated' : 'Service created' });
    setDialogOpen(false);
    await load();
    setSaving(false);
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from('services').delete().eq('id', id);
    if (error) {
      toast({
        title: 'Cannot delete service',
        description: 'This service has existing bookings. Cancel them first.',
        variant: 'destructive',
      });
    } else {
      toast({ title: 'Service deleted' });
      setServices((prev) => prev.filter((s) => s.id !== id));
    }
    setDeleteId(null);
  }

  const grouped = CATEGORY_OPTIONS.reduce<Record<ServiceCategory, Service[]>>(
    (acc, cat) => {
      acc[cat] = services.filter((s) => s.category === cat);
      return acc;
    },
    { Body: [], Face: [], Wellness: [] }
  );

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Services</h1>
          <p className="text-sm text-muted-foreground mt-1">{services.length} treatments in catalog</p>
        </div>
        <Button onClick={openCreate} className="bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
          <Plus className="w-4 h-4" />
          Add Service
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="bg-card border border-border rounded-2xl overflow-hidden">
              <Skeleton className="h-40 w-full rounded-none" />
              <div className="p-4 space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {CATEGORY_OPTIONS.map((cat) => grouped[cat].length > 0 && (
            <div key={cat}>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">{cat}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {grouped[cat].map((s) => (
                  <ServiceCard
                    key={s.id}
                    service={s}
                    onEdit={() => openEdit(s)}
                    onDelete={() => setDeleteId(s.id)}
                    categoryStyle={categoryStyle}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Service' : 'Add New Service'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <Label>Name *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Swedish Massage"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm((p) => ({ ...p, category: v as ServiceCategory }))}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Duration</Label>
                <Select
                  value={String(form.duration_minutes)}
                  onValueChange={(v) => setForm((p) => ({ ...p, duration_minutes: parseInt(v) }))}
                >
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DURATION_OPTIONS.map((d) => <SelectItem key={d} value={String(d)}>{d} min</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Price ($) *</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                  placeholder="85.00"
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label>Image URL</Label>
                <Input
                  value={form.image_url}
                  onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))}
                  placeholder="https://..."
                  className="mt-1.5"
                />
              </div>
              <div className="col-span-2">
                <Label>Description</Label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Brief description of the treatment..."
                  className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                  rows={3}
                />
              </div>
            </div>

            {/* Booking Resources */}
            <div className="space-y-4 rounded-xl border border-border/60 bg-secondary/30 p-4">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-semibold text-foreground">Booking Resources</h3>
              </div>
              <div>
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">Booking depends on</Label>
                <div className="mt-2 grid gap-2">
                  {RESOURCE_MODE_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-all ${form.booking_resource_mode === opt.value ? 'border-accent bg-accent/5 ring-1 ring-accent' : 'border-border hover:border-accent/40'}`}
                    >
                      <input
                        type="radio"
                        name="resource_mode"
                        className="mt-0.5 accent-accent"
                        checked={form.booking_resource_mode === opt.value}
                        onChange={() => setForm((p) => ({ ...p, booking_resource_mode: opt.value }))}
                      />
                      <div>
                        <p className="text-sm font-medium text-foreground">{opt.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {(form.booking_resource_mode === 'room_only' || form.booking_resource_mode === 'therapist_and_room' || form.booking_resource_mode === 'therapist_or_room') && (
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Compatible room types</Label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {roomTypes.length === 0 && <p className="text-xs text-muted-foreground">No room types configured yet.</p>}
                    {roomTypes.map((rt) => {
                      const selected = form.room_type_ids.includes(rt.id);
                      return (
                        <button
                          key={rt.id}
                          type="button"
                          onClick={() => setForm((p) => ({
                            ...p,
                            room_type_ids: selected ? p.room_type_ids.filter((id) => id !== rt.id) : [...p.room_type_ids, rt.id],
                          }))}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${selected ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/40'}`}
                        >
                          {rt.name}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-2">Any active room of a selected type may be assigned. Leave empty to allow any room.</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Room prep (min)</Label>
                  <Input type="number" min="0" value={form.preparation_minutes} onChange={(e) => setForm((p) => ({ ...p, preparation_minutes: parseInt(e.target.value) || 0 }))} className="mt-1.5" />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Room cleanup (min)</Label>
                  <Input type="number" min="0" value={form.cleanup_minutes} onChange={(e) => setForm((p) => ({ ...p, cleanup_minutes: parseInt(e.target.value) || 0 }))} className="mt-1.5" />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Therapist buffer before</Label>
                  <Input type="number" min="0" value={form.therapist_buffer_before_minutes} onChange={(e) => setForm((p) => ({ ...p, therapist_buffer_before_minutes: parseInt(e.target.value) || 0 }))} className="mt-1.5" />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Therapist buffer after</Label>
                  <Input type="number" min="0" value={form.therapist_buffer_after_minutes} onChange={(e) => setForm((p) => ({ ...p, therapist_buffer_after_minutes: parseInt(e.target.value) || 0 }))} className="mt-1.5" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input type="checkbox" className="accent-accent" checked={form.allow_customer_select_therapist} onChange={(e) => setForm((p) => ({ ...p, allow_customer_select_therapist: e.target.checked }))} />
                  Customer can choose therapist
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input type="checkbox" className="accent-accent" checked={form.allow_automatic_assignment} onChange={(e) => setForm((p) => ({ ...p, allow_automatic_assignment: e.target.checked }))} />
                  Automatic assignment
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input type="checkbox" className="accent-accent" checked={form.online_booking_enabled} onChange={(e) => setForm((p) => ({ ...p, online_booking_enabled: e.target.checked }))} />
                  Online booking enabled
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input type="checkbox" className="accent-accent" checked={form.allow_customer_select_room} onChange={(e) => setForm((p) => ({ ...p, allow_customer_select_room: e.target.checked }))} />
                  Customer can choose room
                </label>
              </div>

              <div className="rounded-lg bg-background/60 border border-border/60 p-3 text-xs text-muted-foreground leading-relaxed">
                <span className="font-medium text-foreground">Summary: </span>
                {resourceSummary(form, roomTypes)}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={handleSave}
              disabled={saving}
              className="bg-accent text-accent-foreground hover:bg-accent/90"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Service'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this service?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. If this service has existing bookings, deletion will fail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteId && handleDelete(deleteId)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ServiceCard({
  service,
  onEdit,
  onDelete,
  categoryStyle,
}: {
  service: Service;
  onEdit: () => void;
  onDelete: () => void;
  categoryStyle: Record<ServiceCategory, string>;
}) {
  return (
    <div className="group bg-card border border-border rounded-2xl overflow-hidden hover:shadow-md transition-all">
      <div className="relative h-36 overflow-hidden bg-muted">
        {service.image_url ? (
          <Image
            src={service.image_url}
            alt={service.name}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground/30 text-4xl">
            ✦
          </div>
        )}
        <span className={`absolute top-2 left-2 text-xs font-medium px-2 py-0.5 rounded-full ${categoryStyle[service.category as ServiceCategory]}`}>
          {service.category}
        </span>
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-semibold text-sm text-foreground leading-snug">{service.name}</h3>
          <span className="text-sm font-bold text-accent shrink-0">${service.price}</span>
        </div>
        <p className="text-xs text-muted-foreground flex items-center gap-1 mb-3">
          <Clock className="w-3 h-3" />{service.duration_minutes} min
        </p>
        <Separator className="mb-3" />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onEdit}
            className="h-7 text-xs gap-1.5 flex-1"
          >
            <Pencil className="w-3 h-3" />
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="h-7 text-xs gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10 flex-1"
          >
            <Trash2 className="w-3 h-3" />
            Delete
          </Button>
        </div>
      </div>
    </div>
  );
}
