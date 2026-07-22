'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { Search, Calendar, MoreVertical, CheckCircle2, XCircle, UserX, RotateCcw, Wand2, RefreshCw, Download } from 'lucide-react';
import { toCsv, downloadCsv } from '@/lib/csv';

type BookingStatus = 'confirmed' | 'completed' | 'cancelled' | 'no_show';

interface Row {
  id: string;
  status: BookingStatus;
  booking_date: string;
  time_slot: string;
  total_price: number | null;
  user_id: string | null;
  staff_id: string | null;
  service: { name: string; duration_minutes: number | null } | null;
}

interface ProfileLite {
  id: string;
  full_name: string | null;
  email: string | null;
}

interface StaffLite {
  id: string;
  name: string | null;
}

const STATUSES: { key: 'all' | BookingStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'completed', label: 'Completed' },
  { key: 'no_show', label: 'No-show' },
  { key: 'cancelled', label: 'Cancelled' },
];

const statusTone: Record<BookingStatus, string> = {
  confirmed: 'text-emerald-700 bg-emerald-50 border-emerald-100',
  completed: 'text-sky-700 bg-sky-50 border-sky-100',
  no_show: 'text-amber-700 bg-amber-50 border-amber-100',
  cancelled: 'text-red-700 bg-red-50 border-red-100',
};

