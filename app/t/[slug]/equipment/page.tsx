'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Plus, Pencil, Trash2, Package } from 'lucide-react';
import Link from 'next/link';

interface EquipmentType {
  id: string;
  name: string;
  description: string | null;
  equipment_count?: number;
}

interface EquipmentItem {
  id: string;
  name: string;
  equipment_type_id: string;
  equipment_type_name?: string;
  quantity: number;
  is_active: boolean;
  notes: string | null;
}

export default function EquipmentPage() {
  const params = useParams();
  const { ctx: tenantCtx } = useTenant();
  const { toast } = useToast();
  const slug = params.slug as string;
  const tenantId = tenantCtx?.tenantId;

  const [types, setTypes] = useState<EquipmentType[]>([]);
  const [items, setItems] = useState<EquipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showTypeDialog, setShowTypeDialog] = useState(false);
  const [showEquipDialog, setShowEquipDialog] = useState(false);
  const [editingType, setEditingType] = useState<Partial<EquipmentType> | null>(null);
  const [editingEquip, setEditingEquip] = useState<Partial<EquipmentItem> | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    const [typesRes, itemsRes] = await Promise.all([
      supabase.from('equipment_types').select('id, name, description').eq('tenant_id', tenantId).order('name'),
      supabase.from('equipment').select('id, name, equipment_type_id, quantity, is_active, notes, equipment_type:equipment_types(name)').eq('tenant_id', tenantId).order('name'),
    ]);
    const typeList = (typesRes.data ?? []) as EquipmentType[];
    const equipList = ((itemsRes.data ?? []) as any[]).map((e) => ({
      id: e.id,
      name: e.name,
      equipment_type_id: e.equipment_type_id,
      equipment_type_name: e.equipment_type?.name,
      quantity: e.quantity,
      is_active: e.is_active,
      notes: e.notes,
    }));
    const countByType = new Map<string, number>();
    for (const e of equipList) {
      countByType.set(e.equipment_type_id, (countByType.get(e.equipment_type_id) ?? 0) + 1);
    }
    setTypes(typeList.map((t) => ({ ...t, equipment_count: countByType.get(t.id) ?? 0 })));
    setItems(equipList);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { if (tenantId) load(); }, [tenantId, load]);

  function openNewType() { setEditingType({ name: '', description: '' }); setShowTypeDialog(true); }
  function openEditType(t: EquipmentType) { setEditingType({ ...t }); setShowTypeDialog(true); }
  function openNewEquip() {
    setEditingEquip({ name: '', equipment_type_id: types[0]?.id ?? '', quantity: 1, is_active: true, notes: '' });
    setShowEquipDialog(true);
  }
  function openEditEquip(e: EquipmentItem) { setEditingEquip({ ...e }); setShowEquipDialog(true); }

  async function saveType() {
    if (!editingType || !tenantId || !editingType.name?.trim()) return;
    setSaving(true);
    const payload = { name: editingType.name.trim(), description: editingType.description ?? null, tenant_id: tenantId };
    const { error } = editingType.id
      ? await supabase.from('equipment_types').update(payload).eq('id', editingType.id)
      : await supabase.from('equipment_types').insert(payload);
    setSaving(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    setShowTypeDialog(false); setEditingType(null); load();
    toast({ title: editingType.id ? 'Equipment type updated' : 'Equipment type created' });
  }

  async function saveEquip() {
    if (!editingEquip || !tenantId || !editingEquip.name?.trim() || !editingEquip.equipment_type_id) return;
    setSaving(true);
    const payload = {
      name: editingEquip.name.trim(),
      equipment_type_id: editingEquip.equipment_type_id,
      quantity: Number(editingEquip.quantity) || 1,
      is_active: editingEquip.is_active ?? true,
      notes: editingEquip.notes ?? null,
      tenant_id: tenantId,
    };
    const { error } = editingEquip.id
      ? await supabase.from('equipment').update(payload).eq('id', editingEquip.id)
      : await supabase.from('equipment').insert(payload);
    setSaving(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    setShowEquipDialog(false); setEditingEquip(null); load();
    toast({ title: editingEquip.id ? 'Equipment updated' : 'Equipment created' });
  }

  async function deleteType(id: string) {
    const { error } = await supabase.from('equipment_types').delete().eq('id', id);
    if (error) { toast({ title: 'Cannot delete', description: 'This type has equipment or services linked to it.', variant: 'destructive' }); return; }
    load(); toast({ title: 'Equipment type deleted' });
  }

  async function deleteEquip(id: string) {
    const { error } = await supabase.from('equipment').delete().eq('id', id);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    load(); toast({ title: 'Equipment deleted' });
  }

  async function toggleActive(e: EquipmentItem) {
    const { error } = await supabase.from('equipment').update({ is_active: !e.is_active }).eq('id', e.id);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return; }
    setItems((prev) => prev.map((x) => x.id === e.id ? { ...x, is_active: !e.is_active } : x));
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-stone-400" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">Equipment</h1>
          <p className="text-sm text-stone-500 mt-1">Manage specialized equipment and its availability for bookings.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={openNewType}><Plus className="h-4 w-4 mr-1.5" />Equipment Type</Button>
          <Button onClick={openNewEquip} disabled={types.length === 0}><Package className="h-4 w-4 mr-1.5" />Add Equipment</Button>
        </div>
      </div>

      {types.length === 0 && (
        <Card className="p-8 text-center border-stone-200">
          <Package className="h-10 w-10 mx-auto text-stone-300 mb-3" />
          <p className="text-stone-600 font-medium">No equipment types yet</p>
          <p className="text-sm text-stone-400 mt-1">Create an equipment type (e.g. &quot;Laser Device&quot;) before adding individual units.</p>
        </Card>
      )}

      {types.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {types.map((t) => (
            <Card key={t.id} className="p-5 border-stone-200 hover:shadow-sm transition-shadow">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h3 className="font-medium text-stone-900">{t.name}</h3>
                  {t.description && <p className="text-sm text-stone-500 mt-1">{t.description}</p>}
                  <Badge variant="secondary" className="mt-2">{t.equipment_count} unit{t.equipment_count !== 1 ? 's' : ''}</Badge>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEditType(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => deleteType(t.id)}><Trash2 className="h-3.5 w-3.5 text-red-500" /></Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-stone-900 mb-3">Equipment Units</h2>
          <div className="rounded-lg border border-stone-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-stone-500 text-xs uppercase tracking-wide">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Name</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-left font-medium px-4 py-3">Qty</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((e) => (
                  <tr key={e.id} className="hover:bg-stone-50">
                    <td className="px-4 py-3 font-medium text-stone-900">{e.name}</td>
                    <td className="px-4 py-3 text-stone-600">{e.equipment_type_name}</td>
                    <td className="px-4 py-3 text-stone-600">{e.quantity}</td>
                    <td className="px-4 py-3">
                      <Switch checked={e.is_active} onCheckedChange={() => toggleActive(e)} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => openEditEquip(e)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => deleteEquip(e.id)}><Trash2 className="h-3.5 w-3.5 text-red-500" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
