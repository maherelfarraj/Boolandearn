/*
# Loyalty v2 — multi-tenant loyalty engine schema

Extends existing loyalty tables and adds the full v2 entity set.
Ordered: new tables created BEFORE altering loyalty_ledger (which references loyalty_campaigns).

## Extended Tables
1. loyalty_programs — v2 settings (calculation, timing, rounding, expiry,
   enrollment, display labels, consent, guardrails, transfers, points-plus-cash).
2. loyalty_ledger — rich metadata + expanded kinds (altered AFTER new tables).
3. loyalty_tiers — visit/spend thresholds, qualification period, grace, auto up/down.
4. loyalty_rewards — expanded kinds, inventory, limits, eligibility scoping.

## New Tables (all tenant-scoped + RLS)
loyalty_earning_rules, loyalty_campaigns, loyalty_challenges,
loyalty_challenge_progress, loyalty_streaks, loyalty_badges,
loyalty_member_badges, loyalty_redemptions, loyalty_retention_rules,
loyalty_point_transfers, loyalty_charities, loyalty_donations,
loyalty_review_rewards, loyalty_game_campaigns, loyalty_game_prizes,
loyalty_game_plays, loyalty_fraud_flags, loyalty_notification_templates,
loyalty_audit_logs, loyalty_templates (platform-level).

## Security
- All new tables: RLS enabled, 4 CRUD policies using
  has_tenant_membership(tenant_id) OR is_platform_admin().
- loyalty_templates: platform-admin only.
- loyalty_audit_logs: select + insert only, no update/delete.
- Customer self-access policies on progress, badges, plays, redemptions,
  donations, transfers.

## Backfill
- Ensures every existing tenant has a loyalty_programs row (no overwrite).
- Seeds 6 default loyalty templates.
*/

/* ===================================================================
   1. EXTEND loyalty_programs with v2 settings (no FK deps)
   =================================================================== */

