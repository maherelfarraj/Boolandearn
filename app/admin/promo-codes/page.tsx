'use client';

import { useEffect, useState } from 'react';
import { format, parseISO, isBefore } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { PromoCode } from '@/lib/types';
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
import { Plus, Percent, Copy, Check, Tag, ToggleLeft, ToggleRight } from 'lucide-react';

export default function AdminPromoCodesPage() {
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const { toast } = useToast();

  const blankForm = {
    code: '',
    type: 'percent' as 'percent' | 'fixed',
    value: '',
    min_purchase: '',
    max_uses: '',
    expires_at: '',
  };
  const [form, setForm] = useState(blankForm);

  async function load() {
    const { data } = await supabase.from('promo_codes').select('*').order('created_at', { ascending: false });
    setCodes((data ?? []) as PromoCode[]);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function handleSave() {
    const code = form.code.trim().toUpperCase();
    if (!code || !form.value) return;
    setSaving(true);
    const payload: Partial<PromoCode> = {
      code,
      type: form.type,
      value: Number(form.value),
      min_purchase: Number(form.min_purchase) || 0,
      max_uses: form.max_uses ? Number(form.max_uses) : null,
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      is_active: true,
    };
    const { error } = await supabase.from('promo_codes').insert(payload);
    setSaving(false);
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      setDialogOpen(false);
      setForm(blankForm);
      await load();
      toast({ title: 'Promo code created!' });
    }
  }

  async function toggleActive(code: PromoCode) {
    const { error } = await supabase.from('promo_codes').update({ is_active: !code.is_active }).eq('id', code.id);
    if (!error) setCodes((prev) => prev.map((c) => c.id === code.id ? { ...c, is_active: !c.is_active } : c));
  }

  function copyCode(code: string) {
    navigator.clipboard.writeText(code);
    setCopied(code);
    setTimeout(() => setCopied(null), 2000);
  }

  function isExpired(code: PromoCode) {
    return !!code.expires_at && isBefore(parseISO(code.expires_at), new Date());
  }

  function generateCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const part = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    setForm((f) => ({ ...f, code: `${part()}-${part()}` }));
  }

  const active = codes.filter((c) => c.is_active && !isExpired(c));
  const inactive = codes.filter((c) => !c.is_active || isExpired(c));

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Promo Codes</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Create discount codes for customers to apply at checkout.</p>
        </div>
        <Button onClick={() => { setForm(blankForm); setDialogOpen(true); }} className="bg-accent text-accent-foreground hover:bg-accent/90">
          <Plus className="w-4 h-4 mr-1.5" /> New Code
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total Codes', value: codes.length },
          { label: 'Active', value: active.length },
          { label: 'Total Uses', value: codes.reduce((s, c) => s + c.used_count, 0) },
          { label: 'Inactive / Expired', value: inactive.length },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border rounded-2xl p-4 text-center">
            <p className="text-2xl font-bold text-foreground">{s.value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
      ) : codes.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Percent className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No promo codes yet</p>
          <p className="text-sm mt-1">Create your first discount code to get started.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {active.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Active</h2>
              <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border">
                {active.map((code) => <CodeRow key={code.id} code={code} onCopy={copyCode} onToggle={toggleActive} copied={copied} expired={isExpired(code)} />)}
              </div>
            </div>
          )}
          {inactive.length > 0 && (
            <div className="opacity-70">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Inactive / Expired</h2>
              <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border">
                {inactive.map((code) => <CodeRow key={code.id} code={code} onCopy={copyCode} onToggle={toggleActive} copied={copied} expired={isExpired(code)} />)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Promo Code</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="pc-code">Code</Label>
              <div className="flex gap-2 mt-1.5">
                <Input
                  id="pc-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. SUMMER20"
                  className="font-mono"
                />
                <Button type="button" variant="outline" onClick={generateCode} className="shrink-0 text-xs">Generate</Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Type</Label>
                <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v as 'percent' | 'fixed' }))}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percent">Percent off (%)</SelectItem>
                    <SelectItem value="fixed">Fixed amount ($)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="pc-value">Value</Label>
                <div className="relative mt-1.5">
                  <Input
                    id="pc-value"
                    type="number"
                    min="1"
                    max={form.type === 'percent' ? 100 : undefined}
                    value={form.value}
                    onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                    placeholder={form.type === 'percent' ? '20' : '10.00'}
                    className="pr-8"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                    {form.type === 'percent' ? '%' : '$'}
                  </span>
                </div>
              </div>
            </div>

            <Separator />

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="pc-min">Min purchase ($)</Label>
                <Input id="pc-min" type="number" min="0" value={form.min_purchase} onChange={(e) => setForm((f) => ({ ...f, min_purchase: e.target.value }))} placeholder="0" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="pc-uses">Max uses (blank = unlimited)</Label>
                <Input id="pc-uses" type="number" min="1" value={form.max_uses} onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))} placeholder="unlimited" className="mt-1.5" />
              </div>
            </div>

            <div>
              <Label htmlFor="pc-exp">Expiry date (optional)</Label>
              <Input id="pc-exp" type="date" value={form.expires_at} onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))} className="mt-1.5" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.code || !form.value || saving} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {saving ? 'Creating...' : 'Create Code'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CodeRow({ code, onCopy, onToggle, copied, expired }: {
  code: PromoCode;
  onCopy: (c: string) => void;
  onToggle: (c: PromoCode) => void;
  copied: string | null;
  expired: boolean;
}) {
  const discount = code.type === 'percent' ? `${code.value}% off` : `$${Number(code.value).toFixed(2)} off`;
  const usageLabel = code.max_uses ? `${code.used_count} / ${code.max_uses} uses` : `${code.used_count} uses`;

  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
        <Tag className="w-4 h-4 text-accent" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-sm text-foreground">{code.code}</span>
          {expired && <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-medium">Expired</span>}
          {!code.is_active && !expired && <span className="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full font-medium">Inactive</span>}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {discount}
          {code.min_purchase > 0 && ` · min $${code.min_purchase}`}
          {' · '}{usageLabel}
          {code.expires_at && ` · expires ${format(parseISO(code.expires_at), 'MMM d, yyyy')}`}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button onClick={() => onCopy(code.code)} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="Copy code">
          {copied === code.code ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4 text-muted-foreground" />}
        </button>
        <button onClick={() => onToggle(code)} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title={code.is_active ? 'Deactivate' : 'Activate'}>
          {code.is_active ? <ToggleRight className="w-5 h-5 text-accent" /> : <ToggleLeft className="w-5 h-5 text-muted-foreground" />}
        </button>
      </div>
    </div>
  );
}
