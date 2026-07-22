'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';

interface NotificationRow {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  profile_id: string;
  kind: string;
  title: string;
  body: string | null;
  entity_type: string | null;
  entity_id: string | null;
  href: string | null;
  severity: string;
  read_at: string | null;
  created_at: string;
}

export function NotificationsBell({ tenantId, branchId }: { tenantId: string; branchId: string | null }) {
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('notifications')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (branchId) query = query.or(`branch_id.eq.${branchId},branch_id.is.null`);
    const { data } = await query;
    setRows((data ?? []) as NotificationRow[]);
    setLoading(false);
  }, [tenantId, branchId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel(`notif-${tenantId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `tenant_id=eq.${tenantId}`,
      }, () => { load(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [tenantId, load]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const unread = rows.filter((r) => !r.read_at).length;

  async function markAllRead() {
    setBusy(true);
    const nowIso = new Date().toISOString();
    const unreadIds = rows.filter((r) => !r.read_at).map((r) => r.id);
    if (unreadIds.length === 0) { setBusy(false); return; }
    await supabase.from('notifications').update({ read_at: nowIso }).in('id', unreadIds);
    setRows((prev) => prev.map((r) => (r.read_at ? r : { ...r, read_at: nowIso })));
    setBusy(false);
  }

  async function markOne(id: string) {
    const nowIso = new Date().toISOString();
    await supabase.from('notifications').update({ read_at: nowIso }).eq('id', id);
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, read_at: nowIso } : r)));
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-700 transition"
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-96 max-h-[520px] bg-white border border-neutral-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col z-40">
          <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100">
            <p className="text-sm font-semibold text-neutral-900">Notifications</p>
            <button
              onClick={markAllRead}
              disabled={busy || unread === 0}
              className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 disabled:opacity-40 transition"
            >
              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCheck className="w-3 h-3" />}
              Mark all read
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-neutral-500">Loading…</div>
            ) : rows.length === 0 ? (
              <div className="p-10 text-center">
                <Bell className="w-6 h-6 text-neutral-300 mx-auto mb-2" />
                <p className="text-sm text-neutral-500">You&apos;re all caught up.</p>
              </div>
            ) : (
              <ul>
                {rows.map((r) => (
                  <li key={r.id} className={`border-b border-neutral-100 last:border-b-0 ${!r.read_at ? 'bg-amber-50/40' : ''}`}>
                    <NotificationItem row={r} onOpen={() => { markOne(r.id); setOpen(false); }} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NotificationItem({ row, onOpen }: { row: NotificationRow; onOpen: () => void }) {
  const tone = {
    success: 'bg-emerald-500',
    warning: 'bg-amber-500',
    error: 'bg-red-500',
    critical: 'bg-red-500',
    info: 'bg-sky-500',
  }[row.severity] ?? 'bg-neutral-400';

  const body = (
    <div className="px-4 py-3 flex items-start gap-3 hover:bg-neutral-50 transition">
      <div className={`w-1.5 h-1.5 rounded-full mt-2 ${tone}`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-neutral-900 truncate">{row.title}</p>
        {row.body && <p className="text-xs text-neutral-500 line-clamp-2 mt-0.5">{row.body}</p>}
        <p className="text-[10px] uppercase tracking-widest text-neutral-400 mt-1.5">
          {formatWhen(row.created_at)}
        </p>
      </div>
      {!row.read_at && <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-2 shrink-0" aria-label="Unread" />}
    </div>
  );

  if (row.href) {
    return (
      <Link href={row.href} onClick={onOpen} className="block">
        {body}
      </Link>
    );
  }
  return <button onClick={onOpen} className="w-full text-left">{body}</button>;
}

function formatWhen(iso: string): string {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString();
}
