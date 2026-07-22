'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Crown, Plus, Pencil, Trash2, Loader2, ArrowUp, ArrowDown,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyTier, QUALIFICATION_PERIODS } from '@/lib/loyalty-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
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
  min_points: number;
  multiplier: number;
  min_visits: number;
  min_spend: number;
  color: string;
  sort_order: number;
  qualification_period: string;
  auto_upgrade: boolean;
  auto_downgrade: boolean;
};

const EMPTY: FormData = {
  name: '', min_points: 0, multiplier: 1, min_visits: 0, min_spend: 0,
  color: '#6366f1', sort_order: 0, qualification_period: 'rolling_12',
  auto_upgrade: true, auto_downgrade: false,
};

export default function TiersPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyTier | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyTier | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_tiers')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('sort_order', { ascending: true });
    if (error) {
      toast({ title: 'Error loading tiers', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyTier[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY, sort_order: items.length });
    setDialogOpen(true);
  }

  function openEdit(t: LoyaltyTier) {
    setEditing(t);
    setForm({
      name: t.name,
      min_points: t.min_points,
      multiplier: t.multiplier,
      min_visits: t.min_visits,
      min_spend: t.min_spend,
      color: t.color,
      sort_order: t.sort_order,
      qualification_period: t.qualification_period,
      auto_upgrade: t.auto_upgrade,
      auto_downgrade: t.auto_downgrade,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      min_points: Number(form.min_points),
      multiplier: Number(form.multiplier),
      min_visits: Number(form.min_visits),
      min_spend: Number(form.min_spend),
      color: form.color,
      sort_order: Number(form.sort_order),
      qualification_period: form.qualification_period,
      auto_upgrade: form.auto_upgrade,
      auto_downgrade: form.auto_downgrade,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_tiers').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_tiers').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save tier', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Tier updated' : 'Tier created' });
    setDialogOpen(false);
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_tiers').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Tier deleted' });
    setDeleteTarget(null);
    load();
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Membership Tiers</h1>
            <p className="text-sm text-neutral-500">Define tier thresholds, multipliers, and upgrade behavior.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Tier
          </Button>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Crown className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No tiers configured</h3>
            <p className="text-sm text-neutral-500 mt-1">Create your first membership tier.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Tier
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">Order</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead>Min Points</TableHead>
                  <TableHead>Multiplier</TableHead>
                  <TableHead>Min Visits</TableHead>
                  <TableHead>Min Spend</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Automation</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((t, i) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <span className="inline-flex items-center gap-1 text-xs text-neutral-500">
                        {i === 0 ? <ArrowDown className="w-3 h-3" /> : i === items.length - 1 ? <ArrowUp className="w-3 h-3" /> : null}
                        {t.sort_order}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full" style={{ background: t.color }} />
                        <span className="font-medium text-neutral-900">{t.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>{t.min_points.toLocaleString()}</TableCell>
                    <TableCell>{t.multiplier}×</TableCell>
                    <TableCell>{t.min_visits || '—'}</TableCell>
                    <TableCell>{t.min_spend ? `$${t.min_spend}` : '—'}</TableCell>
                    <TableCell>
                      <span className="text-xs text-neutral-600">
                        {QUALIFICATION_PERIODS.find((p) => p.value === t.qualification_period)?.label ?? t.qualification_period}
                      </span>
                    </TableCell>
                    <TableCell className="space-x-1">
                      {t.auto_upgrade && <Badge variant="outline" className="text-xs">Auto-up</Badge>}
                      {t.auto_downgrade && <Badge variant="outline" className="text-xs">Auto-down</Badge>}
                      {!t.auto_upgrade && !t.auto_downgrade && <span className="text-xs text-neutral-400">Manual</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(t)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(t)}>
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Tier' : 'New Tier'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update tier configuration.' : 'Configure a new membership tier.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Silver" />
            </div>
            <div className="space-y-1.5">
              <Label>Min points</Label>
              <Input type="number" value={form.min_points} onChange={(e) => setForm({ ...form, min_points: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Multiplier</Label>
              <Input type="number" step="0.1" value={form.multiplier} onChange={(e) => setForm({ ...form, multiplier: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Min visits</Label>
              <Input type="number" value={form.min_visits} onChange={(e) => setForm({ ...form, min_visits: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Min spend</Label>
              <Input type="number" step="0.01" value={form.min_spend} onChange={(e) => setForm({ ...form, min_spend: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Color</Label>
              <div className="flex items-center gap-2">
                <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-10 w-12 rounded-md border border-input" />
                <Input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Sort order</Label>
              <Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Qualification period</Label>
              <Select value={form.qualification_period} onValueChange={(v) => setForm({ ...form, qualification_period: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {QUALIFICATION_PERIODS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.auto_upgrade} onCheckedChange={(v) => setForm({ ...form, auto_upgrade: v })} /> Auto upgrade
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.auto_downgrade} onCheckedChange={(v) => setForm({ ...form, auto_downgrade: v })} /> Auto downgrade
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create tier'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete tier?</AlertDialogTitle>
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
