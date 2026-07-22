'use client';

import { useEffect, useState, useCallback } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Booking, Service } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Calendar, Clock, Search, MoreVertical, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';

interface EnrichedBooking extends Booking {
  service: Service;
  customerName: string;
}

type StatusFilter = 'all' | 'confirmed' | 'completed' | 'cancelled';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All Statuses' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState<EnrichedBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    const { data: bData } = await supabase
      .from('bookings')
      .select('*, service:services(*)')
      .order('booking_date', { ascending: false })
      .order('time_slot', { ascending: true });

    const { data: profilesData } = await supabase
      .from('profiles')
      .select('id, full_name');

    const profileMap = new Map((profilesData ?? []).map((p) => [p.id, p.full_name ?? 'Guest']));

    const enriched: EnrichedBooking[] = (bData ?? []).map((b) => ({
      ...b,
      customerName: profileMap.get(b.user_id) ?? 'Guest',
    })) as EnrichedBooking[];

    setBookings(enriched);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function updateStatus(id: string, status: 'confirmed' | 'completed' | 'cancelled') {
    const { error } = await supabase.from('bookings').update({ status }).eq('id', id);
    if (error) {
      toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
    } else {
      setBookings((prev) => prev.map((b) => b.id === id ? { ...b, status } : b));
      toast({ title: 'Status updated', description: `Booking marked as ${status}.` });
    }
  }

  const filtered = bookings.filter((b) => {
    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
    const q = search.toLowerCase();
    const matchesSearch = !q || b.customerName.toLowerCase().includes(q) || b.service?.name?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const statusStyle: Record<string, string> = {
    confirmed: 'bg-green-100 text-green-700',
    completed: 'bg-blue-100 text-blue-700',
    cancelled: 'bg-red-100 text-red-700',
  };

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Bookings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {loading ? '...' : `${filtered.length} booking${filtered.length !== 1 ? 's' : ''}`}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search customer or service..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        {/* Header */}
        <div className="hidden md:grid grid-cols-[1fr_1fr_140px_100px_90px_40px] gap-4 px-5 py-3 border-b border-border bg-secondary/30">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Customer</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Treatment</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date &amp; Time</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Total</span>
          <span />
        </div>

        {loading ? (
          <div className="p-5 space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-24 ml-auto" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">No bookings found.</div>
        ) : (
          <div className="divide-y divide-border">
            {filtered.map((b) => (
              <div
                key={b.id}
                className="grid grid-cols-1 md:grid-cols-[1fr_1fr_140px_100px_90px_40px] gap-2 md:gap-4 px-5 py-3.5 hover:bg-secondary/20 transition-colors items-center"
              >
                {/* Customer */}
                <div>
                  <p className="text-sm font-medium text-foreground">{b.customerName}</p>
                  <p className="text-xs text-muted-foreground md:hidden">{b.service?.name}</p>
                </div>

                {/* Service */}
                <p className="hidden md:block text-sm text-muted-foreground">{b.service?.name}</p>

                {/* Date/Time */}
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {format(parseISO(b.booking_date), 'MMM d, yyyy')}
                  </span>
                  <span className="flex items-center gap-1 md:hidden lg:flex">
                    <Clock className="w-3 h-3" />
                    {b.time_slot}
                  </span>
                </div>

                {/* Status */}
                <span className={`inline-flex w-fit text-xs font-medium px-2 py-0.5 rounded-full ${statusStyle[b.status] ?? ''}`}>
                  {b.status.charAt(0).toUpperCase() + b.status.slice(1)}
                </span>

                {/* Price */}
                <p className="text-sm font-semibold text-foreground">${Number(b.total_price).toFixed(2)}</p>

                {/* Actions */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7">
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => updateStatus(b.id, 'completed')}
                      disabled={b.status === 'completed'}
                      className="gap-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-500" />
                      Mark Completed
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => updateStatus(b.id, 'confirmed')}
                      disabled={b.status === 'confirmed'}
                      className="gap-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                      Mark Confirmed
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => updateStatus(b.id, 'cancelled')}
                      disabled={b.status === 'cancelled'}
                      className="gap-2 text-destructive focus:text-destructive"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel Booking
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
