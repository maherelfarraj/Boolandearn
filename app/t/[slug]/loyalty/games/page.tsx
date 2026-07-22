'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Gamepad2, Plus, Pencil, Trash2, Loader2, Gift,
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

const GAME_TYPES = [
  { value: 'spin_wheel', label: 'Spin the Wheel' },
  { value: 'scratch_card', label: 'Scratch Card' },
  { value: 'dice_roll', label: 'Dice Roll' },
  { value: 'slot_machine', label: 'Slot Machine' },
  { value: 'treasure_hunt', label: 'Treasure Hunt' },
  { value: 'quiz', label: 'Quiz' },
];

const TRIGGER_EVENTS = [
  { value: 'after_visit', label: 'After Visit' },
  { value: 'after_purchase', label: 'After Purchase' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'manual', label: 'Manual Trigger' },
  { value: 'birthday', label: 'Birthday' },
];

const GAME_STATUS = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
];

interface GameCampaign {
  id: string;
  tenant_id: string;
  name: string;
  game_type: string;
  trigger_event: string;
  max_plays: number;
  is_active: boolean;
  status: string;
  start_date: string;
  end_date: string;
  created_at: string;
}

interface GamePrize {
  id: string;
  game_campaign_id: string;
  name: string;
  points: number;
  weight: number;
  is_win: boolean;
}

type PrizeFormData = {
  name: string;
  points: number;
  weight: number;
  is_win: boolean;
};

const EMPTY_PRIZE: PrizeFormData = {
  name: '', points: 0, weight: 1, is_win: true,
};

type FormData = {
  name: string;
  game_type: string;
  trigger_event: string;
  max_plays: number;
  is_active: boolean;
  status: string;
  start_date: string;
  end_date: string;
};

const EMPTY: FormData = {
  name: '', game_type: 'spin_wheel', trigger_event: 'after_visit',
  max_plays: 1, is_active: true, status: 'draft',
  start_date: '', end_date: '',
};

