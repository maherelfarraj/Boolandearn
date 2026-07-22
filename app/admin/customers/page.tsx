'use client';

import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Profile } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Search, Star, ShieldCheck, RefreshCw, UserCheck, Phone, ExternalLink } from 'lucide-react';

interface CustomerRow extends Profile {
  bookingCount: number;
  totalSpent: number;
  lastBookingDate: string | null;
}

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const { toast } = useToast();

  async function load() {
    setLoading(true);
    const [{ data: profiles }, { data: bookings }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('bookings').select('user_id, total_price, booking_date').in('status', ['confirmed', 'completed']),
    ]);

    const statsMap = new Map<string, { count: number; total: number; lastDate: string | null }>();

    for (const b of bookings ?? []) {
      const prev = statsMap.get(b.user_id) ?? { count: 0, total: 0, lastDate: null };
      statsMap.set(b.user_id, {
        count: prev.count + 1,
        total: prev.total + Number(b.total_price),
        lastDate:
          !prev.lastDate || b.booking_date > prev.lastDate ? b.booking_date : prev.lastDate,
      });
    }

    const rows: CustomerRow[] = (profiles ?? []).map((p) => {
      const stats = statsMap.get(p.id) ?? { count: 0, total: 0, lastDate: null };
      return { ...p, bookingCount: stats.count, totalSpent: stats.total, lastBookingDate: stats.lastDate };
    });

    setCustomers(rows);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function toggleAdmin(customer: CustomerRow) {
    const next = !customer.is_admin;
    const { error } = await supabase.from('profiles').update({ is_admin: next }).eq('id', customer.id);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
    } else {
      setCustomers((prev) => prev.map((c) => c.id === customer.id ? { ...c, is_admin: next } : c));
      toast({ title: next ? 'Admin access granted' : 'Admin access removed' });
    }
  }

  const filtered = customers.filter((c) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (c.full_name ?? '').toLowerCase().includes(q) || (c.phone ?? '').includes(q);
  });

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Customers</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {loading ? '...' : `${filtered.length} registered member${filtered.length !== 1 ? 's' : ''}`}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <SummaryCard
          label="Total Members"
          value={loading ? '...' : customers.length.toString()}
          icon={<UserCheck className="w-4 h-4 text-blue-500" />}
          bg="bg-blue-50"
        />
        <SummaryCard
          label="With Bookings"
          value={loading ? '...' : customers.filter((c) => c.bookingCount > 0).length.toString()}
          icon={<Star className="w-4 h-4 text-amber-500" />}
          bg="bg-amber-50"
        />
        <SummaryCard
          label="Admins"
          value={loading ? '...' : customers.filter((c) => c.is_admin).length.toString()}
          icon={<ShieldCheck className="w-4 h-4 text-green-500" />}
          bg="bg-green-50"
        />
      </div>

      {/* Search */}
      <div className="relative max-w-sm mb-5">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by name or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        {/* Header */}
        <div className="hidden md:grid grid-cols-[1fr_120px_100px_100px_120px_80px] gap-4 px-5 py-3 border-b border-border bg-secondary/30">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Customer</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Joined</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Bookings</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Spent</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Loyalty Pts</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Role</span>        </div>

        {loading ? (
          <div className="p-5 space-y-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-16 ml-auto" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">No customers found.</div>
        ) : (
          <div className="divide-y divide-border">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="grid grid-cols-1 md:grid-cols-[1fr_120px_100px_100px_120px_80px] gap-2 md:gap-4 px-5 py-4 hover:bg-secondary/20 transition-colors items-center"
              >
                {/* Name + phone */}
                <div>
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-accent/10 flex items-center justify-center text-xs font-semibold text-accent shrink-0">
                      {(c.full_name ?? 'G')[0].toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{c.full_name ?? 'Unknown'}</p>
                      {c.phone && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Phone className="w-2.5 h-2.5" />{c.phone}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Joined */}
                <p className="text-xs text-muted-foreground">{format(parseISO(c.created_at), 'MMM d, yyyy')}</p>

                {/* Bookings */}
                <p className="text-sm font-medium text-foreground">{c.bookingCount}</p>

                {/* Spent */}
                <p className="text-sm font-medium text-foreground">${c.totalSpent.toFixed(0)}</p>

                {/* Loyalty */}
                <div className="flex items-center gap-1 text-sm font-medium">
                  <Star className="w-3.5 h-3.5 text-accent fill-accent" />
                  {(c.loyalty_points ?? 0).toLocaleString()}
                </div>

                {/* Role toggle */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleAdmin(c)}
                    title={c.is_admin ? 'Remove admin access' : 'Grant admin access'}
                    className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full transition-colors ${
                      c.is_admin
                        ? 'bg-green-100 text-green-700 hover:bg-green-200'
                        : 'bg-secondary text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {c.is_admin ? 'Admin' : 'User'}
                  </button>
                  <Link href={`/admin/customers/${c.id}`} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="View details">
                    <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  bg,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  bg: string;
}) {
  return (
    <div className="bg-card border border-border rounded-2xl p-5">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${bg}`}>{icon}</div>
      </div>
      <p className="text-2xl font-bold text-foreground">{value}</p>
    </div>
  );
}
