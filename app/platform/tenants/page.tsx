'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Search, Building2 } from 'lucide-react';

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  business_type: string;
  status: string;
  launch_status: string;
  default_currency: string;
  created_at: string;
  member_count?: number;
  plan_name?: string;
}

export default function PlatformTenantsPage() {
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('tenants')
        .select('*, tenant_subscriptions(plan:subscription_plans(name))')
        .order('created_at', { ascending: false });
      const rows = (data ?? []).map((t: any) => ({
        ...t,
        plan_name: t.tenant_subscriptions?.[0]?.plan?.name ?? '—',
      }));
      setTenants(rows);
      setLoading(false);
    })();
  }, []);

  const filtered = tenants.filter((t) =>
    !query || t.name.toLowerCase().includes(query.toLowerCase()) || t.slug.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="p-8 max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-white/40">Tenants</p>
          <h1 className="text-2xl font-semibold text-white mt-1">All tenants</h1>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
          <Input
            placeholder="Search by name or slug"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 bg-white/5 border-white/10 text-white placeholder:text-white/40"
          />
        </div>
      </header>

      {loading ? (
        <Skeleton className="h-96 rounded-2xl bg-white/5" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-16 text-center text-sm text-white/50">
          No tenants match your search.
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-white/5 border border-white/10">
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-white/40 border-b border-white/10">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Tenant</th>
                <th className="text-left px-5 py-3 font-medium">Business</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
                <th className="text-left px-5 py-3 font-medium">Launch</th>
                <th className="text-left px-5 py-3 font-medium">Plan</th>
                <th className="text-right px-5 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} className="border-t border-white/5 hover:bg-white/5 transition">
                  <td className="px-5 py-4">
                    <Link href={`/platform/tenants/${t.id}`} className="flex items-center gap-3 group">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400/20 to-white/5 flex items-center justify-center border border-white/10">
                        <Building2 className="w-4 h-4 text-amber-400" />
                      </div>
                      <div>
                        <p className="font-medium text-white group-hover:text-amber-300 transition">{t.name}</p>
                        <p className="text-[11px] text-white/40">/{t.slug}</p>
                      </div>
                    </Link>
                  </td>
                  <td className="px-5 py-4 text-white/60 capitalize">{t.business_type.replace('_', ' ')}</td>
                  <td className="px-5 py-4"><StatusBadge status={t.status} /></td>
                  <td className="px-5 py-4 text-white/60 capitalize text-xs">{t.launch_status.replace('_', ' ')}</td>
                  <td className="px-5 py-4 text-white/70">{t.plan_name}</td>
                  <td className="px-5 py-4 text-right text-white/50 text-xs tabular-nums">{new Date(t.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const tone = {
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20',
    trial: 'bg-amber-500/15 text-amber-300 border-amber-500/20',
    past_due: 'bg-orange-500/15 text-orange-300 border-orange-500/20',
    suspended: 'bg-red-500/15 text-red-300 border-red-500/20',
    cancelled: 'bg-white/10 text-white/60 border-white/10',
    archived: 'bg-white/5 text-white/40 border-white/5',
  }[status] ?? 'bg-white/10 text-white/60 border-white/10';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] uppercase tracking-widest border ${tone}`}>
      {status}
    </span>
  );
}
