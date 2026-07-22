'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toCsv, downloadCsv } from '@/lib/csv';
import { Search, Filter, X, ArrowRight, Download, Loader2 } from 'lucide-react';

interface AuditRow {
  id: string;
  tenant_id: string | null;
  branch_id: string | null;
  profile_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  reason: string | null;
  ip_address: string | null;
  created_at: string;
  tenant: { name: string; slug: string } | null;
  actor: { full_name: string | null } | null;
}

interface TenantOption { id: string; name: string }
interface Filters {
  search: string;
  tenantId: string;
  entityType: string;
  from: string;
  to: string;
}

const DEFAULT_FILTERS: Filters = { search: '', tenantId: '', entityType: '', from: '', to: '' };
const PAGE_SIZE = 100;

export default function PlatformAuditPage() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<Filters>(DEFAULT_FILTERS);
  const [detail, setDetail] = useState<AuditRow | null>(null);
  const [entityOptions, setEntityOptions] = useState<string[]>([]);

  const load = useCallback(async (nextFilters: Filters, append = false) => {
    setLoading(true);
    try {
      let query = supabase
        .from('audit_logs')
        .select('*, tenant:tenants(name, slug), actor:profiles!audit_logs_profile_id_fkey(full_name)')
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
      if (append && rows && rows.length > 0) {
        const last = rows[rows.length - 1].created_at;
        query = query.lt('created_at', last);
      }
      if (nextFilters.tenantId) query = query.eq('tenant_id', nextFilters.tenantId);
      if (nextFilters.entityType) query = query.eq('entity_type', nextFilters.entityType);
      if (nextFilters.from) query = query.gte('created_at', new Date(nextFilters.from).toISOString());
      if (nextFilters.to) query = query.lte('created_at', new Date(nextFilters.to + 'T23:59:59').toISOString());
      if (nextFilters.search.trim()) {
        const q = nextFilters.search.trim().replace(/,/g, ' ');
        query = query.or(`action.ilike.%${q}%,entity_type.ilike.%${q}%,reason.ilike.%${q}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      const batch = (data ?? []) as unknown as AuditRow[];
      setRows((prev) => (append && prev ? [...prev, ...batch] : batch));
      setMore(batch.length === PAGE_SIZE);
    } finally {
      setLoading(false);
    }
  }, [rows]);

  useEffect(() => {
    (async () => {
      const [{ data: t }, { data: entities }] = await Promise.all([
        supabase.from('tenants').select('id, name').order('name'),
        supabase.from('audit_logs').select('entity_type').not('entity_type', 'is', null).limit(500),
      ]);
      setTenants((t ?? []) as TenantOption[]);
      const uniq = Array.from(new Set(((entities ?? []) as any[]).map((r) => r.entity_type).filter(Boolean))).sort();
      setEntityOptions(uniq);
      load(DEFAULT_FILTERS);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCount = useMemo(() => {
    let c = 0;
    if (applied.search) c++;
    if (applied.tenantId) c++;
    if (applied.entityType) c++;
    if (applied.from) c++;
    if (applied.to) c++;
    return c;
  }, [applied]);

  function apply() {
    setApplied(filters);
    setRows(null);
    load(filters);
  }

  function reset() {
    setFilters(DEFAULT_FILTERS);
    setApplied(DEFAULT_FILTERS);
    setRows(null);
    load(DEFAULT_FILTERS);
  }

  function exportRows() {
    const list = rows ?? [];
    const flat = list.map((r) => ({
      created_at: r.created_at,
      tenant: r.tenant?.name ?? '',
      actor: r.actor?.full_name ?? '',
      action: r.action,
      entity_type: r.entity_type ?? '',
      entity_id: r.entity_id ?? '',
      reason: r.reason ?? '',
      ip_address: r.ip_address ?? '',
    }));
    downloadCsv('audit-log.csv', toCsv(['created_at', 'tenant', 'actor', 'action', 'entity_type', 'entity_id', 'reason', 'ip_address'], flat));
  }

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">Security</p>
          <h1 className="text-2xl font-semibold text-white mt-1">Audit log</h1>
          <p className="text-sm text-white/60 mt-1">Every mutation across the platform, filterable and exportable.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={exportRows} disabled={!rows || rows.length === 0} className="text-white/70 hover:bg-white/10 hover:text-white">
            <Download className="w-4 h-4 mr-1" /> Export CSV
          </Button>
        </div>
      </header>

      <section className="rounded-2xl bg-white/5 border border-white/10 p-4 mb-4">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
            <Input
              placeholder="Search action, entity, reason"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
              className="pl-9 bg-black/20 border-white/10 text-white placeholder:text-white/40"
            />
          </div>
          <select
            value={filters.tenantId}
            onChange={(e) => setFilters({ ...filters, tenantId: e.target.value })}
            className="h-10 rounded-md bg-black/20 border border-white/10 text-white text-sm px-2"
          >
            <option value="">All tenants</option>
            {tenants.map((t) => <option key={t.id} value={t.id} className="bg-neutral-900">{t.name}</option>)}
          </select>
          <select
            value={filters.entityType}
            onChange={(e) => setFilters({ ...filters, entityType: e.target.value })}
            className="h-10 rounded-md bg-black/20 border border-white/10 text-white text-sm px-2"
          >
            <option value="">All entity types</option>
            {entityOptions.map((e) => <option key={e} value={e} className="bg-neutral-900">{e}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="bg-black/20 border-white/10 text-white" />
            <Input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="bg-black/20 border-white/10 text-white" />
          </div>
        </div>
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/5">
          <p className="text-xs text-white/50">
            {activeCount > 0 ? `${activeCount} filter${activeCount === 1 ? '' : 's'} applied` : 'Showing latest entries'}
          </p>
          <div className="flex items-center gap-2">
            {activeCount > 0 && (
              <button onClick={reset} className="text-xs text-white/50 hover:text-white inline-flex items-center gap-1">
                <X className="w-3 h-3" /> Reset
              </button>
            )}
            <Button onClick={apply} disabled={loading} className="bg-amber-500 hover:bg-amber-400 text-black">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Filter className="w-4 h-4" />}
              <span className="ml-1">Apply</span>
            </Button>
          </div>
        </div>
      </section>

      {!rows ? (
        <Skeleton className="h-96 rounded-2xl bg-white/5" />
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-16 text-center text-sm text-white/50">No audit entries match your filters.</div>
      ) : (
        <>
          <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/10">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-white/40 border-b border-white/10">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">When</th>
                  <th className="text-left px-5 py-3 font-medium">Tenant</th>
                  <th className="text-left px-5 py-3 font-medium">Actor</th>
                  <th className="text-left px-5 py-3 font-medium">Action</th>
                  <th className="text-left px-5 py-3 font-medium">Entity</th>
                  <th className="text-right px-5 py-3 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-white/5 hover:bg-white/5 transition">
                    <td className="px-5 py-3 text-white/60 text-xs tabular-nums whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>
                    <td className="px-5 py-3 text-white/80">{r.tenant?.name ?? <span className="text-white/40">—</span>}</td>
                    <td className="px-5 py-3 text-white/70 text-xs">{r.actor?.full_name ?? <span className="text-white/40">system</span>}</td>
                    <td className="px-5 py-3"><span className="text-[10px] uppercase tracking-widest bg-white/5 border border-white/10 rounded px-2 py-0.5 text-white/80">{r.action}</span></td>
                    <td className="px-5 py-3 text-white/60 text-xs">{r.entity_type ?? '—'}{r.entity_id ? ` · ${String(r.entity_id).slice(0,8)}…` : ''}</td>
                    <td className="px-5 py-3 text-right">
                      <button onClick={() => setDetail(r)} className="inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200">
                        View <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {more && (
            <div className="flex justify-center mt-4">
              <Button variant="ghost" onClick={() => load(applied, true)} disabled={loading} className="text-white/70 hover:bg-white/10 hover:text-white">
                {loading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Load more
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{detail?.action}</DialogTitle></DialogHeader>
          {detail && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="uppercase tracking-widest text-neutral-500">When</p>
                  <p className="mt-1 text-neutral-900">{new Date(detail.created_at).toLocaleString()}</p>
                </div>
                <div>
                  <p className="uppercase tracking-widest text-neutral-500">Tenant</p>
                  <p className="mt-1 text-neutral-900">{detail.tenant?.name ?? '—'}</p>
                </div>
                <div>
                  <p className="uppercase tracking-widest text-neutral-500">Actor</p>
                  <p className="mt-1 text-neutral-900">{detail.actor?.full_name ?? 'System'}</p>
                </div>
                <div>
                  <p className="uppercase tracking-widest text-neutral-500">Entity</p>
                  <p className="mt-1 text-neutral-900 truncate">{detail.entity_type ?? '—'}{detail.entity_id ? ` · ${detail.entity_id}` : ''}</p>
                </div>
                {detail.reason && (
                  <div className="col-span-2">
                    <p className="uppercase tracking-widest text-neutral-500">Reason</p>
                    <p className="mt-1 text-neutral-900">{detail.reason}</p>
                  </div>
                )}
                {detail.ip_address && (
                  <div>
                    <p className="uppercase tracking-widest text-neutral-500">IP</p>
                    <p className="mt-1 text-neutral-900">{detail.ip_address}</p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <p className="uppercase tracking-widest text-neutral-500 text-xs mb-1">Before</p>
                  <pre className="rounded-lg bg-neutral-50 border border-neutral-200 p-3 text-[11px] font-mono text-neutral-700 overflow-auto max-h-72 whitespace-pre-wrap">
                    {detail.before_data ? JSON.stringify(detail.before_data, null, 2) : '—'}
                  </pre>
                </div>
                <div>
                  <p className="uppercase tracking-widest text-neutral-500 text-xs mb-1">After</p>
                  <pre className="rounded-lg bg-neutral-50 border border-neutral-200 p-3 text-[11px] font-mono text-neutral-700 overflow-auto max-h-72 whitespace-pre-wrap">
                    {detail.after_data ? JSON.stringify(detail.after_data, null, 2) : '—'}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
