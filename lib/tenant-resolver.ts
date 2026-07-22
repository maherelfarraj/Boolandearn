import { supabase } from '@/lib/supabase';
import type {
  TenantContext,
  Tenant,
  Branch,
  SubscriptionPlan,
  TenantSubscription,
} from '@/lib/tenant-types';

export interface TenantHandle {
  membershipId: string;
  tenant: Tenant;
  roleCodes: string[];
}

/** List every tenant the currently signed-in user belongs to. */
export async function listMyTenants(): Promise<TenantHandle[]> {
  const { data: mships, error } = await supabase
    .from('tenant_memberships')
    .select('id, tenant_id, membership_status, tenant:tenants(*)')
    .eq('membership_status', 'active');
  if (error || !mships) return [];

  const membershipIds = mships.map((m: any) => m.id);
  let rolesByMship = new Map<string, string[]>();
  if (membershipIds.length > 0) {
    const { data: roles } = await supabase
      .from('membership_roles')
      .select('membership_id, role:roles(code)')
      .in('membership_id', membershipIds);
    for (const r of (roles ?? []) as any[]) {
      const arr = rolesByMship.get(r.membership_id) ?? [];
      if (r.role?.code) arr.push(r.role.code);
      rolesByMship.set(r.membership_id, arr);
    }
  }

  return mships.map((m: any) => ({
    membershipId: m.id as string,
    tenant: m.tenant as Tenant,
    roleCodes: rolesByMship.get(m.id as string) ?? [],
  }));
}

/** Resolve a fully hydrated tenant context for a given tenant slug. */
export async function resolveTenantContext(tenantSlug: string): Promise<TenantContext | null> {
  const { data: tenant } = await supabase
    .from('tenants')
    .select('*')
    .eq('slug', tenantSlug)
    .maybeSingle();
  if (!tenant) return null;

  const [membershipRes, branchesRes, subRes, tenantModulesRes, platformAdminRes] = await Promise.all([
    supabase
      .from('tenant_memberships')
      .select('id, default_branch_id, membership_status')
      .eq('tenant_id', tenant.id)
      .eq('membership_status', 'active')
      .maybeSingle(),
    supabase.from('branches').select('*').eq('tenant_id', tenant.id).order('name'),
    supabase
      .from('tenant_subscriptions')
      .select('*, plan:subscription_plans(*)')
      .eq('tenant_id', tenant.id)
      .maybeSingle(),
    supabase.from('tenant_modules').select('module_code').eq('tenant_id', tenant.id).eq('is_enabled', true),
    supabase.from('platform_admins').select('id').maybeSingle(),
  ]);

  const membership = membershipRes.data;
  const isPlatformAdmin = !!platformAdminRes.data;
  if (!membership && !isPlatformAdmin) return null;

  let roleCodes: string[] = [];
  let roleIds: string[] = [];
  let permissionCodes: string[] = [];
  if (membership) {
    const { data: rolesRows } = await supabase
      .from('membership_roles')
      .select('role_id, role:roles(id, code)')
      .eq('membership_id', membership.id);
    roleIds = (rolesRows ?? []).map((r: any) => r.role_id);
    roleCodes = (rolesRows ?? []).map((r: any) => r.role?.code).filter(Boolean);
    if (roleIds.length > 0) {
      const { data: perms } = await supabase
        .from('role_permissions')
        .select('permission:permissions(code)')
        .in('role_id', roleIds)
        .eq('allowed', true);
      permissionCodes = Array.from(new Set((perms ?? []).map((p: any) => p.permission?.code).filter(Boolean)));
    }
  }

  const branches = (branchesRes.data ?? []) as Branch[];
  const activeBranch = branches.find((b) => b.id === membership?.default_branch_id) ?? branches[0];

  return {
    tenantId: tenant.id,
    tenant: tenant as Tenant,
    branches,
    branch: activeBranch,
    branchId: activeBranch?.id,
    membershipId: membership?.id ?? '',
    roleIds,
    roleCodes,
    permissionCodes,
    isPlatformAdmin,
    isTenantOwner: roleCodes.includes('tenant_owner') || roleCodes.includes('tenant_admin') || isPlatformAdmin,
    subscription: (subRes.data as TenantSubscription | null) ?? null,
    plan: ((subRes.data as any)?.plan ?? null) as SubscriptionPlan | null,
    enabledModules: (tenantModulesRes.data ?? []).map((m: any) => m.module_code as string),
  };
}

/** Write an audit log entry. Best-effort; never throws. */
export async function writeAudit(params: {
  tenantId: string;
  branchId?: string | null;
  membershipId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
}): Promise<void> {
  try {
    await supabase.from('audit_logs').insert({
      tenant_id: params.tenantId,
      branch_id: params.branchId ?? null,
      profile_id: (await supabase.auth.getUser()).data.user?.id ?? null,
      membership_id: params.membershipId ?? null,
      action: params.action,
      entity_type: params.entityType ?? null,
      entity_id: params.entityId ?? null,
      before_data: params.before ?? null,
      after_data: params.after ?? null,
      reason: params.reason ?? null,
    });
  } catch {
    // audit failures must not break the primary action
  }
}
