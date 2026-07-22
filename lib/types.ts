export type ServiceCategory = 'Body' | 'Face' | 'Wellness';

export type BookingResourceMode =
  | 'therapist_only'
  | 'room_only'
  | 'therapist_and_room'
  | 'therapist_or_room'
  | 'no_resource'
  | 'equipment_only'
  | 'therapist_and_equipment'
  | 'room_and_equipment'
  | 'therapist_room_and_equipment';

export interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  category: ServiceCategory;
  image_url: string | null;
  created_at: string;
  booking_resource_mode: BookingResourceMode;
  preparation_minutes: number;
  cleanup_minutes: number;
  therapist_buffer_before_minutes: number;
  therapist_buffer_after_minutes: number;
  room_buffer_before_minutes: number;
  room_buffer_after_minutes: number;
  allow_customer_select_therapist: boolean;
  allow_customer_select_room: boolean;
  allow_automatic_assignment: boolean;
  max_simultaneous_bookings: number;
  online_booking_enabled: boolean;
  requires_equipment?: boolean;
  equipment_buffer_before_minutes?: number;
  equipment_buffer_after_minutes?: number;
  gender_preference?: 'any' | 'male' | 'female' | null;
  cancellation_window_hours?: number;
  rescheduling_window_hours?: number;
  no_show_fee?: number;
  loyalty_points_override?: number | null;
  tenant_id?: string | null;
  branch_id?: string | null;
  deposit_required?: boolean;
  deposit_amount?: number | null;
  deposit_type?: string;
  service_category_id?: string | null;
  sort_order?: number;
  is_active?: boolean;
}