export default function GamesPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<GameCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<GameCampaign | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GameCampaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [prizes, setPrizes] = useState<GamePrize[]>([]);
  const [prizeDialogOpen, setPrizeDialogOpen] = useState(false);
  const [prizeGameCampaign, setPrizeGameCampaign] = useState<GameCampaign | null>(null);
  const [editingPrize, setEditingPrize] = useState<GamePrize | null>(null);
  const [prizeForm, setPrizeForm] = useState<PrizeFormData>(EMPTY_PRIZE);
  const [showPrizeForm, setShowPrizeForm] = useState(false);
  const [prizeSaving, setPrizeSaving] = useState(false);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('loyalty_game_campaigns')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false });
    if (error) {
      toast({ title: 'Error loading games', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as GameCampaign[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, toast]);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(g: GameCampaign) {
    setEditing(g);
    setForm({
      name: g.name,
      game_type: g.game_type,
      trigger_event: g.trigger_event,
      max_plays: g.max_plays,
      is_active: g.is_active,
      status: g.status,
      start_date: g.start_date ?? '',
      end_date: g.end_date ?? '',
    });
    setDialogOpen(true);
  }

  async function save() {
    if (!ctx?.tenantId) return;
    setSaving(true);
    const payload = {
      name: form.name,
      game_type: form.game_type,
      trigger_event: form.trigger_event,
      max_plays: Number(form.max_plays),
      is_active: form.is_active,
      status: form.status,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
    };
    let res;
    if (editing) {
      res = await supabase.from('loyalty_game_campaigns').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
    } else {
      res = await supabase.from('loyalty_game_campaigns').insert({ ...payload, tenant_id: ctx.tenantId }).select();
    }
    setSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save game', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editing ? 'Game updated' : 'Game created' });
    setDialogOpen(false);
    load();
  }

  async function toggleActive(g: GameCampaign) {
    const { error } = await supabase
      .from('loyalty_game_campaigns')
      .update({ is_active: !g.is_active })
      .eq('id', g.id)
      .eq('tenant_id', ctx!.tenantId);
    if (error) {
      toast({ title: 'Failed to update', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: g.is_active ? 'Game deactivated' : 'Game activated' });
    load();
  }

  async function confirmDelete() {
    if (!deleteTarget || !ctx?.tenantId) return;
    setDeleting(true);
    const { error } = await supabase.from('loyalty_game_campaigns').delete().eq('id', deleteTarget.id).eq('tenant_id', ctx.tenantId);
    setDeleting(false);
    if (error) {
      toast({ title: 'Failed to delete', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Game deleted' });
    setDeleteTarget(null);
    load();
  }

  async function loadPrizes(gameCampaignId: string) {
    const { data, error } = await supabase
      .from('loyalty_game_prizes')
      .select('*')
      .eq('game_campaign_id', gameCampaignId)
      .order('created_at', { ascending: true });
    if (error) {
      toast({ title: 'Error loading prizes', description: error.message, variant: 'destructive' });
    } else {
      setPrizes(data as GamePrize[]);
    }
  }

  function openPrizeDialog(g: GameCampaign) {
    setPrizeGameCampaign(g);
    setEditingPrize(null);
    setPrizeForm(EMPTY_PRIZE);
    setShowPrizeForm(false);
    setPrizeDialogOpen(true);
    loadPrizes(g.id);
  }

  async function savePrize() {
    if (!prizeGameCampaign) return;
    setPrizeSaving(true);
    const payload = {
      game_campaign_id: prizeGameCampaign.id,
      name: prizeForm.name,
      points: Number(prizeForm.points),
      weight: Number(prizeForm.weight),
      is_win: prizeForm.is_win,
    };
    let res;
    if (editingPrize) {
      res = await supabase.from('loyalty_game_prizes').update(payload).eq('id', editingPrize.id);
    } else {
      res = await supabase.from('loyalty_game_prizes').insert(payload);
    }
    setPrizeSaving(false);
    if (res.error) {
      toast({ title: 'Failed to save prize', description: res.error.message, variant: 'destructive' });
      return;
    }
    toast({ title: editingPrize ? 'Prize updated' : 'Prize added' });
    setEditingPrize(null);
    setPrizeForm(EMPTY_PRIZE);
    setShowPrizeForm(false);
    loadPrizes(prizeGameCampaign.id);
  }

  async function deletePrize(id: string) {
    if (!prizeGameCampaign) return;
    const { error } = await supabase.from('loyalty_game_prizes').delete().eq('id', id);
    if (error) {
      toast({ title: 'Failed to delete prize', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Prize deleted' });
    loadPrizes(prizeGameCampaign.id);
  }

  function statusVariant(s: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (s === 'active') return 'default';
    if (s === 'completed') return 'secondary';
    if (s === 'paused') return 'outline';
    return 'outline';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Games & Gamification</h1>
            <p className="text-sm text-neutral-500">Interactive games that award bonus points on triggers.</p>
          </div>
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4 mr-2" />
            New Game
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
            <Gamepad2 className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No games configured</h3>
            <p className="text-sm text-neutral-500 mt-1">Create a gamified experience to boost engagement.</p>
            <Button className="mt-4" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-2" />
              New Game
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Game</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Trigger</TableHead>
                  <TableHead>Max plays</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell className="font-medium text-neutral-900">
                      <div className="flex items-center gap-2">
                        <Gamepad2 className="w-4 h-4 text-purple-400" />
                        {g.name}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {GAME_TYPES.find((t) => t.value === g.game_type)?.label ?? g.game_type.replace(/_/g, ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="capitalize">{TRIGGER_EVENTS.find((t) => t.value === g.trigger_event)?.label ?? g.trigger_event}</TableCell>
                    <TableCell>{g.max_plays}</TableCell>
                    <TableCell><Badge variant={statusVariant(g.status)} className="capitalize">{g.status}</Badge></TableCell>
                    <TableCell><Switch checked={g.is_active} onCheckedChange={() => toggleActive(g)} /></TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openPrizeDialog(g)} title="Manage prizes">
                          <Gift className="w-4 h-4 mr-1" />
                          Prizes
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEdit(g)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(g)}>
                          <Trash2 className="w-4 h-4 text-red-500" />
                        </Button>
                      </div>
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
            <DialogTitle>{editing ? 'Edit Game' : 'New Game'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update game configuration.' : 'Configure a new gamified campaign.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Monthly Spin to Win" />
            </div>
            <div className="space-y-1.5">
              <Label>Game type</Label>
              <Select value={form.game_type} onValueChange={(v) => setForm({ ...form, game_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {GAME_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Trigger event</Label>
              <Select value={form.trigger_event} onValueChange={(v) => setForm({ ...form, trigger_event: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TRIGGER_EVENTS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Max plays</Label>
              <Input type="number" value={form.max_plays} onChange={(e) => setForm({ ...form, max_plays: Number(e.target.value) })} />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {GAME_STATUS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Start date</Label>
              <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>End date</Label>
              <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
            <label className="col-span-2 flex items-center gap-2 text-sm text-neutral-700">
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /> Active
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name}>
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editing ? 'Save changes' : 'Create game'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete game?</AlertDialogTitle>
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

      <Dialog open={prizeDialogOpen} onOpenChange={(o) => { setPrizeDialogOpen(o); if (!o) { setPrizes([]); setPrizeGameCampaign(null); setShowPrizeForm(false); setEditingPrize(null); } }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-purple-400" />
              Manage Prizes
            </DialogTitle>
            <DialogDescription>
              {prizeGameCampaign ? `Prizes for "${prizeGameCampaign.name}". At least one prize is required for the game to be playable.` : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {prizes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-neutral-200 p-8 text-center">
                <Gift className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
                <p className="text-sm text-neutral-500">No prizes yet. Add a prize to make this game playable.</p>
              </div>
            ) : (
              <div className="rounded-lg border border-neutral-200 divide-y divide-neutral-100">
                {prizes.map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-3">
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="text-sm font-medium text-neutral-900">{p.name}</p>
                        <p className="text-xs text-neutral-500">{p.points} pts · weight {p.weight}</p>
                      </div>
                      <Badge variant={p.is_win ? 'default' : 'outline'}>{p.is_win ? 'Win' : 'No win'}</Badge>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" onClick={() => { setEditingPrize(p); setPrizeForm({ name: p.name, points: p.points, weight: p.weight, is_win: p.is_win }); setShowPrizeForm(true); }}>
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => deletePrize(p.id)}>
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {showPrizeForm ? (
              <div className="rounded-lg border border-neutral-200 p-4 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2 space-y-1.5">
                    <Label>Prize name</Label>
                    <Input value={prizeForm.name} onChange={(e) => setPrizeForm({ ...prizeForm, name: e.target.value })} placeholder="e.g. 100 points, Free coffee" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Points</Label>
                    <Input type="number" value={prizeForm.points} onChange={(e) => setPrizeForm({ ...prizeForm, points: Number(e.target.value) })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Weight</Label>
                    <Input type="number" value={prizeForm.weight} onChange={(e) => setPrizeForm({ ...prizeForm, weight: Number(e.target.value) })} />
                    <p className="text-xs text-neutral-500">Higher weight = more likely to be drawn.</p>
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-sm text-neutral-700">
                    <Switch checked={prizeForm.is_win} onCheckedChange={(v) => setPrizeForm({ ...prizeForm, is_win: v })} /> Winning prize
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => { setShowPrizeForm(false); setEditingPrize(null); setPrizeForm(EMPTY_PRIZE); }}>Cancel</Button>
                  <Button onClick={savePrize} disabled={prizeSaving || !prizeForm.name}>
                    {prizeSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    {editingPrize ? 'Save prize' : 'Add prize'}
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="outline" onClick={() => { setEditingPrize(null); setPrizeForm(EMPTY_PRIZE); setShowPrizeForm(true); }}>
                <Plus className="w-4 h-4 mr-2" />
                Add Prize
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
