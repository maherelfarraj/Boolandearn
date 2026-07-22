'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Heart, Plus, Pencil, Trash2, Loader2,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyRetentionRule } from '@/lib/loyalty-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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

const TRIGGER_TYPES = [
  { value: 'inactive_days', label: 'Inactive Days' },
  { value: 'no_visit_days', label: 'No Visit Days' },
  { value: 'lapsed_member', label: 'Lapsed Member' },
  { value: 'birthday', label: 'Birthday' },
  { value: 'anniversary', label: 'Join Anniversary' },
  { value: 'tier_downgrade', label: 'Tier Downgrade Risk' },
];

const REWARD_TYPES = [
  { value: 'bonus_points', label: 'Bonus Points' },
  { value: 'promo_points', label: 'Promo Points (expiring)' },
  { value: 'free_reward', label: 'Free Reward' },
  { value: 'discount', label: 'Discount Voucher' },
];

type FormData = {
  name: string;
  trigger_type: string;
  trigger_days: number;
  reward_type: string;
  bonus_points: number;
  is_active: boolean;
};

const EMPTY: FormData = {
  name: '', trigger_type: 'inactive_days', trigger_days: 30,
  reward_type: 'bonus_points', bonus_points: 100, is_active: true,
};

export default function RetentionPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyRetentionRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyRetentionRule | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyRetentionRule | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_retention_rules')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading retention rules', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyRetentionRule[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(r: LoyaltyRetentionRule) {
    setEditing(r);
    setForm({
      name: r.name,
      trigger_type: r.trigger_type,
      trigger_days: r.trigger_days ?? 30,
      reward_type: r.reward_type,
      bonus_points: r.bonus_points,
      is_active: r.is_active,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      trigger_type: form.trigger_type,
      trigger_days: Number(form.trigger_days) || null,
      reward_type: form.reward_type,
      bonus_points: Number(form.bonus_points),
      is_active: form.is_active,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_retention_rules').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_retention_rules').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save rule', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Rule updated' : 'Rule created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(r: LoyaltyRetentionRule) {
    const { error } = await supabase
      .from('loyalty_retention_rules')
      .update({ is_active: !r.is_active })
      .eq('id', r.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: r.is_active ? 'Rule disabled' : 'Rule enabled' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_retention_rules').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Rule deleted' });
    setDeleteTarget(null);
    load();
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Retention Campaigns</h1>
            <p className="text-sm text-neutral-500">Win-back and lifecycle rules to keep members engaged.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Rule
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
            <Heart className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No retention rules</h3>
            <p className="text-sm text-neutral-500 mt-1">Create a win-back rule to re-engage lapsed members.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Rule
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rule</TableHead>
                  <TableHead>Trigger</TableHead>
                  <TableHead>After</TableHead>
                  <TableHead>Reward</TableHead>
                  <TableHead>Bonus</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium text-neutral-900">
                      {r.name}
                      {r.description && <div className="text-xs text-neutral-500 line-clamp-1">{r.description}</div>}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {TRIGGER_TYPES.find((t) => t.value === r.trigger_type)?.label ?? r.trigger_type}
                      </Badge>
                    </TableCell>
                    <TableCell>{r.trigger_days ? `${r.trigger_days} days` : '—'}</TableCell>
                    <TableCell className="capitalize">{r.reward_type.replace(/_/g, ' ')}</TableCell>
                    <TableCell>{r.bonus_points ? `+${r.bonus_points}` : '—'}</TableCell>
                    <TableCell><Switch checked={r.is_active} onCheckedChange={() => toggleActive(r)} /></TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(r)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(r)}>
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
            <DialogTitle>{editing ? 'Edit Retention Rule' : 'New Retention Rule'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update rule configuration.' : 'Configure an automated win-back rule.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. 30-day win-back" />
            </div>
            <div className="space-y-1.5">
              <Label>Trigger type</Label>
              <Select value={form.trigger_type} onValueChange={(v) => setForm({ ...form, trigger_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TRIGGER_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Trigger days</Label>
              <Input type="number" value={form.trigger_days} onChange={(e) => setForm({ ...form, trigger_days: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Reward type</Label>
              <Select value={form.reward_type} onValueChange={(v) => setForm({ ...form, reward_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REWARD_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Bonus points</Label>
              <Input type="number" value={form.bonus_points} onChange={(e) => setForm({ ...form, bonus_points: Number(e.target.value) })} />
            </div>
            <label className="col-span-2 flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /> Active
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create rule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete rule?</AlertDialogTitle>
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
