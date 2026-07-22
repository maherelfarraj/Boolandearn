'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Target, Plus, Pencil, Trash2, Loader2, CalendarRange,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyChallenge } from '@/lib/loyalty-types';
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

const CHALLENGE_TYPES = [
  { value: 'visit_count', label: 'Visit Count' },
  { value: 'spend_amount', label: 'Spend Amount' },
  { value: 'service_variety', label: 'Service Variety' },
  { value: 'referral_count', label: 'Referral Count' },
  { value: 'social_action', label: 'Social Action' },
  { value: 'custom', label: 'Custom' },
];

const CHALLENGE_STATUS = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

type FormData = {
  name: string;
  description: string;
  challenge_type: string;
  bonus_points: number;
  start_date: string;
  end_date: string;
  required_visits: number;
  status: string;
};

const EMPTY: FormData = {
  name: '', description: '', challenge_type: 'visit_count', bonus_points: 0,
  start_date: '', end_date: '', required_visits: 1, status: 'draft',
};

export default function ChallengesPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyChallenge | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyChallenge | null>(null);
  const [deleting, setDeleting] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_challenges')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading challenges', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyChallenge[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(c: LoyaltyChallenge) {
    setEditing(c);
    setForm({
      name: c.name,
      description: c.description ?? '',
      challenge_type: c.challenge_type,
      bonus_points: c.bonus_points,
      start_date: c.start_date?.slice(0, 10) ?? '',
      end_date: c.end_date?.slice(0, 10) ?? '',
      required_visits: c.required_visits ?? 1,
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
      challenge_type: form.challenge_type,
      bonus_points: Number(form.bonus_points),
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      required_visits: Number(form.required_visits) || null,
      status: form.status,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_challenges').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_challenges').insert({ ...payload, tenant_id: ctx.tenantId, program_id: null }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save challenge', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Challenge updated' : 'Challenge created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(c: LoyaltyChallenge) {
    const { error } = await supabase
      .from('loyalty_challenges')
      .update({ is_active: !c.is_active })
      .eq('id', c.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: c.is_active ? 'Challenge deactivated' : 'Challenge activated' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_challenges').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Challenge deleted' });
    setDeleteTarget(null);
    load();
  }

  function statusVariant(s: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (s === 'active') return 'default';
    if (s === 'completed' || s === 'cancelled') return 'secondary';
    return 'outline';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Challenges</h1>
            <p className="text-sm text-neutral-500">Time-bound goals members complete for bonus rewards.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Challenge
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
            <Target className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No challenges yet</h3>
            <p className="text-sm text-neutral-500 mt-1">Create a challenge to drive member activity.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Challenge
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Challenge</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Goal</TableHead>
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
                    <TableCell className="font-medium text-neutral-900">
                      {c.name}
                      {c.description && <div className="text-xs text-neutral-500 line-clamp-1">{c.description}</div>}
                    </TableCell>
                    <TableCell className="capitalize">{c.challenge_type.replace(/_/g, ' ')}</TableCell>
                    <TableCell>{c.required_visits ? `${c.required_visits} visits` : '—'}</TableCell>
                    <TableCell>{c.bonus_points ? `+${c.bonus_points}` : '—'}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1 text-xs text-neutral-600">
                        <CalendarRange className="w-3 h-3" />
                        {c.start_date ? c.start_date.slice(0, 10) : '—'} → {c.end_date ? c.end_date.slice(0, 10) : '—'}
                      </span>
                    </TableCell>
                    <TableCell><Badge variant={statusVariant(c.status)} className="capitalize">{c.status}</Badge></TableCell>
                    <TableCell><Switch checked={c.is_active} onCheckedChange={() => toggleActive(c)} /></TableCell>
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
            <DialogTitle>{editing ? 'Edit Challenge' : 'New Challenge'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update challenge configuration.' : 'Configure a new member challenge.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Visit 5 times in March" />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label>Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label>Challenge type</Label>
              <Select value={form.challenge_type} onValueChange={(v) => setForm({ ...form, challenge_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CHALLENGE_TYPES.map((t) => (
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
                  {CHALLENGE_STATUS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Required visits</Label>
              <Input type="number" value={form.required_visits} onChange={(e) => setForm({ ...form, required_visits: Number(e.target.value) })} />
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
              {editing ? 'Save changes' : 'Create challenge'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete challenge?</AlertDialogTitle>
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
