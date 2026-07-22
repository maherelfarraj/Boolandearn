'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Zap, Plus, Pencil, Trash2, Loader2, CalendarRange,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyCampaign } from '@/lib/loyalty-types';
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

const CAMPAIGN_TYPES = [
  { value: 'multiplier', label: 'Multiplier' },
  { value: 'bonus', label: 'Bonus Points' },
  { value: 'double_points', label: 'Double Points' },
  { value: 'category_bonus', label: 'Category Bonus' },
  { value: 'seasonal', label: 'Seasonal' },
  { value: 'flash', label: 'Flash' },
];

const CAMPAIGN_STATUS = [
  { value: 'draft', label: 'Draft' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

type FormData = {
  name: string;
  description: string;
  campaign_type: string;
  multiplier: number;
  bonus_points: number;
  start_date: string;
  end_date: string;
  status: string;
};

const EMPTY: FormData = {
  name: '', description: '', campaign_type: 'multiplier', multiplier: 1,
  bonus_points: 0, start_date: '', end_date: '', status: 'draft',
};

export default function CampaignsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyCampaign | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyCampaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_campaigns')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading campaigns', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyCampaign[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(c: LoyaltyCampaign) {
    setEditing(c);
    setForm({
      name: c.name,
      description: c.description ?? '',
      campaign_type: c.campaign_type,
      multiplier: c.multiplier,
      bonus_points: c.bonus_points,
      start_date: c.start_date?.slice(0, 10) ?? '',
      end_date: c.end_date?.slice(0, 10) ?? '',
      status: c.status,
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      description: form.description || null,
      campaign_type: form.campaign_type,
      multiplier: Number(form.multiplier),
      bonus_points: Number(form.bonus_points),
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      status: form.status,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_campaigns').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_campaigns').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save campaign', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Campaign updated' : 'Campaign created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(c: LoyaltyCampaign) {
    const { error } = await supabase
      .from('loyalty_campaigns')
      .update({ is_active: !c.is_active })
      .eq('id', c.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: c.is_active ? 'Campaign paused' : 'Campaign activated' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_campaigns').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Campaign deleted' });
    setDeleteTarget(null);
    load();
  }

  function statusVariant(s: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (s === 'active') return 'default';
    if (s === 'completed' || s === 'cancelled') return 'secondary';
    if (s === 'paused') return 'outline';
    return 'outline';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Loyalty Campaigns</h1>
            <p className="text-sm text-neutral-500">Run limited-time bonus and multiplier campaigns.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Campaign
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
            <Zap className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No campaigns yet</h3>
            <p className="text-sm text-neutral-500 mt-1">Create a campaign to boost engagement.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Campaign
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Multiplier</TableHead>
                  <TableHead>Bonus</TableHead>
                  <TableHead>Window</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="font-medium text-neutral-900">{c.name}</div>
                      {c.description && <div className="text-xs text-neutral-500 line-clamp-1">{c.description}</div>}
                    </TableCell>
                    <TableCell className="capitalize">{c.campaign_type}</TableCell>
                    <TableCell>{c.multiplier}×</TableCell>
                    <TableCell>{c.bonus_points ? `+${c.bonus_points}` : '—'}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1 text-xs text-neutral-600">
                        <CalendarRange className="w-3 h-3" />
                        {c.start_date ? c.start_date.slice(0, 10) : '—'} → {c.end_date ? c.end_date.slice(0, 10) : '—'}
                      </span>
                    </TableCell>
                    <TableCell><Badge variant={statusVariant(c.status)} className="capitalize">{c.status}</Badge></TableCell>
                    <TableCell>
                      <Switch checked={c.is_active} onCheckedChange={() => toggleActive(c)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(c)}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(c)}>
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
            <DialogTitle>{editing ? 'Edit Campaign' : 'New Campaign'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update campaign details.' : 'Configure a new loyalty campaign.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Summer Double Points" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label>Campaign type</Label>
              <Select value={form.campaign_type} onValueChange={(v) => setForm({ ...form, campaign_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CAMPAIGN_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CAMPAIGN_STATUS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Multiplier</Label>
              <Input type="number" step="0.1" value={form.multiplier} onChange={(e) => setForm({ ...form, multiplier: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Bonus points</Label>
              <Input type="number" value={form.bonus_points} onChange={(e) => setForm({ ...form, bonus_points: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Start date</Label>
              <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>End date</Label>
              <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create campaign'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete campaign?</AlertDialogTitle>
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
