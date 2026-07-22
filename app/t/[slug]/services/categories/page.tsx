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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { writeAudit } from '@/lib/tenant-resolver';
import { uploadTenantAsset } from '@/lib/storage';
import {
  Plus, Pencil, Trash2, Upload, Loader2, Tag, ArrowUp, ArrowDown, ImageOff,
} from 'lucide-react';
import Link from 'next/link';

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string | null;
  cover_image_url: string | null;
  sort_order: number;
  is_active: boolean;
}

const PRESET_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const empty = { name: '', description: '', color: PRESET_COLORS[0], cover_image_url: null as string | null, sort_order: 0, is_active: true };

export default function CategoriesPage() {
  const { ctx } = useTenant();
  const [rows, setRows] = useState<Category[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<typeof empty | (Category & { _isNew?: false }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [{ data: catData }, { data: svcData }] = await Promise.all([
      supabase.from('service_categories').select('*').eq('tenant_id', ctx.tenantId).order('sort_order').order('name'),
      supabase.from('services').select('id, service_category_id').eq('tenant_id', ctx.tenantId),
    ]);
    setRows((catData ?? []) as Category[]);
    const cnt: Record<string, number> = {};
    for (const s of (svcData ?? []) as any[]) {
      if (s.service_category_id) cnt[s.service_category_id] = (cnt[s.service_category_id] ?? 0) + 1;
    }
    setCounts(cnt);
  }, [ctx]);

  useEffect(() => { if (ctx) void load(); }, [ctx?.tenantId, load]);

  async function save() {
    if (!ctx || !editing) return;
    if (!editing.name.trim()) { toast({ title: 'Name is required', variant: 'destructive' }); return; }
    setSaving(true);
    const slug = slugify(editing.name);
    const payload = {
      tenant_id: ctx.tenantId,
      name: editing.name.trim(),
      slug,
      description: editing.description?.trim() || null,
      color: editing.color || null,
      cover_image_url: editing.cover_image_url ?? null,
      sort_order: Number(editing.sort_order) || 0,
      is_active: editing.is_active !== false,
    };
    let error;
    if ('id' in editing && editing.id) {
      ({ error } = await supabase.from('service_categories').update(payload).eq('id', editing.id));
    } else {
      ({ error } = await supabase.from('service_categories').insert(payload));
    }
    setSaving(false);
    if (error) { toast({ title: 'Save failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'id' in editing && editing.id ? 'service_category.updated' : 'service_category.created', entityType: 'service_category' });
    setEditing(null);
    await load();
    toast({ title: 'Category saved' });
  }

  async function remove(cat: Category) {
    if (!ctx) return;
    if ((counts[cat.id] ?? 0) > 0) {
      toast({ title: 'Cannot delete', description: `${counts[cat.id]} services use this category. Reassign them first.`, variant: 'destructive' });
      return;
    }
    if (!confirm(`Delete "${cat.name}"?`)) return;
    const { error } = await supabase.from('service_categories').delete().eq('id', cat.id);
    if (error) { toast({ title: 'Delete failed', description: error.message, variant: 'destructive' }); return; }
    await writeAudit({ tenantId: ctx.tenantId, action: 'service_category.deleted', entityType: 'service_category', entityId: cat.id });
    await load();
  }

  async function reorder(cat: Category, dir: -1 | 1) {
    if (!ctx || !rows) return;
    const sorted = [...rows].sort((a, b) => a.sort_order - b.sort_order);
    const idx = sorted.findIndex((c) => c.id === cat.id);
    const swapWith = sorted[idx + dir];
    if (!swapWith) return;
    await Promise.all([
      supabase.from('service_categories').update({ sort_order: swapWith.sort_order }).eq('id', cat.id),
      supabase.from('service_categories').update({ sort_order: cat.sort_order }).eq('id', swapWith.id),
    ]);
    await load();
  }

  async function handleImageUpload(file: File) {
    if (!ctx || !editing) return;
    setUploadingImage(true);
    try {
      const { url } = await uploadTenantAsset(ctx.tenantId, 'misc', file);
      setEditing({ ...editing, cover_image_url: url });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally { setUploadingImage(false); }
  }

  if (!ctx || !rows) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;
  const base = `/t/${ctx.tenant.slug}`;

  return (
    <div className="p-8 max-w-4xl">
      <div className="flex items-center gap-1 mb-6 text-sm">
        <Link href={`${base}/services`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">All services</Link>
        <span className="px-3 py-1.5 rounded-lg bg-neutral-900 text-white font-medium">Categories</span>
        <Link href={`${base}/services/addons`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">Add-ons</Link>
        <Link href={`${base}/offers`} className="px-3 py-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 transition">Offers</Link>
      </div>

      <header className="mb-6 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Catalog</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Service categories</h1>
          <p className="text-sm text-neutral-600 mt-1">Group your services so clients can browse easily.</p>
        </div>
        <Button onClick={() => setEditing({ ...empty })} className="bg-neutral-900 hover:bg-neutral-800">
          <Plus className="w-4 h-4 mr-1.5" /> Add category
        </Button>
      </header>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
          <Tag className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">No categories yet. Create your first one to organize your services.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((cat, i) => (
            <article key={cat.id} className="rounded-2xl bg-white border border-neutral-200 p-4 flex items-center gap-4">
              <div className="flex flex-col gap-0.5">
                <button onClick={() => reorder(cat, -1)} disabled={i === 0} className="p-0.5 text-neutral-400 hover:text-neutral-900 disabled:opacity-20 transition"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button onClick={() => reorder(cat, 1)} disabled={i === rows.length - 1} className="p-0.5 text-neutral-400 hover:text-neutral-900 disabled:opacity-20 transition"><ArrowDown className="w-3.5 h-3.5" /></button>
              </div>
              <div className="w-10 h-10 rounded-xl shrink-0" style={{ backgroundColor: cat.color ?? '#e5e5e5' }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-neutral-900 truncate">{cat.name}</h3>
                  {!cat.is_active && <span className="text-[10px] uppercase tracking-widest text-neutral-400">Hidden</span>}
                </div>
                {cat.description && <p className="text-xs text-neutral-500 mt-0.5 truncate">{cat.description}</p>}
                <p className="text-[11px] text-neutral-400 mt-0.5">{counts[cat.id] ?? 0} {counts[cat.id] === 1 ? 'service' : 'services'}</p>
              </div>
              <div className="flex gap-1 shrink-0">
                <button onClick={() => setEditing({ ...cat })} className="p-1.5 rounded-lg hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(cat)} className="p-1.5 rounded-lg hover:bg-red-50 text-neutral-500 hover:text-red-600 transition"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) setEditing(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing && 'id' in editing && editing.id ? 'Edit category' : 'New category'}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Cover image</Label>
                <div className="mt-1 flex items-center gap-3">
                  <div className="w-20 h-20 rounded-xl bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center">
                    {editing.cover_image_url ? <img src={editing.cover_image_url} alt="Cover" className="w-full h-full object-cover" /> : <ImageOff className="w-4 h-4 text-neutral-300" />}
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-neutral-900 border border-neutral-200 rounded-lg px-2.5 py-1.5 hover:bg-neutral-50 transition">
                    {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {editing.cover_image_url ? 'Replace' : 'Upload'}
                    <input type="file" accept="image/*" className="hidden" disabled={uploadingImage} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageUpload(f); e.target.value = ''; }} />
                  </label>
                </div>
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Name</Label>
                <Input className="mt-1" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Massage" />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Description</Label>
                <Textarea className="mt-1" rows={2} value={editing.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </div>
              <div>
                <Label className="text-xs uppercase tracking-widest text-neutral-500">Color</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PRESET_COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => setEditing({ ...editing, color: c })} className={`w-7 h-7 rounded-full transition ${editing.color === c ? 'ring-2 ring-offset-2 ring-neutral-900' : ''}`} style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                  <Switch checked={editing.is_active !== false} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} /> Visible on storefront
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button onClick={save} disabled={saving || !editing.name.trim()} className="bg-neutral-900 hover:bg-neutral-800">{saving ? 'Saving…' : 'Save category'}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
