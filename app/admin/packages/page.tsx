'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Service } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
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
import { Package, Plus, Pencil, Layers } from 'lucide-react';

interface ServicePackage {
  id: string;
  name: string;
  service_id: string;
  session_count: number;
  price: number;
  is_active: boolean;
  created_at: string;
  service?: Service;
}

type PackageForm = { name: string; service_id: string; session_count: string; price: string; is_active: boolean };
const EMPTY_FORM: PackageForm = { name: '', service_id: '', session_count: '5', price: '', is_active: true };

export default function AdminPackagesPage() {
  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PackageForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    const [{ data: pkgData }, { data: svcData }] = await Promise.all([
      supabase.from('service_packages').select('*, service:services(*)').order('created_at', { ascending: false }),
      supabase.from('services').select('*').order('name'),
    ]);
    setPackages((pkgData ?? []).map((p) => ({ ...p, price: Number(p.price) })));
    setServices(svcData ?? []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEdit(p: ServicePackage) {
    setEditingId(p.id);
    setForm({ name: p.name, service_id: p.service_id, session_count: String(p.session_count), price: String(p.price), is_active: p.is_active });
    setDialogOpen(true);
  }

  async function handleSave() {
    if (!form.name || !form.service_id || !form.price) {
      toast({ title: 'Required fields missing', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      service_id: form.service_id,
      session_count: parseInt(form.session_count),
      price: parseFloat(form.price),
      is_active: form.is_active,
    };
    const { error } = editingId
      ? await supabase.from('service_packages').update(payload).eq('id', editingId)
      : await supabase.from('service_packages').insert(payload);
    setSaving(false);
    if (error) {
      toast({ title: 'Failed', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: editingId ? 'Package updated' : 'Package created' });
      setDialogOpen(false);
      await load();
    }
  }

  async function toggleActive(p: ServicePackage) {
    const { error } = await supabase.from('service_packages').update({ is_active: !p.is_active }).eq('id', p.id);
    if (!error) setPackages((prev) => prev.map((pkg) => pkg.id === p.id ? { ...pkg, is_active: !pkg.is_active } : pkg));
  }

  const selectedService = services.find((s) => s.id === form.service_id);
  const perSessionPrice = selectedService && form.session_count
    ? (selectedService.price * parseInt(form.session_count || '1')).toFixed(0)
    : null;

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Packages</h1>
          <p className="text-sm text-muted-foreground mt-1">Bundle deals for regular clients</p>
        </div>
        <Button onClick={openCreate} className="bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
          <Plus className="w-4 h-4" />
          New Package
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : packages.length === 0 ? (
        <div className="text-center py-20">
          <Package className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No packages yet. Create your first bundle deal.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {packages.map((p) => {
            const svc = p.service as unknown as Service | null;
            const singlePrice = svc ? svc.price * p.session_count : 0;
            const savings = singlePrice - p.price;
            return (
              <div key={p.id} className={`bg-card border rounded-2xl p-5 hover:shadow-sm transition-all ${p.is_active ? 'border-border' : 'border-border opacity-60'}`}>
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <h3 className="font-semibold text-sm text-foreground">{p.name}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">{svc?.name ?? '—'}</p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {p.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <div className="flex items-center gap-4 my-3">
                  <div className="flex items-center gap-1.5 text-sm">
                    <Layers className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold text-foreground">{p.session_count}</span>
                    <span className="text-muted-foreground">sessions</span>
                  </div>
                  <div className="text-sm">
                    <span className="text-2xl font-bold text-accent">${p.price}</span>
                    {savings > 0 && <span className="text-xs text-green-600 ml-1.5 font-medium">Save ${savings.toFixed(0)}</span>}
                  </div>
                </div>
                <Separator className="mb-3" />
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(p)} className="h-7 text-xs gap-1.5 flex-1">
                    <Pencil className="w-3 h-3" /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => toggleActive(p)} className="h-7 text-xs flex-1">
                    {p.is_active ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Package' : 'New Package'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Package Name *</Label>
              <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Massage Bundle" className="mt-1.5" />
            </div>
            <div>
              <Label>Service *</Label>
              <Select value={form.service_id} onValueChange={(v) => setForm((p) => ({ ...p, service_id: v }))}>
                <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select service..." /></SelectTrigger>
                <SelectContent>
                  {services.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} (${s.price})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Sessions *</Label>
                <Input type="number" min="2" value={form.session_count} onChange={(e) => setForm((p) => ({ ...p, session_count: e.target.value }))} className="mt-1.5" />
              </div>
              <div>
                <Label>Package Price ($) *</Label>
                <Input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))} placeholder="400.00" className="mt-1.5" />
              </div>
            </div>
            {perSessionPrice && form.price && (
              <div className="bg-green-50 border border-green-200 rounded-lg px-3 py-2 text-xs text-green-700">
                Full price: ${perSessionPrice} — Savings: ${(parseFloat(perSessionPrice) - parseFloat(form.price || '0')).toFixed(0)}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Package'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
