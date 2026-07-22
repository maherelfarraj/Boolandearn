export interface LoyaltyProgram {
  id: string;
  tenant_id: string;
  name: string;
  is_active: boolean;
  points_per_currency: number;
  points_per_visit: number;
  welcome_bonus: number;
  expiry_days: number;
  redeem_value_per_point: number;
  terms_url: string | null;
  description: string | null;
  program_start_date: string | null;
  points_display_name: string;
  points_label_singular: string;
  points_label_plural: string;
  program_icon: string;
  program_theme: string;
  terms_and_conditions: string | null;
  consent_required: boolean;
  min_customer_age: number | null;
  auto_enrollment: boolean;
  manual_enrollment: boolean;
  enroll_after_first_visit: boolean;
  enroll_via_portal: boolean;
  enroll_via_qr: boolean;
  membership_number_format: string;
  calculation_method: string;
  award_timing: string;
  points_rounding: string;
  expiry_rule: string;
  expiry_months: number | null;
  standard_expiry_days: number;
  bonus_expiry_days: number;
  expiry_warning_days: number;
  send_expiry_notifications: boolean;
  expiry_grace_period: number;
  allow_expiry_override: boolean;
  loyalty_budget_pct: number;
  max_monthly_points: number | null;
  max_annual_points: number | null;
  max_liability_amount: number | null;
  warning_threshold_pct: number;
  auto_pause_threshold_pct: number;
  require_approval_above: number | null;
  exclude_taxes: boolean;
  exclude_tips: boolean;
  exclude_giftcard_from_standard: boolean;
  max_points_per_transaction: number | null;
  points_plus_cash_enabled: boolean;
  min_points_contribution: number;
  max_points_contribution_pct: number;
  point_conversion_rate: number;
  refund_allocation: string;
  transfers_enabled: boolean;
  min_transfer: number;
  max_transfer: number;
  monthly_transfer_limit: number | null;
  annual_transfer_limit: number | null;
  transfer_fee_pct: number;
  setup_completed: boolean;
  setup_template: string | null;
}

export interface LoyaltyTier {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  min_points: number;
  multiplier: number;
  perks: string[];
  color: string;
  sort_order: number;
  min_visits: number;
  min_spend: number;
  qualification_logic: string;
  qualification_period: string;
  custom_period_days: number | null;
  grace_period_days: number;
  auto_upgrade: boolean;
  auto_downgrade: boolean;
  require_approval_upgrade: boolean;
  protect_from_downgrade: boolean;
  tier_pricing: Record<string, unknown>;
  booking_access: Record<string, unknown>;
  communication_channels: string[];
  icon: string | null;
}

export type RewardKind =
  | 'discount_percent' | 'discount_amount' | 'free_service' | 'free_product'
  | 'gift' | 'upgrade' | 'priority_slot' | 'vip_booking' | 'guest_pass'
  | 'event_invitation' | 'consultation' | 'multiplier_voucher'
  | 'charity_donation' | 'custom';

export interface LoyaltyReward {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  cost_points: number;
  kind: RewardKind;
  value: number | null;
  service_id: string | null;
  product_id: string | null;
  redemption_limit: number | null;
  is_active: boolean;
  image_url: string | null;
  cash_contribution: number | null;
  min_tier_id: string | null;
  eligible_branches: string[];
  eligible_services: string[];
  eligible_categories: string[];
  eligible_staff: string[];
  available_days: string[];
  available_hours: Record<string, string>;
  start_date: string | null;
  end_date: string | null;
  inventory: number | null;
  per_member_limit: number | null;
  total_redemption_limit: number | null;
  requires_approval: boolean;
  booking_required: boolean;
  cancellation_policy: string | null;
  expiry_after_redemption_days: number | null;
  transferable: boolean;
  stackable: boolean;
  terms: string | null;
}

export interface LoyaltyEarningRule {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  rule_type: string;
  branches: string[];
  customer_segments: string[];
  membership_tiers: string[];
  services: string[];
  service_categories: string[];
  products: string[];
  staff_members: string[];
  rooms: string[];
  booking_channels: string[];
  days_of_week: string[];
  start_time: string | null;
  end_time: string | null;
  start_date: string | null;
  end_date: string | null;
  point_multiplier: number;
  fixed_bonus_points: number;
  max_points: number | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  is_stackable: boolean;
  priority: number;
  requires_approval: boolean;
  points_expiry_days: number | null;
}

export interface LoyaltyCampaign {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  campaign_type: string;
  multiplier: number;
  bonus_points: number;
  start_date: string;
  end_date: string;
  branches: string[];
  service_categories: string[];
  services: string[];
  customer_segments: string[];
  membership_tiers: string[];
  min_spend: number | null;
  status: string;
}

export interface LoyaltyChallenge {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  challenge_type: string;
  start_date: string;
  end_date: string;
  required_visits: number | null;
  required_spend: number | null;
  bonus_points: number;
  reward_id: string | null;
  badge_id: string | null;
  completion_limit: number;
  leaderboard_enabled: boolean;
  status: string;
}