ALTER TABLE public.loyalty_programs
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS program_start_date date,
  ADD COLUMN IF NOT EXISTS points_display_name text NOT NULL DEFAULT 'Points',
  ADD COLUMN IF NOT EXISTS points_label_singular text NOT NULL DEFAULT 'point',
  ADD COLUMN IF NOT EXISTS points_label_plural text NOT NULL DEFAULT 'points',
  ADD COLUMN IF NOT EXISTS program_icon text DEFAULT 'award',
  ADD COLUMN IF NOT EXISTS program_theme text DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS terms_and_conditions text,
  ADD COLUMN IF NOT EXISTS consent_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_customer_age integer,
  ADD COLUMN IF NOT EXISTS auto_enrollment boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS manual_enrollment boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enroll_after_first_visit boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS enroll_via_portal boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enroll_via_qr boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS membership_number_format text DEFAULT 'AUTO',
  ADD COLUMN IF NOT EXISTS calculation_method text NOT NULL DEFAULT 'spend_based'
    CHECK (calculation_method IN ('spend_based','visit_based','service_based','product_based','membership_based','hybrid','custom')),
  ADD COLUMN IF NOT EXISTS award_timing text NOT NULL DEFAULT 'after_completion'
    CHECK (award_timing IN ('after_completion','after_payment','after_invoice','after_approval','after_refund_window','manual')),
  ADD COLUMN IF NOT EXISTS points_rounding text NOT NULL DEFAULT 'round_down'
    CHECK (points_rounding IN ('round_down','round_up','nearest','two_decimals')),
  ADD COLUMN IF NOT EXISTS expiry_rule text NOT NULL DEFAULT 'never'
    CHECK (expiry_rule IN ('never','fixed_days','fixed_months','end_year','inactivity','by_type')),
  ADD COLUMN IF NOT EXISTS standard_expiry_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bonus_expiry_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expiry_warning_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS send_expiry_notifications boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS expiry_grace_period integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allow_expiry_override boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS loyalty_budget_pct numeric(5,2) NOT NULL DEFAULT 2.00,
  ADD COLUMN IF NOT EXISTS max_monthly_points integer,
  ADD COLUMN IF NOT EXISTS max_annual_points integer,
  ADD COLUMN IF NOT EXISTS max_liability_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS warning_threshold_pct numeric(5,2) NOT NULL DEFAULT 3.00,
  ADD COLUMN IF NOT EXISTS auto_pause_threshold_pct numeric(5,2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS require_approval_above numeric(12,2),
  ADD COLUMN IF NOT EXISTS exclude_taxes boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS exclude_tips boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS exclude_giftcard_from_standard boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_points_per_transaction integer,
  ADD COLUMN IF NOT EXISTS points_plus_cash_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_points_contribution integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_points_contribution_pct numeric(5,2) NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS point_conversion_rate numeric(12,4) NOT NULL DEFAULT 0.01,
  ADD COLUMN IF NOT EXISTS refund_allocation text NOT NULL DEFAULT 'points_first'
    CHECK (refund_allocation IN ('points_first','cash_first','proportional','manager_decision')),
  ADD COLUMN IF NOT EXISTS transfers_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_transfer integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS max_transfer integer NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS monthly_transfer_limit integer,
  ADD COLUMN IF NOT EXISTS annual_transfer_limit integer,
  ADD COLUMN IF NOT EXISTS transfer_fee_pct numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS setup_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS setup_template text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

/* ===================================================================
   2. EXTEND loyalty_tiers with visit/spend thresholds + qualification
   =================================================================== */

ALTER TABLE public.loyalty_tiers
  ADD COLUMN IF NOT EXISTS min_visits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS min_spend numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qualification_logic text NOT NULL DEFAULT 'either'
    CHECK (qualification_logic IN ('either','both','points_only','visits_only','spend_only')),
  ADD COLUMN IF NOT EXISTS qualification_period text NOT NULL DEFAULT 'rolling_12'
    CHECK (qualification_period IN ('rolling_3','rolling_6','rolling_12','calendar_year','membership_year','lifetime','custom')),
  ADD COLUMN IF NOT EXISTS custom_period_days integer,
  ADD COLUMN IF NOT EXISTS grace_period_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS auto_upgrade boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_downgrade boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS require_approval_upgrade boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS protect_from_downgrade boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tier_pricing jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS booking_access jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS communication_channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS icon text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

/* ===================================================================
   3. EXTEND loyalty_rewards with expanded kinds + scoping + inventory
   =================================================================== */

ALTER TABLE public.loyalty_rewards
  ADD COLUMN IF NOT EXISTS cash_contribution numeric(12,2),
  ADD COLUMN IF NOT EXISTS min_tier_id uuid REFERENCES public.loyalty_tiers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS eligible_branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS eligible_services jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS eligible_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS eligible_staff jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS available_days jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS available_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS end_date date,
  ADD COLUMN IF NOT EXISTS inventory integer,
  ADD COLUMN IF NOT EXISTS per_member_limit integer,
  ADD COLUMN IF NOT EXISTS total_redemption_limit integer,
  ADD COLUMN IF NOT EXISTS requires_approval boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS booking_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancellation_policy text,
  ADD COLUMN IF NOT EXISTS expiry_after_redemption_days integer,
  ADD COLUMN IF NOT EXISTS transferable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stackable boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS terms text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.loyalty_rewards
  DROP CONSTRAINT IF EXISTS loyalty_rewards_kind_check;
ALTER TABLE public.loyalty_rewards
  ADD CONSTRAINT loyalty_rewards_kind_check
  CHECK (kind IN (
    'discount_percent','discount_amount','free_service','free_product',
    'gift','upgrade','priority_slot','vip_booking','guest_pass',
    'event_invitation','consultation','multiplier_voucher','charity_donation',
    'custom'
  ));

/* ===================================================================
   4. EXTEND loyalty_ledger kinds + non-FK metadata columns
   =================================================================== */

ALTER TABLE public.loyalty_ledger
  ADD COLUMN IF NOT EXISTS rule_id uuid,
  ADD COLUMN IF NOT EXISTS referral_id uuid,
  ADD COLUMN IF NOT EXISTS gift_card_id uuid,
  ADD COLUMN IF NOT EXISTS transfer_id uuid,
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invoice_id uuid,
  ADD COLUMN IF NOT EXISTS payment_id uuid,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'available'
    CHECK (status IN ('pending','available','reserved','redeemed','expired','reversed','cancelled','transferred','donated')),
  ADD COLUMN IF NOT EXISTS expiry_date date,
  ADD COLUMN IF NOT EXISTS reversal_ref uuid,
  ADD COLUMN IF NOT EXISTS approval_status text DEFAULT 'approved'
    CHECK (approval_status IN ('pending','approved','rejected')),
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.loyalty_ledger
  DROP CONSTRAINT IF EXISTS loyalty_ledger_kind_check;
ALTER TABLE public.loyalty_ledger
  ADD CONSTRAINT loyalty_ledger_kind_check
  CHECK (kind IN (
    'earn','redeem','adjust','expire','welcome',
    'bonus','promotional','transferred_out','transferred_in','donated',
    'reversed','refunded','manual_credit','manual_debit',
    'pending','released','cancelled'
  ));

CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_rule
  ON public.loyalty_ledger (tenant_id, rule_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_status
  ON public.loyalty_ledger (tenant_id, status, expiry_date);
CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_reference
  ON public.loyalty_ledger (reference_type, reference_id);

/* ===================================================================
   5. NEW TABLES
   =================================================================== */

CREATE TABLE IF NOT EXISTS public.loyalty_earning_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  rule_type text NOT NULL,
  branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  customer_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  membership_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  products jsonb NOT NULL DEFAULT '[]'::jsonb,
  staff_members jsonb NOT NULL DEFAULT '[]'::jsonb,
  rooms jsonb NOT NULL DEFAULT '[]'::jsonb,
  booking_channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  days_of_week jsonb NOT NULL DEFAULT '[]'::jsonb,
  start_time time,
  end_time time,
  start_date date,
  end_date date,
  point_multiplier numeric(6,3) NOT NULL DEFAULT 1,
  fixed_bonus_points integer NOT NULL DEFAULT 0,
  max_points integer,
  usage_limit integer,
  per_customer_limit integer,
  is_stackable boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 0,
  requires_approval boolean NOT NULL DEFAULT false,
  points_expiry_days integer,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_earning_rules_tenant
  ON public.loyalty_earning_rules (tenant_id, is_active, priority DESC);

CREATE TABLE IF NOT EXISTS public.loyalty_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  campaign_type text NOT NULL DEFAULT 'multiplier'
    CHECK (campaign_type IN ('multiplier','bonus','double_points','triple_points','custom')),
  multiplier numeric(6,3) NOT NULL DEFAULT 2,
  bonus_points integer NOT NULL DEFAULT 0,
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL DEFAULT now() + interval '30 days',
  branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  customer_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  membership_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  min_spend numeric(12,2),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','active','paused','completed','archived')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_campaigns_tenant
  ON public.loyalty_campaigns (tenant_id, status, start_date, end_date);

CREATE TABLE IF NOT EXISTS public.loyalty_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  challenge_type text NOT NULL DEFAULT 'visit_count'
    CHECK (challenge_type IN ('visit_count','service_completion','category_explorer','spend_target','time_based','referral_count','review_submission','streak_maintenance','event_attendance','package_purchase')),
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL DEFAULT now() + interval '30 days',
  completion_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  required_visits integer,
  required_services jsonb NOT NULL DEFAULT '[]'::jsonb,
  required_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  required_spend numeric(12,2),
  bonus_points integer NOT NULL DEFAULT 0,
  reward_id uuid REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL,
  badge_id uuid,
  eligible_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  services jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_participants integer,
  completion_limit integer NOT NULL DEFAULT 1,
  leaderboard_enabled boolean NOT NULL DEFAULT false,
  terms text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('draft','active','paused','completed','archived')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_challenges_tenant
  ON public.loyalty_challenges (tenant_id, status, start_date, end_date);

CREATE TABLE IF NOT EXISTS public.loyalty_challenge_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL REFERENCES public.loyalty_challenges(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  progress integer NOT NULL DEFAULT 0,
  target integer NOT NULL DEFAULT 1,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (challenge_id, profile_id)
);
CREATE INDEX IF NOT EXISTS idx_loyalty_challenge_progress_profile
  ON public.loyalty_challenge_progress (profile_id, is_completed);

CREATE TABLE IF NOT EXISTS public.loyalty_streaks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  streak_type text NOT NULL DEFAULT 'consecutive_weekly_visits'
    CHECK (streak_type IN ('consecutive_weekly_visits','consecutive_monthly_visits','consecutive_rebookings','consecutive_on_time','consecutive_package_renewals','consecutive_membership_renewals','custom')),
  qualifying_periods integer NOT NULL DEFAULT 3,
  min_visits_per_period integer NOT NULL DEFAULT 1,
  required_service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  required_category_id uuid,
  bonus_points integer NOT NULL DEFAULT 0,
  reward_id uuid REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL,
  grace_period_days integer NOT NULL DEFAULT 0,
  allow_one_missed_period boolean NOT NULL DEFAULT false,
  reset_on_failure boolean NOT NULL DEFAULT true,
  notify_before_expire boolean NOT NULL DEFAULT true,
  max_streak_level integer,
  repeat_reward boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_streaks_tenant
  ON public.loyalty_streaks (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.loyalty_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  icon text NOT NULL DEFAULT 'award',
  qualification_conditions jsonb NOT NULL DEFAULT '{}'::jsonb,
  progress_logic jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_hidden boolean NOT NULL DEFAULT false,
  is_repeatable boolean NOT NULL DEFAULT false,
  bonus_points integer NOT NULL DEFAULT 0,
  reward_id uuid REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL,
  tier_points integer NOT NULL DEFAULT 0,
  expiry_days integer,
  customer_sharing boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_badges_tenant
  ON public.loyalty_badges (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.loyalty_member_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  badge_id uuid NOT NULL REFERENCES public.loyalty_badges(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (badge_id, profile_id)
);
CREATE INDEX IF NOT EXISTS idx_loyalty_member_badges_profile
  ON public.loyalty_member_badges (profile_id);

CREATE TABLE IF NOT EXISTS public.loyalty_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  reward_id uuid NOT NULL REFERENCES public.loyalty_rewards(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  points_cost integer NOT NULL,
  cash_paid numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','fulfilled','cancelled','expired')),
  approval_status text NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending','approved','rejected')),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  fulfilled_at timestamptz,
  notes text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_redemptions_tenant
  ON public.loyalty_redemptions (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loyalty_redemptions_profile
  ON public.loyalty_redemptions (profile_id, status);

CREATE TABLE IF NOT EXISTS public.loyalty_retention_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  trigger_type text NOT NULL,
  trigger_days integer,
  reward_type text NOT NULL DEFAULT 'bonus_points'
    CHECK (reward_type IN ('bonus_points','double_points_period','free_addon','upgrade','voucher','priority_booking','service_recommendation','custom')),
  bonus_points integer NOT NULL DEFAULT 0,
  promo_points_expiry_days integer NOT NULL DEFAULT 14,
  channels jsonb NOT NULL DEFAULT '["email"]'::jsonb,
  eligible_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  stop_on_visit boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_retention_rules_tenant
  ON public.loyalty_retention_rules (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.loyalty_point_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  fee integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','completed','cancelled','rejected')),
  approval_status text NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending','approved','rejected')),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  otp_verified boolean NOT NULL DEFAULT false,
  notes text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS idx_loyalty_transfers_tenant
  ON public.loyalty_point_transfers (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loyalty_transfers_sender
  ON public.loyalty_point_transfers (sender_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_transfers_recipient
  ON public.loyalty_point_transfers (recipient_id);

CREATE TABLE IF NOT EXISTS public.loyalty_charities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  logo_url text,
  registration_details text,
  donation_conversion_rate numeric(12,4) NOT NULL DEFAULT 0.01,
  min_points integer NOT NULL DEFAULT 100,
  max_points integer,
  campaign_start date,
  campaign_end date,
  tenant_contribution_pct numeric(5,2) NOT NULL DEFAULT 0,
  is_verified boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_charities_tenant
  ON public.loyalty_charities (tenant_id, is_active, is_verified);

CREATE TABLE IF NOT EXISTS public.loyalty_donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  charity_id uuid NOT NULL REFERENCES public.loyalty_charities(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  points integer NOT NULL,
  dollar_value numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pledged'
    CHECK (status IN ('pledged','approved','settled','cancelled','refunded')),
  settlement_reference text,
  receipt_sent boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_loyalty_donations_tenant
  ON public.loyalty_donations (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.loyalty_review_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  review_type text NOT NULL DEFAULT 'internal_rating'
    CHECK (review_type IN ('internal_rating','internal_written','review_with_photo','google_review','facebook_review','instagram_story','tiktok_post','other_external')),
  base_points integer NOT NULL DEFAULT 100,
  photo_bonus integer NOT NULL DEFAULT 0,
  external_review_bonus integer NOT NULL DEFAULT 0,
  verification_method text NOT NULL DEFAULT 'manual'
    CHECK (verification_method IN ('manual','auto','screenshot','url')),
  review_url text,
  min_review_length integer,
  max_rewards_per_customer integer NOT NULL DEFAULT 1,
  min_days_between_rewards integer NOT NULL DEFAULT 30,
  flag_suspicious boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_review_rewards_tenant
  ON public.loyalty_review_rewards (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.loyalty_game_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  game_type text NOT NULL DEFAULT 'spin_to_win'
    CHECK (game_type IN ('spin_to_win','scratch_card')),
  is_active boolean NOT NULL DEFAULT true,
  trigger_event text NOT NULL DEFAULT 'after_completed_appointment'
    CHECK (trigger_event IN ('after_completed_appointment','manual','on_demand')),
  max_plays integer NOT NULL DEFAULT 1,
  eligible_tiers jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  eligible_services jsonb NOT NULL DEFAULT '[]'::jsonb,
  require_approval_for_high_value boolean NOT NULL DEFAULT true,
  high_value_threshold integer NOT NULL DEFAULT 500,
  expected_cost_per_play numeric(12,4) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','active','paused','archived')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_game_campaigns_tenant
  ON public.loyalty_game_campaigns (tenant_id, status);

CREATE TABLE IF NOT EXISTS public.loyalty_game_prizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES public.loyalty_game_campaigns(id) ON DELETE CASCADE,
  name text NOT NULL,
  prize_type text NOT NULL DEFAULT 'points'
    CHECK (prize_type IN ('points','reward_id','voucher','free_addon','nothing')),
  reward_id uuid REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL,
  points_value integer NOT NULL DEFAULT 0,
  probability numeric(5,2) NOT NULL DEFAULT 0,
  inventory integer,
  expiry_days integer,
  is_high_value boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_game_prizes_game
  ON public.loyalty_game_prizes (game_id, sort_order);

CREATE TABLE IF NOT EXISTS public.loyalty_game_plays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  game_id uuid NOT NULL REFERENCES public.loyalty_game_campaigns(id) ON DELETE CASCADE,
  prize_id uuid REFERENCES public.loyalty_game_prizes(id) ON DELETE SET NULL,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  result text,
  points_awarded integer NOT NULL DEFAULT 0,
  approved boolean NOT NULL DEFAULT false,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  played_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_game_plays_profile
  ON public.loyalty_game_plays (profile_id, played_at DESC);

CREATE TABLE IF NOT EXISTS public.loyalty_fraud_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rule_triggered text NOT NULL,
  risk_reason text,
  risk_status text NOT NULL DEFAULT 'monitor'
    CHECK (risk_status IN ('normal','monitor','suspicious','restricted','blocked')),
  related_transactions jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommended_action text,
  assigned_reviewer uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution text,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_fraud_flags_tenant
  ON public.loyalty_fraud_flags (tenant_id, risk_status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.loyalty_notification_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  kind text NOT NULL,
  channel text NOT NULL DEFAULT 'email'
    CHECK (channel IN ('email','sms','push','in_app','whatsapp')),
  locale text NOT NULL DEFAULT 'en'
    CHECK (locale IN ('en','ar')),
  title text NOT NULL,
  body text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, kind, channel, locale)
);
CREATE INDEX IF NOT EXISTS idx_loyalty_notif_templates_tenant
  ON public.loyalty_notification_templates (tenant_id, kind, channel, locale);

CREATE TABLE IF NOT EXISTS public.loyalty_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  profile_id uuid,
  entity_type text NOT NULL,
  entity_id uuid,
  action text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  performed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_audit_logs_tenant
  ON public.loyalty_audit_logs (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loyalty_audit_logs_entity
  ON public.loyalty_audit_logs (entity_type, entity_id);

CREATE TABLE IF NOT EXISTS public.loyalty_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  business_type text,
  template_key text NOT NULL,
  program_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  tiers_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  earning_rules_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  rewards_config jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_templates_key
  ON public.loyalty_templates (template_key);

/* ===================================================================
   6. Add loyalty_ledger.campaign_id FK (loyalty_campaigns now exists)
   =================================================================== */

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'loyalty_ledger'
      AND column_name = 'campaign_id'
  ) THEN
    ALTER TABLE public.loyalty_ledger
      ADD COLUMN campaign_id uuid REFERENCES public.loyalty_campaigns(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_campaign
  ON public.loyalty_ledger (tenant_id, campaign_id);

/* ===================================================================
   7. RLS — enable + policies on all new tables
   =================================================================== */

DO $$
DECLARE t text;
BEGIN
  FOR t IN VALUES
    ('loyalty_earning_rules'),('loyalty_campaigns'),('loyalty_challenges'),
    ('loyalty_challenge_progress'),('loyalty_streaks'),('loyalty_badges'),
    ('loyalty_member_badges'),('loyalty_redemptions'),('loyalty_retention_rules'),
    ('loyalty_point_transfers'),('loyalty_charities'),('loyalty_donations'),
    ('loyalty_review_rewards'),('loyalty_game_campaigns'),('loyalty_game_prizes'),
    ('loyalty_game_plays'),('loyalty_fraud_flags'),('loyalty_notification_templates'),
    ('loyalty_audit_logs')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

DO $$
DECLARE
  tbl text;
  pol_prefix text;
BEGIN
  FOR tbl, pol_prefix IN VALUES
    ('loyalty_earning_rules','loyalty_earning_rules'),
    ('loyalty_campaigns','loyalty_campaigns'),
    ('loyalty_challenges','loyalty_challenges'),
    ('loyalty_challenge_progress','loyalty_challenge_progress'),
    ('loyalty_streaks','loyalty_streaks'),
    ('loyalty_badges','loyalty_badges'),
    ('loyalty_member_badges','loyalty_member_badges'),
    ('loyalty_redemptions','loyalty_redemptions'),
    ('loyalty_retention_rules','loyalty_retention_rules'),
    ('loyalty_point_transfers','loyalty_point_transfers'),
    ('loyalty_charities','loyalty_charities'),
    ('loyalty_donations','loyalty_donations'),
    ('loyalty_review_rewards','loyalty_review_rewards'),
    ('loyalty_game_campaigns','loyalty_game_campaigns'),
    ('loyalty_game_prizes','loyalty_game_prizes'),
    ('loyalty_game_plays','loyalty_game_plays'),
    ('loyalty_fraud_flags','loyalty_fraud_flags'),
    ('loyalty_notification_templates','loyalty_notif_templates')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_prefix || '_select', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated
      USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())',
      pol_prefix || '_select', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_prefix || '_insert', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated
      WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())',
      pol_prefix || '_insert', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_prefix || '_update', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated
      USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
      WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())',
      pol_prefix || '_update', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_prefix || '_delete', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated
      USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())',
      pol_prefix || '_delete', tbl);
  END LOOP;
END $$;

-- loyalty_audit_logs: select + insert only, no update/delete
DROP POLICY IF EXISTS "loyalty_audit_logs_select" ON public.loyalty_audit_logs;
CREATE POLICY "loyalty_audit_logs_select" ON public.loyalty_audit_logs FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "loyalty_audit_logs_insert" ON public.loyalty_audit_logs;
CREATE POLICY "loyalty_audit_logs_insert" ON public.loyalty_audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

-- loyalty_templates: platform admin only (CRUD)
ALTER TABLE public.loyalty_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "loyalty_templates_select" ON public.loyalty_templates;
CREATE POLICY "loyalty_templates_select" ON public.loyalty_templates FOR SELECT TO authenticated
  USING (public.is_platform_admin());

DROP POLICY IF EXISTS "loyalty_templates_insert" ON public.loyalty_templates;
CREATE POLICY "loyalty_templates_insert" ON public.loyalty_templates FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "loyalty_templates_update" ON public.loyalty_templates;
CREATE POLICY "loyalty_templates_update" ON public.loyalty_templates FOR UPDATE TO authenticated
  USING (public.is_platform_admin()) WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "loyalty_templates_delete" ON public.loyalty_templates;
CREATE POLICY "loyalty_templates_delete" ON public.loyalty_templates FOR DELETE TO authenticated
  USING (public.is_platform_admin());

-- Customer self-access policies (see own data)
DROP POLICY IF EXISTS "loyalty_challenge_progress_own_select" ON public.loyalty_challenge_progress;
CREATE POLICY "loyalty_challenge_progress_own_select" ON public.loyalty_challenge_progress FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "loyalty_member_badges_own_select" ON public.loyalty_member_badges;
CREATE POLICY "loyalty_member_badges_own_select" ON public.loyalty_member_badges FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "loyalty_game_plays_own_select" ON public.loyalty_game_plays;
CREATE POLICY "loyalty_game_plays_own_select" ON public.loyalty_game_plays FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "loyalty_redemptions_own_select" ON public.loyalty_redemptions;
CREATE POLICY "loyalty_redemptions_own_select" ON public.loyalty_redemptions FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "loyalty_donations_own_select" ON public.loyalty_donations;
CREATE POLICY "loyalty_donations_own_select" ON public.loyalty_donations FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "loyalty_point_transfers_own_select" ON public.loyalty_point_transfers;
CREATE POLICY "loyalty_point_transfers_own_select" ON public.loyalty_point_transfers FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

/* ===================================================================
   8. Backfill: ensure every existing tenant has a loyalty_programs row
   =================================================================== */

INSERT INTO public.loyalty_programs (tenant_id)
SELECT t.id FROM public.tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM public.loyalty_programs lp WHERE lp.tenant_id = t.id
)
ON CONFLICT (tenant_id) DO NOTHING;

/* ===================================================================
   9. Seed default loyalty templates
   =================================================================== */

INSERT INTO public.loyalty_templates (name, description, template_key, program_config, is_default)
VALUES
  ('Basic Points', 'One point per currency spent. Points awarded after completed paid visit. Basic reward catalog + birthday bonus.', 'basic_points',
   '{"calculation_method":"spend_based","award_timing":"after_completion","expiry_rule":"fixed_months","standard_expiry_days":365}'::jsonb, true),
  ('Visit Rewards', 'Points per completed appointment, visit milestones, free add-ons, win-back rewards.', 'visit_rewards',
   '{"calculation_method":"visit_based","award_timing":"after_completion","expiry_rule":"fixed_months","standard_expiry_days":365}'::jsonb, false),
  ('Tiered Membership', 'Silver, Gold, Platinum tiers with rolling 12-month qualification, tier-specific rewards, priority booking.', 'tiered_membership',
   '{"calculation_method":"hybrid","award_timing":"after_completion","expiry_rule":"rolling_12"}'::jsonb, false),
  ('Gamified Loyalty', 'Streaks, badges, challenges, spin-to-win, category explorer.', 'gamified_loyalty',
   '{"calculation_method":"hybrid","award_timing":"after_completion","expiry_rule":"fixed_months","standard_expiry_days":365}'::jsonb, false),
  ('Clinic Loyalty', 'Treatment-plan progress, follow-up visit rewards, package renewals, profile-completion incentives.', 'clinic_loyalty',
   '{"calculation_method":"service_based","award_timing":"after_completion","expiry_rule":"fixed_months","standard_expiry_days":365}'::jsonb, false),
  ('Spa Loyalty', 'Off-peak points, upgrades, add-ons, guest passes, anniversary rewards, VIP access.', 'spa_loyalty',
   '{"calculation_method":"spend_based","award_timing":"after_completion","expiry_rule":"fixed_months","standard_expiry_days":365}'::jsonb, false)
ON CONFLICT (template_key) DO NOTHING;