export default function TenantBookingsPage() {
  const { ctx } = useTenant();
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [profiles, setProfiles] = useState<Map<string, ProfileLite>>(new Map());
  const [staff, setStaff] = useState<Map<string, StaffLite>>(new Map());
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [finalizing, setFinalizing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ctx) return;
    let query = supabase
      .from('bookings')
      .select('id, status, booking_date, time_slot, total_price, user_id, staff_id, branch_id, service:services(name, duration_minutes)')
      .eq('tenant_id', ctx.tenantId);
    if (ctx.branchId) query = query.eq('branch_id', ctx.branchId);
    const { data, error } = await query
      .order('booking_date', { ascending: false })
      .order('time_slot', { ascending: false })
      .limit(300);
    if (error) {
      toast({ title: 'Could not load bookings', description: error.message, variant: 'destructive' });
      setRows([]);
      return;
    }
    const bs = (data ?? []) as unknown as Row[];
    setRows(bs);

    const userIds = Array.from(new Set(bs.map((b) => b.user_id).filter(Boolean))) as string[];
    const staffIds = Array.from(new Set(bs.map((b) => b.staff_id).filter(Boolean))) as string[];
    if (userIds.length > 0) {
      const { data: p } = await supabase.from('profiles').select('id, full_name, email').in('id', userIds);
      setProfiles(new Map((p ?? []).map((r) => [r.id, r as ProfileLite])));
    } else {
      setProfiles(new Map());
    }
    if (staffIds.length > 0) {
      const { data: s } = await supabase.from('staff').select('id, name').in('id', staffIds);
      setStaff(new Map((s ?? []).map((r) => [r.id, r as StaffLite])));
    } else {
      setStaff(new Map());
    }
  }, [ctx, toast]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      const p = r.user_id ? profiles.get(r.user_id) : null;
      const st = r.staff_id ? staff.get(r.staff_id) : null;
      return (
        (p?.full_name ?? '').toLowerCase().includes(q) ||
        (p?.email ?? '').toLowerCase().includes(q) ||
        (r.service?.name ?? '').toLowerCase().includes(q) ||
        (st?.name ?? '').toLowerCase().includes(q) ||
        r.id.slice(0, 8).includes(q)
      );
    });
  }, [rows, query, statusFilter, profiles, staff]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0, confirmed: 0, completed: 0, no_show: 0, cancelled: 0 };
    for (const r of rows ?? []) { c.all += 1; c[r.status] = (c[r.status] ?? 0) + 1; }
    return c;
  }, [rows]);

  async function updateStatus(row: Row, next: BookingStatus) {
    if (!ctx) return;
    setBusyId(row.id);
    const { error } = await supabase
      .from('bookings')
      .update({ status: next })
      .eq('id', row.id)
      .eq('tenant_id', ctx.tenantId);
    setBusyId(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
      return;
    }
    setRows((prev) => (prev ?? []).map((r) => (r.id === row.id ? { ...r, status: next } : r)));
    toast({
      title: next === 'no_show' ? 'Marked no-show' : next === 'completed' ? 'Marked completed' : next === 'cancelled' ? 'Booking cancelled' : 'Reopened booking',
      description: next === 'cancelled' || next === 'no_show'
        ? 'Waitlist will be auto-notified if anyone is waiting.'
        : undefined,
    });
  }

  async function finalizePast() {
    if (!ctx) return;
    setFinalizing(true);
    const { data, error } = await supabase.rpc('finalize_stale_bookings', { p_tenant_id: ctx.tenantId });
    setFinalizing(false);
    if (error) {
      toast({ title: 'Finalize failed', description: error.message, variant: 'destructive' });
      return;
    }
    const n = Number(data ?? 0);
    toast({
      title: n > 0 ? `Finalized ${n} booking${n === 1 ? '' : 's'}` : 'Nothing to finalize',
      description: n > 0 ? 'Past confirmed bookings were moved to Completed.' : 'All past bookings already have a final status.',
    });
    if (n > 0) await load();
  }

  function exportCsv() {
    if (!ctx) return;
    const rows = filtered.map((r) => {
      const p = r.user_id ? profiles.get(r.user_id) : null;
      const st = r.staff_id ? staff.get(r.staff_id) : null;
      return {
        id: r.id,
        booking_date: r.booking_date,
        time_slot: r.time_slot,
        status: r.status,
        customer_name: p?.full_name ?? '',
        customer_email: p?.email ?? '',
        service: r.service?.name ?? '',
        staff: st?.name ?? '',
        total_price: r.total_price == null ? '' : Number(r.total_price).toFixed(2),
        currency: ctx.tenant.default_currency ?? 'USD',
      };
    });
    const headers = ['id','booking_date','time_slot','status','customer_name','customer_email','service','staff','total_price','currency'];
    const csv = toCsv(headers, rows);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`${ctx.tenant.slug}-bookings-${stamp}.csv`, csv);
    toast({ title: 'CSV downloaded', description: `${rows.length} row${rows.length === 1 ? '' : 's'} exported.` });
  }

  if (!ctx || !rows) {
    return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;
  }

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Operations</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Bookings</h1>
          <p className="text-sm text-neutral-600 mt-1">Last 300 bookings for {ctx.tenant.name}.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0} className="gap-1.5">
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={finalizePast} disabled={finalizing} className="gap-1.5">
            <Wand2 className="w-3.5 h-3.5" />
            {finalizing ? 'Finalizing…' : 'Finalize past'}
          </Button>
        </div>
      </header>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <Input
            placeholder="Search customer, staff, service"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s.key}
              onClick={() => setStatusFilter(s.key)}
              className={`text-xs uppercase tracking-widest px-3 py-1.5 rounded-full border transition inline-flex items-center gap-2 ${
                statusFilter === s.key ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400'
              }`}
            >
              {s.label}
              <span className={`text-[10px] tabular-nums ${statusFilter === s.key ? 'text-white/70' : 'text-neutral-400'}`}>{counts[s.key] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 p-16 text-center bg-white">
          <Calendar className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">No bookings match the current filter.</p>
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-white border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Customer</th>
                <th className="text-left px-5 py-3 font-medium">Service</th>
                <th className="text-left px-5 py-3 font-medium">Staff</th>
                <th className="text-left px-5 py-3 font-medium">When</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
                <th className="text-right px-5 py-3 font-medium">Total</th>
                <th className="px-5 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const p = r.user_id ? profiles.get(r.user_id) : null;
                const st = r.staff_id ? staff.get(r.staff_id) : null;
                const currency = ctx.tenant.default_currency ?? 'USD';
                return (
                  <tr key={r.id} className="border-t border-neutral-100 hover:bg-neutral-50 transition">
                    <td className="px-5 py-3">
                      <p className="text-neutral-900 font-medium">{p?.full_name || p?.email || 'Guest'}</p>
                      <p className="text-[11px] text-neutral-500 font-mono uppercase">{r.id.slice(0, 8)}</p>
                    </td>
                    <td className="px-5 py-3 text-neutral-700">{r.service?.name ?? '—'}</td>
                    <td className="px-5 py-3 text-neutral-700">{st?.name ?? '—'}</td>
                    <td className="px-5 py-3 text-neutral-700 whitespace-nowrap tabular-nums text-xs">
                      {r.booking_date} · {r.time_slot}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`inline-block text-[10px] uppercase tracking-widest rounded-full px-2 py-0.5 border ${statusTone[r.status]}`}>
                        {r.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-neutral-900">
                      {r.total_price != null ? `${currency} ${Number(r.total_price).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={busyId === r.id}>
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => updateStatus(r, 'completed')}
                            disabled={r.status === 'completed'}
                            className="gap-2"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-sky-500" />
                            Mark completed
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => updateStatus(r, 'no_show')}
                            disabled={r.status === 'no_show' || r.status === 'cancelled'}
                            className="gap-2"
                          >
                            <UserX className="w-3.5 h-3.5 text-amber-500" />
                            Mark no-show
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => updateStatus(r, 'confirmed')}
                            disabled={r.status === 'confirmed'}
                            className="gap-2"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-emerald-500" />
                            Reopen (Confirmed)
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => updateStatus(r, 'cancelled')}
                            disabled={r.status === 'cancelled'}
                            className="gap-2 text-destructive focus:text-destructive"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancel booking
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
