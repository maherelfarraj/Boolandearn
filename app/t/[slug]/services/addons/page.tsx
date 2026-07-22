'use client';

import { useEffect, useState, useCallback } from 'react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { Plus, Pencil, Trash2, Clock, PackagePlus } from 'lucide-react';
import Link from 'next/link';

interface Addon {
  id: string;
  name: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
  service_id: string;
  tenant_id: string | null;
}

interface Service {
  id: string;
  name: string;
}

interface AddonEdit {
  id?: string;
  name: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
  appliesTo: string[];
}

const empty: AddonEdit = { name: '', price: 0, duration_minutes: 0, is_active: true, appliesTo: [] };

export default function AddonsPage() {
  const { ctx } = useTenant();
  const [addons, setAddons] = useState<Addon[] | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [addonServices, setAddonServices] = useState<Record<string, string[]>>({});
  const [editing, setEditing] = useState<AddonEdit | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [addonRes, svcRes] = await Promise.all([
      supabase.from('service_addons').select('id, name, price, duration_minutes, is_active, service_id, tenant_id').eq('tenant_id', ctx.tenantId).order('name'),
      supabase.from('services').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
    ]);
    const list = (addonRes.data ?? []) as Addon[];
    setAddons(list);
    setServices((svcRes.data ?? []) as Service[]);
    const map: Record<string, string[]> = {};
    for (const a of list) {
      (map[a.service_id] ??= []).push(a.id);
    }
    setAddonServices(map);
  }, [ctx]);

  useEffect(() => { if (ctx) void load(); }, [ctx?.tenantId, ctx?.branchId, load]);

  async function save() {
    if (!ctx || !editing) return;
    if (!editing.name.trim()) { toast({ title: 'Name is required', variant: 'destructive' }); return; }
    setSaving(true);

    const existingAppliesTo = editing.id ? (addonServices[editing.id] ?? []) : [];
    const toRemove = editing.id ? existingAppliesTo.filter((sid) => !editing.appliesTo.includes(sid)) : [];
    const toAdd = editing.appliesTo.filter((sid) => !existingAppliesTo.includes(sid));

    const payload = {
      name: editing.name.trim(),
      price: Number(editing.price) || 0,
      duration_minutes: Number(editing.duration_minutes) || 0,
      is_active: editing.is_active !== false,
    };

    let error;
    if (editing.id) {
      for (const sid of toRemove) {
        await supabase.from('service_addons').delete().eq('id', editing.id).eq('service_id', sid);
      }
      for (const sid of toAdd) {
        const { error: insErr } = await supabase.from('service_addons').insert({
          ...payload,
          service_id: sid,
          tenant_id: ctx.tenantId,
        });
        if (insErr) { error = insErr; break; }
      }
      if (!error && toRemove.length === 0 && toAdd.length === 0) {
        for (const sid of existingAppliesTo) {
          ({ error } = await supabase.from('service_addons').update(payload).eq('id', editing.id).eq('service_id', sid));
          if (error) break;
        }
      }
    } else {
      if (editing.appliesTo.length === 0) {
        setSaving(false);
        toast({ title: 'Select at least one service', variant: 'destructive' });
        return;
      }
      for (const sid of editing.appliesTo) {
        const { error: insErr } = await supabase.from('service_addons').insert({
          ...payload,
          service_id: sid,
          tenant_id: ctx.tenantId,
        });
        if (insErr) { error = insErr; break; }
      }
    }

    setSaving(false);
    if (error) { toast({ title: 'Save failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: editing.id ? 'addon.updated' : 'addon.created', entityType: 'service_addon' });
    setEditing(null);
    await load();
    toast({ title: 'Add-on saved' });
  }

  async function remove(addon: Addon) {
    if (!ctx) return;
    if (!confirm(`Delete "${addon.name}"? This removes it from all services.`)) return;
    const { error } = await supabase.from('service_addons').delete().eq('id', addon.id);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'addon.deleted', entityType: 'service_addon', entityId: addon.id });
    await load();
  }

  function startEdit(addon: Addon) {
    const appliesTo = Object.entries(addonServices).filter(([, ids]) => ids.includes(addon.id)).map(([sid]) => sid);
    setEditing({ id: addon.id, name: addon.name, price: Number(addon.price), duration_minutes: addon.duration_minutes, is_active: addon.is_active, appliesTo });
  }
  if (!ctx || !addons) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;
  const base = `/t/${ctx.tenant.slug}`;
  const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: ctx.tenant.default_currency || 'USD' });

  return (
    <div className="p-8 max-w-4xl">
      <div className="flex items-center gap-1 mb-6 text-sm">
        <Link href={`${base}/services`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">All services</Link>
        <Link href={`${base}/services/categories`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">Categories</Link>
        <span className="px-3 py-1.5 rounded-lg bg-neutral-900 text-white font-medium">Add-ons</span>
        <Link href={`${base}/offers`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">Offers</Link>
      </div>

      <header className="mb-6 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Catalog</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Add-ons</h1>
          <p className="text-sm text-neutral-600 mt-1">Extras clients can add to their booking (e.g. hot stones, aromatherapy).</p>
        </div>
        <Button onClick={() => setEditing({ ...empty })} className="bg-neutral-900 hover:bg-neutral-800">
          <Plus className="w-4 h-4 mr-1.5" /> Add add-on
        </Button>
      </header>

      {services.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
          <PackagePlus className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">Add services first, then you can attach add-ons to them.</p>
        </div>
      ) : addons.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
          <PackagePlus className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">No add-ons yet. Create your first one to offer extras at booking.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {addons.map((addon) => {
            const svcCount = Object.entries(addonServices).filter(([, ids]) => ids.includes(addon.id)).length;
            return (
              <article key={addon.id} className="rounded-2xl bg-white border border-neutral-200 p-5 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-neutral-900">{addon.name}</h3>
                    {!addon.is_active && <span className="text-[10px] uppercase tracking-widest text-neutral-400">Hidden</span>}
                  </div>
                  <div className="mt-1.5 flex items-center gap-3 text-xs text-neutral-500">
                    <span className="text-neutral-900 font-medium">{currencyFmt.format(Number(addon.price))}</span>
                    {addon.duration_minutes > 0 && <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> +{addon.duration_minutes} min</span>}
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-1">Attached to {svcCount} {svcCount === 1 ? 'service' : 'services'}</p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => startEdit(addon)} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition"><Pencil className="w-3.5 h-3.5" /></button>
                  <button onClick={() => remove(addon)} className="p-1.5 rounded-lg hover:bg-red-50 text-neutral-500 hover:text-red-600 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) setEditing(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing?.id ? 'Edit add-on' : 'New add-on'}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Name</Label>
                <Input className="mt-1" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Hot stone upgrade" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Price ({ctx.tenant.default_currency})</Label>
                  <Input className="mt-1" type="number" min={0} step="0.01" value={editing.price} onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })} />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Extra time (min)</Label>
                  <Input className="mt-1" type="number" min={0} step={5} value={editing.duration_minutes} onChange={(e) => setEditing({ ...editing, duration_minutes: Number(e.target.value) })} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                <Switch checked={editing.is_active} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} /> Active
              </label>
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Applies to services</Label>
                <ScrollArea className="mt-1 h-40 rounded-xl border border-neutral-200 p-3">
                  <div className="space-y-2">
                    {services.map((s) => (
                      <label key={s.id} className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                        <Checkbox checked={editing.appliesTo.includes(s.id)} onCheckedChange={(v) => {
                          setEditing({ ...editing, appliesTo: v ? [...editing.appliesTo, s.id] : editing.appliesTo.filter((id) => id !== s.id) });
                        }} />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </ScrollArea>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button onClick={save} disabled={saving || !editing.name.trim()} className="bg-neutral-900 hover:bg-neutral-800">{saving ? 'Saving…' : 'Save add-on'}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
