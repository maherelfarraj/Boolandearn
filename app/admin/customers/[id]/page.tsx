'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { Booking, LoyaltyTransaction } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import {
  ArrowLeft, Star, Phone, Mail, Calendar, DollarSign,
  MessageSquare, Send, Trash2, ShieldCheck, Crown,
} from 'lucide-react';

interface CustomerProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  loyalty_points: number;
  is_admin: boolean;
  referral_code: string | null;
  skin_type: string | null;
  allergies: string | null;
  medical_notes: string | null;
  preferences_notes: string | null;
  created_at: string;
}

interface CustomerNote {
  id: string;
  note: string;
  created_at: string;
}

interface ActiveMembership {
  plan_name: string;
  started_at: string;
}

export default function AdminCustomerDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const id = params.id as string;

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [bookings, setBookings] = useState<(Booking & { service?: { name: string } })[]>([]);
  const [transactions, setTransactions] = useState<LoyaltyTransaction[]>([]);
  const [notes, setNotes] = useState<CustomerNote[]>([]);
  const [membership, setMembership] = useState<ActiveMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'bookings' | 'loyalty' | 'notes'>('overview');

  useEffect(() => {
    if (!id) return;
    async function load() {
      const [
        { data: profileData },
        { data: bookingData },
        { data: txData },
        { data: noteData },
        { data: membershipData },
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
        supabase.from('bookings').select('*, service:services(name)').eq('user_id', id).order('booking_date', { ascending: false }),
        supabase.from('loyalty_transactions').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(20),
        supabase.from('customer_notes').select('id, note, created_at').eq('customer_id', id).order('created_at', { ascending: false }),
        supabase.from('customer_memberships').select('membership_status, started_at, plan:membership_plans(name)').eq('user_id', id).eq('membership_status', 'active').maybeSingle(),
      ]);

      setProfile(profileData as CustomerProfile);
      setBookings((bookingData ?? []) as (Booking & { service?: { name: string } })[]);
      setTransactions(txData ?? []);
      setNotes(noteData ?? []);

      if (membershipData) {
        const planData = membershipData.plan as unknown as { name: string } | { name: string }[] | null;
        const planName = Array.isArray(planData) ? planData[0]?.name : planData?.name;
        setMembership({ plan_name: planName ?? 'Member', started_at: membershipData.started_at });
      }

      setLoading(false);
    }
    load();
  }, [id]);

  async function addNote() {
    if (!newNote.trim()) return;
    setSavingNote(true);
    const { data, error } = await supabase.from('customer_notes').insert({ customer_id: id, note: newNote.trim() }).select('id, note, created_at').single();
    setSavingNote(false);
    if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); }
    else { setNotes((prev) => [data as CustomerNote, ...prev]); setNewNote(''); toast({ title: 'Note added' }); }
  }

  async function deleteNote(noteId: string) {
    const { error } = await supabase.from('customer_notes').delete().eq('id', noteId);
    if (!error) setNotes((prev) => prev.filter((n) => n.id !== noteId));
  }

  if (loading) {
    return (
      <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        <p>Customer not found.</p>
        <Button asChild variant="ghost" className="mt-4"><Link href="/admin/customers">Back to Customers</Link></Button>
      </div>
    );
  }

  const totalSpent = bookings.filter((b) => b.status !== 'cancelled').reduce((s, b) => s + Number(b.total_price), 0);
  const completedCount = bookings.filter((b) => b.status === 'completed').length;

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'bookings', label: `Bookings (${bookings.length})` },
    { id: 'loyalty', label: 'Loyalty' },
    { id: 'notes', label: `Notes (${notes.length})` },
  ] as const;

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto">
      {/* Back */}
      <button onClick={() => router.push('/admin/customers')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back to Customers
      </button>

      {/* Header */}
      <div className="bg-card border border-border rounded-2xl p-6 mb-6 flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-accent/10 flex items-center justify-center text-xl font-bold text-accent">
            {(profile.full_name ?? 'G')[0].toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-foreground">{profile.full_name ?? 'Unknown'}</h1>
              {profile.is_admin && <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium flex items-center gap-1"><ShieldCheck className="w-3 h-3" />Admin</span>}
              {membership && <span className="text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1" style={{ background: '#f3f0ff', color: '#7c3aed' }}><Crown className="w-3 h-3" />{membership.plan_name}</span>}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Member since {format(parseISO(profile.created_at), 'MMMM yyyy')}</p>
            {profile.phone && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><Phone className="w-3 h-3" />{profile.phone}</p>}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4 text-center shrink-0">
          <div><p className="text-lg font-bold text-foreground">{bookings.length}</p><p className="text-xs text-muted-foreground">Bookings</p></div>
          <div><p className="text-lg font-bold text-foreground">${totalSpent.toFixed(0)}</p><p className="text-xs text-muted-foreground">Spent</p></div>
          <div><p className="text-lg font-bold text-foreground">{profile.loyalty_points.toLocaleString()}</p><p className="text-xs text-muted-foreground">Points</p></div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-secondary rounded-xl p-1 mb-6 overflow-x-auto">
        {tabs.map((tab) => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview tab */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-sm text-foreground">Wellness Preferences</h3>
            <Separator />
            <Field label="Skin type" value={profile.skin_type} />
            <Field label="Allergies / sensitivities" value={profile.allergies} />
            <Field label="Medical notes" value={profile.medical_notes} />
            <Field label="Preferences" value={profile.preferences_notes} />
          </div>
          <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-sm text-foreground">Account Details</h3>
            <Separator />
            <Field label="Referral code" value={profile.referral_code} mono />
            {membership && <Field label="Membership" value={`${membership.plan_name} — since ${format(parseISO(membership.started_at), 'MMM d, yyyy')}`} />}
            <Field label="Completed visits" value={completedCount > 0 ? `${completedCount} visits` : undefined} />
          </div>
        </div>
      )}

      {/* Bookings tab */}
      {activeTab === 'bookings' && (
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {bookings.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">No bookings yet.</div>
          ) : (
            <div className="divide-y divide-border">
              {bookings.map((b) => {
                const svc = b.service as unknown as { name: string } | null;
                const statusStyle: Record<string, string> = {
                  confirmed: 'bg-green-100 text-green-700',
                  completed: 'bg-blue-100 text-blue-700',
                  cancelled: 'bg-red-100 text-red-700',
                };
                return (
                  <div key={b.id} className="flex items-center gap-4 px-5 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{svc?.name ?? 'Treatment'}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                        <Calendar className="w-3 h-3" />{format(parseISO(b.booking_date), 'MMM d, yyyy')} · {b.time_slot}
                      </p>
                    </div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusStyle[b.status] ?? statusStyle.confirmed}`}>{b.status}</span>
                    <span className="text-sm font-semibold text-foreground">${Number(b.total_price).toFixed(2)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Loyalty tab */}
      {activeTab === 'loyalty' && (
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">Points History</p>
            <div className="flex items-center gap-1.5 text-sm font-bold text-accent">
              <Star className="w-4 h-4 fill-accent" />{profile.loyalty_points.toLocaleString()} pts
            </div>
          </div>
          {transactions.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">No transactions yet.</div>
          ) : (
            <div className="divide-y divide-border">
              {transactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <p className="text-sm text-foreground">{t.description}</p>
                    <p className="text-xs text-muted-foreground">{format(parseISO(t.created_at), 'MMM d, yyyy')}</p>
                  </div>
                  <span className={`text-sm font-semibold ${t.points > 0 ? 'text-green-600' : 'text-red-500'}`}>
                    {t.points > 0 ? '+' : ''}{t.points.toLocaleString()} pts
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Notes tab */}
      {activeTab === 'notes' && (
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-2xl p-5">
            <p className="text-sm font-medium text-foreground mb-3">Add Note</p>
            <textarea
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Internal note visible only to admins..."
              className="w-full text-sm rounded-lg border border-input bg-background px-3 py-2.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
              rows={3}
            />
            <Button onClick={addNote} disabled={!newNote.trim() || savingNote} className="mt-3 bg-accent text-accent-foreground hover:bg-accent/90 h-8 text-xs">
              <Send className="w-3.5 h-3.5 mr-1.5" />{savingNote ? 'Saving...' : 'Add Note'}
            </Button>
          </div>

          {notes.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />No notes yet.
            </div>
          ) : (
            <div className="space-y-3">
              {notes.map((n) => (
                <div key={n.id} className="bg-card border border-border rounded-2xl p-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-foreground leading-relaxed">{n.note}</p>
                    <p className="text-xs text-muted-foreground mt-1">{format(parseISO(n.created_at), 'MMM d, yyyy · h:mm a')}</p>
                  </div>
                  <button onClick={() => deleteNote(n.id)} className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors shrink-0" title="Delete note">
                    <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  if (!value) return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-muted-foreground/40 italic text-xs">Not set</span>
    </div>
  );
  return (
    <div className="text-sm">
      <span className="text-muted-foreground text-xs uppercase tracking-wider block mb-0.5">{label}</span>
      <span className={`text-foreground ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  );
}