export interface RoomType {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Room {
  id: string;
  name: string;
  room_type_id: string | null;
  capacity: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  room_type?: RoomType | null;
}

export interface ServiceRoomType {
  service_id: string;
  room_type_id: string;
  priority: number;
  created_at: string;
}

export interface StaffService {
  staff_id: string;
  service_id: string;
  is_qualified: boolean;
  experience_level: string | null;
  custom_duration_minutes: number | null;
  can_accept_online_booking: boolean;
  created_at: string;
}

export interface AppointmentStaff {
  id: string;
  booking_id: string;
  staff_id: string;
  start_at: string;
  end_at: string;
  assignment_type: 'auto' | 'manual' | 'customer_preferred';
  created_at: string;
}

export interface AppointmentRoom {
  id: string;
  booking_id: string;
  room_id: string;
  start_at: string;
  end_at: string;
  assignment_type: 'auto' | 'manual';
  created_at: string;
}

export interface StaffWorkingHours {
  id: string;
  staff_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
  created_at: string;
}

export interface StaffTimeOff {
  id: string;
  staff_id: string;
  start_at: string;
  end_at: string;
  reason: string | null;
  created_at: string;
}

export interface BookingHold {
  id: string;
  session_token: string;
  user_id: string | null;
  service_id: string;
  staff_id: string | null;
  room_id: string | null;
  customer_start: string;
  customer_end: string;
  staff_start: string | null;
  staff_end: string | null;
  room_start: string | null;
  room_end: string | null;
  equipment_id?: string | null;
  equipment_type_id?: string | null;
  equipment_start?: string | null;
  equipment_end?: string | null;
  expires_at: string;
  created_at: string;
}

export interface Profile {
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

export type BookingStatus = 'confirmed' | 'cancelled' | 'completed';

export interface Booking {
  id: string;
  user_id: string;
  service_id: string;
  booking_date: string;
  time_slot: string;
  status: BookingStatus;
  notes: string | null;
  total_price: number;
  points_earned: number;
  points_redeemed: number;
  staff_id: string | null;
  promo_code_id: string | null;
  created_at: string;
  service?: Service;
}

export type LoyaltyTransactionType = 'earned' | 'redeemed';

export interface LoyaltyTransaction {
  id: string;
  user_id: string;
  booking_id: string | null;
  points: number;
  transaction_type: LoyaltyTransactionType;
  description: string | null;
  created_at: string;
}

export const TIME_SLOTS = [
  '9:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '1:00 PM',
  '2:00 PM',
  '3:00 PM',
  '4:00 PM',
  '5:00 PM',
  '6:00 PM',
  '7:00 PM',
];

export const POINTS_PER_DOLLAR = 10;
export const POINTS_TO_DOLLAR_RATIO = 100; // 100 points = $1
export const MIN_REDEMPTION_POINTS = 500;

export interface Staff {
  id: string;
  name: string;
  bio: string | null;
  specialties: string[];
  image_url: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ServicePackage {
  id: string;
  name: string;
  service_id: string;
  session_count: number;
  price: number;
  is_active: boolean;
  created_at: string;
  service?: Service;
}

export interface CustomerPackage {
  id: string;
  user_id: string;
  package_id: string;
  sessions_remaining: number;
  created_at: string;
  package?: ServicePackage;
}

export type PromoCodeType = 'percent' | 'fixed';

export interface PromoCode {
  id: string;
  code: string;
  type: PromoCodeType;
  value: number;
  min_purchase: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ServiceAddon {
  id: string;
  service_id: string;
  name: string;
  price: number;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
}

export interface BookingAddon {
  id: string;
  booking_id: string;
  addon_id: string;
  price_at_booking: number;
  created_at: string;
}

export interface MembershipPlan {
  id: string;
  name: string;
  tagline: string | null;
  price_monthly: number;
  discount_percent: number;
  priority_booking: boolean;
  free_sessions_monthly: number;
  color: string;
  is_active: boolean;
  created_at: string;
  plan_type?: string;
  credits_granted_monthly?: number;
  rollover_limit?: number;
  rollover_months?: number;
  max_accumulated_credits?: number;
  pause_allowed?: boolean;
  max_pause_periods_year?: number;
  max_pause_days?: number;
  pause_fee?: number;
  early_termination_fee?: number;
  trial_days?: number;
  auto_renew?: boolean;
  grace_period_days?: number;
  billing_cycle?: string;
  covered_service_category_id?: string | null;
  tenant_id?: string | null;
}

export interface CustomerMembership {
  id: string;
  user_id: string;
  plan_id: string;
  started_at: string;
  membership_status: string;
  cancelled_at: string | null;
  created_at: string;
  plan?: MembershipPlan;
}

export interface CustomerNote {
  id: string;
  customer_id: string;
  admin_id: string;
  note: string;
  created_at: string;
}

export interface Referral {
  id: string;
  referrer_id: string;
  referee_id: string;
  bonus_points: number;
  created_at: string;
}

// ============================================================
// Landing Page Builder
// ============================================================

export type LandingPageBlockType =
  | 'hero'
  | 'services_grid'
  | 'featured_services'
  | 'team'
  | 'testimonials'
  | 'gallery'
  | 'about'
  | 'gift_card_banner'
  | 'cta_banner'
  | 'contact'
  | 'faq'
  | 'hours';

export interface LandingPageBlock {
  type: LandingPageBlockType;
  enabled: boolean;
  config: Record<string, any>;
}

export interface LandingPageTheme {
  hero_layout?: 'split' | 'centered' | 'full_bleed';
  button_style?: 'pill' | 'rounded' | 'square';
  font_family?: 'system' | 'serif';
  spacing?: 'compact' | 'comfortable' | 'spacious';
  primary_color?: string;
  accent_color?: string;
}

export interface LandingPageSeo {
  seo_title?: string | null;
  seo_description?: string | null;
  og_image_url?: string | null;
}

export interface LandingPageTemplate {
  id: string;
  template_key: string;
  name: string;
  description: string | null;
  business_type: string | null;
  default_blocks: LandingPageBlock[];
  default_theme: LandingPageTheme;
  default_seo: LandingPageSeo;
  is_active: boolean;
  sort_order: number;
}

export interface TenantLandingPage {
  id: string;
  tenant_id: string;
  template_key: string | null;
  is_published: boolean;
  blocks: LandingPageBlock[];
  theme: LandingPageTheme;
  seo_overrides: LandingPageSeo;
  created_at: string;
  updated_at: string;
}

export interface DemoRequest {
  id: string;
  full_name: string;
  business_name: string;
  business_type: string;
  email: string;
  phone: string | null;
  team_size: string;
  message: string | null;
  plan_interest: string | null;
  status: string;
  created_at: string;
}
