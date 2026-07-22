'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Award, Plus, Pencil, Trash2, Loader2, EyeOff, Eye, Repeat,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyBadge } from '@/lib/loyalty-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge as UIBadge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type FormData = {
  name: string;
  description: string;
  icon: string;
  bonus_points: number;
  is_hidden: boolean;
  is_repeatable: boolean;
  is_active: boolean;
};

const EMPTY: FormData = {
  name: '', description: '', icon: '🏆', bonus_points: 0,
  is_hidden: false, is_repeatable: false, is_active: true,
};

export default function BadgesPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyBadge[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyBadge | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyBadge | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_badges')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading badges', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyBadge[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(b: LoyaltyBadge) {
    setEditing(b);
    setForm({
      name: b.name,
      description: b.description ?? '',
      icon: b.icon,
      bonus_points: b.bonus_points,
      is_hidden: b.is_hidden,
      is_repeatable: b.is_repeatable,
      is_active: b.is_active,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      description: form.description || null,
      icon: form.icon,
      bonus_points: Number(form.bonus_points),
      is_hidden: form.is_hidden,
      is_repeatable: form.is_repeatable,
      is_active: form.is_active,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_badges').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_badges').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save badge', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Badge updated' : 'Badge created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(b: LoyaltyBadge) {
    const { error } = await supabase
      .from('loyalty_badges')
      .update({ is_active: !b.is_active })
      .eq('id', b.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: b.is_active ? 'Badge deactivated' : 'Badge activated' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_badges').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Badge deleted' });
    setDeleteTarget(null);
    load();
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Badges</h1>
            <p className="text-sm text-neutral-500">Achievement badges members can earn for bonus points.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Badge
          </Button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Award className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No badges yet</h3>
            <p className="text-sm text-neutral-500 mt-1">Create achievement badges to gamify your program.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Badge
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((b) => (
              <div key={b.id} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-3xl">{b.icon || '🏅'}</span>
                    <div className="min-w-0">
                      <h3 className="font-medium text-neutral-900 truncate">{b.name}</h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {b.is_active ? (
                          <UIBadge variant="default" className="text-xs">Active</UIBadge>
                        ) : (
                          <UIBadge variant="secondary" className="text-xs">Inactive</UIBadge>
                        )}
                        {b.is_hidden && (
                          <UIBadge variant="outline" className="text-xs gap-1"><EyeOff className="w-3 h-3" />Hidden</UIBadge>
                        )}
                        {b.is_repeatable && (
                          <UIBadge variant="outline" className="text-xs gap-1"><Repeat className="w-3 h-3" />Repeat</UIBadge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(b)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(b)}>
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </Button>
                  </div>
                </div>
                {b.description && <p className="text-sm text-neutral-500 line-clamp-2">{b.description}</p>}
                {b.bonus_points > 0 && (
                  <div className="text-xs text-neutral-600">+{b.bonus_points} bonus points</div>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                  <span className="inline-flex items-center gap-1 text-xs text-neutral-400">
                    <Eye className="w-3 h-3" /> Visibility
                  </span>
                  <Switch checked={b.is_active} onCheckedChange={() => toggleActive(b)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Badge' : 'New Badge'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update badge details.' : 'Configure a new achievement badge.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. First Visit" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label>Icon (emoji or name)</Label>
              <Input value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} placeholder="🏆" className="text-2xl" />
            </div>
            <div className="space-y-1.5">
              <Label>Bonus points</Label>
              <Input type="number" value={form.bonus_points} onChange={(e) => setForm({ ...form, bonus_points: Number(e.target.value) })} />
            </div>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /> Active
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.is_hidden} onCheckedChange={(v) => setForm({ ...form, is_hidden: v })} /> Hidden
            </label>
            <label className="col-span-2 flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.is_repeatable} onCheckedChange={(v) => setForm({ ...form, is_repeatable: v })} /> Repeatable
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create badge'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete badge?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{deleteTarget?.name}". This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
