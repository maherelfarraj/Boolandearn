'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Gift, Plus, Copy, Check } from 'lucide-react';

interface GiftCard {
  id: string;
  code: string;
  initial_amount: number;
  balance: number;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

type GiftCardForm = {
  code: string;
  amount: string;
  expires_at: string;
};

function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 12 }, (_, i) => {
    if (i === 4 || i === 8) return '-';
    return chars[Math.floor(Math.random() * chars.length)];
  }).join('');
}

export default function AdminGiftCardsPage() {
  const [cards, setCards] = useState<GiftCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<GiftCardForm>({ code: '', amount: '', expires_at: '' });
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { toast } = useToast();

  async function load() {
    const { data } = await supabase.from('gift_cards').select('*').order('created_at', { ascending: false });
    setCards((data ?? []).map((c) => ({ ...c, initial_amount: Number(c.initial_amount), balance: Number(c.balance) })));
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openCreate() {
    setForm({ code: generateCode(), amount: '', expires_at: '' });
    setDialogOpen(true);
  }

  async function handleCreate() {
    if (!form.code.trim() || !form.amount) {
      toast({ title: 'Code and amount are required', variant: 'destructive' });
      return;
    }
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: 'Invalid amount', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const { error } = await supabase.from('gift_cards').insert({
      code: form.code.toUpperCase().trim(),
      initial_amount: amount,
      balance: amount,
      expires_at: form.expires_at || null,
    });
    setSaving(false);
    if (error) {
      toast({ title: 'Failed to create', description: error.message.includes('unique') ? 'That code already exists.' : error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Gift card created' });
      setDialogOpen(false);
      await load();
    }
  }

  async function toggleActive(card: GiftCard) {
    const { error } = await supabase.from('gift_cards').update({ is_active: !card.is_active }).eq('id', card.id);
    if (!error) setCards((prev) => prev.map((c) => c.id === card.id ? { ...c, is_active: !c.is_active } : c));
  }

  function copyCode(card: GiftCard) {
    navigator.clipboard.writeText(card.code);
    setCopiedId(card.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  const totalIssued = cards.reduce((s, c) => s + c.initial_amount, 0);
  const totalBalance = cards.reduce((s, c) => s + c.balance, 0);

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Gift Cards</h1>
          <p className="text-sm text-muted-foreground mt-1">{cards.length} card{cards.length !== 1 ? 's' : ''} issued</p>
        </div>
        <Button onClick={openCreate} className="bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
          <Plus className="w-4 h-4" />
          Issue Gift Card
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        {[
          { label: 'Total Issued', value: `$${totalIssued.toFixed(0)}`, color: 'text-foreground' },
          { label: 'Outstanding Balance', value: `$${totalBalance.toFixed(0)}`, color: 'text-amber-600' },
          { label: 'Redeemed', value: `$${(totalIssued - totalBalance).toFixed(0)}`, color: 'text-green-600' },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border rounded-2xl p-5">
            <p className="text-xs text-muted-foreground mb-1">{s.label}</p>
            <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="hidden md:grid grid-cols-[1fr_100px_100px_100px_120px_80px] gap-4 px-5 py-3 border-b border-border bg-secondary/30">
          {['Code', 'Amount', 'Balance', 'Status', 'Expires', 'Actions'].map((h) => (
            <span key={h} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{h}</span>
          ))}
        </div>

        {loading ? (
          <div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : cards.length === 0 ? (
          <div className="p-12 text-center">
            <Gift className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No gift cards yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {cards.map((c) => {
              const pct = c.initial_amount > 0 ? (c.balance / c.initial_amount) * 100 : 0;
              return (
                <div key={c.id} className="grid grid-cols-1 md:grid-cols-[1fr_100px_100px_100px_120px_80px] gap-2 md:gap-4 px-5 py-3.5 items-center hover:bg-secondary/20 transition-colors">
                  <div className="flex items-center gap-2">
                    <code className="text-sm font-mono font-semibold text-foreground bg-secondary px-2 py-0.5 rounded">{c.code}</code>
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => copyCode(c)}>
                      {copiedId === c.id ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3 text-muted-foreground" />}
                    </Button>
                  </div>
                  <span className="text-sm text-muted-foreground">${c.initial_amount.toFixed(0)}</span>
                  <div>
                    <span className={`text-sm font-semibold ${c.balance > 0 ? 'text-green-600' : 'text-muted-foreground'}`}>${c.balance.toFixed(0)}</span>
                    <div className="w-full bg-muted rounded-full h-1 mt-1">
                      <div className="bg-green-400 h-1 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full w-fit ${c.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {c.is_active ? 'Active' : 'Void'}
                  </span>
                  <span className="text-xs text-muted-foreground">{c.expires_at ? format(parseISO(c.expires_at), 'MMM d, yyyy') : 'No expiry'}</span>
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => toggleActive(c)}>
                    {c.is_active ? 'Void' : 'Activate'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Gift Card</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Code *</Label>
              <div className="flex gap-2 mt-1.5">
                <Input value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))} className="font-mono" />
                <Button variant="outline" onClick={() => setForm((p) => ({ ...p, code: generateCode() }))}>Regenerate</Button>
              </div>
            </div>
            <div>
              <Label>Amount ($) *</Label>
              <Input type="number" min="1" step="0.01" value={form.amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} placeholder="50.00" className="mt-1.5" />
            </div>
            <div>
              <Label>Expiry Date (optional)</Label>
              <Input type="date" value={form.expires_at} onChange={(e) => setForm((p) => ({ ...p, expires_at: e.target.value }))} className="mt-1.5" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={saving} className="bg-accent text-accent-foreground hover:bg-accent/90">
              {saving ? 'Creating...' : 'Issue Card'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
