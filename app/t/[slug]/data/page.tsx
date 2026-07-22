'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/tenant-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toCsv, downloadCsv, parseCsv } from '@/lib/csv';
import { writeAudit } from '@/lib/tenant-resolver';
import { Download, Upload, FileSpreadsheet, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';

const SERVICE_CSV_HEADERS = ['name', 'category', 'duration_minutes', 'price', 'description', 'online_booking_enabled'] as const;

type ImportStats = { inserted: number; updated: number; skipped: number; errors: string[] };

export default function TenantDataPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [exporting, setExporting] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importStats, setImportStats] = useState<ImportStats | null>(null);

  if (!ctx) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  async function exportServices() {
    if (!ctx) return;
    setExporting('services');
    try {
      const { data, error } = await supabase
        .from('services')
        .select('name, category, duration_minutes, price, description, online_booking_enabled')
        .eq('tenant_id', ctx.tenantId)
        .order('name');
      if (error) throw error;
      const csv = toCsv([...SERVICE_CSV_HEADERS], (data ?? []) as any);
      downloadCsv(`${ctx.tenant.slug}-services.csv`, csv);
      toast({ title: 'Exported services', description: `${data?.length ?? 0} rows.` });
    } catch (err: any) {
      toast({ title: 'Export failed', description: err.message, variant: 'destructive' });
    } finally {
      setExporting(null);
    }
  }

  async function exportCustomers() {
    if (!ctx) return;
    setExporting('customers');
    try {
      const { data, error } = await supabase
        .from('bookings')
        .select('user_id, profile:profiles(id, full_name, phone, loyalty_points, created_at)')
        .eq('tenant_id', ctx.tenantId);
      if (error) throw error;
      const seen = new Map<string, any>();
      for (const b of (data ?? []) as any[]) {
        const p = b.profile;
        if (!p) continue;
        if (!seen.has(p.id)) seen.set(p.id, p);
      }
      const rows = Array.from(seen.values()).map((p) => ({
        id: p.id,
        full_name: p.full_name ?? '',
        phone: p.phone ?? '',
        loyalty_points: p.loyalty_points ?? 0,
        created_at: p.created_at ?? '',
      }));
      const csv = toCsv(['id', 'full_name', 'phone', 'loyalty_points', 'created_at'], rows);
      downloadCsv(`${ctx.tenant.slug}-customers.csv`, csv);
      toast({ title: 'Exported customers', description: `${rows.length} rows.` });
    } catch (err: any) {
      toast({ title: 'Export failed', description: err.message, variant: 'destructive' });
    } finally {
      setExporting(null);
    }
  }

  async function exportBookings() {
    if (!ctx) return;
    setExporting('bookings');
    try {
      const { data, error } = await supabase
        .from('bookings')
        .select(`
          id, booking_date, time_slot, status, total_price, notes, created_at,
          service:services(name),
          staff:staff(full_name),
          profile:profiles(full_name, phone)
        `)
        .eq('tenant_id', ctx.tenantId)
        .order('booking_date', { ascending: false })
        .limit(5000);
      if (error) throw error;
      const rows = ((data ?? []) as any[]).map((b) => ({
        id: b.id,
        date: b.booking_date,
        time: b.time_slot,
        status: b.status,
        service: b.service?.name ?? '',
        staff: b.staff?.full_name ?? '',
        customer: b.profile?.full_name ?? '',
        customer_phone: b.profile?.phone ?? '',
        total_price: b.total_price ?? 0,
        notes: b.notes ?? '',
        created_at: b.created_at,
      }));
      const csv = toCsv(['id', 'date', 'time', 'status', 'service', 'staff', 'customer', 'customer_phone', 'total_price', 'notes', 'created_at'], rows);
      downloadCsv(`${ctx.tenant.slug}-bookings.csv`, csv);
      toast({ title: 'Exported bookings', description: `${rows.length} rows.` });
    } catch (err: any) {
      toast({ title: 'Export failed', description: err.message, variant: 'destructive' });
    } finally {
      setExporting(null);
    }
  }

  async function importServices(file: File) {
    if (!ctx) return;
    setImporting(true);
    setImportStats(null);
    const stats: ImportStats = { inserted: 0, updated: 0, skipped: 0, errors: [] };
    try {
      const text = await file.text();
      const rows = parseCsv(text);
      if (rows.length === 0) {
        toast({ title: 'Empty CSV', description: 'No data rows found.', variant: 'destructive' });
        setImporting(false);
        return;
      }
      const { data: existing } = await supabase
        .from('services')
        .select('id, name')
        .eq('tenant_id', ctx.tenantId);
      const byName = new Map<string, string>();
      for (const r of (existing ?? []) as any[]) byName.set(r.name.toLowerCase().trim(), r.id);

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNum = i + 2;
        const name = (row.name ?? '').trim();
        if (!name) { stats.skipped += 1; stats.errors.push(`Row ${rowNum}: missing name`); continue; }
        const duration = parseInt(row.duration_minutes || '0', 10);
        const price = parseFloat(row.price || '0');
        if (!(duration > 0)) { stats.skipped += 1; stats.errors.push(`Row ${rowNum}: duration_minutes must be > 0`); continue; }
        if (!(price >= 0)) { stats.skipped += 1; stats.errors.push(`Row ${rowNum}: price must be ≥ 0`); continue; }
        const online = /^(true|1|yes|y)$/i.test(row.online_booking_enabled ?? 'true');
        const payload: Record<string, unknown> = {
          tenant_id: ctx.tenantId,
          branch_id: ctx.branchId ?? null,
          name,
          category: row.category?.trim() || null,
          duration_minutes: duration,
          price,
          description: row.description?.trim() || null,
          online_booking_enabled: online,
        };
        const existingId = byName.get(name.toLowerCase());
        if (existingId) {
          const { error } = await supabase.from('services').update(payload).eq('id', existingId).eq('tenant_id', ctx.tenantId);
          if (error) { stats.errors.push(`Row ${rowNum}: ${error.message}`); stats.skipped += 1; continue; }
          stats.updated += 1;
        } else {
          const { error } = await supabase.from('services').insert(payload);
          if (error) { stats.errors.push(`Row ${rowNum}: ${error.message}`); stats.skipped += 1; continue; }
          stats.inserted += 1;
        }
      }
      await writeAudit({
        tenantId: ctx.tenantId,
        action: 'services.import',
        entityType: 'services',
        entityId: ctx.tenantId,
        after: { inserted: stats.inserted, updated: stats.updated, skipped: stats.skipped },
      });
      setImportStats(stats);
      toast({ title: 'Import complete', description: `${stats.inserted} inserted, ${stats.updated} updated, ${stats.skipped} skipped.` });
    } catch (err: any) {
      toast({ title: 'Import failed', description: err.message, variant: 'destructive' });
    } finally {
      setImporting(false);
    }
  }

  const exports = [
    { key: 'services', label: 'Services', icon: FileSpreadsheet, description: `Everything in your catalog for ${ctx.tenant.name}.`, action: exportServices },
    { key: 'customers', label: 'Customers', icon: FileSpreadsheet, description: 'All customers with at least one booking here.', action: exportCustomers },
    { key: 'bookings', label: 'Bookings', icon: FileSpreadsheet, description: 'Up to the last 5,000 bookings with customer + staff.', action: exportBookings },
  ];

  return (
    <div className="p-8 max-w-4xl">
      <header className="mb-6">
        <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Migration</p>
        <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Import &amp; export data</h1>
        <p className="text-sm text-neutral-500 mt-1">Bring in your existing customer list and catalog, or take a full CSV backup of what&apos;s here.</p>
      </header>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6 mb-6">
        <h2 className="text-sm font-semibold text-neutral-900 mb-4">Export</h2>
        <div className="grid md:grid-cols-3 gap-3">
          {exports.map((e) => {
            const Icon = e.icon;
            const busy = exporting === e.key;
            return (
              <button
                key={e.key}
                onClick={e.action}
                disabled={busy}
                className="text-left rounded-xl border border-neutral-200 p-4 hover:border-neutral-300 hover:shadow-sm transition disabled:opacity-60"
              >
                <div className="flex items-center gap-2 mb-2">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin text-neutral-500" /> : <Icon className="w-4 h-4 text-neutral-500" />}
                  <p className="text-sm font-medium text-neutral-900">{e.label}</p>
                </div>
                <p className="text-xs text-neutral-500 leading-relaxed">{e.description}</p>
                <p className="mt-3 inline-flex items-center gap-1 text-xs text-neutral-900">
                  <Download className="w-3 h-3" /> Download CSV
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl bg-white border border-neutral-200 p-6">
        <h2 className="text-sm font-semibold text-neutral-900 mb-1">Import services</h2>
        <p className="text-xs text-neutral-500 mb-4">
          Upload a CSV with columns: <span className="font-mono">{SERVICE_CSV_HEADERS.join(', ')}</span>. Rows matching an existing service name are updated; new names are added to your current branch.
        </p>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-neutral-900 border border-neutral-200 rounded-lg px-3 py-2 hover:bg-neutral-50 transition">
            {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {importing ? 'Importing…' : 'Choose CSV'}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              disabled={importing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importServices(f);
                e.target.value = '';
              }}
            />
          </label>
          <Button variant="ghost" onClick={() => {
            const csv = toCsv([...SERVICE_CSV_HEADERS], [
              { name: 'Sample massage', category: 'Massage', duration_minutes: 60, price: 90, description: '60-minute Swedish massage.', online_booking_enabled: true },
            ]);
            downloadCsv('services-template.csv', csv);
          }}>
            Download template
          </Button>
        </div>

        {importStats && (
          <div className="mt-5 rounded-xl border border-neutral-200 p-4 space-y-3">
            <div className="flex items-center gap-6 text-sm">
              <span className="inline-flex items-center gap-1.5 text-emerald-700"><CheckCircle2 className="w-4 h-4" /> {importStats.inserted} inserted</span>
              <span className="inline-flex items-center gap-1.5 text-sky-700"><CheckCircle2 className="w-4 h-4" /> {importStats.updated} updated</span>
              {importStats.skipped > 0 && (
                <span className="inline-flex items-center gap-1.5 text-amber-700"><AlertTriangle className="w-4 h-4" /> {importStats.skipped} skipped</span>
              )}
            </div>
            {importStats.errors.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-widest text-neutral-500 mb-1">Issues</p>
                <ul className="text-xs text-neutral-600 space-y-0.5 max-h-40 overflow-y-auto font-mono">
                  {importStats.errors.slice(0, 20).map((e, i) => <li key={i}>· {e}</li>)}
                  {importStats.errors.length > 20 && <li className="text-neutral-400">…and {importStats.errors.length - 20} more</li>}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {ctx && <AuditLogSection tenantId={ctx.tenantId} />}
    </div>
  );
}

interface AuditRow {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  profile_id: string | null;
  after_data: any;
  before_data: any;
  reason: string | null;
  created_at: string;
}

function AuditLogSection({ tenantId }: { tenantId: string }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [profileNames, setProfileNames] = useState<Map<string, string>>(new Map());
  const [filter, setFilter] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    setRefreshing(true);
    const { data } = await supabase
      .from('audit_logs')
      .select('id, action, entity_type, entity_id, profile_id, after_data, before_data, reason, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    const list = (data ?? []) as AuditRow[];
    setRows(list);
    const ids = Array.from(new Set(list.map((r) => r.profile_id).filter(Boolean))) as string[];
    if (ids.length > 0) {
      const { data: profs } = await supabase.from('profiles').select('id, full_name').in('id', ids);
      const map = new Map<string, string>();
      for (const p of (profs ?? []) as { id: string; full_name: string | null }[]) {
        map.set(p.id, p.full_name ?? p.id.slice(0, 8));
      }
      setProfileNames(map);
    }
    setRefreshing(false);
  }

  useEffect(() => { load(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [tenantId]);

  const filtered = (rows ?? []).filter((r) => {
    if (!filter) return true;
    const q = filter.toLowerCase();
    return (
      r.action.toLowerCase().includes(q) ||
      (r.entity_type ?? '').toLowerCase().includes(q) ||
      (r.entity_id ?? '').toLowerCase().includes(q)
    );
  });

  function actionTone(action: string): string {
    if (action.includes('delete') || action.includes('cancel')) return 'text-red-700 bg-red-50 border-red-200';
    if (action.includes('create') || action.includes('insert') || action.includes('add')) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    if (action.includes('refund') || action.includes('void')) return 'text-amber-700 bg-amber-50 border-amber-200';
    return 'text-neutral-700 bg-neutral-100 border-neutral-200';
  }

  function exportCsv() {
    const csv = toCsv(
      ['created_at', 'action', 'entity_type', 'entity_id', 'actor', 'reason'],
      filtered.map((r) => ({
        created_at: r.created_at,
        action: r.action,
        entity_type: r.entity_type ?? '',
        entity_id: r.entity_id ?? '',
        actor: r.profile_id ? profileNames.get(r.profile_id) ?? r.profile_id : '',
        reason: r.reason ?? '',
      })),
    );
    downloadCsv(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  }

  return (
    <section className="rounded-2xl bg-white border border-neutral-200 overflow-hidden">
      <div className="px-6 py-5 border-b border-neutral-200 flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Audit log</h2>
          <p className="text-xs text-neutral-500 mt-0.5">Every write recorded through the app. Newest first, latest 200 shown.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter action or entity"
            className="text-xs rounded-md border border-neutral-200 px-3 py-1.5 h-8 w-64"
          />
          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-neutral-200 hover:bg-neutral-50 disabled:opacity-40"
          >
            <Download className="w-3 h-3" /> Export
          </button>
          <button
            type="button"
            onClick={load}
            disabled={refreshing}
            className="text-xs text-neutral-500 hover:text-neutral-900 disabled:opacity-40"
          >
            {refreshing ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>
      {rows === null ? (
        <div className="p-8 text-center text-sm text-neutral-500"><Loader2 className="w-4 h-4 animate-spin inline-block mr-2" /> Loading log…</div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center text-sm text-neutral-500">
          {rows.length === 0 ? 'No audit entries yet. Every create, update, and delete will appear here.' : 'No matches for that filter.'}
        </div>
      ) : (
        <div className="max-h-[520px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-neutral-50 sticky top-0">
              <tr className="text-[10px] uppercase tracking-widest text-neutral-500">
                <th className="text-left px-5 py-2 font-medium">When</th>
                <th className="text-left px-3 py-2 font-medium">Actor</th>
                <th className="text-left px-3 py-2 font-medium">Action</th>
                <th className="text-left px-3 py-2 font-medium">Entity</th>
                <th className="text-left px-5 py-2 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const detail = r.reason
                  ?? (r.after_data ? JSON.stringify(r.after_data).slice(0, 140) : (r.before_data ? JSON.stringify(r.before_data).slice(0, 140) : ''));
                return (
                  <tr key={r.id} className="border-t border-neutral-50 hover:bg-neutral-50/40 transition align-top">
                    <td className="px-5 py-2 text-neutral-600 tabular-nums whitespace-nowrap">{new Date(r.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="px-3 py-2 text-neutral-700 truncate max-w-[160px]">{r.profile_id ? profileNames.get(r.profile_id) ?? r.profile_id.slice(0, 8) : 'System'}</td>
                    <td className="px-3 py-2"><span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] uppercase tracking-widest ${actionTone(r.action)}`}>{r.action}</span></td>
                    <td className="px-3 py-2 text-neutral-600">
                      <div className="uppercase tracking-widest text-[10px] text-neutral-500">{r.entity_type ?? '—'}</div>
                      {r.entity_id && <div className="text-[10px] font-mono text-neutral-400 truncate max-w-[160px]">{r.entity_id.slice(0, 12)}</div>}
                    </td>
                    <td className="px-5 py-2 text-neutral-600 font-mono text-[11px] break-all">{detail}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
