'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Star, Plus, Pencil, Trash2, Loader2, Camera, Globe,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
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

const REVIEW_TYPES = [
  { value: 'internal', label: 'Internal Review' },
  { value: 'google', label: 'Google Review' },
  { value: 'yelp', label: 'Yelp Review' },
  { value: 'facebook', label: 'Facebook Review' },
  { value: 'tripadvisor', label: 'TripAdvisor Review' },
  { value: 'custom', label: 'Custom Platform' },
];

interface ReviewReward {
  id: string;
  tenant_id: string;
  name: string;
  review_type: string;
  base_points: number;
  photo_bonus: number;
  external_review_bonus: number;
  is_active: boolean;
}

type FormData = {
  name: string;
  review_type: string;
  base_points: number;
  photo_bonus: number;
  external_review_bonus: number;
  is_active: boolean;
};

const EMPTY: FormData = {
  name: '', review_type: 'internal', base_points: 50,
  photo_bonus: 25, external_review_bonus: 100, is_active: true,
};

export default function ReviewsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<ReviewReward[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ReviewReward | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ReviewReward | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_review_rewards')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading review rewards', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as ReviewReward[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(r: ReviewReward) {
    setEditing(r);
    setForm({
      name: r.name,
      review_type: r.review_type,
      base_points: r.base_points,
      photo_bonus: r.photo_bonus,
      external_review_bonus: r.external_review_bonus,
      is_active: r.is_active,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      review_type: form.review_type,
      base_points: Number(form.base_points),
      photo_bonus: Number(form.photo_bonus),
      external_review_bonus: Number(form.external_review_bonus),
      is_active: form.is_active,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_review_rewards').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_review_rewards').insert({ ...payload, tenant_id: ctx.tenantId }).select();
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

  async function toggleActive(r: ReviewReward) {
    const { error } = await supabase
      .from('loyalty_review_rewards')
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
    const { error } = await supabase.from('loyalty_review_rewards').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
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
            <h1 className="text-xl font-semibold text-neutral-900">Reviews & Social Rewards</h1>
            <p className="text-sm text-neutral-500">Reward members for leaving reviews, with photo and external platform bonuses.</p>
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
            <Star className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No review reward rules</h3>
            <p className="text-sm text-neutral-500 mt-1">Create a rule to incentivize member reviews.</p>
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
                  <TableHead>Review type</TableHead>
                  <TableHead>Base</TableHead>
                  <TableHead>Photo bonus</TableHead>
                  <TableHead>External bonus</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium text-neutral-900">
                      <div className="flex items-center gap-2">
                        <Star className="w-4 h-4 text-amber-400" />
                        {r.name}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {REVIEW_TYPES.find((t) => t.value === r.review_type)?.label ?? r.review_type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1"><Star className="w-3 h-3 text-neutral-400" /> {r.base_points}</span>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1"><Camera className="w-3 h-3 text-neutral-400" /> {r.photo_bonus ? `+${r.photo_bonus}` : '—'}</span>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1"><Globe className="w-3 h-3 text-neutral-400" /> {r.external_review_bonus ? `+${r.external_review_bonus}` : '—'}</span>
                    </TableCell>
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
            <DialogTitle>{editing ? 'Edit Review Rule' : 'New Review Rule'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update reward configuration.' : 'Configure points for member reviews.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Google Review Bonus" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Review type</Label>
              <Select value={form.review_type} onValueChange={(v) => setForm({ ...form, review_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REVIEW_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Base points</Label>
              <Input type="number" value={form.base_points} onChange={(e) => setForm({ ...form, base_points: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Photo bonus</Label>
              <Input type="number" value={form.photo_bonus} onChange={(e) => setForm({ ...form, photo_bonus: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>External review bonus</Label>
              <Input type="number" value={form.external_review_bonus} onChange={(e) => setForm({ ...form, external_review_bonus: Number(e.target.value) })} />
            </div>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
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
