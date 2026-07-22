'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { writeAudit } from '@/lib/tenant-resolver';
import { Package, Plus, Search, AlertTriangle, TrendingDown, TrendingUp, Edit2, X, Loader2, PackagePlus, ArrowUpDown } from 'lucide-react';

interface Product {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  description: string | null;
  price: number;
  cost: number;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
}

type ProductForm = {
  name: string;
  sku: string;
  category: string;
  description: string;
  price: string;
  cost: string;
  stock_quantity: string;
  low_stock_threshold: string;
};

const EMPTY_FORM: ProductForm = { name: '', sku: '', category: '', description: '', price: '0', cost: '0', stock_quantity: '0', low_stock_threshold: '5' };

export default function TenantInventoryPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
  const [openForm, setOpenForm] = useState(false);
  const [adjust, setAdjust] = useState<Product | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('0');
  const [adjustReason, setAdjustReason] = useState('');
  const [saving, setSaving] = useState(false);

  const currency = ctx?.tenant.default_currency ?? 'USD';
  const currencyFmt = useMemo(() => new Intl.NumberFormat(undefined, { style: 'currency', currency }), [currency]);

  const load = useCallback(async () => {
    if (!ctx) return;
    let q = supabase
      .from('products')
      .select('*')
      .eq('tenant_id', ctx.tenantId);
    if (ctx.branchId) q = q.or(`branch_id.eq.${ctx.branchId},branch_id.is.null`);
    const { data } = await q.order('name');
    setProducts((data ?? []) as Product[]);
  }, [ctx]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      p.name.toLowerCase().includes(q) ||
      (p.sku ?? '').toLowerCase().includes(q) ||
      (p.category ?? '').toLowerCase().includes(q),
    );
  }, [products, search]);

  const stats = useMemo(() => {
    if (!products) return { count: 0, value: 0, lowStock: 0 };
    return {
      count: products.length,
      value: products.reduce((s, p) => s + p.stock_quantity * Number(p.cost), 0),
      lowStock: products.filter((p) => p.is_active && p.stock_quantity <= p.low_stock_threshold).length,
    };
  }, [products]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setOpenForm(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      name: product.name,
      sku: product.sku ?? '',
      category: product.category ?? '',
      description: product.description ?? '',
      price: String(product.price),
      cost: String(product.cost),
      stock_quantity: String(product.stock_quantity),
      low_stock_threshold: String(product.low_stock_threshold),
    });
    setOpenForm(true);
  }

  async function saveProduct() {
    if (!ctx) return;
    if (!form.name.trim()) {
      toast({ title: 'Name required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tenant_id: ctx.tenantId,
        branch_id: ctx.branchId ?? null,
        name: form.name.trim(),
        sku: form.sku.trim() || null,
        category: form.category.trim() || null,
        description: form.description.trim() || null,
        price: Math.max(0, Number(form.price) || 0),
        cost: Math.max(0, Number(form.cost) || 0),
        low_stock_threshold: Math.max(0, parseInt(form.low_stock_threshold, 10) || 0),
      };
      const targetQty = Math.max(0, parseInt(form.stock_quantity, 10) || 0);

      if (editing) {
        const { error } = await supabase.from('products').update(payload).eq('id', editing.id).eq('tenant_id', ctx.tenantId);
        if (error) throw error;
        const delta = targetQty - editing.stock_quantity;
        if (delta !== 0) {
          await supabase.from('stock_movements').insert({
            tenant_id: ctx.tenantId,
            product_id: editing.id,
            kind: 'adjustment',
            quantity: delta,
            reason: 'Manual set from edit dialog',
          });
        }
        await writeAudit({ tenantId: ctx.tenantId, action: 'product.updated', entityType: 'product', entityId: editing.id, before: editing, after: { ...payload, stock_quantity: targetQty } });
      } else {
        const { data: created, error } = await supabase.from('products').insert(payload).select('id').single();
        if (error) throw error;
        if (targetQty > 0) {
          await supabase.from('stock_movements').insert({
            tenant_id: ctx.tenantId,
            product_id: created.id,
            kind: 'purchase',
            quantity: targetQty,
            reason: 'Initial stock',
          });
        }
        await writeAudit({ tenantId: ctx.tenantId, action: 'product.created', entityType: 'product', entityId: created.id, after: { ...payload, stock_quantity: targetQty } });
      }

      toast({ title: editing ? 'Product updated' : 'Product added' });
      setOpenForm(false);
      load();
    } catch (err: any) {
      toast({ title: 'Save failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  async function applyAdjustment() {
    if (!ctx || !adjust) return;
    const delta = parseInt(adjustDelta, 10);
    if (!Number.isFinite(delta) || delta === 0) {
      toast({ title: 'Enter a non-zero quantity', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('stock_movements').insert({
        tenant_id: ctx.tenantId,
        product_id: adjust.id,
        kind: delta > 0 ? 'purchase' : 'adjustment',
        quantity: delta,
        reason: adjustReason.trim() || null,
      });
      if (error) throw error;
      await writeAudit({ tenantId: ctx.tenantId, action: 'stock.adjustment', entityType: 'product', entityId: adjust.id, after: { delta, reason: adjustReason } });
      toast({ title: 'Stock updated', description: `${delta > 0 ? '+' : ''}${delta} ${adjust.name}` });
      setAdjust(null); setAdjustDelta('0'); setAdjustReason('');
      load();
    } catch (err: any) {
      toast({ title: 'Adjustment failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(product: Product) {
    if (!ctx) return;
    const { error } = await supabase.from('products').update({ is_active: !product.is_active }).eq('id', product.id).eq('tenant_id', ctx.tenantId);
    if (error) { toast({ title: 'Update failed', description: error.message, variant: 'destructive' }); return; }
    load();
  }

  if (!ctx || !products) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  return (
    <div className="p-8 space-y-6">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Retail</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Inventory</h1>
          <p className="text-sm text-neutral-500 mt-1">Track retail products, cost, and stock across your locations.</p>
        </div>
        <Button onClick={openCreate} className="bg-neutral-900 text-white hover:bg-neutral-800">
          <PackagePlus className="w-4 h-4 mr-1" /> New product
        </Button>
      </header>

      <section className="grid grid-cols-3 gap-3">
        <StatCard icon={Package} label="Products" value={stats.count.toString()} />
        <StatCard icon={TrendingUp} label="Stock value at cost" value={currencyFmt.format(stats.value)} />
        <StatCard icon={AlertTriangle} label="Low stock" value={stats.lowStock.toString()} tone={stats.lowStock > 0 ? 'warn' : undefined} />
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200">
        <div className="p-4 border-b border-neutral-100 flex items-center justify-between gap-3 flex-wrap">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products…" className="pl-9" />
          </div>
          <p className="text-xs text-neutral-500">{filtered.length} of {products.length} products</p>
        </div>
        {filtered.length === 0 ? (
          <div className="text-center py-20 text-sm text-neutral-500">
            <Package className="w-8 h-8 mx-auto text-neutral-300" />
            <p className="mt-3">{products.length === 0 ? 'No products yet — add your first SKU.' : 'No products match your search.'}</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-[10px] uppercase tracking-widest text-neutral-500 border-b border-neutral-100">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Product</th>
                <th className="text-left px-5 py-3 font-medium">Category</th>
                <th className="text-right px-5 py-3 font-medium">Price</th>
                <th className="text-right px-5 py-3 font-medium">Cost</th>
                <th className="text-right px-5 py-3 font-medium">Stock</th>
                <th className="text-right px-5 py-3 font-medium w-40">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const low = p.is_active && p.stock_quantity <= p.low_stock_threshold;
                return (
                  <tr key={p.id} className={`border-t border-neutral-50 hover:bg-neutral-50/60 transition ${!p.is_active ? 'opacity-50' : ''}`}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-neutral-900">{p.name}</p>
                      {p.sku && <p className="text-[11px] text-neutral-500 font-mono">SKU {p.sku}</p>}
                    </td>
                    <td className="px-5 py-3 text-neutral-600 text-xs">{p.category ?? '—'}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-neutral-900">{currencyFmt.format(Number(p.price))}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-neutral-500">{currencyFmt.format(Number(p.cost))}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={`inline-flex items-center gap-1 tabular-nums ${low ? 'text-amber-700 font-semibold' : 'text-neutral-900'}`}>
                        {low && <AlertTriangle className="w-3 h-3" />}
                        {p.stock_quantity}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button onClick={() => setAdjust(p)} className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition" title="Adjust stock">
                          <ArrowUpDown className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => openEdit(p)} className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition" title="Edit">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => toggleActive(p)} className={`text-[10px] uppercase tracking-widest px-2 py-1 rounded-md transition ${p.is_active ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100' : 'text-neutral-500 bg-neutral-100 hover:bg-neutral-200'}`}>
                          {p.is_active ? 'Active' : 'Off'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Dialog open={openForm} onOpenChange={(o) => !o && setOpenForm(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing ? 'Edit product' : 'New product'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <FormField label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="SKU"><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></FormField>
              <FormField label="Category"><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></FormField>
            </div>
            <FormField label="Description">
              <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label={`Retail price (${currency})`}><Input type="number" min={0} step={0.01} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></FormField>
              <FormField label={`Cost (${currency})`}><Input type="number" min={0} step={0.01} value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></FormField>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Stock on hand"><Input type="number" min={0} step={1} value={form.stock_quantity} onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })} /></FormField>
              <FormField label="Low-stock alert at"><Input type="number" min={0} step={1} value={form.low_stock_threshold} onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })} /></FormField>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
              <Button variant="ghost" onClick={() => setOpenForm(false)}>Cancel</Button>
              <Button onClick={saveProduct} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
                {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                {editing ? 'Save changes' : 'Create product'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!adjust} onOpenChange={(o) => !o && setAdjust(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Adjust stock</DialogTitle></DialogHeader>
          {adjust && (
            <div className="space-y-3">
              <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-widest text-neutral-500">{adjust.category ?? 'Product'}</p>
                  <p className="text-sm font-medium text-neutral-900">{adjust.name}</p>
                </div>
                <p className="text-sm tabular-nums text-neutral-900">On hand: <span className="font-semibold">{adjust.stock_quantity}</span></p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setAdjustDelta(String((parseInt(adjustDelta, 10) || 0) - 1))} className="rounded-lg border border-neutral-200 py-2 text-sm hover:bg-neutral-50 inline-flex items-center justify-center gap-1"><TrendingDown className="w-3 h-3" /> Remove</button>
                <button onClick={() => setAdjustDelta(String((parseInt(adjustDelta, 10) || 0) + 1))} className="rounded-lg border border-neutral-200 py-2 text-sm hover:bg-neutral-50 inline-flex items-center justify-center gap-1"><TrendingUp className="w-3 h-3" /> Add</button>
              </div>
              <FormField label="Change quantity (positive to add, negative to remove)">
                <Input type="number" step={1} value={adjustDelta} onChange={(e) => setAdjustDelta(e.target.value)} />
              </FormField>
              <FormField label="Reason (optional)">
                <Input value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder="e.g. Supplier delivery, damage, cycle count" />
              </FormField>
              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
                <Button variant="ghost" onClick={() => setAdjust(null)}>Cancel</Button>
                <Button onClick={applyAdjustment} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                  Apply
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, tone }: { icon: React.ElementType; label: string; value: string; tone?: 'warn' }) {
  return (
    <div className={`rounded-2xl border p-4 ${tone === 'warn' ? 'bg-amber-50 border-amber-200' : 'bg-white border-neutral-200'}`}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</p>
        <Icon className={`w-3.5 h-3.5 ${tone === 'warn' ? 'text-amber-500' : 'text-neutral-400'}`} />
      </div>
      <p className={`mt-2 text-xl font-semibold tabular-nums ${tone === 'warn' ? 'text-amber-700' : 'text-neutral-900'}`}>{value}</p>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] uppercase tracking-widest text-neutral-500">{label}</span>
      {children}
    </label>
  );
}