export interface LoyaltyStreak {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  streak_type: string;
  qualifying_periods: number;
  min_visits_per_period: number;
  bonus_points: number;
  reward_id: string | null;
  grace_period_days: number;
  allow_one_missed_period: boolean;
  reset_on_failure: boolean;
  notify_before_expire: boolean;
  max_streak_level: number | null;
  repeat_reward: boolean;
}

export interface LoyaltyBadge {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  icon: string;
  is_hidden: boolean;
  is_repeatable: boolean;
  bonus_points: number;
  reward_id: string | null;
  tier_points: number;
  expiry_days: number | null;
  customer_sharing: boolean;
  is_active: boolean;
}

export interface LoyaltyRedemption {
  id: string;
  tenant_id: string;
  program_id: string;
  reward_id: string;
  profile_id: string;
  booking_id: string | null;
  points_cost: number;
  cash_paid: number;
  status: string;
  approval_status: string;
  approved_by: string | null;
  approved_at: string | null;
  fulfilled_at: string | null;
  notes: string | null;
  created_at: string;
  reward?: { name: string; kind: RewardKind } | null;
  profile?: { full_name: string | null; phone: string | null } | null;
}

export interface LoyaltyLedgerEntry {
  id: string;
  tenant_id: string;
  profile_id: string;
  kind: string;
  points: number;
  balance_after: number | null;
  reason: string | null;
  reference_type: string | null;
  reference_id: string | null;
  status: string;
  campaign_id: string | null;
  rule_id: string | null;
  branch_id: string | null;
  expiry_date: string | null;
  reversal_ref: string | null;
  approval_status: string;
  metadata: Record<string, unknown>;
  created_at: string;
  profile?: { full_name: string | null } | null;
}

export interface LoyaltyRetentionRule {
  id: string;
  tenant_id: string;
  program_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  trigger_type: string;
  trigger_days: number | null;
  reward_type: string;
  bonus_points: number;
  promo_points_expiry_days: number;
  channels: string[];
  stop_on_visit: boolean;
}

export interface LoyaltyFraudFlag {
  id: string;
  tenant_id: string;
  profile_id: string;
  rule_triggered: string;
  risk_reason: string | null;
  risk_status: string;
  recommended_action: string | null;
  assigned_reviewer: string | null;
  resolution: string | null;
  resolved_at: string | null;
  created_at: string;
  profile?: { full_name: string | null; phone: string | null } | null;
}

export interface LoyaltyAuditLog {
  id: string;
  tenant_id: string;
  entity_type: string;
  entity_id: string | null;
  action: string;
  performed_by: string | null;
  created_at: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
}

export interface LoyaltyNotificationTemplate {
  id: string;
  tenant_id: string;
  program_id: string;
  kind: string;
  channel: string;
  locale: string;
  title: string;
  body: string;
  is_active: boolean;
}

export interface LoyaltyPointTransfer {
  id: string;
  tenant_id: string;
  sender_id: string;
  recipient_id: string;
  amount: number;
  fee: number;
  status: string;
  approval_status: string;
  created_at: string;
  completed_at: string | null;
  sender?: { full_name: string | null } | null;
  recipient?: { full_name: string | null } | null;
}

export const REWARD_KIND_LABELS: Record<RewardKind, string> = {
  discount_percent: 'Discount (%)',
  discount_amount: 'Discount (amount)',
  free_service: 'Free Service',
  free_product: 'Free Product',
  gift: 'Gift',
  upgrade: 'Upgrade',
  priority_slot: 'Priority Slot',
  vip_booking: 'VIP Booking',
  guest_pass: 'Guest Pass',
  event_invitation: 'Event Invitation',
  consultation: 'Consultation',
  multiplier_voucher: 'Multiplier Voucher',
  charity_donation: 'Charity Donation',
  custom: 'Custom',
};

export const CALCULATION_METHODS = [
  { value: 'spend_based', label: 'Spend-Based' },
  { value: 'visit_based', label: 'Visit-Based' },
  { value: 'service_based', label: 'Service-Based' },
  { value: 'product_based', label: 'Product-Based' },
  { value: 'membership_based', label: 'Membership-Based' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'custom', label: 'Custom Rules' },
];

export const AWARD_TIMINGS = [
  { value: 'after_completion', label: 'After Appointment Completion' },
  { value: 'after_payment', label: 'After Payment Completion' },
  { value: 'after_invoice', label: 'After Invoice Settlement' },
  { value: 'after_approval', label: 'After Manager Approval' },
  { value: 'after_refund_window', label: 'After Refund Window Ends' },
  { value: 'manual', label: 'Manual Only' },
];

export const POINTS_ROUNDING = [
  { value: 'round_down', label: 'Round Down' },
  { value: 'round_up', label: 'Round Up' },
  { value: 'nearest', label: 'Nearest Whole Point' },
  { value: 'two_decimals', label: 'Two Decimal Places' },
];

