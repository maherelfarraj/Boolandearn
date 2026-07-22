'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Gift, Check, X, Loader2, User,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyRedemption } from '@/lib/loyalty-types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'fulfilled', label: 'Fulfilled' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function RedemptionsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyRedemption[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [acting, setActing] = useState<string | null>(null);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    let q = supabase
      .from('loyalty_redemptions')
      .select('*, reward:loyalty_rewards(name, kind), profile:profiles(full_name, phone)')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (statusFilter !== 'all') q = q.eq('status', statusFilter);
    const { data, error } = await q;
    if (error) {
      toast({ title: 'Error loading redemptions', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyRedemption[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, statusFilter, toast]);

  useEffect(() => { load(); }, [load]);

  async function updateStatus(r: LoyaltyRedemption, status: 'approved' | 'rejected') {
    if (!ctx?.tenantId) return;
    setActing(r.id);
    try {
      if (status === 'approved') {
        const { error: rpcErr } = await supabase.rpc('process_redemption_approval', {
          p_redemption_id: r.id,
          p_tenant_id: ctx.tenantId,
        });
        if (rpcErr) throw rpcErr;
      } else {
        const { error } = await supabase
          .from('loyalty_redemptions')
          .update({ status, approval_status: status, approved_at: new Date().toISOString() })
          .eq('id', r.id)
          .eq('tenant_id', ctx.tenantId);
        if (error) throw error;
      }
      toast({ title: `Redemption ${status}` });
      load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected error';
      toast({ title: 'Failed to update redemption', description: msg, variant: 'destructive' });
    } finally {
      setActing(null);
    }
  }

  function statusVariant(s: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (s === 'approved' || s === 'fulfilled') return 'default';
    if (s === 'rejected' || s === 'cancelled') return 'destructive';
    if (s === 'pending') return 'outline';
    return 'secondary';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Redemption Requests</h1>
            <p className="text-sm text-neutral-500">Review and approve member reward redemptions.</p>
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((s) => (
                <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Gift className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No redemption requests</h3>
            <p className="text-sm text-neutral-500 mt-1">Member redemptions will appear here for review.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Reward</TableHead>
                  <TableHead>Points cost</TableHead>
                  <TableHead>Cash paid</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-neutral-400" />
                        <div>
                          <div className="font-medium text-neutral-900">{r.profile?.full_name ?? 'Unknown'}</div>
                          {r.profile?.phone && <div className="text-xs text-neutral-500">{r.profile.phone}</div>}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-neutral-900">{r.reward?.name ?? 'Reward'}</div>
                      {r.reward?.kind && <div className="text-xs text-neutral-500 capitalize">{r.reward.kind}</div>}
                    </TableCell>
                    <TableCell className="font-medium">{r.points_cost}</TableCell>
                    <TableCell>{r.cash_paid ? `$${r.cash_paid}` : '—'}</TableCell>
                    <TableCell><Badge variant={statusVariant(r.status)} className="capitalize">{r.status}</Badge></TableCell>
                    <TableCell className="text-xs text-neutral-500 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.status === 'pending' ? (
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => updateStatus(r, 'approved')}
                            disabled={acting === r.id}
                          >
                            {acting === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateStatus(r, 'rejected')}
                            disabled={acting === r.id}
                          >
                            <X className="w-4 h-4 mr-1" />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-neutral-400">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
