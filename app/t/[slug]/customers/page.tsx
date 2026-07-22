'use client';

import { useEffect, useMemo, useState } from 'react';
import { toCsv, downloadCsv } from '@/lib/csv';
import { useTenant } from '@/context/tenant-context';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Search, Users, Mail, Phone, Calendar, Download } from 'lucide-react';

interface BookingRow {
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  total_amount: number;
  booking_date: string;
  status: string;
}

interface Customer {
  key: string;
  name: string;
  email: string | null;
  phone: string | null;
  bookings: number;
  spend: number;
  lastBooking: string | null;
}

function customerKey(r: BookingRow): string | null {
  const email = r.customer_email?.trim().toLowerCase();
  const phone = r.customer_phone?.trim();
  return email || phone || null;
}

export default function TenantCustomersPage() {
  const { ctx } = useTenant();
  const [rows, setRows] = useState<BookingRow[] | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!ctx) return;
    (async () => {
      let q = supabase
        .from('bookings')
        .select('customer_name, customer_email, customer_phone, total_amount, booking_date, status')
        .eq('tenant_id', ctx.tenantId)
        .order('booking_date', { ascending: false })
        .limit(2000);
      if (ctx.branchId) q = q.eq('branch_id', ctx.branchId);
      const { data } = await q;
      setRows((data ?? []) as BookingRow[]);
    })();
  }, [ctx?.tenantId, ctx?.branchId]);

  const customers = useMemo<Customer[]>(() => {
    if (!rows) return [];
    const map = new Map<string, Customer>();
    for (const r of rows) {
      const k = customerKey(r);
      if (!k) continue;
      const existing = map.get(k);
      const spendable = ['completed', 'confirmed'].includes(r.status) ? Number(r.total_amount) : 0;
      if (existing) {
        existing.bookings += 1;
        existing.spend += spendable;
        if (!existing.lastBooking || r.booking_date > existing.lastBooking) existing.lastBooking = r.booking_date;
      } else {
        map.set(k, {
          key: k,
          name: r.customer_name,
          email: r.customer_email,
          phone: r.customer_phone,
          bookings: 1,
          spend: spendable,
          lastBooking: r.booking_date,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.bookings - a.bookings || (b.lastBooking ?? '').localeCompare(a.lastBooking ?? ''));
  }, [rows]);

  if (!ctx || !rows) return <div className="p-8"><Skeleton className="h-96 rounded-2xl" /></div>;

  const filtered = customers.filter((c) =>
    !query ||
    c.name.toLowerCase().includes(query.toLowerCase()) ||
    (c.email ?? '').toLowerCase().includes(query.toLowerCase()) ||
    (c.phone ?? '').includes(query),
  );

  const currencyFmt = new Intl.NumberFormat(undefined, { style: 'currency', currency: ctx.tenant.default_currency || 'USD' });

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">Directory</p>
          <h1 className="text-2xl font-semibold text-neutral-900 mt-1">Customers</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Aggregated from bookings for {ctx.branch?.name ?? ctx.tenant.name}. {customers.length} unique contact{customers.length === 1 ? '' : 's'}.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input placeholder="Search name, email, phone" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
          </div>
          <button
            type="button"
            onClick={() => {
              const csv = toCsv(
                ['name', 'email', 'phone', 'visits', 'last_visit', 'total_spend'],
                filtered.map((c) => ({
                  name: c.name,
                  email: c.email ?? '',
                  phone: c.phone ?? '',
                  visits: c.bookings,
                  last_visit: c.lastBooking ? new Date(c.lastBooking).toISOString().slice(0, 10) : '',
                  total_spend: c.spend.toFixed(2),
                })),
              );
              downloadCsv(`customers-${ctx?.tenant.slug ?? 'export'}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
            }}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-md border border-neutral-200 hover:bg-neutral-50 text-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-white p-16 text-center">
          <Users className="w-6 h-6 text-neutral-400 mx-auto" />
          <p className="text-sm text-neutral-600 mt-3">No customers to show yet. Customers are added automatically as bookings come in.</p>
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-white border border-neutral-200">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-neutral-500 border-b border-neutral-200">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Customer</th>
                <th className="text-left px-5 py-3 font-medium">Contact</th>
                <th className="text-right px-5 py-3 font-medium">Bookings</th>
                <th className="text-right px-5 py-3 font-medium">Spend</th>
                <th className="text-right px-5 py-3 font-medium">Last visit</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.key} className="border-t border-neutral-100 hover:bg-neutral-50 transition">
                  <td className="px-5 py-3">
                    <p className="text-neutral-900 font-medium">{c.name}</p>
                  </td>
                  <td className="px-5 py-3">
                    <div className="text-xs text-neutral-500 space-y-0.5">
                      {c.email && <p className="inline-flex items-center gap-1"><Mail className="w-3 h-3" /> {c.email}</p>}
                      {c.phone && <p className="inline-flex items-center gap-1"><Phone className="w-3 h-3" /> {c.phone}</p>}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums text-neutral-900">{c.bookings}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-neutral-900">{currencyFmt.format(c.spend)}</td>
                  <td className="px-5 py-3 text-right text-xs text-neutral-500 tabular-nums">
                    <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> {c.lastBooking ?? '—'}</span>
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
