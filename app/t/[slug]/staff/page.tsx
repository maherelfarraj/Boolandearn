'use client';

import { useEffect, useState } from 'react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { UserCircle, Plus, Pencil, Trash2, Search } from 'lucide-react';

interface Staff {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  name: string;
  bio: string | null;
  specialties: string[] | null;
  image_url: string | null;
  is_active: boolean;
}

const empty: Partial<Staff> = {
  name: '',
  bio: '',
  specialties: [],
  image_url: '',
  is_active: true,
};

export default function TenantStaffPage() {
  const { ctx } = useTenant();
  const [rows, setRows] = useState<Staff[] | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Partial<Staff> | null>(null);
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ctx) return;
    void load();
  }, [ctx?.tenantId, ctx?.branchId]);

  async function load() {
    if (!ctx) return;
    let q = supabase
      .from('staff')
      .select('id, tenant_id, branch_id, name, bio, specialties, image_url, is_active')
      .eq('tenant_id', ctx.tenantId)
      .order('name');
    if (ctx.branchId) q = q.or(`branch_id.eq.${ctx.branchId},branch_id.is.null`);
    const { data } = await q;
    setRows((data ?? []) as Staff[]);
  }

  function openEdit(s?: Staff) {
    if (s) {
      setEditing(s);
      setSpecialtiesText((s.specialties ?? []).join(', '));
    } else {
      setEditing({ ...empty });
      setSpecialtiesText('');
    }
  }

  async function save() {
    if (!ctx || !editing) return;
    setSaving(true);
    const specialties = specialtiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const payload = {
      tenant_id: ctx.tenantId,
      branch_id: ctx.branchId ?? null,
      name: editing.name?.trim(),
      bio: editing.bio?.trim() || null,
      specialties: specialties.length > 0 ? specialties : null,
      image_url: editing.image_url?.trim() || null,
      is_active: !!editing.is_active,
    };
    let error;
    if (editing.id) {
      ({ error } = await supabase.from('staff').update(payload).eq('id', editing.id));
    } else {
      ({ error } = await supabase.from('staff').insert(payload));
    }
    setSaving(false);
    if (error) {
      toast({ title: 'Save failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({
      tenantId: ctx.tenantId,
      branchId: ctx.branchId ?? null,
      action: editing.id ? 'staff.updated' : 'staff.created',
      entityType: 'staff',
      entityId: editing.id ?? undefined,
      after: payload,
    });
    setEditing(null);
    await load();
    toast({ title: editing.id ? 'Staff updated' : 'Staff added' });
  }

  async function remove(s: Staff) {
    if (!ctx) return;
    if (!confirm(`Remove ${s.name}? Historical bookings stay intact.`)) return;
    const { error } = await supabase.from('staff').delete().eq('id', s.id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'staff.deleted', entityType: 'staff', entityId: s.id, before: s });
    await load();
  }

  if (!ctx || !rows) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const filtered = rows.filter((r) => !query || r.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">People</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Staff</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Practitioners and providers for {ctx.branch?.name ?? ctx.tenant.name}.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-56">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input placeholder="Search staff" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
          </div>
          <Button onClick={() => openEdit()} className="bg-neutral-900 hover:bg-neutral-800">
            <Plus className="w-4 h-4 mr-1.5" /> Add staff
          </Button>
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
          <UserCircle className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">No staff yet. Add practitioners so customers can book them.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((s) => (
            <article key={s.id} className="rounded-2xl bg-white border border-neutral-200 p-5">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center overflow-hidden">
                  {s.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.image_url} alt={s.name} className="w-full h-full object-cover" />
                  ) : (
                    <UserCircle className="w-6 h-6 text-neutral-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-neutral-900 truncate">{s.name}</h3>
                      {!s.is_active && <span className="text-[10px] uppercase tracking-widest text-red-600">Inactive</span>}
                    </div>
                    <div className="flex flex-col gap-1">
                      <button onClick={() => openEdit(s)} className="p-1 rounded hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition" aria-label="Edit">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => remove(s)} className="p-1 rounded hover:bg-red-50 text-neutral-500 hover:text-red-600 transition" aria-label="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {s.bio && <p className="mt-1 text-xs text-neutral-600 line-clamp-2">{s.bio}</p>}
                  {s.specialties && s.specialties.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {s.specialties.map((sp) => (
                        <span key={sp} className="text-[10px] uppercase tracking-widest bg-neutral-100 text-neutral-700 rounded-full px-2 py-0.5">{sp}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.id ? 'Edit staff member' : 'Add staff member'}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <Field label="Name">
                <Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </Field>
              <Field label="Photo URL">
                <Input value={editing.image_url ?? ''} onChange={(e) => setEditing({ ...editing, image_url: e.target.value })} placeholder="https://..." />
              </Field>
              <Field label="Bio">
                <Textarea rows={3} value={editing.bio ?? ''} onChange={(e) => setEditing({ ...editing, bio: e.target.value })} />
              </Field>
              <Field label="Specialties" hint="Comma-separated tags. E.g. Massage, Facial, Reiki">
                <Input value={specialtiesText} onChange={(e) => setSpecialtiesText(e.target.value)} />
              </Field>
              <label className="flex items-center gap-2 text-sm text-neutral-700">
                <input type="checkbox" checked={!!editing.is_active} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })} />
                Active — can be booked
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button onClick={save} disabled={saving || !editing.name?.trim()} className="bg-neutral-900 hover:bg-neutral-800">
                  {saving ? 'Saving…' : 'Save'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs uppercase tracking-widest text-neutral-500">{label}</Label>
      <div className="mt-1">{children}</div>
      {hint && <p className="text-[11px] text-neutral-400 mt-1">{hint}</p>}
    </div>
  );
}
