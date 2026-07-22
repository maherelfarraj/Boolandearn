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
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import {
  Plus, Pencil, Trash2, Megaphone, Ticket, Copy, Check, Calendar,
} from 'lucide-react';
import Link from 'next/link';

interface Promotion {
  id: string;
  name: string;
  code: string;
  discount_type: string;
  discount_value: number;
  min_spend: number;
  max_uses: number | null;
  uses_count: number;
  valid_from: string | null;
  valid_until: string | null;
  is_active: boolean;
}

interface PromoCode {
  id: string;
  code: string;
  type: string;
  value: number;
  min_purchase: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
}

interface Service { id: string; name: string; }
interface Category { id: string; name: string; }

type Tab = 'auto' | 'codes';

const emptyPromo: Partial<Promotion> = {
  name: '', code: '', discount_type: 'percentage', discount_value: 10, min_spend: 0, max_uses: null, valid_from: null, valid_until: null, is_active: true,
};
const emptyCode: Partial<PromoCode> = {
  code: '', type: 'percentage', value: 10, min_purchase: 0, max_uses: null, expires_at: null, is_active: true,
};

function randomCode(len = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export default function OffersPage() {
  const { ctx } = useTenant();
  const [tab, setTab] = useState<Tab>('auto');
  const [promotions, setPromotions] = useState<Promotion[] | null>(null);
  const [promoCodes, setPromoCodes] = useState<PromoCode[] | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [scopeByPromo, setScopeByPromo] = useState<Record<string, { services: string[]; categories: string[] }>>({});
  const [editingPromo, setEditingPromo] = useState<Partial<Promotion> | null>(null);
  const [editingCode, setEditingCode] = useState<Partial<PromoCode> | null>(null);
  const [editingScope, setEditingScope] = useState<{ services: string[]; categories: string[] }>({ services: [], categories: [] });
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [promoRes, codeRes, svcRes, catRes, scopeRes] = await Promise.all([
      supabase.from('promotions').select('*').eq('tenant_id', ctx.tenantId).order('created_at', { ascending: false }),
      supabase.from('promo_codes').select('*').eq('tenant_id', ctx.tenantId).order('created_at', { ascending: false }),
      supabase.from('services').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
      supabase.from('service_categories').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
      supabase.from('promotion_scope').select('id, promotion_id, service_id, service_category_id'),
    ]);
    setPromotions((promoRes.data ?? []) as Promotion[]);
    setPromoCodes((codeRes.data ?? []) as PromoCode[]);
    setServices((svcRes.data ?? []) as Service[]);
    setCategories((catRes.data ?? []) as Category[]);
    const scMap: Record<string, { services: string[]; categories: string[] }> = {};
    for (const sc of (scopeRes.data ?? []) as any[]) {
      const entry = scMap[sc.promotion_id] ?? { services: [], categories: [] };
      if (sc.service_id) entry.services.push(sc.service_id);
      if (sc.service_category_id) entry.categories.push(sc.service_category_id);
      scMap[sc.promotion_id] = entry;
    }
    setScopeByPromo(scMap);
  }, [ctx]);

  useEffect(() => { if (ctx) void load(); }, [ctx?.tenantId, load]);

  async function savePromo() {
    if (!ctx || !editingPromo) return;
    if (!editingPromo.name?.trim()) { toast({ title: 'Name is required', variant: 'destructive' }); return; }
    setSaving(true);
    const payload = {
      tenant_id: ctx.tenantId,
      branch_id: ctx.branchId ?? null,
      name: editingPromo.name.trim(),
      code: editingPromo.code?.trim() || `AUTO-${randomCode(6)}`,
      discount_type: editingPromo.discount_type || 'percentage',
      discount_value: Number(editingPromo.discount_value) || 0,
      min_spend: Number(editingPromo.min_spend) || 0,
      max_uses: editingPromo.max_uses ? Number(editingPromo.max_uses) : null,
      valid_from: editingPromo.valid_from || null,
      valid_until: editingPromo.valid_until || null,
      is_active: editingPromo.is_active !== false,
    };
    let promoId = editingPromo.id;
    let error;
    if (promoId) {
      ({ error } = await supabase.from('promotions').update(payload).eq('id', promoId));
    } else {
      const { data: ins, error: insErr } = await supabase.from('promotions').insert(payload).select('id').single();
      error = insErr;
      promoId = ins?.id;
    }
    if (!error && promoId) {
      error = await syncScope(promoId, editingScope);
    }
    setSaving(false);
    if (error) { toast({ title: 'Save failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: editingPromo.id ? 'promotion.updated' : 'promotion.created', entityType: 'promotion', entityId: promoId });
    setEditingPromo(null);
    await load();
    toast({ title: 'Offer saved' });
  }

  async function syncScope(promoId: string, scope: { services: string[]; categories: string[] }): Promise<any> {
    const { data: existing } = await supabase.from('promotion_scope').select('id, service_id, service_category_id').eq('promotion_id', promoId);
    const existingIds = (existing ?? []) as any[];
    const newServiceIds = scope.services;
    const newCategoryIds = scope.categories;
    const toDelete: string[] = [];
    const toAddService: string[] = [];
    const toAddCategory: string[] = [];
    for (const e of existingIds) {
      const stillInServices = e.service_id && newServiceIds.includes(e.service_id);
      const stillInCategories = e.service_category_id && newCategoryIds.includes(e.service_category_id);
      if (!stillInServices && !stillInCategories) toDelete.push(e.id);
    }
    for (const sid of newServiceIds) {
      if (!existingIds.some((e) => e.service_id === sid)) toAddService.push(sid);
    }
    for (const cid of newCategoryIds) {
      if (!existingIds.some((e) => e.service_category_id === cid)) toAddCategory.push(cid);
    }
    if (toDelete.length > 0) {
      const { error: delErr } = await supabase.from('promotion_scope').delete().in('id', toDelete);
      if (delErr) return delErr;
    }
    if (toAddService.length > 0) {
      const { error: insErr } = await supabase.from('promotion_scope').insert(toAddService.map((sid) => ({ promotion_id: promoId, service_id: sid })));
      if (insErr) return insErr;
    }
    if (toAddCategory.length > 0) {
      const { error: insErr } = await supabase.from('promotion_scope').insert(toAddCategory.map((cid) => ({ promotion_id: promoId, service_category_id: cid })));
      if (insErr) return insErr;
    }
    return null;
  }

  async function saveCode() {
    if (!ctx || !editingCode) return;
    if (!editingCode.code?.trim()) { toast({ title: 'Code is required', variant: 'destructive' }); return; }
    setSaving(true);
    const payload = {
      tenant_id: ctx.tenantId,
      branch_id: ctx.branchId ?? null,
      code: editingCode.code.trim().toUpperCase(),
      type: editingCode.type || 'percentage',
      value: Number(editingCode.value) || 0,
      min_purchase: Number(editingCode.min_purchase) || 0,
      max_uses: editingCode.max_uses ? Number(editingCode.max_uses) : null,
      expires_at: editingCode.expires_at || null,
      is_active: editingCode.is_active !== false,
    };
    let error;
    if (editingCode.id) {
      ({ error } = await supabase.from('promo_codes').update(payload).eq('id', editingCode.id));
    } else {
      ({ error } = await supabase.from('promo_codes').insert(payload));
    }
    setSaving(false);
    if (error) { toast({ title: 'Save failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: editingCode.id ? 'promo_code.updated' : 'promo_code.created', entityType: 'promo_code' });
    setEditingCode(null);
    await load();
    toast({ title: 'Promo code saved' });
  }

  async function removePromo(p: Promotion) {
    if (!ctx) return;
    if (!confirm(`Delete "${p.name}"?`)) return;
    const { error } = await supabase.from('promotions').delete().eq('id', p.id);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'promotion.deleted', entityType: 'promotion', entityId: p.id });
    await load();
  }

  async function removeCode(c: PromoCode) {
    if (!ctx) return;
    if (!confirm(`Delete code "${c.code}"?`)) return;
    const { error } = await supabase.from('promo_codes').delete().eq('id', c.id);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'promo_code.deleted', entityType: 'promo_code', entityId: c.id });
    await load();
  }

  function startEditPromo(p: Promotion) {
    const sc = scopeByPromo[p.id] ?? { services: [], categories: [] };
    setEditingScope({ services: [...sc.services], categories: [...sc.categories] });
    setEditingPromo({ ...p });
  }

  function startEditCode(c: PromoCode) {
    setEditingCode({ ...c });
  }

  function copyCode(code: string) {
    navigator.clipboard?.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(null), 1500);
  }

  if (!ctx || !promotions || !promoCodes) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;
  const base = `/t/${ctx.tenant.slug}`;
  const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: ctx.tenant.default_currency || 'USD' });

  return (
    <div className="p-8 max-w-4xl">
      <div className="flex items-center gap-1 mb-6 text-sm">
        <Link href={`${base}/services`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">All services</Link>
        <Link href={`${base}/services/categories`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">Categories</Link>
        <Link href={`${base}/services/addons`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">Add-ons</Link>
        <span className="px-3 py-1.5 rounded-lg bg-neutral-900 text-white font-medium">Offers</span>
      </div>

      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Marketing</p>
        <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Offers &amp; promotions</h1>
        <p className="text-sm text-neutral-600 mt-1">Create automatic discounts or promo codes to attract and retain clients.</p>
      </header>

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-6 border-b border-neutral-200">
        <button onClick={() => setTab('auto')} className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 ${tab === 'auto' ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}>
          <Megaphone className="w-4 h-4" /> Automatic offers <span className="text-xs text-neutral-400">({promotions.length})</span>
        </button>
        <button onClick={() => setTab('codes')} className={`px-4 py-2.5 text-sm font-medium border-b-2 transition flex items-center gap-2 ${tab === 'codes' ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}>
          <Ticket className="w-4 h-4" /> Promo codes <span className="text-xs text-neutral-400">({promoCodes.length})</span>
        </button>
      </div>

      {tab === 'auto' && (
        <>
          <div className="flex justify-end mb-4">
            <Button onClick={() => { setEditingScope({ services: [], categories: [] }); setEditingPromo({ ...emptyPromo }); }} className="bg-neutral-900 hover:bg-neutral-800">
              <Plus className="w-4 h-4 mr-1.5" /> New offer
            </Button>
          </div>
          {promotions.length === 0 ? (
            <EmptyState icon={<Megaphone className="w-6 h-6" />} text="No automatic offers yet. Create one to auto-apply discounts at checkout." />
          ) : (
            <div className="space-y-2">
              {promotions.map((p) => {
                const sc = scopeByPromo[p.id];
                const scoped = sc && (sc.services.length > 0 || sc.categories.length > 0);
                return (
                  <article key={p.id} className="rounded-2xl bg-white border border-neutral-200 p-5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-neutral-900">{p.name}</h3>
                        {!p.is_active && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
                        {scoped && <Badge variant="outline" className="text-[10px]">Scoped</Badge>}
                      </div>
                      <p className="text-sm text-neutral-600 mt-1">
                        {p.discount_type === 'percentage' ? `${p.discount_value}% off` : `${currencyFmt.format(Number(p.discount_value))} off`}
                        {Number(p.min_spend) > 0 && <span className="text-neutral-400"> · min {currencyFmt.format(Number(p.min_spend))}</span>}
                      </p>
                      <div className="flex items-center gap-3 mt-1.5 text-[11px] text-neutral-400">
                        {p.valid_from && <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> {p.valid_from}</span>}
                        {p.valid_until && <span>→ {p.valid_until}</span>}
                        <span>{p.uses_count}{p.max_uses ? ` / ${p.max_uses}` : ''} uses</span>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => startEditPromo(p)} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => removePromo(p)} className="p-1.5 rounded-lg hover:bg-red-50 text-neutral-500 hover:text-red-600 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'codes' && (
        <>
          <div className="flex justify-end mb-4">
            <Button onClick={() => setEditingCode({ ...emptyCode })} className="bg-neutral-900 hover:bg-neutral-800">
              <Plus className="w-4 h-4 mr-1.5" /> New code
            </Button>
          </div>
          {promoCodes.length === 0 ? (
            <EmptyState icon={<Ticket className="w-6 h-6" />} text="No promo codes yet. Create one so clients can enter it at checkout for a discount." />
          ) : (
            <div className="space-y-2">
              {promoCodes.map((c) => (
                <article key={c.id} className="rounded-2xl bg-white border border-neutral-200 p-5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <code className="text-sm font-mono font-semibold text-neutral-900 bg-neutral-100 px-2 py-0.5 rounded">{c.code}</code>
                      {!c.is_active && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
                      <button onClick={() => copyCode(c.code)} className="p-1 rounded text-neutral-400 hover:text-neutral-900 transition">
                        {copied === c.code ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                    <p className="text-sm text-neutral-600 mt-1">
                      {c.type === 'percentage' ? `${c.value}% off` : `${currencyFmt.format(Number(c.value))} off`}
                      {Number(c.min_purchase) > 0 && <span className="text-neutral-400"> · min {currencyFmt.format(Number(c.min_purchase))}</span>}
                    </p>
                    <div className="flex items-center gap-3 mt-1.5 text-[11px] text-neutral-400">
                      {c.expires_at && <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> expires {c.expires_at}</span>}
                      <span>{c.used_count}{c.max_uses ? ` / ${c.max_uses}` : ''} uses</span>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => startEditCode(c)} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => removeCode(c)} className="p-1.5 rounded-lg hover:bg-red-50 text-neutral-500 hover:text-red-600 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* Promotion dialog */}
      <Dialog open={!!editingPromo} onOpenChange={(v) => { if (!v) setEditingPromo(null); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingPromo?.id ? 'Edit offer' : 'New automatic offer'}</DialogTitle></DialogHeader>
          {editingPromo && (
            <div className="space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Name</Label>
                <Input className="mt-1" value={editingPromo.name ?? ''} onChange={(e) => setEditingPromo({ ...editingPromo, name: e.target.value })} placeholder="Summer sale" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Discount type</Label>
                  <Select value={editingPromo.discount_type ?? 'percentage'} onValueChange={(v) => setEditingPromo({ ...editingPromo, discount_type: v })}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentage</SelectItem>
                      <SelectItem value="fixed">Fixed amount</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">{editingPromo.discount_type === 'fixed' ? `Amount (${ctx.tenant.default_currency})` : 'Percentage (%)'}</Label>
                  <Input className="mt-1" type="number" min={0} step="0.01" value={editingPromo.discount_value ?? 0} onChange={(e) => setEditingPromo({ ...editingPromo, discount_value: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Min spend ({ctx.tenant.default_currency})</Label>
                  <Input className="mt-1" type="number" min={0} step="0.01" value={editingPromo.min_spend ?? 0} onChange={(e) => setEditingPromo({ ...editingPromo, min_spend: Number(e.target.value) })} />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Max uses (blank = unlimited)</Label>
                  <Input className="mt-1" type="number" min={0} value={editingPromo.max_uses ?? ''} onChange={(e) => setEditingPromo({ ...editingPromo, max_uses: e.target.value ? Number(e.target.value) : null })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Valid from</Label>
                  <Input className="mt-1" type="date" value={editingPromo.valid_from ?? ''} onChange={(e) => setEditingPromo({ ...editingPromo, valid_from: e.target.value || null })} />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Valid until</Label>
                  <Input className="mt-1" type="date" value={editingPromo.valid_until ?? ''} onChange={(e) => setEditingPromo({ ...editingPromo, valid_until: e.target.value || null })} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                <Switch checked={editingPromo.is_active !== false} onCheckedChange={(v) => setEditingPromo({ ...editingPromo, is_active: v })} /> Active
              </label>
              {(services.length > 0 || categories.length > 0) && (
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Scope (blank = applies to everything)</Label>
                  <ScrollArea className="mt-1 h-32 rounded-xl border border-neutral-200 p-3">
                    <div className="space-y-2">
                      {categories.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                          <Checkbox checked={editingScope.categories.includes(c.id)} onCheckedChange={(v) => setEditingScope((prev) => ({ ...prev, categories: v ? [...prev.categories, c.id] : prev.categories.filter((id) => id !== c.id) }))} />
                          <span className="text-neutral-400">Category:</span> {c.name}
                        </label>
                      ))}
                      {services.map((s) => (
                        <label key={s.id} className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                          <Checkbox checked={editingScope.services.includes(s.id)} onCheckedChange={(v) => setEditingScope((prev) => ({ ...prev, services: v ? [...prev.services, s.id] : prev.services.filter((id) => id !== s.id) }))} />
                          {s.name}
                        </label>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingPromo(null)}>Cancel</Button>
                <Button onClick={savePromo} disabled={saving || !editingPromo.name?.trim()} className="bg-neutral-900 hover:bg-neutral-800">{saving ? 'Saving…' : 'Save offer'}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Promo code dialog */}
      <Dialog open={!!editingCode} onOpenChange={(v) => { if (!v) setEditingCode(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingCode?.id ? 'Edit promo code' : 'New promo code'}</DialogTitle></DialogHeader>
          {editingCode && (
            <div className="space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Code</Label>
                <div className="mt-1 flex gap-2">
                  <Input value={editingCode.code ?? ''} onChange={(e) => setEditingCode({ ...editingCode, code: e.target.value.toUpperCase() })} placeholder="SUMMER20" className="font-mono" />
                  <Button type="button" variant="outline" onClick={() => setEditingCode({ ...editingCode, code: randomCode(8) })}>Generate</Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Type</Label>
                  <Select value={editingCode.type ?? 'percentage'} onValueChange={(v) => setEditingCode({ ...editingCode, type: v })}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentage</SelectItem>
                      <SelectItem value="fixed">Fixed amount</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">{editingCode.type === 'fixed' ? `Amount (${ctx.tenant.default_currency})` : 'Value (%)'}</Label>
                  <Input className="mt-1" type="number" min={0} step="0.01" value={editingCode.value ?? 0} onChange={(e) => setEditingCode({ ...editingCode, value: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Min purchase ({ctx.tenant.default_currency})</Label>
                  <Input className="mt-1" type="number" min={0} step="0.01" value={editingCode.min_purchase ?? 0} onChange={(e) => setEditingCode({ ...editingCode, min_purchase: Number(e.target.value) })} />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-widest text-neutral-500">Max uses (blank = unlimited)</Label>
                  <Input className="mt-1" type="number" min={0} value={editingCode.max_uses ?? ''} onChange={(e) => setEditingCode({ ...editingCode, max_uses: e.target.value ? Number(e.target.value) : null })} />
                </div>
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Expires at</Label>
                <Input className="mt-1" type="date" value={editingCode.expires_at ?? ''} onChange={(e) => setEditingCode({ ...editingCode, expires_at: e.target.value || null })} />
              </div>
              <label className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                <Switch checked={editingCode.is_active !== false} onCheckedChange={(v) => setEditingCode({ ...editingCode, is_active: v })} /> Active
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingCode(null)}>Cancel</Button>
                <Button onClick={saveCode} disabled={saving || !editingCode.code?.trim()} className="bg-neutral-900 hover:bg-neutral-800">{saving ? 'Saving…' : 'Save code'}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
      <div className="w-6 h-6 text-neutral-400 mx-auto">{icon}</div>
      <p className="text-sm text-neutral-600 mt-3">{text}</p>
    </div>
  );
}
