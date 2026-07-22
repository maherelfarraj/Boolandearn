'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert, Check, Loader2, User, ShieldCheck,
} from 'lucide-react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { LoyaltySubnav } from '@/components/loyalty-subnav';
import { useToast } from '@/hooks/use-toast';
import { LoyaltyFraudFlag, FRAUD_RISK_STATUSES } from '@/lib/loyalty-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

export default function FraudPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [items, setItems] = useState<LoyaltyFraudFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('open');
  const [reviewers, setReviewers] = useState<Record<string, string>>({});
  const [acting, setActing] = useState<string | null>(null);

  const baseHref = ctx ? `/t/${ctx.tenant.slug}/loyalty` : '/t/loyalty';

  const load = useCallback(async () => {
    if (!ctx?.tenantId) return;
    setLoading(true);
    let q = supabase
      .from('loyalty_fraud_flags')
      .select('*, profile:profiles(full_name, phone)')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (statusFilter === 'open') q = q.is('resolved_at', null);
    const { data, error } = await q;
    if (error) {
      toast({ title: 'Error loading fraud flags', description: error.message, variant: 'destructive' });
    } else {
      setItems(data as LoyaltyFraudFlag[]);
      const map: Record<string, string> = {};
      (data ?? []).forEach((f: LoyaltyFraudFlag) => { map[f.id] = f.assigned_reviewer ?? ''; });
      setReviewers(map);
    }
    setLoading(false);
  }, [ctx?.tenantId, statusFilter, toast]);

  useEffect(() => { load(); }, [load]);

  async function assignReviewer(f: LoyaltyFraudFlag) {
    if (!ctx?.tenantId) return;
    const reviewer = reviewers[f.id]?.trim() || null;
    setActing(f.id);
    const { error } = await supabase
      .from('loyalty_fraud_flags')
      .update({ assigned_reviewer: reviewer })
      .eq('id', f.id)
      .eq('tenant_id', ctx.tenantId);
    setActing(null);
    if (error) {
      toast({ title: 'Failed to assign', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: reviewer ? 'Reviewer assigned' : 'Reviewer cleared' });
    load();
  }

  async function resolve(f: LoyaltyFraudFlag) {
    if (!ctx?.tenantId) return;
    setActing(f.id);
    const { error } = await supabase
      .from('loyalty_fraud_flags')
      .update({ resolved_at: new Date().toISOString(), risk_status: 'normal' })
      .eq('id', f.id)
      .eq('tenant_id', ctx.tenantId);
    setActing(null);
    if (error) {
      toast({ title: 'Failed to resolve', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Flag resolved' });
    load();
  }

  function riskVariant(s: string): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (s === 'blocked') return 'destructive';
    if (s === 'restricted' || s === 'suspicious') return 'destructive';
    if (s === 'monitor') return 'secondary';
    return 'outline';
  }

  return (
    <div>
      <LoyaltySubnav baseHref={baseHref} />
      <div className="p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-neutral-900">Fraud & Exceptions</h1>
            <p className="text-sm text-neutral-500">Review flagged activity and assign reviewers.</p>
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="rounded-xl border border-neutral-200 bg-white">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 m-3" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-12 text-center">
            <ShieldCheck className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
            <h3 className="text-neutral-900 font-medium">No fraud flags</h3>
            <p className="text-sm text-neutral-500 mt-1">All clear — no flagged activity to review.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Rule triggered</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Reviewer</TableHead>
                  <TableHead>Flagged</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((f) => {
                  const resolved = !!f.resolved_at;
                  return (
                    <TableRow key={f.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-neutral-400" />
                          <div>
                            <div className="font-medium text-neutral-900">{f.profile?.full_name ?? 'Unknown'}</div>
                            {f.profile?.phone && <div className="text-xs text-neutral-500">{f.profile.phone}</div>}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-neutral-900 text-sm">{f.rule_triggered}</div>
                        {f.risk_reason && <div className="text-xs text-neutral-500 line-clamp-1">{f.risk_reason}</div>}
                      </TableCell>
                      <TableCell><Badge variant={riskVariant(f.risk_status)} className="capitalize">{f.risk_status}</Badge></TableCell>
                      <TableCell>
                        {resolved ? (
                          <span className="text-xs text-neutral-400">{f.assigned_reviewer ?? '—'}</span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <Input
                              value={reviewers[f.id] ?? ''}
                              onChange={(e) => setReviewers({ ...reviewers, [f.id]: e.target.value })}
                              placeholder="Assign…"
                              className="h-8 w-32 text-xs"
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => assignReviewer(f)}
                              disabled={acting === f.id}
                            >
                              Save
                            </Button>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-neutral-500 whitespace-nowrap">
                        {new Date(f.created_at).toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        {resolved ? (
                          <Badge variant="outline" className="gap-1"><Check className="w-3 h-3" />Resolved</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => resolve(f)}
                            disabled={acting === f.id}
                          >
                            {acting === f.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 mr-1" />}
                            Resolve
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
