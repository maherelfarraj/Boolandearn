'use client';

import { useCallback, useEffect, useState } from 'react';
import { Coins, Search } from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyLedgerEntry } from '@/lib/loyalty-types';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

const KINDS = ['earn', 'redeem', 'adjust', 'expire', 'reverse', 'bonus', 'refund'];

export default function LedgerPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    let q = supabase
      .from('loyalty_ledger')
      .select('*, profile:profiles(full_name)')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (kindFilter !== 'all') q = q.eq('kind', kindFilter);
    if (search.trim()) {
      q = q.ilike('reason', `%${search.trim()}%`);
    }
    const { data, error } = await q;
    if (error) {
      toast({ title: 'Error loading ledger', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyLedgerEntry[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, kindFilter, search, toast]);

  useEffect(() => { load(); }, [load]);

  function kindVariant(kind: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (kind === 'earn' || kind === 'bonus') return 'default';
    if (kind === 'redeem') return 'secondary';
    if (kind === 'expire' || kind === 'reverse' || kind === 'refund') return 'destructive';
    return 'outline';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Points Transactions</h1>
          <p className="text-sm text-neutral-500">Read-only ledger of all point movements for this tenant.</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reason…"
              className="pl-9"
            />
          </div>
          <Select value={kindFilter} onValueChange={setKindFilter}>
            <SelectTrigger className="w-44"><SelectValue placeholder="All kinds" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All kinds</SelectItem>
              {KINDS.map((k) => (
                <SelectItem key={k} value={k} className="capitalize">{k}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-12 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Coins className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No transactions found</h3>
            <p className="text-sm text-neutral-500 mt-1">Ledger entries will appear here once members start earning or redeeming.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Points</TableHead>
                  <TableHead>Balance after</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-medium text-neutral-900">
                      {e.profile?.full_name ?? '—'}
                    </TableCell>
                    <TableCell><Badge variant={kindVariant(e.kind)} className="capitalize">{e.kind}</Badge></TableCell>
                    <TableCell className={e.points >= 0 ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>
                      {e.points >= 0 ? '+' : ''}{e.points}
                    </TableCell>
                    <TableCell>{e.balance_after ?? '—'}</TableCell>
                    <TableCell className="max-w-xs truncate text-neutral-600">{e.reason ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">{e.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-neutral-500 whitespace-nowrap">
                      {new Date(e.created_at).toLocaleString()}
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