export const EXPIRY_RULES = [
  { value: 'never', label: 'Never Expire' },
  { value: 'fixed_days', label: 'Fixed Number of Days' },
  { value: 'fixed_months', label: 'Fixed Number of Months' },
  { value: 'end_year', label: 'End of Calendar Year' },
  { value: 'inactivity', label: 'Expire After Inactivity' },
  { value: 'by_type', label: 'Different Expiry by Point Type' },
];

export const QUALIFICATION_PERIODS = [
  { value: 'rolling_3', label: 'Rolling 3 Months' },
  { value: 'rolling_6', label: 'Rolling 6 Months' },
  { value: 'rolling_12', label: 'Rolling 12 Months' },
  { value: 'calendar_year', label: 'Calendar Year' },
  { value: 'membership_year', label: 'Membership Year' },
  { value: 'lifetime', label: 'Lifetime' },
  { value: 'custom', label: 'Custom Period' },
];

export const EARNING_RULE_TYPES = [
  { value: 'points_per_currency', label: 'Points Per Currency Spent' },
  { value: 'points_per_visit', label: 'Points Per Completed Visit' },
  { value: 'points_per_service', label: 'Points Per Service' },
  { value: 'points_per_product', label: 'Points Per Product' },
  { value: 'off_peak_multiplier', label: 'Off-Peak Multiplier' },
  { value: 'day_of_week_multiplier', label: 'Day-of-Week Multiplier' },
  { value: 'time_of_day_multiplier', label: 'Time-of-Day Multiplier' },
  { value: 'early_bird_booking', label: 'Early-Bird Booking' },
  { value: 'last_minute_booking', label: 'Last-Minute Booking' },
  { value: 'visit_milestone', label: 'Visit Milestone' },
  { value: 'spending_milestone', label: 'Spending Milestone' },
  { value: 'consecutive_visit_streak', label: 'Consecutive Visit Streak' },
  { value: 'monthly_visit_streak', label: 'Monthly Visit Streak' },
  { value: 'category_explorer', label: 'Category Explorer' },
  { value: 'new_service_discovery', label: 'New Service Discovery' },
  { value: 'profile_completion', label: 'Profile Completion' },
  { value: 'waitlist_registration', label: 'Waitlist Registration' },
  { value: 'waitlist_conversion', label: 'Waitlist Conversion' },
  { value: 'review_submission', label: 'Review Submission' },
  { value: 'review_with_photo', label: 'Review with Photo' },
  { value: 'google_review', label: 'Google Review' },
  { value: 'social_media_mention', label: 'Social Media Mention' },
  { value: 'social_media_share', label: 'Social Media Share' },
  { value: 'referral_registration', label: 'Referral Registration' },
  { value: 'referral_first_booking', label: 'Referral First Booking' },
  { value: 'referral_completed_visit', label: 'Referral Completed Visit' },
  { value: 'gift_card_purchase', label: 'Gift Card Purchase' },
  { value: 'gift_card_redemption', label: 'Gift Card Redemption' },
  { value: 'birthday_bonus', label: 'Birthday Bonus' },
  { value: 'joining_anniversary', label: 'Joining Anniversary' },
  { value: 'membership_renewal', label: 'Membership Renewal' },
  { value: 'package_purchase', label: 'Package Purchase' },
  { value: 'subscription_renewal', label: 'Subscription Renewal' },
  { value: 'event_attendance', label: 'Event Attendance' },
  { value: 'survey_completion', label: 'Survey Completion' },
  { value: 'cancellation_with_notice', label: 'Cancellation with Sufficient Notice' },
  { value: 'manual_adjustment', label: 'Manual Adjustment' },
  { value: 'custom_rule', label: 'Custom Rule' },
];

export const NOTIFICATION_KINDS = [
  'points_earned', 'points_pending', 'reward_unlocked', 'reward_redeemed',
  'reward_expiring', 'points_expiring', 'tier_upgraded', 'tier_downgrade_warning',
  'streak_started', 'streak_at_risk', 'streak_completed', 'challenge_started',
  'challenge_progress', 'challenge_completed', 'badge_earned',
  'referral_completed', 'transfer_received', 'anniversary_reward',
  'birthday_reward', 'winback_bonus', 'waitlist_conversion_reward',
  'review_reward_approved', 'redemption_rejected', 'cancellation_karma',
  'confirmation',
];

export const NOTIFICATION_CHANNELS = ['email', 'sms', 'push', 'in_app', 'whatsapp'];

export const FRAUD_RISK_STATUSES = [
  { value: 'normal', label: 'Normal' },
  { value: 'monitor', label: 'Monitor' },
  { value: 'suspicious', label: 'Suspicious' },
  { value: 'restricted', label: 'Restricted' },
  { value: 'blocked', label: 'Blocked' },
];
