'use client';

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Check, Package, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';

interface PlanRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthly_price: number;
  annual_price: number;
  currency: string;
  trial_days: number;
  display_order: number;
  is_active: boolean;
  is_public: boolean;
  featureCount: number;
  limitCount: number;
  moduleCount: number;
}

interface PlanFormData {
  code: string;
  name: string;
  description: string;
  monthly_price: number;
  annual_price: number;
  currency: string;
  trial_days: number;
  display_order: number;
  is_active: boolean;
  is_public: boolean;
}

const EMPTY_FORM: PlanFormData = {
  code: '',
  name: '',
  description: '',
  monthly_price: 0,
  annual_price: 0,
  currency: 'USD',
  trial_days: 0,
  display_order: 0,
  is_active: true,
  is_public: true,
};

export default function PlatformPlansPage() {
  const { toast } = useToast();
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PlanRow | null>(null);
  const [form, setForm] = useState<PlanFormData>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [plansRes, featRes, limRes, modRes] = await Promise.all([
      supabase.from('subscription_plans').select('*').order('display_order'),
      supabase.from('plan_features').select('plan_id, is_included').eq('is_included', true),
      supabase.from('plan_limits').select('plan_id'),
      supabase.from('plan_modules').select('plan_id, is_included').eq('is_included', true),
    ]);
    const feat = new Map<string, number>();
    const lim = new Map<string, number>();
    const mod = new Map<string, number>();
    for (const f of (featRes.data ?? []) as any[]) feat.set(f.plan_id, (feat.get(f.plan_id) ?? 0) + 1);
    for (const f of (limRes.data ?? []) as any[]) lim.set(f.plan_id, (lim.get(f.plan_id) ?? 0) + 1);
    for (const f of (modRes.data ?? []) as any[]) mod.set(f.plan_id, (mod.get(f.plan_id) ?? 0) + 1);
    const rows = ((plansRes.data ?? []) as any[]).map((p) => ({
      ...p,
      featureCount: feat.get(p.id) ?? 0,
      limitCount: lim.get(p.id) ?? 0,
      moduleCount: mod.get(p.id) ?? 0,
    }));
    setPlans(rows);
  }, []);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function openEdit(plan: PlanRow) {
    setEditing(plan);
    setForm({
      code: plan.code,
      name: plan.name,
      description: plan.description ?? '',
      monthly_price: plan.monthly_price,
      annual_price: plan.annual_price,
      currency: plan.currency,
      trial_days: plan.trial_days,
      display_order: plan.display_order,
      is_active: plan.is_active,
      is_public: plan.is_public,
    });
    setShowForm(true);
  }

  async function savePlan() {
    setSaving(true);
    try {
      const payload = {
        code: form.code,
        name: form.name,
        description: form.description || null,
        monthly_price: form.monthly_price,
        annual_price: form.annual_price,
        currency: form.currency,
        trial_days: form.trial_days,
        display_order: form.display_order,
        is_active: form.is_active,
        is_public: form.is_public,
      };
      if (editing) {
        const { error } = await supabase.from('subscription_plans').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast({ title: 'Plan updated' });
      } else {
        const { error } = await supabase.from('subscription_plans').insert(payload);
        if (error) throw error;
        toast({ title: 'Plan created' });
      }
      setShowForm(false);
      await load();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  async function deletePlan(plan: PlanRow) {
    if (!confirm(`Delete plan "${plan.name}"? This cannot be undone.`)) return;
    setDeleting(plan.id);
    try {
      const { error } = await supabase.from('subscription_plans').delete().eq('id', plan.id);
      if (error) throw error;
      toast({ title: 'Plan deleted' });
      await load();
    } catch (err: any) {
      toast({ title: 'Delete failed', description: err.message, variant: 'destructive' });
    } finally {
      setDeleting(null);
    }
  }

  async function toggleFlag(plan: PlanRow, field: 'is_active' | 'is_public', value: boolean) {
    const { error } = await supabase.from('subscription_plans').update({ [field]: value }).eq('id', plan.id);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    await load();
  }

  if (!plans) return <div className="p-8"><Skeleton className="h-96 rounded-2xl bg-white/5" /></div>;

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">Catalog</p>
          <h1 className="text-2xl font-semibold text-white mt-1">Subscription plans</h1>
          <p className="text-sm text-white/60 mt-1">Seeded from the Book&amp;Earn pricing catalog. Each plan controls modules, features and usage limits.</p>
        </div>
        <Button onClick={openCreate} className="bg-amber-500 hover:bg-amber-400 text-black">
          <Plus className="w-4 h-4 mr-1" /> New plan
        </Button>
      </header>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {plans.map((p) => (
          <div key={p.id} className="rounded-2xl bg-gradient-to-br from-white/5 to-white/[0.02] border border-white/10 p-5 flex flex-col">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-400" />
                <p className="text-white font-semibold">{p.name}</p>
              </div>
              <span className="text-[10px] uppercase tracking-widest text-white/40">{p.code}</span>
            </div>
            {p.description && <p className="text-xs text-white/50 mt-2 leading-relaxed">{p.description}</p>}
            <div className="mt-4">
              <span className="text-3xl font-semibold text-white tabular-nums">${p.monthly_price}</span>
              <span className="text-white/50 text-sm">/mo</span>
              <p className="text-[11px] text-white/40 mt-1">or ${p.annual_price}/yr · {p.trial_days} day trial</p>
            </div>
            <div className="mt-4 pt-4 border-t border-white/10 space-y-1.5 text-xs">
              <Row label="Features" value={p.featureCount} />
              <Row label="Usage limits" value={p.limitCount} />
              <Row label="Modules" value={p.moduleCount} />
            </div>
            <div className="mt-4 flex items-center gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <Switch checked={p.is_active} onCheckedChange={(v) => toggleFlag(p, 'is_active', v)} />
                <span className="text-[10px] uppercase tracking-widest text-white/60">Active</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <Switch checked={p.is_public} onCheckedChange={(v) => toggleFlag(p, 'is_public', v)} />
                <span className="text-[10px] uppercase tracking-widest text-white/60">Public</span>
              </label>
            </div>
            <div className="mt-4 flex items-center gap-2 pt-3 border-t border-white/10">
              <Button size="sm" variant="ghost" onClick={() => openEdit(p)} className="text-white/70 hover:text-white">
                <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
              </Button>
              <Button size="sm" variant="ghost" onClick={() => deletePlan(p)} disabled={deleting === p.id} className="text-red-400 hover:text-red-300">
                {deleting === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><Trash2 className="w-3.5 h-3.5 mr-1" /> Delete</>}
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing ? 'Edit plan' : 'New plan'}</DialogTitle></DialogHeader>
          <div className="space-y-4 max-h-[60vh] overflow-y-auto">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Code</Label>
                <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Name</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
            </div>
            <div>
              <Label className="text-xs uppercase tracking-widest text-white/60">Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 bg-white/5 border-white/10 text-white" rows={2} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Monthly $</Label>
                <Input type="number" value={form.monthly_price} onChange={(e) => setForm({ ...form, monthly_price: Number(e.target.value) })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Annual $</Label>
                <Input type="number" value={form.annual_price} onChange={(e) => setForm({ ...form, annual_price: Number(e.target.value) })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Currency</Label>
                <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Trial days</Label>
                <Input type="number" value={form.trial_days} onChange={(e) => setForm({ ...form, trial_days: Number(e.target.value) })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-white/60">Display order</Label>
                <Input type="number" value={form.display_order} onChange={(e) => setForm({ ...form, display_order: Number(e.target.value) })} className="mt-1 bg-white/5 border-white/10 text-white" />
              </div>
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
                <span className="text-sm text-white/70">Active</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Switch checked={form.is_public} onCheckedChange={(v) => setForm({ ...form, is_public: v })} />
                <span className="text-sm text-white/70">Public</span>
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={savePlan} disabled={saving || !form.code || !form.name} className="bg-amber-500 hover:bg-amber-400 text-black">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : editing ? 'Save changes' : 'Create plan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between text-white/70">
      <span className="flex items-center gap-1.5"><Check className="w-3 h-3 text-emerald-400" /> {label}</span>
      <span className="tabular-nums text-white">{value}</span>
    </div>
  );
}
