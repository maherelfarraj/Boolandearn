'use client';

import { useEffect, useState } from 'react';
import { format, parseISO, isBefore, startOfToday } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Calendar } from '@/components/ui/calendar';
import { useToast } from '@/hooks/use-toast';
import { Ban, Trash2, CalendarOff, Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';

interface BlockedDate {
  id: string;
  blocked_date: string;
  reason: string | null;
  created_at: string;
}

export default function AdminAvailabilityPage() {
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    const { data } = await supabase
      .from('blocked_dates')
      .select('*')
      .order('blocked_date', { ascending: true });
    setBlockedDates(data ?? []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const blockedDateStrings = new Set(blockedDates.map((d) => d.blocked_date));

  async function handleBlock() {
    if (!selectedDate) return;
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    if (blockedDateStrings.has(dateStr)) {
      toast({ title: 'Already blocked', description: 'This date is already blocked.' });
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('blocked_dates')
      .insert({ blocked_date: dateStr, reason: reason.trim() || null });
    setSaving(false);
    if (error) {
      toast({ title: 'Failed to block date', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Date blocked', description: `${format(selectedDate, 'MMMM d, yyyy')} is now unavailable for booking.` });
      setDialogOpen(false);
      setSelectedDate(undefined);
      setReason('');
      await load();
    }
  }

  async function handleUnblock(id: string, dateStr: string) {
    const { error } = await supabase.from('blocked_dates').delete().eq('id', id);
    if (error) {
      toast({ title: 'Failed to unblock', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Date unblocked', description: `${format(parseISO(dateStr), 'MMMM d, yyyy')} is now available.` });
      setBlockedDates((prev) => prev.filter((d) => d.id !== id));
    }
  }

  const today = startOfToday();
  const upcoming = blockedDates.filter((d) => !isBefore(parseISO(d.blocked_date), today));
  const past = blockedDates.filter((d) => isBefore(parseISO(d.blocked_date), today));

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Availability</h1>
          <p className="text-sm text-muted-foreground mt-1">Block dates to prevent customer bookings</p>
        </div>
        <Button onClick={() => setDialogOpen(true)} className="bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
          <Plus className="w-4 h-4" />
          Block a Date
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Calendar preview */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <h2 className="text-sm font-semibold text-foreground mb-4">Blocked Dates Preview</h2>
          <Calendar
            mode="single"
            modifiers={{ blocked: blockedDates.map((d) => parseISO(d.blocked_date)) }}
            modifiersClassNames={{ blocked: 'bg-red-100 text-red-600 rounded-full font-semibold' }}
            className="w-full"
          />
          <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-red-100 border border-red-200 inline-block" />
            Highlighted dates are blocked
          </p>
        </div>

        {/* Blocked date list */}
        <div className="space-y-4">
          {loading ? (
            <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : upcoming.length === 0 && past.length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-10 text-center">
              <CalendarOff className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No dates are blocked.</p>
            </div>
          ) : (
            <>
              {upcoming.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">Upcoming</h2>
                  <div className="space-y-2">
                    {upcoming.map((d) => (
                      <BlockedRow key={d.id} item={d} onUnblock={() => handleUnblock(d.id, d.blocked_date)} />
                    ))}
                  </div>
                </div>
              )}
              {past.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2 mt-4">Past</h2>
                  <div className="space-y-2 opacity-60">
                    {past.map((d) => (
                      <BlockedRow key={d.id} item={d} onUnblock={() => handleUnblock(d.id, d.blocked_date)} />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(o) => { if (!o) { setSelectedDate(undefined); setReason(''); } setDialogOpen(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Block a Date</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="mb-2 block">Select Date</Label>
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                disabled={(d) => isBefore(d, today) || blockedDateStrings.has(format(d, 'yyyy-MM-dd'))}
                className="rounded-xl border border-border w-fit"
              />
            </div>
            <div>
              <Label>Reason (optional)</Label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Staff Training, Holiday..."
                className="mt-1.5"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={handleBlock}
              disabled={!selectedDate || saving}
              className="bg-accent text-accent-foreground hover:bg-accent/90"
            >
              {saving ? 'Blocking...' : 'Block Date'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BlockedRow({ item, onUnblock }: { item: BlockedDate; onUnblock: () => void }) {
  return (
    <div className="flex items-center justify-between bg-card border border-border rounded-xl px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 bg-red-50 rounded-lg flex items-center justify-center">
          <Ban className="w-4 h-4 text-red-500" />
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">{format(parseISO(item.blocked_date), 'EEEE, MMMM d, yyyy')}</p>
          {item.reason && <p className="text-xs text-muted-foreground">{item.reason}</p>}
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={onUnblock} className="h-7 text-xs gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive">
        <Trash2 className="w-3 h-3" /> Unblock
      </Button>
    </div>
  );
}
