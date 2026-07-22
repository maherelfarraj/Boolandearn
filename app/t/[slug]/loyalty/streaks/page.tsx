'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Flame, Plus, Pencil, Trash2, Loader2,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyStreak } from '@/lib/loyalty-types';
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

const STREAK_TYPES = [
  { value: 'consecutive_visits', label: 'Consecutive Visits' },
  { value: 'consecutive_days', label: 'Consecutive Days' },
  { value: 'weekly_visits', label: 'Weekly Visits' },
  { value: 'monthly_visits', label: 'Monthly Visits' },
  { value: 'booking_streak', label: 'Booking Streak' },
];

type FormData = {
  name: string;
  streak_type: string;
  qualifying_periods: number;
  min_visits_per_period: number;
  bonus_points: number;
  is_active: boolean;
};

const EMPTY: FormData = {
  name: '', streak_type: 'consecutive_visits', qualifying_periods: 3,
  min_visits_per_period: 1, bonus_points: 50, is_active: true,
};

export default function StreaksPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyStreak[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyStreak | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyStreak | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_streaks')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading streaks', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyStreak[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(s: LoyaltyStreak) {
    setEditing(s);
    setForm({
      name: s.name,
      streak_type: s.streak_type,
      qualifying_periods: s.qualifying_periods,
      min_visits_per_period: s.min_visits_per_period,
      bonus_points: s.bonus_points,
      is_active: s.is_active,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      streak_type: form.streak_type,
      qualifying_periods: Number(form.qualifying_periods),
      min_visits_per_period: Number(form.min_visits_per_period),
      bonus_points: Number(form.bonus_points),
      is_active: form.is_active,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_streaks').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_streaks').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save streak', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Streak updated' : 'Streak created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(s: LoyaltyStreak) {
    const { error } = await supabase
      .from('loyalty_streaks')
      .update({ is_active: !s.is_active })
      .eq('id', s.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: s.is_active ? 'Streak deactivated' : 'Streak activated' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_streaks').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Streak deleted' });
    setDeleteTarget(null);
    load();
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Streaks</h1>
            <p className="text-sm text-neutral-500">Reward members for consistent visit patterns over time.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Streak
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
            <Flame className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No streaks configured</h3>
            <p className="text-sm text-neutral-500 mt-1">Create a streak rule to reward consistency.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Streak
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Streak</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Periods</TableHead>
                  <TableHead>Min visits/period</TableHead>
                  <TableHead>Bonus</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium text-neutral-900">
                      <div className="flex items-center gap-2">
                        <Flame className="w-4 h-4 text-orange-400" />
                        {s.name}
                      </div>
                      {s.description && <div className="text-xs text-neutral-500 line-clamp-1">{s.description}</div>}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {STREAK_TYPES.find((t) => t.value === s.streak_type)?.label ?? s.streak_type.replace(/_/g, ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell>{s.qualifying_periods}</TableCell>
                    <TableCell>{s.min_visits_per_period}</TableCell>
                    <TableCell>{s.bonus_points ? `+${s.bonus_points}` : '—'}</TableCell>
                    <TableCell><Switch checked={s.is_active} onCheckedChange={() => toggleActive(s)} /></TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(s)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(s)}>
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
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Streak' : 'New Streak'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update streak configuration.' : 'Configure a new streak rule.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. 3-month visit streak" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Streak type</Label>
              <Select value={form.streak_type} onValueChange={(v) => setForm({ ...form, streak_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STREAK_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Qualifying periods</Label>
              <Input type="number" value={form.qualifying_periods} onChange={(e) => setForm({ ...form, qualifying_periods: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Min visits / period</Label>
              <Input type="number" value={form.min_visits_per_period} onChange={(e) => setForm({ ...form, min_visits_per_period: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Bonus points</Label>
              <Input type="number" value={form.bonus_points} onChange={(e) => setForm({ ...form, bonus_points: Number(e.target.value) })} />
            </div>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /> Active
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create streak'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete streak?</AlertDialogTitle>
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
