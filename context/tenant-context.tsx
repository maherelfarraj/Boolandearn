'use client';

import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { listMyTenants, resolveTenantContext } from '@/lib/tenant-resolver';
import type { TenantContext } from '@/lib/tenant-types';

interface TenantHandleLite {
  membershipId: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  roleCodes: string[];
}

interface TenantContextValue {
  ctx: TenantContext | null;
  tenants: TenantHandleLite[];
  loading: boolean;
  isPlatformAdmin: boolean;
  refresh: () => Promise<void>;
  switchTenant: (slug: string) => void;
  switchBranch: (branchId: string) => void;
}

const TenantCtx = createContext<TenantContextValue | null>(null);

const CURRENT_TENANT_KEY = 'bookandearn.currentTenantSlug';
const CURRENT_BRANCH_KEY_PREFIX = 'bookandearn.currentBranchId.';

export function TenantProvider({ tenantSlug, children }: { tenantSlug?: string; children: ReactNode }) {
  const router = useRouter();
  const [ctx, setCtx] = useState<TenantContext | null>(null);
  const [tenants, setTenants] = useState<TenantHandleLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  const load = useCallback(async (slugOverride?: string) => {
    setLoading(true);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      setCtx(null);
      setTenants([]);
      setIsPlatformAdmin(false);
      setLoading(false);
      return;
    }

    const [{ data: adminRow }, myTenants] = await Promise.all([
      supabase.from('platform_admins').select('id').maybeSingle(),
      listMyTenants(),
    ]);
    setIsPlatformAdmin(!!adminRow);

    const lite: TenantHandleLite[] = myTenants.map((t) => ({
      membershipId: t.membershipId,
      tenantId: t.tenant.id,
      tenantName: t.tenant.name,
      tenantSlug: t.tenant.slug,
      roleCodes: t.roleCodes,
    }));
    setTenants(lite);

    const desired =
      slugOverride ??
      tenantSlug ??
      (typeof window !== 'undefined' ? localStorage.getItem(CURRENT_TENANT_KEY) : null) ??
      lite[0]?.tenantSlug;

    if (desired) {
      const resolved = await resolveTenantContext(desired);
      if (resolved && typeof window !== 'undefined') {
        const savedBranchId = localStorage.getItem(CURRENT_BRANCH_KEY_PREFIX + resolved.tenantId);
        const savedBranch = savedBranchId ? resolved.branches.find((b) => b.id === savedBranchId) : undefined;
        if (savedBranch) {
          resolved.branch = savedBranch;
          resolved.branchId = savedBranch.id;
        }
        localStorage.setItem(CURRENT_TENANT_KEY, resolved.tenant.slug);
      }
      setCtx(resolved);
    } else {
      setCtx(null);
    }
    setLoading(false);
  }, [tenantSlug]);

  useEffect(() => {
    load();
    const { data: sub } = supabase.auth.onAuthStateChange((_event) => {
      (async () => { await load(); })();
    });
    return () => { sub.subscription.unsubscribe(); };
  }, [load]);

  const switchTenant = useCallback((slug: string) => {
    if (typeof window !== 'undefined') localStorage.setItem(CURRENT_TENANT_KEY, slug);
    router.push(`/t/${slug}`);
    load(slug);
  }, [load, router]);

  const switchBranch = useCallback((branchId: string) => {
    setCtx((prev) => {
      if (!prev) return prev;
      const branch = prev.branches.find((b) => b.id === branchId);
      if (!branch) return prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem(CURRENT_BRANCH_KEY_PREFIX + prev.tenantId, branchId);
      }
      return { ...prev, branch, branchId };
    });
  }, []);

  const refresh = useCallback(async () => { await load(); }, [load]);

  return (
    <TenantCtx.Provider value={{ ctx, tenants, loading, isPlatformAdmin, refresh, switchTenant, switchBranch }}>
      {children}
    </TenantCtx.Provider>
  );
}

export function useTenant() {
  const value = useContext(TenantCtx);
  if (!value) throw new Error('useTenant must be used inside <TenantProvider>');
  return value;
}
