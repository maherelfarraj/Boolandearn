'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { writeAudit } from '@/lib/tenant-resolver';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Trash2, Eye, EyeOff, Images, Loader2 } from 'lucide-react';

interface PortfolioItem {
  id: string;
  image_url: string;
  caption: string | null;
  service_id: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}
interface ServiceOption { id: string; name: string }

export default function TenantPortfolioPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<PortfolioItem[] | null>(null);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<PortfolioItem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    const [itemsRes, svcRes] = await Promise.all([
      supabase.from('portfolio_items').select('*').eq('tenant_id', ctx.tenantId).order('sort_order').order('created_at', { ascending: false }),
      supabase.from('services').select('id, name').eq('tenant_id', ctx.tenantId).order('name'),
    ]);
    if (itemsRes.error) {
      toast({ title: 'Failed to load', description: itemsRes.error.message, variant: 'destructive' });
      setItems([]);
      return;
    }
    setItems((itemsRes.data ?? []) as PortfolioItem[]);
    setServices((svcRes.data ?? []) as ServiceOption[]);
  }, [ctx, toast]);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(item: PortfolioItem) {
    if (!ctx) return;
    setBusy(item.id);
    const { error } = await supabase
      .from('portfolio_items')
      .update({ is_active: !item.is_active })
      .eq('id', item.id)
      .eq('tenant_id', ctx.tenantId);
    setBusy(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'portfolio.toggle_active', entityType: 'portfolio_item', entityId: item.id, after: { is_active: !item.is_active } });
    load();
  }

  async function remove(item: PortfolioItem) {
    if (!ctx || !confirm('Remove this portfolio image?')) return;
    setBusy(item.id);
    const { error } = await supabase.from('portfolio_items').delete().eq('id', item.id).eq('tenant_id', ctx.tenantId);
    setBusy(null);
    if (error) {
      toast({ title: 'Delete failed', description: error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({ tenantId: ctx.tenantId, action: 'portfolio.deleted', entityType: 'portfolio_item', entityId: item.id });
    toast({ title: 'Image removed' });
    load();
  }

  if (!ctx) return <div className="p-8 text-sm text-neutral-500">Loading…</div>;

  return (
    <div className="p-8 space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-neutral-500">Content</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Portfolio</h1>
          <p className="text-sm text-neutral-500 mt-1">Curate a gallery that appears on your public booking page.</p>
        </div>
        <Button onClick={() => { setEditing(null); setAddOpen(true); }} className="bg-neutral-900 hover:bg-neutral-800 text-white gap-1.5">
          <Plus className="w-4 h-4" /> Add image
        </Button>
      </header>

      {items === null ? (
        <div className="p-12 rounded-2xl border border-neutral-200 bg-white text-center text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin inline-block mr-2" /> Loading portfolio…
        </div>
      ) : items.length === 0 ? (
        <div className="p-16 rounded-2xl border border-dashed border-neutral-300 bg-white text-center">
          <Images className="w-6 h-6 mx-auto text-neutral-300 mb-3" />
          <p className="text-sm font-medium text-neutral-900">No portfolio images yet</p>
          <p className="text-xs text-neutral-500 mt-1">Add photos of your space, results, or team to convert more browsers.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((item) => {
            const svcName = item.service_id ? services.find((s) => s.id === item.service_id)?.name : null;
            return (
              <div key={item.id} className={`group rounded-xl overflow-hidden bg-white border ${item.is_active ? 'border-neutral-200' : 'border-neutral-200 opacity-60'} transition`}>
                <div className="relative aspect-square bg-neutral-100">
                  <img src={item.image_url} alt={item.caption ?? 'Portfolio'} loading="lazy" className="w-full h-full object-cover" />
                  {!item.is_active && (
                    <span className="absolute top-2 left-2 inline-flex items-center rounded-full bg-white/95 px-2 py-0.5 text-[10px] uppercase tracking-widest text-neutral-600 border border-neutral-200">Hidden</span>
                  )}
                </div>
                <div className="p-3 space-y-2">
                  {item.caption && <p className="text-xs text-neutral-700 line-clamp-2">{item.caption}</p>}
                  {svcName && <p className="text-[10px] uppercase tracking-widest text-neutral-500">{svcName}</p>}
                  <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                    <button
                      type="button"
                      onClick={() => { setEditing(item); setAddOpen(true); }}
                      className="text-[11px] text-neutral-700 hover:text-neutral-900 hover:underline underline-offset-4"
                    >
                      Edit
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy === item.id}
                        onClick={() => toggleActive(item)}
                        title={item.is_active ? 'Hide from storefront' : 'Show on storefront'}
                        className="text-neutral-500 hover:text-neutral-900 disabled:opacity-40 transition"
                      >
                        {item.is_active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={busy === item.id}
                        onClick={() => remove(item)}
                        title="Delete"
                        className="text-red-600 hover:text-red-700 disabled:opacity-40 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PortfolioDialog
        open={addOpen}
        onClose={() => { setAddOpen(false); setEditing(null); }}
        editing={editing}
        services={services}
        tenantId={ctx.tenantId}
        onSaved={() => { setAddOpen(false); setEditing(null); load(); }}
      />
    </div>
  );
}

function PortfolioDialog({
  open, onClose, editing, services, tenantId, onSaved,
}: {
  open: boolean; onClose: () => void; editing: PortfolioItem | null;
  services: ServiceOption[]; tenantId: string; onSaved: () => void;
}) {
  const { toast } = useToast();
  const [imageUrl, setImageUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setImageUrl(editing?.image_url ?? '');
      setCaption(editing?.caption ?? '');
      setServiceId(editing?.service_id ?? '');
      setSortOrder(String(editing?.sort_order ?? 0));
      setIsActive(editing?.is_active ?? true);
    }
  }, [open, editing]);

  async function save() {
    if (!imageUrl.trim()) {
      toast({ title: 'Image URL required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const payload = {
      tenant_id: tenantId,
      image_url: imageUrl.trim(),
      caption: caption.trim() || null,
      service_id: serviceId || null,
      sort_order: Number(sortOrder) || 0,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    };
    let result;
    if (editing) {
      result = await supabase.from('portfolio_items').update(payload).eq('id', editing.id).eq('tenant_id', tenantId);
    } else {
      result = await supabase.from('portfolio_items').insert(payload);
    }
    setSaving(false);
    if (result.error) {
      toast({ title: 'Save failed', description: result.error.message, variant: 'destructive' });
      return;
    }
    await writeAudit({
      tenantId,
      action: editing ? 'portfolio.updated' : 'portfolio.created',
      entityType: 'portfolio_item',
      entityId: editing?.id,
      after: { image_url: payload.image_url, is_active: payload.is_active },
    });
    toast({ title: editing ? 'Image updated' : 'Image added' });
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit portfolio image' : 'Add portfolio image'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Image URL</span>
            <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…/photo.jpg" />
          </label>
          {imageUrl && (
            <div className="rounded-lg overflow-hidden bg-neutral-100 aspect-video border border-neutral-200">
              <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
            </div>
          )}
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Caption (optional)</span>
            <Textarea rows={2} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Fresh balayage · Sam" />
          </label>
          <label className="block space-y-1">
            <span className="text-[10px] uppercase tracking-widest text-neutral-500">Related service</span>
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm bg-white">
              <option value="">None</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] uppercase tracking-widest text-neutral-500">Sort order</span>
              <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
            </label>
            <label className="flex items-center gap-2 pt-6">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 rounded border-neutral-300" />
              <span className="text-sm text-neutral-700">Show on storefront</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-neutral-900 hover:bg-neutral-800 text-white">
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add image'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
