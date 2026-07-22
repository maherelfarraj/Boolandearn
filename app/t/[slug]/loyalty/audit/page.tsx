'use client';

import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyAuditLog } from '@/lib/loyalty-types';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';

export default function AuditPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    let q = supabase
      .from('loyalty_audit_logs')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (search.trim()) {
      q = q.or(`action.ilike.%${search.trim()}%,entity_type.ilike.%${search.trim}%`);
    }
    const { data, error } = await q;
    if (error) {
      toast({ title: 'Error loading audit log', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyAuditLog[]);
    }
    setLoading(false);
  }, [ctx?.tenantId, search, toast]);

  useEffect(() => { load(); }, [load]);

  function actionVariant(a: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (a === 'create') return 'default';
    if (a === 'update') return 'secondary';
    if (a === 'delete') return 'destructive';
    return 'outline';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Audit Log</h1>
            <p className="text-sm text-neutral-500">Read-only record of all loyalty configuration changes.</p>
          </div>
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search actions…" className="pl-9" />
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-12 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <ScrollText className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No audit entries</h3>
            <p className="text-sm text-neutral-500 mt-1">Configuration changes will be logged here.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Entity ID</TableHead>
                  <TableHead>Performed by</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell><Badge variant={actionVariant(e.action)} className="capitalize">{e.action}</Badge></TableCell>
                    <TableCell className="font-medium text-neutral-900 capitalize">{e.entity_type.replace(/_/g, ' ')}</TableCell>
                    <TableCell className="text-xs text-neutral-500 font-mono">{e.entity_id ?? '—'}</TableCell>
                    <TableCell className="text-sm text-neutral-600">{e.performed_by ?? 'System'}</TableCell>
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
