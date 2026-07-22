'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Service, ServiceAddon } from '@/lib/types';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Plus, Zap, Pencil, ToggleLeft, ToggleRight, Clock } from 'lucide-react';

interface AddonWithService extends ServiceAddon {
  service?: { name: string };
}

export default function AdminAddonsPage() {
  const [addons, setAddons] = useState<AddonWithService[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterService, setFilterService] = useState<string>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AddonWithService | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const blankForm = { service_id: '', name: '', price: '', duration_minutes: '' };
  const [form, setForm] = useState(blankForm);

  async function load() {
    const [{ data: aData }, { data: sData }] = await Promise.all([
      supabase.from('service_addons').select('*, service:services(name)').order('created_at', { ascending: false }),
      supabase.from('services').select('id, name, category').order('name'),
    ]);
    setAddons((aData ?? []).map((a) => ({
      ...a,
      service: Array.isArray(a.service) ? a.service[0] : a.service,
    })) as AddonWithService[]);
    setServices((sData ?? []) as Service[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setEditTarget(null);
    setForm({ ...blankForm, service_id: filterService !== 'all' ? filterService : '' });
    setDialogOpen(true);
  }

  function openEdit(addon: AddonWithService) {
    setEditTarget(addon);
    setForm({
      service_id: addon.service_id,
      name: addon.name,
      price: String(addon.price),
      duration_minutes: String(addon.duration_minutes),
    });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.service_id || !form.name.trim()) return;
    setSaving(true);
    const payload = {
      service_id: form.service_id,
      name: form.name.trim(),
      price: Number(form.price) || 0,
      duration_minutes: Number(form.duration_minutes) || 0,
    };
    let error;
    if (editTarget) {
      ({ error } = await supabase.from('service_addons').update(payload).eq('id', editTarget.id));
    } else {
      ({ error } = await supabase.from('service_addons').insert({ ...payload, is_active: true }));
    }
    setSaving(false);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      setDialogOpen(false);
      await load();
      toast({ title: editTarget ? 'Add-on updated' : 'Add-on created' });
    }
  }

  async function toggleActive(addon: AddonWithService) {
    const { error } = await supabase.from('service_addons').update({ is_active: !addon.is_active }).eq('id', addon.id);
    if (!error) setAddons((prev) => prev.map((a) => a.id === addon.id ? { ...a, is_active: !a.is_active } : a));
  }

  const filtered = filterService === 'all' ? addons : addons.filter((a) => a.service_id === filterService);
  const active = filtered.filter((a) => a.is_active);
  const inactive = filtered.filter((a) => !a.is_active);

  return (
    <div className="p-6 lg:p-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Add-ons</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Optional extras customers can add to any booking.</p>
        </div>
        <Button onClick={openCreate} className="bg-accent text-accent-foreground hover:bg-accent/90">
          <Plus className="w-4 h-4 mr-1.5" /> New Add-on
        </Button>
      </div>

      {/* Filter */}
      <div className="flex items-center gap-2 mb-6 flex-wrap">
        <button
          onClick={() => setFilterService('all')}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${filterService === 'all' ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground hover:bg-accent/10 hover:text-accent'}`}
        >
          All Services
        </button>
        {services.map((s) => (
          <button
            key={s.id}
            onClick={() => setFilterService(s.id)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${filterService === s.id ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground hover:bg-accent/10 hover:text-accent'}`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Zap className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No add-ons yet</p>
          <p className="text-sm mt-1">Create your first add-on to let customers customize their bookings.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {active.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Active</h2>
              <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border">
                {active.map((a) => <AddonRow key={a.id} addon={a} onEdit={openEdit} onToggle={toggleActive} />)}
              </div>
            </div>
          )}
          {inactive.length > 0 && (
            <div className="opacity-70">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Inactive</h2>
              <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border">
                {inactive.map((a) => <AddonRow key={a.id} addon={a} onEdit={openEdit} onToggle={toggleActive} />)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editTarget ? 'Edit Add-on' : 'New Add-on'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Service</Label>
              <Select value={form.service_id} onValueChange={(v) => setForm((f) => ({ ...f, service_id: v }))}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue placeholder="Select a service..." />
                </SelectTrigger>
                <SelectContent>
                  {services.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="ao-name">Add-on name</Label>
              <Input id="ao-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Aromatherapy" className="mt-1.5" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="ao-price">Additional price ($)</Label>
                <Input id="ao-price" type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} placeholder="0.00" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="ao-dur">Extra duration (min)</Label>
                <Input id="ao-dur" type="number" min="0" value={form.duration_minutes} onChange={(e) => setForm((f) => ({ ...f, duration_minutes: e.target.value }))} placeholder="0" className="mt-1.5" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.service_id || !form.name || saving} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {saving ? 'Saving...' : editTarget ? 'Save Changes' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AddonRow({ addon, onEdit, onToggle }: {
  addon: AddonWithService;
  onEdit: (a: AddonWithService) => void;
  onToggle: (a: AddonWithService) => void;
}) {
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
        <Zap className="w-4 h-4 text-accent" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm text-foreground">{addon.name}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {addon.service?.name ?? '—'}
          {' · '}+${Number(addon.price).toFixed(2)}
          {addon.duration_minutes > 0 && (
            <span className="ml-1.5 inline-flex items-center gap-0.5"><Clock className="w-3 h-3" />+{addon.duration_minutes} min</span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button onClick={() => onEdit(addon)} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="Edit">
          <Pencil className="w-4 h-4 text-muted-foreground" />
        </button>
        <button onClick={() => onToggle(addon)} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title={addon.is_active ? 'Deactivate' : 'Activate'}>
          {addon.is_active ? <ToggleRight className="w-5 h-5 text-accent" /> : <ToggleLeft className="w-5 h-5 text-muted-foreground" />}
        </button>
      </div>
    </div>
  );
}
