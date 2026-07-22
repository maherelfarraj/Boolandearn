'use client';

import { useEffect, useState, useCallback } from 'react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Plus, Trash2, Edit2, Loader2, Zap } from 'lucide-react';
import { EARNING_RULE_TYPES } from '@/lib/loyalty-types';
import type { LoyaltyEarningRule, LoyaltyProgram } from '@/lib/loyalty-types';

export default function EarningRulesPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [rules, setRules] = useState<LoyaltyEarningRule[]>([]);
  const [program, setProgram] = useState<LoyaltyProgram | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LoyaltyEarningRule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LoyaltyEarningRule | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [{ data: rulesData }, { data: progData }] = await Promise.all([
      supabase.from('loyalty_earning_rules').select('*').eq('tenant_id', ctx.tenantId).order('priority', { ascending: false }),
      supabase.from('loyalty_programs').select('*').eq('tenant_id', ctx.tenantId).maybeSingle(),
    ]);
    setRules((rulesData as LoyaltyEarningRule[]) ?? []);
    setProgram(progData as LoyaltyProgram | null);
    setLoading(false);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(rule: LoyaltyEarningRule) {
    const { error } = await supabase
      .from('loyalty_earning_rules')
      .update({ is_active: !rule.is_active, updated_at: new Date().toISOString() })
      .eq('id', rule.id);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      load();
    }
  }

  async function deleteRule(id: string) {
    const { error } = await supabase.from('loyalty_earning_rules').delete().eq('id', id);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Deleted', description: 'Earning rule removed.' });
      load();
    }
  }

  if (!ctx || loading) return (
    <div className="min-h-screen">
      <LoyaltySubnav baseHref={`/t/${ctx?.tenant.slug ?? ''}/loyalty`} />
      <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>
    </div>
  );

  const baseHref = `/t/${ctx.tenant.slug}/loyalty`;

  return (
    <div className="min-h-screen">
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-neutral-900">Earning Rules</h1>
            <p className="text-sm text-neutral-500 mt-1">Create rules that control when and how customers earn points.</p>
          </div>
          <Button onClick={() => { setEditing(null); setDialogOpen(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> Add Rule
          </Button>
        </div>

        <div className="grid gap-3">
          {rules.length === 0 && (
            <div className="text-center py-16 rounded-2xl border border-dashed border-neutral-200">
              <Zap className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
              <p className="text-sm text-neutral-500">No earning rules yet. Create your first rule to start boosting point earnings.</p>
            </div>
          )}
          {rules.map((rule) => {
            const typeLabel = EARNING_RULE_TYPES.find((t) => t.value === rule.rule_type)?.label ?? rule.rule_type;
            return (
              <div key={rule.id} className="rounded-xl border border-neutral-200 bg-white p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${rule.is_active ? 'bg-emerald-50 text-emerald-600' : 'bg-neutral-100 text-neutral-400'}`}>
                    <Zap className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 truncate">{rule.name}</p>
                    <p className="text-xs text-neutral-500 truncate">{typeLabel}</p>
                    <div className="flex items-center gap-1.5 mt-1">
                      {rule.point_multiplier > 1 && <Badge variant="secondary" className="text-[10px]">{rule.point_multiplier}× multiplier</Badge>}
                      {rule.fixed_bonus_points > 0 && <Badge variant="secondary" className="text-[10px]">+{rule.fixed_bonus_points} bonus</Badge>}
                      {rule.is_stackable && <Badge variant="outline" className="text-[10px]">Stackable</Badge>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={rule.is_active} onCheckedChange={() => toggleActive(rule)} />
                  <Button variant="ghost" size="icon" onClick={() => { setEditing(rule); setDialogOpen(true); }}>
                    <Edit2 className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(rule)}>
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {program && (
        <RuleDialog
          open={dialogOpen}
          rule={editing}
          programId={program.id}
          tenantId={ctx.tenantId}
          onClose={() => setDialogOpen(false)}
          onSaved={() => { setDialogOpen(false); load(); }}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure you want to delete this earning rule?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete “{deleteTarget?.name}”. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (deleteTarget) {
                  await deleteRule(deleteTarget.id);
                  setDeleteTarget(null);
                }
              }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RuleDialog({
  open, rule, programId, tenantId, onClose, onSaved,
}: {
  open: boolean;
  rule: LoyaltyEarningRule | null;
  programId: string;
  tenantId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<LoyaltyEarningRule>(() => rule ?? {
    id: '', tenant_id: tenantId, program_id: programId,
    name: '', description: '', is_active: true, rule_type: 'points_per_currency',
    branches: [], customer_segments: [], membership_tiers: [], services: [],
    service_categories: [], products: [], staff_members: [], rooms: [],
    booking_channels: [], days_of_week: [], start_time: null, end_time: null,
    start_date: null, end_date: null, point_multiplier: 1, fixed_bonus_points: 0,
    max_points: null, usage_limit: null, per_customer_limit: null,
    is_stackable: true, priority: 0, requires_approval: false, points_expiry_days: null,
  });

  useEffect(() => {
    if (rule) setForm(rule);
    else setForm({
      id: '', tenant_id: tenantId, program_id: programId,
      name: '', description: '', is_active: true, rule_type: 'points_per_currency',
      branches: [], customer_segments: [], membership_tiers: [], services: [],
      service_categories: [], products: [], staff_members: [], rooms: [],
      booking_channels: [], days_of_week: [], start_time: null, end_time: null,
      start_date: null, end_date: null, point_multiplier: 1, fixed_bonus_points: 0,
      max_points: null, usage_limit: null, per_customer_limit: null,
      is_stackable: true, priority: 0, requires_approval: false, points_expiry_days: null,
    });
  }, [rule, tenantId, programId]);

  async function save() {
    setSaving(true);
    const payload = {
      tenant_id: tenantId,
      program_id: programId,
      name: form.name,
      description: form.description,
      is_active: form.is_active,
      rule_type: form.rule_type,
      point_multiplier: form.point_multiplier,
      fixed_bonus_points: form.fixed_bonus_points,
      max_points: form.max_points,
      is_stackable: form.is_stackable,
      priority: form.priority,
      requires_approval: form.requires_approval,
      points_expiry_days: form.points_expiry_days,
      updated_at: new Date().toISOString(),
    };

    const { error } = rule
      ? await supabase.from('loyalty_earning_rules').update(payload).eq('id', rule.id)
      : await supabase.from('loyalty_earning_rules').insert(payload);

    setSaving(false);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Saved', description: 'Earning rule saved.' });
      onSaved();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{rule ? 'Edit Earning Rule' : 'New Earning Rule'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Rule Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Double Points Wednesday" />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Rule Type</Label>
              <Select value={form.rule_type} onValueChange={(v) => setForm({ ...form, rule_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EARNING_RULE_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Priority (higher = evaluated first)</Label>
              <Input type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: parseInt(e.target.value) })} />
            </div>
            <div>
              <Label>Point Multiplier</Label>
              <Input type="number" step="0.001" value={form.point_multiplier} onChange={(e) => setForm({ ...form, point_multiplier: parseFloat(e.target.value) })} />
            </div>
            <div>
              <Label>Fixed Bonus Points</Label>
              <Input type="number" value={form.fixed_bonus_points} onChange={(e) => setForm({ ...form, fixed_bonus_points: parseInt(e.target.value) })} />
            </div>
            <div>
              <Label>Max Points</Label>
              <Input type="number" value={form.max_points ?? ''} onChange={(e) => setForm({ ...form, max_points: e.target.value ? parseInt(e.target.value) : null })} />
            </div>
            <div>
              <Label>Points Expiry (days, optional)</Label>
              <Input type="number" value={form.points_expiry_days ?? ''} onChange={(e) => setForm({ ...form, points_expiry_days: e.target.value ? parseInt(e.target.value) : null })} />
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
              <Label>Active</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.is_stackable} onCheckedChange={(v) => setForm({ ...form, is_stackable: v })} />
              <Label>Stackable</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.requires_approval} onCheckedChange={(v) => setForm({ ...form, requires_approval: v })} />
              <Label>Requires Approval</Label>
            </div>
          </div>
          <Button onClick={save} disabled={saving || !form.name} className="w-full">
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
            {rule ? 'Update Rule' : 'Create Rule'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
