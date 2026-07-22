'use client';

import { useCallback, useEffect, useState } from 'react';
import { Users, Search, Crown } from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';

interface MemberRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  loyalty_points: number;
  loyalty_tier_id: string | null;
  loyalty_enrolled_at: string | null;
  tier?: { name: string | null; color: string | null }[] | null;
}

export default function MembersPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<MemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    let q = supabase
      .from('profiles')
      .select('id, full_name, phone, email, loyalty_points, loyalty_tier_id, loyalty_enrolled_at, tier:loyalty_tiers(name, color)')
      .or('loyalty_points.gt.0,loyalty_enrolled_at.not.is.null')
      .order('loyalty_points', { ascending: false })
      .limit(200);
    if (search.trim()) {
      q = q.or(`full_name.ilike.%${search.trim()}%,phone.ilike.%${search.trim()}%,email.ilike.%${search.trim}%`);
    }
    const { data, error } = await q;
    if (error) {
      toast({ title: 'Error loading members', description: error.message, variant: 'destructive' });
    } else {
      setItems((data as unknown as MemberRow[]) ?? []);
    }
    setLoading(false);
  }, [ctx?.tenantId, search, toast]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Member Accounts</h1>
            <p className="text-sm text-neutral-500">Enrolled loyalty members and their balances.</p>
          </div>
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search members…" className="pl-9" />
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <Users className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No enrolled members</h3>
            <p className="text-sm text-neutral-500 mt-1">Members who enroll or earn points will appear here.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead>Enrolled</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium text-neutral-900">{m.full_name ?? 'Unknown'}</TableCell>
                    <TableCell>
                      <div className="text-xs text-neutral-500">
                        {m.phone && <div>{m.phone}</div>}
                        {m.email && <div>{m.email}</div>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-semibold text-neutral-900">{(m.loyalty_points ?? 0).toLocaleString()}</span>
                      <span className="text-xs text-neutral-400 ml-1">pts</span>
                    </TableCell>
                    <TableCell>
                      {m.tier?.[0]?.name ? (
                        <Badge variant="outline" className="gap-1">
                          {m.tier[0].color && <span className="w-2 h-2 rounded-full" style={{ background: m.tier[0].color }} />}
                          {m.tier[0].name}
                        </Badge>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-neutral-400">
                          <Crown className="w-3 h-3" /> No tier
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-neutral-500">
                      {m.loyalty_enrolled_at ? new Date(m.loyalty_enrolled_at).toLocaleDateString() : '—'}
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
