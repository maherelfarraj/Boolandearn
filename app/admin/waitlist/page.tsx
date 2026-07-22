'use client';

import { useEffect, useState, useCallback } from 'react';
import { format, parseISO, startOfToday } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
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
import { Calendar, Clock, Bell, BellOff, Trash2, RefreshCw, MoreVertical, Users } from 'lucide-react';

interface WaitlistEntry {
  id: string;
  user_id: string;
  service_id: string;
  booking_date: string;
  time_slot: string;
  notified_at: string | null;
  created_at: string;
  service: { name: string } | null;
  customerName: string;
}

type StatusFilter = 'all' | 'pending' | 'notified';

export default function AdminWaitlistPage() {
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const { toast } = useToast();
  const today = startOfToday();

  const load = useCallback(async () => {
    setLoading(true);
    const { data: wData } = await supabase
      .from('waitlist')
      .select('*, service:services(name)')
      .order('booking_date', { ascending: true })
      .order('time_slot', { ascending: true });

    if (!wData) { setLoading(false); return; }

    const userIds = Array.from(new Set(wData.map((w) => w.user_id)));
    const { data: profileData } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', userIds);

    const profileMap = new Map((profileData ?? []).map((p) => [p.id, p.full_name ?? 'Guest']));

    const enriched: WaitlistEntry[] = wData.map((w) => ({
      ...w,
      service: Array.isArray(w.service) ? w.service[0] ?? null : w.service,
      customerName: profileMap.get(w.user_id) ?? 'Guest',
    }));

    setEntries(enriched);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function markNotified(id: string) {
    const notifiedAt = new Date().toISOString();
    const { error } = await supabase.from('waitlist').update({ notified_at: notifiedAt }).eq('id', id);
    if (error) { toast({ title: 'Failed', description: error.message, variant: 'destructive' }); }
    else { setEntries((prev) => prev.map((e) => e.id === id ? { ...e, notified_at: notifiedAt } : e)); }
  }

  async function removeEntry(id: string) {
    const { error } = await supabase.from('waitlist').delete().eq('id', id);
    if (error) { toast({ title: 'Failed', description: error.message, variant: 'destructive' }); }
    else { setEntries((prev) => prev.filter((e) => e.id !== id)); toast({ title: 'Entry removed' }); }
  }

  const filtered = entries.filter((e) => {
    if (statusFilter === 'pending') return !e.notified_at;
    if (statusFilter === 'notified') return !!e.notified_at;
    return true;
  });

  const pending = entries.filter((e) => !e.notified_at).length;

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Waitlist</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {loading ? '...' : `${entries.length} entr${entries.length !== 1 ? 'ies' : 'y'} — ${pending} pending notification`}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </Button>
      </div>

      {/* Summary stats */}
      {!loading && entries.length > 0 && (
        <div className="grid grid-cols-3 gap-4 mb-6">
          {[
            { label: 'Total', value: entries.length, color: 'text-foreground' },
            { label: 'Pending', value: pending, color: 'text-amber-600' },
            { label: 'Notified', value: entries.length - pending, color: 'text-green-600' },
          ].map((s) => (
            <div key={s.label} className="bg-card border border-border rounded-2xl p-4 text-center">
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
              <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-3 mb-5">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Entries</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="notified">Notified</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="hidden md:grid grid-cols-[1fr_1fr_140px_100px_40px] gap-4 px-5 py-3 border-b border-border bg-secondary/30">
          {['Customer', 'Treatment', 'Date & Time', 'Status', ''].map((h) => (
            <span key={h} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{h}</span>
          ))}
        </div>

        {loading ? (
          <div className="p-5 space-y-4">{[1, 2, 3].map((i) => <div key={i} className="flex gap-4"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-24 ml-auto" /></div>)}</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No waitlist entries found.</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filtered.map((e) => {
              const isPast = parseISO(e.booking_date) < today;
              return (
                <div key={e.id} className={`grid grid-cols-1 md:grid-cols-[1fr_1fr_140px_100px_40px] gap-2 md:gap-4 px-5 py-3.5 items-center hover:bg-secondary/20 transition-colors ${isPast ? 'opacity-60' : ''}`}>
                  <p className="text-sm font-medium text-foreground">{e.customerName}</p>
                  <p className="text-sm text-muted-foreground">{e.service?.name ?? '—'}</p>
                  <div className="text-xs text-muted-foreground">
                    <div className="flex items-center gap-1"><Calendar className="w-3 h-3" />{format(parseISO(e.booking_date), 'MMM d, yyyy')}</div>
                    <div className="flex items-center gap-1 mt-0.5"><Clock className="w-3 h-3" />{e.time_slot}</div>
                  </div>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full w-fit ${
                    isPast ? 'bg-gray-100 text-gray-500' :
                    e.notified_at ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                  }`}>
                    {isPast ? 'Expired' : e.notified_at ? 'Notified' : 'Pending'}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-7 w-7"><MoreVertical className="w-4 h-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {!e.notified_at && (
                        <DropdownMenuItem onClick={() => markNotified(e.id)} className="gap-2">
                          <Bell className="w-3.5 h-3.5 text-green-500" /> Mark Notified
                        </DropdownMenuItem>
                      )}
                      {e.notified_at && (
                        <DropdownMenuItem onClick={() => setEntries((prev) => prev.map((x) => x.id === e.id ? { ...x, notified_at: null } : x))} className="gap-2">
                          <BellOff className="w-3.5 h-3.5" /> Unmark Notified
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => removeEntry(e.id)} className="gap-2 text-destructive focus:text-destructive">
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
