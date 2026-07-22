'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/auth-context';
import { Building2, ArrowRight, LogOut, ShieldAlert, MapPin } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

interface MembershipRow {
  tenant_id: string;
  tenant: {
    id: string;
    slug: string;
    name: string;
    business_type: string;
    status: string;
    tenant_code: string | null;
    primary_color: string | null;
    secondary_color: string | null;
    logo_url: string | null;
  } | null;
}

const CURRENT_TENANT_KEY = 'bookandearn.currentTenantSlug';

export default function SelectTenantPage() {
  const router = useRouter();
  const { user, loading: authLoading, signOut } = useAuth();
  const [memberships, setMemberships] = useState<MembershipRow[]>([]);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selecting, setSelecting] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/');
      return;
    }
    (async () => {
      const [{ data: paRow }, { data: memRows }] = await Promise.all([
        supabase.from('platform_admins').select('id').eq('profile_id', user.id).maybeSingle(),
        supabase
          .from('tenant_memberships')
          .select('tenant_id, tenant:tenants(id, slug, name, business_type, status, tenant_code, primary_color, secondary_color, logo_url)')
          .eq('profile_id', user.id)
          .eq('membership_status', 'active'),
      ]);
      setIsPlatformAdmin(!!paRow);
      const rows = ((memRows ?? []) as unknown) as MembershipRow[];
      const active = rows.filter((r) => r.tenant && r.tenant.status === 'active');
      setMemberships(active);
      if (active.length === 1 && active[0].tenant) {
        router.replace(`/t/${active[0].tenant.slug}`);
        return;
      }
      setLoading(false);
    })();
  }, [user, authLoading, router]);

  async function chooseTenant(slug: string) {
    setSelecting(slug);
    if (typeof window !== 'undefined') localStorage.setItem(CURRENT_TENANT_KEY, slug);
    if (user) {
      await supabase.from('audit_logs').insert({
        profile_id: user.id,
        action: 'session.tenant_selected',
        entity_type: 'tenant_slug',
        entity_id: null,
        after_data: { slug },
      });
    }
    router.push(`/t/${slug}`);
  }

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-neutral-950 text-white flex items-center justify-center px-6">
        <div className="w-full max-w-3xl space-y-4">
          <Skeleton className="h-8 w-64 bg-white/10" />
          <Skeleton className="h-32 bg-white/5" />
          <Skeleton className="h-32 bg-white/5" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <div className="max-w-4xl mx-auto px-6 py-16">
        <div className="flex items-start justify-between gap-6 mb-10">
          <div>
            <p className="text-[11px] uppercase tracking-[0.24em] text-white/50">Book&amp;Earn</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Choose a workspace</h1>
            <p className="mt-2 text-sm text-white/60 max-w-xl">
              You belong to more than one Book&amp;Earn tenant. Pick the workspace you want to open. You can switch anytime from the header.
            </p>
          </div>
          <button
            onClick={async () => { await signOut(); router.push('/'); }}
            className="inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-white transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>

        {isPlatformAdmin && (
          <Link
            href="/platform"
            className="mb-4 flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent px-5 py-4 hover:border-amber-400/40 transition group"
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-amber-300/80">Platform</p>
                <p className="text-base font-semibold">Book&amp;Earn Super Admin console</p>
                <p className="text-xs text-white/50 mt-0.5">Tenants, subscriptions, audit logs, and impersonation.</p>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-white/40 group-hover:text-white transition" />
          </Link>
        )}

        {memberships.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-6 py-10 text-center">
            <Building2 className="w-8 h-8 text-white/30 mx-auto" />
            <p className="mt-4 text-sm text-white/70">You do not belong to any active tenant workspace yet.</p>
            <Link href="/onboarding" className="mt-4 inline-flex text-xs text-amber-300 hover:text-amber-200 transition">
              Create your first workspace
            </Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {memberships.map((m) => {
              const t = m.tenant!;
              return (
                <li key={m.tenant_id}>
                  <button
                    onClick={() => chooseTenant(t.slug)}
                    disabled={!!selecting}
                    className="w-full flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 hover:border-white/25 transition px-5 py-4 text-left group disabled:opacity-50"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-lg font-semibold shrink-0"
                        style={{ backgroundColor: t.primary_color ?? '#1f2937', color: t.secondary_color ?? '#fff' }}
                      >
                        {t.logo_url ? (
                          <img src={t.logo_url} alt="" className="w-full h-full object-cover rounded-xl" />
                        ) : (
                          t.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-base font-semibold truncate">{t.name}</p>
                          {t.tenant_code && (
                            <span className="text-[10px] uppercase tracking-widest text-white/40 border border-white/10 rounded-full px-1.5 py-0.5">{t.tenant_code}</span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/50">
                          <MapPin className="w-3 h-3" />
                          <span className="capitalize">{t.business_type.replace(/_/g, ' ')}</span>
                          <span className="text-white/20">·</span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span className="capitalize">{t.status.replace(/_/g, ' ')}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs text-white/70 group-hover:text-white transition">
                      {selecting === t.slug ? 'Opening…' : 'Continue'}
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
