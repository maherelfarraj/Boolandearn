'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Crown, Coins, Save, Plus, Trash2 } from 'lucide-react';

interface Plan extends Record<string, any> {
  id: string;
  name: string;
  price_monthly: number;
  discount_percent: number;
  credits_granted_monthly: number;
  plan_type: string;
  is_active: boolean;
  rollover_limit: number;
  pause_allowed: boolean;
  color: string;
  tagline: string | null;
}

interface Service {
  id: string;
  name: string;
  price: number;
  duration_minutes: number;
}

interface CreditCost {
  plan_id: string;
  service_id: string;
  credit_cost: number;
}

export default function MembershipsConfigPage() {
  const params = useParams();
  const { ctx: tenantCtx } = useTenant();
  const { toast } = useToast();
  const tenantId = tenantCtx?.tenantId;

  const [plans, setPlans] = useState<Plan[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [creditCosts, setCreditCosts] = useState<CreditCost[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editPlan, setEditPlan] = useState<Plan | null>(null);
  const [showPlanDialog, setShowPlanDialog] = useState(false);
  const [activeTab, setActiveTab] = useState('plans');

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const [plansRes, servicesRes, costsRes] = await Promise.all([
      supabase.from('membership_plans').select('*').eq('tenant_id', tenantId).order('price_monthly'),
      supabase.from('services').select('id, name, price, duration_minutes').eq('tenant_id', tenantId).eq('is_active', true).order('name'),
      supabase.from('membership_credit_costs').select('plan_id, service_id, credit_cost'),
    ]);
    setPlans((plansRes.data ?? []) as Plan[]);
    setServices((servicesRes.data ?? []) as Service[]);
    setCreditCosts((costsRes.data ?? []) as CreditCost[]);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { if (tenantId) load(); }, [tenantId, load]);

  function getCreditCost(planId: string, serviceId: string): string {
    const c = creditCosts.find((c) => c.plan_id === planId && c.service_id === serviceId);
    return c ? String(c.credit_cost) : '';
  }

  async function saveCreditCost(planId: string, serviceId: string, value: string) {
    const cost = parseFloat(value);
    if (isNaN(cost) || cost <= 0) {
      const { error } = await supabase.from('membership_credit_costs')
        .delete().eq('plan_id', planId).eq('service_id', serviceId);
      if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
      setCreditCosts((prev) => prev.filter((c) => !(c.plan_id === planId && c.service_id === serviceId)));
      return;
    }
    const { data, error } = await supabase.from('membership_credit_costs')
      .upsert({ plan_id: planId, service_id: serviceId, credit_cost: cost }, { onConflict: 'plan_id,service_id' })
      .select('plan_id, service_id, credit_cost').single();
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    setCreditCosts((prev) => {
      const filtered = prev.filter((c) => !(c.plan_id === planId && c.service_id === serviceId));
      return [...filtered, data as CreditCost];
    });
  }

  function openEditPlan(plan: Plan) { setEditPlan({ ...plan }); setShowPlanDialog(true); }
  function openNewPlan() {
    setEditPlan({
      id: '', name: '', tagline: '', price_monthly: 0, discount_percent: 0,
      credits_granted_monthly: 0, plan_type: 'credit_based', is_active: true,
      rollover_limit: 0, pause_allowed: false, color: '#8B7355',
    } as Plan);
    setShowPlanDialog(true);
  }

  async function savePlan() {
    if (!editPlan || !tenantId || !editPlan.name?.trim()) return;
    setSaving(true);
    const payload = {
      name: editPlan.name.trim(),
      tagline: editPlan.tagline || null,
      price_monthly: Number(editPlan.price_monthly) || 0,
      discount_percent: Number(editPlan.discount_percent) || 0,
      credits_granted_monthly: Number(editPlan.credits_granted_monthly) || 0,
      plan_type: editPlan.plan_type || 'credit_based',
      rollover_limit: Number(editPlan.rollover_limit) || 0,
      pause_allowed: editPlan.pause_allowed ?? false,
      color: editPlan.color || '#8B7355',
      is_active: editPlan.is_active ?? true,
      tenant_id: tenantId,
    };
    const { error } = editPlan.id
      ? await supabase.from('membership_plans').update(payload).eq('id', editPlan.id)
      : await supabase.from('membership_plans').insert(payload);
    setSaving(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    setShowPlanDialog(false); setEditPlan(null); load();
    toast({ title: editPlan.id ? 'Plan updated' : 'Plan created' });
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-400" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Memberships</h1>
          <p className="text-sm text-stone-500 mt-1">Configure credit-based membership plans and weighted credit costs per service.</p>
        </div>
        <Button onClick={openNewPlan}><Crown className="h-4 w-4 mr-1.5" />New Plan</Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="credits">Credit Costs</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="space-y-4">
          {plans.length === 0 ? (
            <Card className="p-8 text-center border-stone-200">
              <Crown className="h-10 w-10 mx-auto text-stone-300 mb-3" />
              <p className="text-stone-600 font-medium">No membership plans yet</p>
              <p className="text-sm text-stone-400 mt-1">Create a credit-based plan to let members use credits for services.</p>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => (
                <Card key={p.id} className="p-5 border-stone-200 hover:shadow-sm transition-shadow cursor-pointer" onClick={() => openEditPlan(p)}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ background: p.color }} />
                      <h3 className="font-medium text-stone-900">{p.name}</h3>
                    </div>
                    <Badge variant={p.is_active ? 'default' : 'secondary'}>{p.is_active ? 'Active' : 'Inactive'}</Badge>
                  </div>
                  {p.tagline && <p className="text-sm text-stone-500 mt-1">{p.tagline}</p>}
                  <p className="text-2xl font-bold text-stone-900 mt-3">${p.price_monthly}<span className="text-sm font-normal text-stone-500">/mo</span></p>
                  <div className="mt-3 space-y-1 text-xs text-stone-600">
                    {p.credits_granted_monthly > 0 && <div className="flex items-center gap-1.5"><Coins className="h-3 w-3 text-amber-600" />{p.credits_granted_monthly} credits/month</div>}
                    {p.discount_percent > 0 && <div>{p.discount_percent}% discount on services</div>}
                    {p.rollover_limit > 0 && <div>Rolls over up to {p.rollover_limit} credits</div>}
                    {p.pause_allowed && <div>Pause allowed</div>}
                    <div className="capitalize">Type: {p.plan_type?.replace('_', ' ')}</div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="credits" className="space-y-4">
          {plans.length === 0 ? (
            <Card className="p-8 text-center border-stone-200">
              <Coins className="h-10 w-10 mx-auto text-stone-300 mb-3" />
              <p className="text-stone-600 font-medium">Create a plan first</p>
              <p className="text-sm text-stone-400 mt-1">Credit costs are configured per membership plan.</p>
            </Card>
          ) : (
            <div className="space-y-6">
              {plans.filter((p) => p.credits_granted_monthly > 0 || p.plan_type === 'credit_based').map((plan) => (
                <Card key={plan.id} className="p-5 border-stone-200">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="w-3 h-3 rounded-full" style={{ background: plan.color }} />
                    <h3 className="font-medium text-stone-900">{plan.name}</h3>
                    <Badge variant="secondary">{plan.credits_granted_monthly} credits/mo</Badge>
                  </div>
                  <p className="text-xs text-stone-500 mb-3">Set how many credits each service costs. Leave blank if the service is not covered by this plan.</p>
                  <div className="rounded-lg border border-stone-200 overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                        <tr>
                          <th className="text-left font-medium px-4 py-2.5">Service</th>
                          <th className="text-left font-medium px-4 py-2.5">Duration</th>
                          <th className="text-left font-medium px-4 py-2.5">Price</th>
                          <th className="text-left font-medium px-4 py-2.5 w-32">Credit Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {services.map((s) => (
                          <tr key={s.id} className="hover:bg-stone-50">
                            <td className="px-4 py-2.5 font-medium text-stone-900">{s.name}</td>
                            <td className="px-4 py-2.5 text-stone-600">{s.duration_minutes} min</td>
                            <td className="px-4 py-2.5 text-stone-600">${s.price}</td>
                            <td className="px-4 py-2.5">
                              <Input
                                type="number"
                                step="0.5"
                                min="0"
                                defaultValue={getCreditCost(plan.id, s.id)}
                                onBlur={(e) => {
                                  if (e.target.value !== getCreditCost(plan.id, s.id)) {
                                    saveCreditCost(plan.id, s.id, e.target.value);
                                  }
                                }}
                                placeholder="—"
                                className="h-8 w-24"
                              />
                            </td>
                          </tr>
                        ))}
                        {services.length === 0 && (
                          <tr><td colSpan={4} className="px-4 py-6 text-center text-stone-400">No active services</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              ))}
              {plans.filter((p) => p.credits_granted_monthly > 0 || p.plan_type === 'credit_based').length === 0 && (
                <Card className="p-8 text-center border-stone-200">
                  <Coins className="h-10 w-10 mx-auto text-stone-300 mb-3" />
                  <p className="text-stone-600 font-medium">No credit-based plans</p>
                  <p className="text-sm text-stone-400 mt-1">Edit a plan and set &quot;Credits granted monthly&quot; above zero to enable credit cost configuration.</p>
                </Card>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={showPlanDialog} onOpenChange={setShowPlanDialog}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editPlan?.id ? 'Edit Plan' : 'New Membership Plan'}</DialogTitle></DialogHeader>
          {editPlan && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Plan name</Label>
                  <Input value={editPlan.name} onChange={(e) => setEditPlan({ ...editPlan, name: e.target.value })} placeholder="Gold" className="mt-1.5" />
                </div>
                <div>
                  <Label>Monthly price ($)</Label>
                  <Input type="number" min="0" value={editPlan.price_monthly} onChange={(e) => setEditPlan({ ...editPlan, price_monthly: Number(e.target.value) })} className="mt-1.5" />
                </div>
              </div>
              <div>
                <Label>Tagline</Label>
                <Input value={editPlan.tagline ?? ''} onChange={(e) => setEditPlan({ ...editPlan, tagline: e.target.value })} placeholder="Short description" className="mt-1.5" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Plan type</Label>
                  <Select value={editPlan.plan_type} onValueChange={(v) => setEditPlan({ ...editPlan, plan_type: v })}>
                    <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="quarterly">Quarterly</SelectItem>
                      <SelectItem value="annual">Annual</SelectItem>
                      <SelectItem value="credit_based">Credit-based</SelectItem>
                      <SelectItem value="visit_based">Visit-based</SelectItem>
                      <SelectItem value="service_specific">Service-specific</SelectItem>
                      <SelectItem value="category_specific">Category-specific</SelectItem>
                      <SelectItem value="family">Family</SelectItem>
                      <SelectItem value="couple">Couple</SelectItem>
                      <SelectItem value="corporate">Corporate</SelectItem>
                      <SelectItem value="vip">VIP</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Discount (%)</Label>
                  <Input type="number" min="0" max="100" value={editPlan.discount_percent} onChange={(e) => setEditPlan({ ...editPlan, discount_percent: Number(e.target.value) })} className="mt-1.5" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Credits granted / month</Label>
                  <Input type="number" min="0" step="0.5" value={editPlan.credits_granted_monthly} onChange={(e) => setEditPlan({ ...editPlan, credits_granted_monthly: Number(e.target.value) })} placeholder="0" className="mt-1.5" />
                  <p className="text-xs text-stone-400 mt-1">Set above 0 to enable the weighted credit system.</p>
                </div>
                <div>
                  <Label>Rollover limit</Label>
                  <Input type="number" min="0" step="0.5" value={editPlan.rollover_limit} onChange={(e) => setEditPlan({ ...editPlan, rollover_limit: Number(e.target.value) })} placeholder="0" className="mt-1.5" />
                  <p className="text-xs text-stone-400 mt-1">Max credits that roll over each cycle.</p>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label>Allow pausing</Label>
                <Switch checked={editPlan.pause_allowed} onCheckedChange={(v) => setEditPlan({ ...editPlan, pause_allowed: v })} />
              </div>
              <div className="flex items-center gap-2">
                <Label>Badge color</Label>
                <input type="color" value={editPlan.color} onChange={(e) => setEditPlan({ ...editPlan, color: e.target.value })} className="w-10 h-8 rounded cursor-pointer" />
                <Input value={editPlan.color} onChange={(e) => setEditPlan({ ...editPlan, color: e.target.value })} className="font-mono text-sm flex-1" />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowPlanDialog(false)} disabled={saving}>Cancel</Button>
            <Button onClick={savePlan} disabled={!editPlan?.name || saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
              {editPlan?.id ? 'Save Changes' : 'Create Plan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
