'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { MembershipPlan } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Crown, Pencil, Plus, ToggleLeft, ToggleRight, Check, Star, Zap } from 'lucide-react';

export default function AdminMembershipsPage() {
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<MembershipPlan | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const blankForm = {
    name: '', tagline: '', price_monthly: '', discount_percent: '',
    free_sessions_monthly: '', color: '#8B7355', priority_booking: true,
  };
  const [form, setForm] = useState(blankForm);

  async function load() {
    const { data } = await supabase.from('membership_plans').select('*').order('price_monthly');
    setPlans((data ?? []) as MembershipPlan[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreate() { setEditTarget(null); setForm(blankForm); setDialogOpen(true); }

  function openEdit(plan: MembershipPlan) {
    setEditTarget(plan);
    setForm({
      name: plan.name,
      tagline: plan.tagline ?? '',
      price_monthly: String(plan.price_monthly),
      discount_percent: String(plan.discount_percent),
      free_sessions_monthly: String(plan.free_sessions_monthly),
      color: plan.color,
      priority_booking: plan.priority_booking,
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.name.trim() || !form.price_monthly) return;
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      tagline: form.tagline.trim() || null,
      price_monthly: Number(form.price_monthly),
      discount_percent: Number(form.discount_percent) || 0,
      free_sessions_monthly: Number(form.free_sessions_monthly) || 0,
      color: form.color,
      priority_booking: form.priority_booking,
    };
    let error;
    if (editTarget) {
      ({ error } = await supabase.from('membership_plans').update(payload).eq('id', editTarget.id));
    } else {
      ({ error } = await supabase.from('membership_plans').insert({ ...payload, is_active: true }));
    }
    setSaving(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); }
    else { setDialogOpen(false); await load(); toast({ title: editTarget ? 'Plan updated' : 'Plan created' }); }
  }

  async function toggleActive(plan: MembershipPlan) {
    const { error } = await supabase.from('membership_plans').update({ is_active: !plan.is_active }).eq('id', plan.id);
    if (!error) setPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, is_active: !p.is_active } : p));
  }

  const active = plans.filter((p) => p.is_active);
  const inactive = plans.filter((p) => !p.is_active);

  return (
    <div className="p-6 lg:p-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Memberships</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage subscription tiers and their benefits.</p>
        </div>
        <Button onClick={openCreate} className="bg-accent text-accent-foreground hover:bg-accent/90">
          <Plus className="w-4 h-4 mr-1.5" /> New Plan
        </Button>
      </div>

      {loading ? (
        <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-32 w-full rounded-2xl" />)}</div>
      ) : plans.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Crown className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No membership plans yet</p>
        </div>
      ) : (
        <div className="space-y-6">
          {active.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Active Plans</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {active.map((p) => <PlanCard key={p.id} plan={p} onEdit={openEdit} onToggle={toggleActive} />)}
              </div>
            </div>
          )}
          {inactive.length > 0 && (
            <div className="opacity-60">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Inactive</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {inactive.map((p) => <PlanCard key={p.id} plan={p} onEdit={openEdit} onToggle={toggleActive} />)}
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editTarget ? 'Edit Plan' : 'New Membership Plan'}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="mp-name">Plan name</Label>
                <Input id="mp-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Gold" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="mp-price">Monthly price ($)</Label>
                <Input id="mp-price" type="number" min="0" value={form.price_monthly} onChange={(e) => setForm((f) => ({ ...f, price_monthly: e.target.value }))} placeholder="59" className="mt-1.5" />
              </div>
            </div>
            <div>
              <Label htmlFor="mp-tagline">Tagline</Label>
              <Input id="mp-tagline" value={form.tagline} onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))} placeholder="Short description for customers" className="mt-1.5" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="mp-disc">Discount (%)</Label>
                <Input id="mp-disc" type="number" min="0" max="100" value={form.discount_percent} onChange={(e) => setForm((f) => ({ ...f, discount_percent: e.target.value }))} placeholder="20" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="mp-free">Free sessions/month</Label>
                <Input id="mp-free" type="number" min="0" value={form.free_sessions_monthly} onChange={(e) => setForm((f) => ({ ...f, free_sessions_monthly: e.target.value }))} placeholder="1" className="mt-1.5" />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="mp-prio">Priority booking</Label>
              <button onClick={() => setForm((f) => ({ ...f, priority_booking: !f.priority_booking }))} className={`w-11 h-6 rounded-full transition-colors relative ${form.priority_booking ? 'bg-accent' : 'bg-muted'}`}>
                <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.priority_booking ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </button>
            </div>
            <div>
              <Label htmlFor="mp-color">Badge color</Label>
              <div className="flex items-center gap-2 mt-1.5">
                <input type="color" id="mp-color" value={form.color} onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))} className="w-10 h-8 rounded cursor-pointer" />
                <Input value={form.color} onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))} className="font-mono text-sm flex-1" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.name || !form.price_monthly || saving} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {saving ? 'Saving...' : editTarget ? 'Save Changes' : 'Create Plan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlanCard({ plan, onEdit, onToggle }: { plan: MembershipPlan; onEdit: (p: MembershipPlan) => void; onToggle: (p: MembershipPlan) => void }) {
  return (
    <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded-full" style={{ background: plan.color }} />
          <h3 className="font-semibold text-foreground">{plan.name}</h3>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => onEdit(plan)} className="p-1.5 rounded-lg hover:bg-muted transition-colors"><Pencil className="w-3.5 h-3.5 text-muted-foreground" /></button>
          <button onClick={() => onToggle(plan)} className="p-1.5 rounded-lg hover:bg-muted transition-colors">
            {plan.is_active ? <ToggleRight className="w-5 h-5 text-accent" /> : <ToggleLeft className="w-5 h-5 text-muted-foreground" />}
          </button>
        </div>
      </div>
      {plan.tagline && <p className="text-xs text-muted-foreground">{plan.tagline}</p>}
      <p className="text-2xl font-bold text-foreground">${plan.price_monthly}<span className="text-sm font-normal text-muted-foreground">/mo</span></p>
      <Separator />
      <ul className="space-y-1.5 text-xs text-muted-foreground">
        {plan.discount_percent > 0 && <li className="flex items-center gap-1.5"><Check className="w-3 h-3 text-green-500" />{plan.discount_percent}% off all services</li>}
        {plan.priority_booking && <li className="flex items-center gap-1.5"><Check className="w-3 h-3 text-green-500" />Priority booking</li>}
        {plan.free_sessions_monthly > 0 && <li className="flex items-center gap-1.5"><Star className="w-3 h-3 text-accent" />{plan.free_sessions_monthly} free session{plan.free_sessions_monthly > 1 ? 's' : ''} /month</li>}
        {plan.discount_percent === 0 && !plan.priority_booking && plan.free_sessions_monthly === 0 && <li className="flex items-center gap-1.5"><Zap className="w-3 h-3" />Member access</li>}
      </ul>
    </div>
  );
}
