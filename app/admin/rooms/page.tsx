'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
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
import { Plus, Pencil, Trash2, DoorOpen, Home } from 'lucide-react';
import { Room, RoomType } from '@/lib/types';

interface RoomForm {
  name: string;
  room_type_id: string;
  capacity: number;
  is_active: boolean;
  notes: string;
}

interface RoomTypeForm {
  name: string;
  description: string;
}

const EMPTY_ROOM: RoomForm = { name: '', room_type_id: '', capacity: 1, is_active: true, notes: '' };
const EMPTY_ROOM_TYPE: RoomTypeForm = { name: '', description: '' };

export default function AdminRoomsPage() {
  const [rooms, setRooms] = useState<(Room & { room_type: RoomType | null })[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const [roomDialogOpen, setRoomDialogOpen] = useState(false);
  const [roomForm, setRoomForm] = useState<RoomForm>(EMPTY_ROOM);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [deleteRoomId, setDeleteRoomId] = useState<string | null>(null);
  const [savingRoom, setSavingRoom] = useState(false);

  const [typeDialogOpen, setTypeDialogOpen] = useState(false);
  const [typeForm, setTypeForm] = useState<RoomTypeForm>(EMPTY_ROOM_TYPE);
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [deleteTypeId, setDeleteTypeId] = useState<string | null>(null);
  const [savingType, setSavingType] = useState(false);

  async function load() {
    const [roomsRes, typesRes] = await Promise.all([
      supabase.from('rooms').select('*, room_type:room_types(*)').order('name'),
      supabase.from('room_types').select('*').order('name'),
    ]);
    setRooms((roomsRes.data ?? []) as any);
    setRoomTypes((typesRes.data ?? []) as RoomType[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreateRoom() {
    setEditingRoomId(null);
    setRoomForm({ ...EMPTY_ROOM, room_type_id: roomTypes[0]?.id ?? '' });
    setRoomDialogOpen(true);
  }

  function openEditRoom(r: Room & { room_type: RoomType | null }) {
    setEditingRoomId(r.id);
    setRoomForm({
      name: r.name,
      room_type_id: r.room_type_id ?? '',
      capacity: r.capacity,
      is_active: r.is_active,
      notes: r.notes ?? '',
    });
    setRoomDialogOpen(true);
  }

  async function saveRoom() {
    if (!roomForm.name) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }
    setSavingRoom(true);
    const payload = {
      name: roomForm.name,
      room_type_id: roomForm.room_type_id || null,
      capacity: roomForm.capacity,
      is_active: roomForm.is_active,
      notes: roomForm.notes || null,
    };
    const { error } = editingRoomId
      ? await supabase.from('rooms').update(payload).eq('id', editingRoomId)
      : await supabase.from('rooms').insert(payload);
    if (error) {
      toast({ title: editingRoomId ? 'Update failed' : 'Create failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: editingRoomId ? 'Room updated' : 'Room created' });
      setRoomDialogOpen(false);
      await load();
    }
    setSavingRoom(false);
  }

  async function confirmDeleteRoom() {
    if (!deleteRoomId) return;
    const { error } = await supabase.from('rooms').delete().eq('id', deleteRoomId);
    if (error) toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    else toast({ title: 'Room deleted' });
    setDeleteRoomId(null);
    await load();
  }

  function openCreateType() {
    setEditingTypeId(null);
    setTypeForm(EMPTY_ROOM_TYPE);
    setTypeDialogOpen(true);
  }

  function openEditType(rt: RoomType) {
    setEditingTypeId(rt.id);
    setTypeForm({ name: rt.name, description: rt.description ?? '' });
    setTypeDialogOpen(true);
  }

  async function saveType() {
    if (!typeForm.name) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }
    setSavingType(true);
    const payload = { name: typeForm.name, description: typeForm.description || null };
    const { error } = editingTypeId
      ? await supabase.from('room_types').update(payload).eq('id', editingTypeId)
      : await supabase.from('room_types').insert(payload);
    if (error) {
      toast({ title: editingTypeId ? 'Update failed' : 'Create failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: editingTypeId ? 'Room type updated' : 'Room type created' });
      setTypeDialogOpen(false);
      await load();
    }
    setSavingType(false);
  }

  async function confirmDeleteType() {
    if (!deleteTypeId) return;
    const { error } = await supabase.from('room_types').delete().eq('id', deleteTypeId);
    if (error) toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    else toast({ title: 'Room type deleted' });
    setDeleteTypeId(null);
    await load();
  }

  return (
    <div className="p-6 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Rooms & Spaces</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Configure the physical rooms that your services can be booked into.
          </p>
        </div>
      </header>

      <Separator />

      {/* Room types */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Home className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Room types</h2>
          </div>
          <Button size="sm" variant="outline" onClick={openCreateType}>
            <Plus className="w-4 h-4 mr-1" /> New type
          </Button>
        </div>
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
        ) : roomTypes.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">No room types yet.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {roomTypes.map((rt) => (
              <div key={rt.id} className="rounded-xl border border-border/60 bg-secondary/30 p-3 group hover:border-accent/50 transition">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">{rt.name}</p>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                    <button onClick={() => openEditType(rt)} className="p-1 rounded hover:bg-accent/10 text-muted-foreground hover:text-accent">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => setDeleteTypeId(rt.id)} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {rt.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{rt.description}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      <Separator />

      {/* Rooms */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <DoorOpen className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide">Rooms</h2>
          </div>
          <Button size="sm" onClick={openCreateRoom} className="bg-accent text-accent-foreground hover:bg-accent/90">
            <Plus className="w-4 h-4 mr-1" /> New room
          </Button>
        </div>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
          </div>
        ) : rooms.length === 0 ? (
          <p className="text-sm text-muted-foreground italic">No rooms yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rooms.map((r) => (
              <div key={r.id} className="rounded-xl border border-border/60 bg-card p-4 hover:border-accent/50 transition group">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{r.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {r.room_type?.name ?? 'No type'} · Capacity {r.capacity}
                      {!r.is_active && ' · Inactive'}
                    </p>
                    {r.notes && <p className="text-xs text-muted-foreground/80 mt-1.5 line-clamp-2">{r.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                    <button onClick={() => openEditRoom(r)} className="p-1.5 rounded-md hover:bg-accent/10 text-muted-foreground hover:text-accent">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => setDeleteRoomId(r.id)} className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Room dialog */}
      <Dialog open={roomDialogOpen} onOpenChange={setRoomDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingRoomId ? 'Edit room' : 'New room'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Name</Label>
              <Input value={roomForm.name} onChange={(e) => setRoomForm((p) => ({ ...p, name: e.target.value }))} className="mt-1.5" />
            </div>
            <div>
              <Label>Room type</Label>
              <select
                value={roomForm.room_type_id}
                onChange={(e) => setRoomForm((p) => ({ ...p, room_type_id: e.target.value }))}
                className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5"
              >
                <option value="">Untyped</option>
                {roomTypes.map((rt) => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Capacity</Label>
                <Input type="number" min="1" value={roomForm.capacity} onChange={(e) => setRoomForm((p) => ({ ...p, capacity: parseInt(e.target.value) || 1 }))} className="mt-1.5" />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" className="accent-accent" checked={roomForm.is_active} onChange={(e) => setRoomForm((p) => ({ ...p, is_active: e.target.checked }))} />
                  Active
                </label>
              </div>
            </div>
            <div>
              <Label>Notes</Label>
              <textarea
                value={roomForm.notes}
                onChange={(e) => setRoomForm((p) => ({ ...p, notes: e.target.value }))}
                rows={3}
                className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoomDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveRoom} disabled={savingRoom} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {savingRoom ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Type dialog */}
      <Dialog open={typeDialogOpen} onOpenChange={setTypeDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingTypeId ? 'Edit room type' : 'New room type'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Name</Label>
              <Input value={typeForm.name} onChange={(e) => setTypeForm((p) => ({ ...p, name: e.target.value }))} className="mt-1.5" />
            </div>
            <div>
              <Label>Description</Label>
              <textarea
                value={typeForm.description}
                onChange={(e) => setTypeForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
                className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTypeDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveType} disabled={savingType} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {savingType ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmations */}
      <AlertDialog open={!!deleteRoomId} onOpenChange={(open) => !open && setDeleteRoomId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this room?</AlertDialogTitle>
            <AlertDialogDescription>Existing bookings that reference this room may be affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteRoom} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTypeId} onOpenChange={(open) => !open && setDeleteTypeId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this room type?</AlertDialogTitle>
            <AlertDialogDescription>Rooms of this type will keep working but lose their type label.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteType} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
