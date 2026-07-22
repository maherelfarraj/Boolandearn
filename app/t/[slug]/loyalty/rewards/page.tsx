'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Gift, Plus, Pencil, Trash2, Coins, Star, Package, Loader2,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import {
  LoyaltyReward, RewardKind, REWARD_KIND_LABELS,
} from '@/lib/loyalty-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type FormData = {
  name: string;
  description: string;
  kind: RewardKind;
  cost_points: number;
  value: number;
  is_active: boolean;
  requires_approval: boolean;
  booking_required: boolean;
  inventory: number;
  per_member_limit: number;
};

const EMPTY: FormData = {
  name: '', description: '', kind: 'discount_percent', cost_points: 0,
  value: 0, is_active: true, requires_approval: false, booking_required: false,
  inventory: 0, per_member_limit: 0,
};

export default function RewardsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyReward[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyReward | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyReward | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_rewards')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading rewards', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyReward[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(r: LoyaltyReward) {
    setEditing(r);
    setForm({
      name: r.name,
      description: r.description ?? '',
      kind: r.kind,
      cost_points: r.cost_points,
      value: r.value ?? 0,
      is_active: r.is_active,
      requires_approval: r.requires_approval,
      booking_required: r.booking_required,
      inventory: r.inventory ?? 0,
      per_member_limit: r.per_member_limit ?? 0,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      description: form.description || null,
      kind: form.kind,
      cost_points: Number(form.cost_points),
      value: Number(form.value),
      is_active: form.is_active,
      requires_approval: form.requires_approval,
      booking_required: form.booking_required,
      inventory: Number(form.inventory) || null,
      per_member_limit: Number(form.per_member_limit) || null,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_rewards').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_rewards').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save reward', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Reward updated' : 'Reward created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(r: LoyaltyReward) {
    const { error } = await supabase
      .from('loyalty_rewards')
      .update({ is_active: !r.is_active })
      .eq('id', r.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: r.is_active ? 'Reward deactivated' : 'Reward activated' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_rewards').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Reward deleted' });
    setDeleteTarget(null);
    load();
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Reward Catalog</h1>
            <p className="text-sm text-neutral-500">Create and manage rewards members can redeem with points.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Reward
          </Button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-48 rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Gift className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No rewards yet</h3>
            <p className="text-sm text-neutral-500 mt-1">Create your first reward to get started.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Reward
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((r) => (
              <div key={r.id} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-medium text-neutral-900 truncate">{r.name}</h3>
                    <Badge variant={r.is_active ? 'default' : 'secondary'}>
                      {r.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(r)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(r)}>
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </Button>
                  </div>
                </div>
                {r.description && (
                  <p className="text-sm text-neutral-500 line-clamp-2">{r.description}</p>
                )}
                <div className="flex items-center gap-2 flex-wrap text-xs text-neutral-600">
                  <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-1">
                    <Coins className="w-3 h-3" /> {r.cost_points} pts
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-1">
                    <Star className="w-3 h-3" /> {REWARD_KIND_LABELS[r.kind]}
                  </span>
                  {r.inventory != null && r.inventory > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-1">
                      <Package className="w-3 h-3" /> {r.inventory} left
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                  <span className="text-xs text-neutral-500">
                    {r.requires_approval && 'Requires approval'}
                    {r.requires_approval && r.booking_required ? ' · ' : ''}
                    {r.booking_required && 'Booking required'}
                    {!r.requires_approval && !r.booking_required && 'Auto-fulfilled'}
                  </span>
                  <Switch checked={r.is_active} onCheckedChange={() => toggleActive(r)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Reward' : 'New Reward'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update reward details.' : 'Configure a new redeemable reward.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. $10 off next visit" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label>Reward kind</Label>
              <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v as RewardKind })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(REWARD_KIND_LABELS).map(([v, l]) => (
                    <SelectItem key={v} value={v}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Cost (points)</Label>
              <Input type="number" value={form.cost_points} onChange={(e) => setForm({ ...form, cost_points: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Value</Label>
              <Input type="number" step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Inventory</Label>
              <Input type="number" value={form.inventory} onChange={(e) => setForm({ ...form, inventory: Number(e.target.value) })} placeholder="0 = unlimited" />
            </div>
            <div className="space-y-1.5">
              <Label>Per-member limit</Label>
              <Input type="number" value={form.per_member_limit} onChange={(e) => setForm({ ...form, per_member_limit: Number(e.target.value) })} placeholder="0 = no limit" />
            </div>
            <div className="col-span-2 grid grid-cols-3 gap-4 pt-2">
              <label className="flex items-center gap-2 text-sm text-neutral-700">
                <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /> Active
              </label>
              <label className="flex items-center gap-2 text-sm text-neutral-700">
                <Switch checked={form.requires_approval} onCheckedChange={(v) => setForm({ ...form, requires_approval: v })} /> Requires approval
              </label>
              <label className="flex items-center gap-2 text-sm text-neutral-700">
                <Switch checked={form.booking_required} onCheckedChange={(v) => setForm({ ...form, booking_required: v })} /> Booking required
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create reward'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete reward?</AlertDialogTitle>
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
