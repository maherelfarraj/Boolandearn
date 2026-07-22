'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';

interface Row {
  id: string;
  tenant_id: string;
  status: string;
  billing_cycle: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  tenant: { name: string; slug: string } | null;
  plan: { name: string; monthly_price: number } | null;
}

export default function PlatformSubscriptionsPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [acting, setActing] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('tenant_subscriptions')
        .select('*, tenant:tenants(name, slug), plan:subscription_plans(name, monthly_price)')
        .order('created_at', { ascending: false });
      setRows((data ?? []) as any);
    })();
  }, []);

  async function changeStatus(id: string, status: string) {
    setActing(id);
    try {
      const { error } = await supabase.from('tenant_subscriptions').update({ status }).eq('id', id);
      if (error) throw error;
      setRows((prev) => prev?.map((r) => r.id === id ? { ...r, status } : r) ?? null);
      toast({ title: `Subscription ${status}` });
    } catch (err: any) {
      toast({ title: 'Action failed', description: err.message, variant: 'destructive' });
    } finally {
      setActing(null);
    }
  }

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.2em] text-white/40">Billing</p>
        <h1 className="text-2xl font-semibold text-white mt-1">Subscriptions</h1>
      </header>

      {!rows ? (
        <Skeleton className="h-96 rounded-2xl bg-white/5" />
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-16 text-center text-sm text-white/50">No subscriptions yet.</div>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/10">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-white/40 border-b border-white/10">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Tenant</th>
                <th className="text-left px-5 py-3 font-medium">Plan</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
                <th className="text-left px-5 py-3 font-medium">Cycle</th>
                <th className="text-right px-5 py-3 font-medium">MRR</th>
                <th className="text-right px-5 py-3 font-medium">Renews</th>
                <th className="text-right px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-white/5 hover:bg-white/5 transition">
                  <td className="px-5 py-3">
                    <Link href={`/platform/tenants/${r.tenant_id}`} className="text-white hover:text-amber-300 transition">
                      {r.tenant?.name ?? '—'}
                    </Link>
                    <p className="text-[11px] text-white/40">/{r.tenant?.slug}</p>
                  </td>
                  <td className="px-5 py-3 text-white/80">{r.plan?.name ?? '—'}</td>
                  <td className="px-5 py-3 capitalize"><span className="text-[10px] uppercase tracking-widest text-white/70 border border-white/10 rounded-full px-2 py-0.5">{r.status}</span></td>
                  <td className="px-5 py-3 text-white/60 capitalize">{r.billing_cycle}</td>
                  <td className="px-5 py-3 text-right text-white tabular-nums">${r.plan?.monthly_price ?? 0}</td>
                  <td className="px-5 py-3 text-right text-white/50 text-xs tabular-nums">
                    {r.current_period_end ? new Date(r.current_period_end).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {r.status !== 'cancelled' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={acting === r.id}
                        onClick={() => { if (confirm('Cancel this subscription?')) changeStatus(r.id, 'cancelled'); }}
                        className="text-red-400 hover:text-red-300"
                      >
                        {acting === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Cancel'}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={acting === r.id}
                        onClick={() => changeStatus(r.id, 'active')}
                        className="text-emerald-400 hover:text-emerald-300"
                      >
                        {acting === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Reactivate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
