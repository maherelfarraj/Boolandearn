'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Repeat, Check, X, Loader2, ArrowRight, User,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyPointTransfer } from '@/lib/loyalty-types';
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
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function TransfersPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyPointTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [acting, setActing] = useState<string | null>(null);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    let q = supabase
      .from('loyalty_point_transfers')
      .select('*, sender:profiles!sender_id(full_name), recipient:profiles!recipient_id(full_name)')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (statusFilter !== 'all') q = q.eq('status', statusFilter);
    const { data, error } = await q;
    if (error) {
      toast({ title: 'Error loading transfers', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyPointTransfer[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, statusFilter, toast]);

  useEffect(() => { load(); }, [load]);

  async function approve(t: LoyaltyPointTransfer) {
    if (!ctx?.tenantId) return;
    setActing(t.id);
    const { error } = await supabase
      .from('loyalty_point_transfers')
      .update({ status: 'completed', approval_status: 'approved', completed_at: new Date().toISOString() })
      .eq('id', t.id)
      .eq('tenant_id', ctx.tenantId);
    setActing(null);
    if (error) {
      toast({ title: 'Failed to approve transfer', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Transfer approved' });
    load();
  }

  async function reject(t: LoyaltyPointTransfer) {
    if (!ctx?.tenantId) return;
    setActing(t.id);
    const { error } = await supabase
      .from('loyalty_point_transfers')
      .update({ status: 'rejected', approval_status: 'rejected' })
      .eq('id', t.id)
      .eq('tenant_id', ctx.tenantId);
    setActing(null);
    if (error) {
      toast({ title: 'Failed to reject transfer', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Transfer rejected' });
    load();
  }

  function statusVariant(s: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (s === 'completed') return 'default';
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
            <h1 className="text-xl font-semibold text-neutral-900">Point Transfers</h1>
            <p className="text-sm text-neutral-500">Member-to-member point transfers requiring approval.</p>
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
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Repeat className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No transfers yet</h3>
            <p className="text-sm text-neutral-500 mt-1">Point transfers between members will appear here.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From → To</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Fee</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="inline-flex items-center gap-1 font-medium text-neutral-900">
                          <User className="w-3.5 h-3.5 text-neutral-400" />
                          {t.sender?.full_name ?? 'Unknown'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-neutral-300" />
                        <span className="inline-flex items-center gap-1 font-medium text-neutral-900">
                          <User className="w-3.5 h-3.5 text-neutral-400" />
                          {t.recipient?.full_name ?? 'Unknown'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">{t.amount}</TableCell>
                    <TableCell className="text-neutral-500">{t.fee ?? 0}</TableCell>
                    <TableCell><Badge variant={statusVariant(t.status)} className="capitalize">{t.status}</Badge></TableCell>
                    <TableCell className="text-xs text-neutral-500 whitespace-nowrap">
                      {new Date(t.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {t.status === 'pending' ? (
                        <div className="flex items-center justify-end gap-2">
                          <Button size="sm" onClick={() => approve(t)} disabled={acting === t.id}>
                            {acting === t.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 mr-1" />}
                            Approve
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => reject(t)} disabled={acting === t.id}>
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
