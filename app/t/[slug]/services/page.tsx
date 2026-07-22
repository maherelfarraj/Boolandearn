'use client';

import { useEffect, useState, useCallback } from 'react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { uploadTenantAsset } from '@/lib/storage';
import {
  Sparkles,
  Plus,
  Search,
  Clock,
  Pencil,
  Trash2,
  Upload,
  Loader2,
  ImageOff,
  Copy,
  ChevronDown,
  Tag,
  Layers,
  Archive,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';

interface PricingTier {
  id?: string;
  label: string;
  duration_minutes: number;
  price: number;
  sort_order: number;
  is_active: boolean;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  color: string | null;
  sort_order: number;
  is_active: boolean;
}

interface Service {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  category: string | null;
  service_category_id: string | null;
  online_booking_enabled: boolean;
  is_active: boolean;
  sort_order: number;
  image_url: string | null;
  booking_resource_mode: string;
  preparation_minutes: number;
  cleanup_minutes: number;
  deposit_required: boolean;
  deposit_amount: number | null;
  deposit_type: string;
  allow_customer_select_therapist: boolean;
  max_simultaneous_bookings: number;
}

const empty: Partial<Service> = {
  name: '',
  description: '',
  duration_minutes: 60,
  price: 0,
  category: '',
  service_category_id: null,
  online_booking_enabled: true,
  is_active: true,
  sort_order: 0,
  image_url: null,
  booking_resource_mode: 'automatic',
  preparation_minutes: 0,
  cleanup_minutes: 0,
  deposit_required: false,
  deposit_amount: null,
  deposit_type: 'percentage',
  allow_customer_select_therapist: true,
  max_simultaneous_bookings: 1,
};

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export default function TenantServicesPage() {
  const { ctx } = useTenant();
  const [rows, setRows] = useState<Service[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tiersByService, setTiersByService] = useState<Record<string, PricingTier[]>>({});
  const [query, setQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [editing, setEditing] = useState<Partial<Service> | null>(null);
  const [editingTiers, setEditingTiers] = useState<PricingTier[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const load = useCallback(async () => {
    if (!ctx) return;
    let q = supabase
      .from('services')
      .select('id, tenant_id, branch_id, name, description, duration_minutes, price, category, service_category_id, online_booking_enabled, is_active, sort_order, image_url, booking_resource_mode, preparation_minutes, cleanup_minutes, deposit_required, deposit_amount, deposit_type, allow_customer_select_therapist, max_simultaneous_bookings')
      .eq('tenant_id', ctx.tenantId)
      .order('sort_order')
      .order('name');
    if (ctx.branchId) q = q.or(`branch_id.eq.${ctx.branchId},branch_id.is.null`);
    const [svcRes, catRes] = await Promise.all([
      q,
      supabase.from('service_categories').select('id, name, slug, color, sort_order, is_active').eq('tenant_id', ctx.tenantId).order('sort_order').order('name'),
    ]);
    const services = (svcRes.data ?? []) as Service[];
    setRows(services);
    setCategories((catRes.data ?? []) as Category[]);

    if (services.length > 0) {
      const { data: tiersData } = await supabase
        .from('service_pricing_tiers')
        .select('id, service_id, label, duration_minutes, price, sort_order, is_active')
        .in('service_id', services.map((s) => s.id))
        .order('sort_order');
      const map: Record<string, PricingTier[]> = {};
      for (const t of (tiersData ?? []) as any[]) {
        (map[t.service_id] ??= []).push({
          id: t.id,
          label: t.label,
          duration_minutes: t.duration_minutes,
          price: Number(t.price),
          sort_order: t.sort_order,
          is_active: t.is_active,
        });
      }
      setTiersByService(map);
    }
  }, [ctx]);

  useEffect(() => {
    if (!ctx) return;
    void load();
  }, [ctx?.tenantId, ctx?.branchId, load]);

  async function save() {
    if (!ctx || !editing) return;
    if (!editing.name?.trim()) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const payload = {
      tenant_id: ctx.tenantId,
      branch_id: ctx.branchId ?? null,
      name: editing.name.trim(),
      description: editing.description?.trim() || null,
      duration_minutes: Number(editing.duration_minutes) || 30,
      price: Number(editing.price) || 0,
      category: editing.category?.trim() || null,
      service_category_id: editing.service_category_id || null,
      online_booking_enabled: !!editing.online_booking_enabled,
      is_active: editing.is_active !== false,
      sort_order: Number(editing.sort_order) || 0,
      image_url: editing.image_url ?? null,
      booking_resource_mode: editing.booking_resource_mode || 'automatic',
      preparation_minutes: Number(editing.preparation_minutes) || 0,
      cleanup_minutes: Number(editing.cleanup_minutes) || 0,
      deposit_required: !!editing.deposit_required,
      deposit_amount: editing.deposit_amount ? Number(editing.deposit_amount) : null,
      deposit_type: editing.deposit_type || 'percentage',
      allow_customer_select_therapist: editing.allow_customer_select_therapist !== false,
      max_simultaneous_bookings: Number(editing.max_simultaneous_bookings) || 1,
    };

    let serviceId = editing.id;
    let error;
    if (serviceId) {
      ({ error } = await supabase.from('services').update(payload).eq('id', serviceId));
    } else {
      const { data: inserted, error: insErr } = await supabase.from('services').insert(payload).select('id').single();
      error = insErr;
      serviceId = inserted?.id;
    }

    if (!error && serviceId) {
      error = await syncTiers(serviceId, editingTiers);
    }

    setSaving(false);
    if (error) {
      toast({ title: 'Save failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({
      tenantId: ctx.tenantId,
      branchId: ctx.branchId ?? null,
      action: editing.id ? 'service.updated' : 'service.created',
      entityType: 'service',
      entityId: serviceId,
      after: { ...payload, tiers: editingTiers },
    });
    setEditing(null);
    setEditingTiers([]);
    await load();
    toast({ title: editing.id ? 'Service updated' : 'Service added' });
  }

  async function syncTiers(serviceId: string, tiers: PricingTier[]): Promise<any> {
    const { data: existing } = await supabase
      .from('service_pricing_tiers')
      .select('id')
      .eq('service_id', serviceId);
    const existingIds = (existing ?? []).map((t: any) => t.id);
    const keepIds = tiers.filter((t) => t.id).map((t) => t.id!);
    const toDelete = existingIds.filter((id: string) => !keepIds.includes(id));

    if (toDelete.length > 0) {
      const { error: delErr } = await supabase.from('service_pricing_tiers').delete().in('id', toDelete);
      if (delErr) return delErr;
    }

    for (const tier of tiers) {
      const tierPayload = {
        tenant_id: ctx!.tenantId,
        service_id: serviceId,
        label: tier.label.trim() || `${tier.duration_minutes} min`,
        duration_minutes: Number(tier.duration_minutes) || 30,
        price: Number(tier.price) || 0,
        sort_order: Number(tier.sort_order) || 0,
        is_active: tier.is_active !== false,
      };
      if (tier.id) {
        const { error: upErr } = await supabase.from('service_pricing_tiers').update(tierPayload).eq('id', tier.id);
        if (upErr) return upErr;
      } else {
        const { error: insErr } = await supabase.from('service_pricing_tiers').insert(tierPayload);
        if (insErr) return insErr;
      }
    }
    return null;
  }

  async function remove(svc: Service) {
    if (!ctx) return;
    if (!confirm(`Delete "${svc.name}"? This can't be undone.`)) return;
    const { error } = await supabase.from('services').delete().eq('id', svc.id);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'service.deleted', entityType: 'service', entityId: svc.id, before: svc });
    await load();
  }

  async function toggleArchive(svc: Service) {
    if (!ctx) return;
    const newVal = !svc.is_active;
    const { error } = await supabase.from('services').update({ is_active: newVal }).eq('id', svc.id);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: newVal ? 'service.reactivated' : 'service.archived', entityType: 'service', entityId: svc.id });
    await load();
  }

  async function duplicate(svc: Service) {
    if (!ctx) return;
    const { data, error } = await supabase
      .from('services')
      .insert({
        tenant_id: ctx.tenantId,
        branch_id: svc.branch_id,
        name: `${svc.name} (copy)`,
        description: svc.description,
        duration_minutes: svc.duration_minutes,
        price: svc.price,
        category: svc.category,
        service_category_id: svc.service_category_id,
        online_booking_enabled: false,
        is_active: true,
        sort_order: svc.sort_order,
        image_url: svc.image_url,
        booking_resource_mode: svc.booking_resource_mode,
        preparation_minutes: svc.preparation_minutes,
        cleanup_minutes: svc.cleanup_minutes,
        deposit_required: svc.deposit_required,
        deposit_amount: svc.deposit_amount,
        deposit_type: svc.deposit_type,
        allow_customer_select_therapist: svc.allow_customer_select_therapist,
        max_simultaneous_bookings: svc.max_simultaneous_bookings,
      })
      .select('id')
      .single();
    if (error) {
      toast({ title: 'Duplicate failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'service.duplicated', entityType: 'service', entityId: data.id, before: svc });
    await load();
    toast({ title: 'Service duplicated', description: 'Created as offline — enable online booking when ready.' });
  }

  async function handleImageUpload(file: File) {
    if (!ctx || !editing) return;
    setUploadingImage(true);
    try {
      const { url } = await uploadTenantAsset(ctx.tenantId, 'services', file);
      setEditing({ ...editing, image_url: url });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploadingImage(false);
    }
  }

  function startEdit(svc: Service) {
    setEditing({ ...svc });
    setEditingTiers(tiersByService[svc.id] ? [...tiersByService[svc.id]] : []);
  }

  function startCreate() {
    setEditing({ ...empty });
    setEditingTiers([]);
  }

  function addTier() {
    setEditingTiers([...editingTiers, { label: '', duration_minutes: 60, price: 0, sort_order: editingTiers.length, is_active: true }]);
  }

  function updateTier(idx: number, patch: Partial<PricingTier>) {
    setEditingTiers(editingTiers.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
  }

  function removeTier(idx: number) {
    setEditingTiers(editingTiers.filter((_, i) => i !== idx));
  }

  if (!ctx || !rows) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const filtered = rows.filter((r) => {
    if (query) {
      const hay = `${r.name} ${r.category ?? ''} ${r.description ?? ''}`.toLowerCase();
      if (!hay.includes(query.toLowerCase())) return false;
    }
    if (filterCategory !== 'all') {
      if (filterCategory === 'uncategorized' && r.service_category_id) return false;
      if (filterCategory !== 'uncategorized' && r.service_category_id !== filterCategory) return false;
    }
    if (filterStatus === 'active' && !r.is_active) return false;
    if (filterStatus === 'archived' && r.is_active) return false;
    return true;
  });

  const activeCategories = categories.filter((c) => c.is_active);
  const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: ctx.tenant.default_currency || 'USD' });
  const base = `/t/${ctx.tenant.slug}`;

  return (
    <div className="p-8 max-w-6xl">
      {/* Sub-nav */}
      <div className="flex items-center gap-1 mb-6 text-sm">
        <Link href={`${base}/services`} className="px-3 py-1.5 rounded-lg bg-neutral-900 text-white font-medium">
          All services
        </Link>
        <Link href={`${base}/services/categories`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">
          Categories
        </Link>
        <Link href={`${base}/services/addons`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">
          Add-ons
        </Link>
        <Link href={`${base}/offers`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">
          Offers
        </Link>
      </div>

      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Catalog</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Services</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Manage the services offered at {ctx.branch?.name ?? ctx.tenant.name}.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
          </div>
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="w-[150px]"><SelectValue placeholder="Category" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              <SelectItem value="uncategorized">Uncategorized</SelectItem>
              {activeCategories.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={(v: any) => setFilterStatus(v)}>
            <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={startCreate} className="bg-neutral-900 hover:bg-neutral-800">
            <Plus className="w-4 h-4 mr-1.5" /> Add service
          </Button>
        </div>
      </header>

      {/* First-run checklist */}
      {rows.length === 0 && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-8 mb-6">
          <h3 className="text-sm font-semibold text-neutral-900 mb-4">Get started in 4 steps</h3>
          <ol className="space-y-3 text-sm text-neutral-600">
            <li className="flex items-center gap-3"><span className="w-5 h-5 rounded-full bg-neutral-100 text-neutral-500 text-xs flex items-center justify-center font-medium">1</span> Create your first <Link href={`${base}/services/categories`} className="text-neutral-900 underline underline-offset-2">category</Link></li>
            <li className="flex items-center gap-3"><span className="w-5 h-5 rounded-full bg-neutral-100 text-neutral-500 text-xs flex items-center justify-center font-medium">2</span> Add a service and assign it to that category</li>
            <li className="flex items-center gap-3"><span className="w-5 h-5 rounded-full bg-neutral-100 text-neutral-500 text-xs flex items-center justify-center font-medium">3</span> Add pricing tiers (e.g. 60 min / 90 min)</li>
            <li className="flex items-center gap-3"><span className="w-5 h-5 rounded-full bg-neutral-100 text-neutral-500 text-xs flex items-center justify-center font-medium">4</span> Toggle "Available for online booking" and you're live</li>
          </ol>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
          <Sparkles className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">
            {rows.length === 0 ? 'No services yet. Add your first service to open bookings.' : 'No services match these filters.'}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {filtered.map((svc) => {
            const tiers = tiersByService[svc.id] ?? [];
            const cat = categories.find((c) => c.id === svc.service_category_id);
            return (
              <article key={svc.id} className="rounded-2xl bg-white border border-neutral-200 p-5 flex gap-4">
                <div className="w-16 h-16 rounded-xl bg-neutral-100 border border-neutral-200 shrink-0 overflow-hidden flex items-center justify-center">
                  {svc.image_url ? (
                    <img src={svc.image_url} alt={svc.name} className="w-full h-full object-cover" />
                  ) : (
                    <ImageOff className="w-4 h-4 text-neutral-300" />
                  )}
                </div>
                <div className="flex-1 flex items-start justify-between gap-4 min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {cat ? (
                        <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full" style={cat.color ? { backgroundColor: `${cat.color}18`, color: cat.color } : { color: '#737373' }}>
                          <Tag className="w-2.5 h-2.5" /> {cat.name}
                        </span>
                      ) : svc.category ? (
                        <span className="text-[10px] uppercase tracking-widest text-neutral-500">{svc.category}</span>
                      ) : null}
                      {!svc.is_active && <span className="text-[10px] uppercase tracking-widest text-neutral-400">Archived</span>}
                    </div>
                    <h3 className="text-base font-semibold text-neutral-900 mt-0.5 truncate">{svc.name}</h3>
                    {svc.description && <p className="mt-1 text-sm text-neutral-600 line-clamp-2 leading-relaxed">{svc.description}</p>}
                    {tiers.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {tiers.map((t) => (
                          <span key={t.id ?? t.label} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-md bg-neutral-50 border border-neutral-200 text-neutral-700">
                            <Clock className="w-3 h-3" /> {t.duration_minutes}m
                            <span className="font-medium text-neutral-900">{currencyFmt.format(Number(t.price))}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-3 flex items-center gap-3 text-xs text-neutral-500">
                        <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {svc.duration_minutes} min</span>
                        <span className="text-neutral-900 font-medium">{currencyFmt.format(Number(svc.price))}</span>
                        {!svc.online_booking_enabled && <span className="text-amber-600">Offline only</span>}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <button onClick={() => startEdit(svc)} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition" aria-label="Edit">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => duplicate(svc)} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition" aria-label="Duplicate">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => toggleArchive(svc)} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition" aria-label={svc.is_active ? 'Archive' : 'Reactivate'}>
                      {svc.is_active ? <Archive className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                    </button>
                    <button onClick={() => remove(svc)} className="p-1.5 rounded-lg hover:bg-red-50 text-neutral-500 hover:text-red-600 transition" aria-label="Delete">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Edit dialog */}
      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) { setEditing(null); setEditingTiers([]); } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing?.id ? 'Edit service' : 'New service'}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <Field label="Image">
                <div className="flex items-center gap-3">
                  <div className="w-20 h-20 rounded-xl bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center">
                    {editing.image_url ? (
                      <img src={editing.image_url} alt="Service" className="w-full h-full object-cover" />
                    ) : (
                      <ImageOff className="w-4 h-4 text-neutral-300" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-neutral-900 border border-neutral-200 rounded-lg px-2.5 py-1.5 hover:bg-neutral-50 transition w-fit">
                      {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      {editing.image_url ? 'Replace' : 'Upload'}
                      <input type="file" accept="image/*" className="hidden" disabled={uploadingImage} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageUpload(f); e.target.value = ''; }} />
                    </label>
                    {editing.image_url && (
                      <button type="button" onClick={() => setEditing({ ...editing, image_url: null })} className="text-[11px] text-neutral-500 hover:text-neutral-900 underline w-fit">Remove</button>
                    )}
                  </div>
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Name">
                  <Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Aromatherapy massage" />
                </Field>
                <Field label="Category">
                  <Select value={editing.service_category_id ?? '__none'} onValueChange={(v) => setEditing({ ...editing, service_category_id: v === '__none' ? null : v })}>
                    <SelectTrigger><SelectValue placeholder="Choose category" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">— Uncategorized —</SelectItem>
                      {activeCategories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field label="Description">
                <Textarea rows={2} value={editing.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </Field>

              <div className="grid grid-cols-3 gap-3">
                <Field label="Duration (min)">
                  <Input type="number" min={5} step={5} value={editing.duration_minutes ?? 60} onChange={(e) => setEditing({ ...editing, duration_minutes: Number(e.target.value) })} />
                </Field>
                <Field label={`Price (${ctx.tenant.default_currency})`}>
                  <Input type="number" min={0} step="0.01" value={editing.price ?? 0} onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })} />
                </Field>
                <Field label="Sort order">
                  <Input type="number" min={0} value={editing.sort_order ?? 0} onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) })} />
                </Field>
              </div>

              {/* Pricing tiers */}
              <div className="rounded-xl border border-neutral-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-neutral-900 flex items-center gap-1.5"><Layers className="w-4 h-4" /> Pricing tiers</p>
                    <p className="text-xs text-neutral-500 mt-0.5">Offer multiple durations or price points. The base price above is used if no tiers are added.</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={addTier}><Plus className="w-3.5 h-3.5 mr-1" /> Add tier</Button>
                </div>
                {editingTiers.length === 0 ? (
                  <p className="text-xs text-neutral-400 py-2 text-center">No tiers — base price applies.</p>
                ) : (
                  <div className="space-y-2">
                    {editingTiers.map((tier, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <Input className="flex-1" placeholder="Label (e.g. 60 min)" value={tier.label} onChange={(e) => updateTier(idx, { label: e.target.value })} />
                        <Input className="w-20" type="number" min={5} step={5} placeholder="Min" value={tier.duration_minutes} onChange={(e) => updateTier(idx, { duration_minutes: Number(e.target.value) })} />
                        <Input className="w-24" type="number" min={0} step="0.01" placeholder="Price" value={tier.price} onChange={(e) => updateTier(idx, { price: Number(e.target.value) })} />
                        <button type="button" onClick={() => removeTier(idx)} className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Visibility toggles */}
              <div className="flex flex-wrap items-center gap-6">
                <ToggleRow label="Available for online booking" checked={!!editing.online_booking_enabled} onChange={(v) => setEditing({ ...editing, online_booking_enabled: v })} />
                <ToggleRow label="Active" checked={editing.is_active !== false} onChange={(v) => setEditing({ ...editing, is_active: v })} />
                <ToggleRow label="Deposit required" checked={!!editing.deposit_required} onChange={(v) => setEditing({ ...editing, deposit_required: v })} />
              </div>

              {/* Advanced */}
              <Accordion type="single" collapsible>
                <AccordionItem value="advanced" className="border-neutral-200">
                  <AccordionTrigger className="text-sm text-neutral-600 hover:no-underline">Advanced settings</AccordionTrigger>
                  <AccordionContent className="space-y-4 pt-2">
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Prep time (min)">
                        <Input type="number" min={0} value={editing.preparation_minutes ?? 0} onChange={(e) => setEditing({ ...editing, preparation_minutes: Number(e.target.value) })} />
                      </Field>
                      <Field label="Cleanup time (min)">
                        <Input type="number" min={0} value={editing.cleanup_minutes ?? 0} onChange={(e) => setEditing({ ...editing, cleanup_minutes: Number(e.target.value) })} />
                      </Field>
                    </div>
                    {editing.deposit_required && (
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Deposit amount">
                          <Input type="number" min={0} step="0.01" value={editing.deposit_amount ?? ''} onChange={(e) => setEditing({ ...editing, deposit_amount: Number(e.target.value) })} />
                        </Field>
                        <Field label="Deposit type">
                          <Select value={editing.deposit_type ?? 'percentage'} onValueChange={(v) => setEditing({ ...editing, deposit_type: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="percentage">Percentage</SelectItem>
                              <SelectItem value="fixed">Fixed amount</SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Resource mode">
                        <Select value={editing.booking_resource_mode ?? 'automatic'} onValueChange={(v) => setEditing({ ...editing, booking_resource_mode: v })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="automatic">Automatic</SelectItem>
                            <SelectItem value="therapist">Therapist required</SelectItem>
                            <SelectItem value="room">Room required</SelectItem>
                            <SelectItem value="both">Therapist + Room</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label="Max simultaneous">
                        <Input type="number" min={1} value={editing.max_simultaneous_bookings ?? 1} onChange={(e) => setEditing({ ...editing, max_simultaneous_bookings: Number(e.target.value) })} />
                      </Field>
                    </div>
                    <ToggleRow label="Allow customer to select therapist" checked={editing.allow_customer_select_therapist !== false} onChange={(v) => setEditing({ ...editing, allow_customer_select_therapist: v })} />
                  </AccordionContent>
                </AccordionItem>
              </Accordion>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => { setEditing(null); setEditingTiers([]); }}>Cancel</Button>
                <Button onClick={save} disabled={saving || !editing.name?.trim()} className="bg-neutral-900 hover:bg-neutral-800">
                  {saving ? 'Saving…' : 'Save service'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs uppercase tracking-widest text-neutral-500">{label}</Label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
      <Switch checked={checked} onCheckedChange={onChange} />
      {label}
    </label>
  );
}
