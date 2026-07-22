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
import { Plus, Pencil, Trash2, UserCheck, UserX, Settings } from 'lucide-react';
import Link from 'next/link';

interface Staff {
  id: string;
  name: string;
  bio: string | null;
  specialties: string[];
  image_url: string | null;
  is_active: boolean;
  created_at: string;
}

type StaffForm = {
  name: string;
  bio: string;
  specialties: string;
  image_url: string;
  is_active: boolean;
};

const EMPTY_FORM: StaffForm = { name: '', bio: '', specialties: '', image_url: '', is_active: true };

export default function AdminStaffPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<StaffForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    const { data } = await supabase.from('staff').select('*').order('name');
    setStaff(data ?? []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(s: Staff) {
    setEditingId(s.id);
    setForm({
      name: s.name,
      bio: s.bio ?? '',
      specialties: s.specialties.join(', '),
      image_url: s.image_url ?? '',
      is_active: s.is_active,
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.name.trim()) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      bio: form.bio.trim() || null,
      specialties: form.specialties.split(',').map((s) => s.trim()).filter(Boolean),
      image_url: form.image_url.trim() || null,
      is_active: form.is_active,
    };

    const { error } = editingId
      ? await supabase.from('staff').update(payload).eq('id', editingId)
      : await supabase.from('staff').insert(payload);

    setSaving(false);
    if (error) {
      toast({ title: editingId ? 'Update failed' : 'Create failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: editingId ? 'Staff updated' : 'Staff member added' });
      setDialogOpen(false);
      await load();
    }
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from('staff').delete().eq('id', id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Staff member removed' });
      setStaff((prev) => prev.filter((s) => s.id !== id));
    }
    setDeleteId(null);
  }

  async function toggleActive(s: Staff) {
    const { error } = await supabase.from('staff').update({ is_active: !s.is_active }).eq('id', s.id);
    if (!error) setStaff((prev) => prev.map((m) => m.id === s.id ? { ...m, is_active: !m.is_active } : m));
  }

  const active = staff.filter((s) => s.is_active);
  const inactive = staff.filter((s) => !s.is_active);

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Staff</h1>
          <p className="text-sm text-muted-foreground mt-1">{staff.length} team member{staff.length !== 1 ? 's' : ''}</p>
        </div>
        <Button onClick={openCreate} className="bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
          <Plus className="w-4 h-4" />
          Add Staff
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}
        </div>
      ) : staff.length === 0 ? (
        <div className="text-center py-20 text-sm text-muted-foreground">No staff yet. Add your first team member.</div>
      ) : (
        <div className="space-y-8">
          {active.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Active</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {active.map((s) => (
                  <StaffCard key={s.id} member={s} onEdit={() => openEdit(s)} onDelete={() => setDeleteId(s.id)} onToggle={() => toggleActive(s)} />
                ))}
              </div>
            </div>
          )}
          {inactive.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Inactive</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {inactive.map((s) => (
                  <StaffCard key={s.id} member={s} onEdit={() => openEdit(s)} onDelete={() => setDeleteId(s.id)} onToggle={() => toggleActive(s)} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Staff Member' : 'Add Staff Member'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Full Name *</Label>
              <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Jane Doe" className="mt-1.5" />
            </div>
            <div>
              <Label>Specialties</Label>
              <Input value={form.specialties} onChange={(e) => setForm((p) => ({ ...p, specialties: e.target.value }))} placeholder="Body, Face, Wellness" className="mt-1.5" />
              <p className="text-xs text-muted-foreground mt-1">Comma-separated list</p>
            </div>
            <div>
              <Label>Bio</Label>
              <textarea
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                placeholder="Brief bio..."
                className="mt-1.5 w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                rows={3}
              />
            </div>
            <div>
              <Label>Photo URL</Label>
              <Input value={form.image_url} onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))} placeholder="https://..." className="mt-1.5" />
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setForm((p) => ({ ...p, is_active: !p.is_active }))}
                className={`w-11 h-6 rounded-full transition-colors relative ${form.is_active ? 'bg-accent' : 'bg-muted'}`}
              >
                <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.is_active ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </button>
              <Label className="cursor-pointer" onClick={() => setForm((p) => ({ ...p, is_active: !p.is_active }))}>
                {form.is_active ? 'Active' : 'Inactive'}
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Member'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove staff member?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently remove this person from your team.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => deleteId && handleDelete(deleteId)}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StaffCard({ member, onEdit, onDelete, onToggle }: { member: Staff; onEdit: () => void; onDelete: () => void; onToggle: () => void }) {
  return (
    <div className={`bg-card border rounded-2xl p-5 hover:shadow-sm transition-all ${member.is_active ? 'border-border' : 'border-border opacity-60'}`}>
      <div className="flex items-start gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent shrink-0">
          {member.name[0].toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-foreground truncate">{member.name}</p>
          {member.specialties.length > 0 && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{member.specialties.join(' · ')}</p>
          )}
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${member.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
          {member.is_active ? 'Active' : 'Inactive'}
        </span>
      </div>
      {member.bio && <p className="text-xs text-muted-foreground mb-3 line-clamp-2">{member.bio}</p>}
      <Separator className="mb-3" />
      <div className="flex items-center gap-1">
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs gap-1.5 flex-1">
          <Link href={`/admin/staff/${member.id}`}>
            <Settings className="w-3 h-3" /> Manage
          </Link>
        </Button>
        <Button variant="ghost" size="sm" onClick={onEdit} className="h-7 text-xs gap-1.5 flex-1">
          <Pencil className="w-3 h-3" /> Edit
        </Button>
        <Button variant="ghost" size="sm" onClick={onToggle} className="h-7 text-xs gap-1.5 flex-1">
          {member.is_active ? <UserX className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
          {member.is_active ? 'Deactivate' : 'Activate'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDelete} className="h-7 text-xs gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10">
          <Trash2 className="w-3 h-3" />
        </Button>
      </div>
    </div>
  );
}
