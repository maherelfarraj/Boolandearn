export type TenantStatus = 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'archived';
export type LaunchStatus = 'not_started' | 'in_progress' | 'ready_for_review' | 'ready_to_launch' | 'live' | 'suspended';
export type MembershipStatus = 'invited' | 'active' | 'suspended' | 'terminated' | 'expired';

export interface Tenant {
  id: string;
  name: string;
  legal_name: string | null;
  slug: string;
  business_type: string;
  status: TenantStatus;
  default_currency: string;
  default_language: string;
  timezone: string;
  country_code: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  launch_status: LaunchStatus;
  onboarding_step: number;
  created_at: string;
  updated_at: string;
}

export interface Branch {
  id: string;
  tenant_id: string;
  name: string;
  code: string | null;
  branch_type: string;
  email: string | null;
  phone: string | null;
  city: string | null;
  country_code: string | null;
  timezone: string | null;
  currency: string | null;
  is_active: boolean;
  booking_enabled: boolean;
}

export interface TenantMembership {
  id: string;
  tenant_id: string;
  profile_id: string;
  membership_status: MembershipStatus;
  default_branch_id: string | null;
  job_title: string | null;
  employee_code: string | null;
  joined_at: string;
}

export interface Role {
  id: string;
  tenant_id: string | null;
  name: string;
  code: string;
  role_scope: 'platform' | 'tenant' | 'branch' | 'self' | 'customer';
  is_system_role: boolean;
}

export interface Permission {
  id: string;
  code: string;
  module: string;
  action: string;
  risk_level: 'low' | 'normal' | 'high' | 'critical';
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthly_price: number;
  annual_price: number;
  currency: string;
  trial_days: number;
  display_order: number;
}

export interface TenantSubscription {
  id: string;
  tenant_id: string;
  plan_id: string;
  status: 'trialing' | 'active' | 'past_due' | 'cancelled' | 'paused';
  billing_cycle: 'monthly' | 'annual';
  trial_ends_at: string | null;
  current_period_end: string | null;
}

export interface TenantContext {
  tenantId: string;
  tenant: Tenant;
  branch?: Branch;
  branchId?: string;
  branches: Branch[];
  membershipId: string;
  roleIds: string[];
  roleCodes: string[];
  permissionCodes: string[];
  isPlatformAdmin: boolean;
  isTenantOwner: boolean;
  subscription: TenantSubscription | null;
  plan: SubscriptionPlan | null;
  enabledModules: string[];
}

export const PLATFORM_ROLE_CODES = ['platform_super_admin', 'platform_support', 'platform_billing'];
export const TENANT_OWNER_ROLE_CODES = ['tenant_owner', 'tenant_admin'];

export function hasPermission(ctx: TenantContext | null, code: string): boolean {
  if (!ctx) return false;
  if (ctx.isPlatformAdmin) return true;
  return ctx.permissionCodes.includes(code);
}

export function hasModule(ctx: TenantContext | null, code: string): boolean {
  if (!ctx) return false;
  return ctx.enabledModules.includes(code);
}
