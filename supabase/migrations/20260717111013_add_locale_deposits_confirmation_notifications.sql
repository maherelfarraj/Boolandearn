/*
# Foundation: i18n locale, booking confirmation notifications, deposit support, loyalty notification kinds

1. New Columns
   - `profiles.locale` (text, default 'en') — persists each customer's
     language preference (en/ar) for localized notifications + RTL rendering.
   - `profiles.loyalty_enrolled_at` (timestamptz, nullable) — enrollment
     timestamp for the loyalty program; null means not enrolled.
   - `bookings.deposit_amount` (numeric, nullable) — deposit amount charged
     at booking time when a service requires a deposit.
   - `bookings.deposit_paid` (boolean, default false) — whether the deposit
     has been charged.
   - `bookings.balance_due` (numeric, nullable) — remaining amount owed at
     the visit.
   - `services.deposit_required` (boolean, default false) — whether this
     service requires a deposit at booking.
   - `services.deposit_amount` (numeric, nullable) — fixed or percentage
     deposit amount for this service.
   - `services.deposit_type` (text, default 'fixed') — 'fixed' or 'percent'.

2. Notification Kinds Expanded
   - `customer_notifications.kind` gains: 'confirmation',
     'points_earned','points_pending','reward_unlocked','reward_redeemed',
     'reward_expiring','points_expiring','tier_downgrade_warning',
     'streak_started','streak_at_risk','streak_completed','challenge_started',
     'challenge_progress','challenge_completed','badge_earned',
     'referral_completed','transfer_received','anniversary_reward',
     'birthday_reward','winback_bonus','waitlist_conversion_reward',
     'review_reward_approved','redemption_rejected','cancellation_karma'.

3. Booking Confirmation Notification Trigger
   - `notify_booking_confirmation()` fires AFTER UPDATE on `bookings` when
     status transitions to 'confirmed'. Enqueues a 'confirmation'
     customer_notification row idempotently (skips if one already exists for
     that booking).

4. Security
   - No RLS changes. New columns inherit existing table policies.
   - All new notification kinds are additive to the CHECK constraint.
*/

/* ---------- 1. profiles locale + enrollment ---------- */
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT 'en'
    CHECK (locale IN ('en','ar'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS loyalty_enrolled_at timestamptz;

/* ---------- 2. booking deposit columns ---------- */
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS deposit_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS deposit_paid boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS balance_due numeric(12,2);

/* ---------- 3. service deposit config ---------- */
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS deposit_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deposit_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS deposit_type text NOT NULL DEFAULT 'fixed'
    CHECK (deposit_type IN ('fixed','percent'));

/* ---------- 4. expand notification kinds ---------- */
ALTER TABLE public.customer_notifications
  DROP CONSTRAINT IF EXISTS customer_notifications_kind_check;
ALTER TABLE public.customer_notifications
  ADD CONSTRAINT customer_notifications_kind_check
  CHECK (kind = ANY (ARRAY[
    'review_request','reminder','promo','general',
    'waitlist_available','winback','tier_upgrade',
    'confirmation',
    'points_earned','points_pending','reward_unlocked','reward_redeemed',
    'reward_expiring','points_expiring','tier_downgrade_warning',
    'streak_started','streak_at_risk','streak_completed','challenge_started',
    'challenge_progress','challenge_completed','badge_earned',
    'referral_completed','transfer_received','anniversary_reward',
    'birthday_reward','winback_bonus','waitlist_conversion_reward',
    'review_reward_approved','redemption_rejected','cancellation_karma'
  ]));

/* ---------- 5. booking confirmation notification trigger ---------- */

CREATE OR REPLACE FUNCTION public.notify_booking_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_id uuid;
  tenant_row record;
  svc_name text;
BEGIN
  IF NEW.status <> 'confirmed' THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'confirmed' THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS NULL OR NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id INTO existing_id FROM public.customer_notifications
   WHERE booking_id = NEW.id AND kind = 'confirmation'
   LIMIT 1;
  IF FOUND THEN
    RETURN NEW;
  END IF;

  SELECT name INTO svc_name FROM public.services WHERE id = NEW.service_id LIMIT 1;
  IF svc_name IS NULL THEN
    svc_name := 'your appointment';
  END IF;

  INSERT INTO public.customer_notifications (
    tenant_id, profile_id, booking_id, kind, title, body, action_href
  ) VALUES (
    NEW.tenant_id,
    NEW.user_id,
    NEW.id,
    'confirmation',
    'Booking confirmed',
    'Your booking for ' || svc_name || ' has been confirmed. We look forward to seeing you!',
    '/portal'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_booking_confirmation_notify ON public.bookings;
CREATE TRIGGER trg_booking_confirmation_notify
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  WHEN (NEW.status = 'confirmed' AND OLD.status IS DISTINCT FROM 'confirmed')
  EXECUTE FUNCTION public.notify_booking_confirmation();
