/*
# Combined Benefit Calculation Engine

## Summary
Implements the centerpiece integration: at booking time, the system
transparently calculates how membership credits, membership discounts,
promo codes, loyalty points, and gift cards combine — in the
tenant-configured priority order — and returns a full breakdown.

## Configuration
Uses the existing `tenant_settings` table (key-value store) with a
new setting_group 'benefits':
- setting_key 'application_order': jsonb array defining priority,
  e.g. ["membership_credit","membership_discount","promo_discount",
  "loyalty_points","gift_card","cash"]
- setting_key 'combination_rules': jsonb object defining which
  benefits can stack, e.g.
  {"membership_credit_exclusive": true,
   "loyalty_points_max_pct": 50,
   "gift_card_max_pct": 100,
   "promo_stacks_with_membership": false}
- setting_key 'points_earn_basis': text ('final_amount' or
  'original_amount') — whether points are earned on the discounted
  or original price

## Function

### calculate_booking_total()
SECURITY DEFINER RPC that accepts:
- p_service_id, p_addon_ids (uuid[]), p_user_id,
  p_promo_code_id (nullable), p_points_to_redeem (integer),
  p_gift_card_id (nullable), p_use_membership_credit (boolean),
  p_customer_package_id (nullable)

Returns a jsonb object with the full breakdown:
{
  "base_price": 100.00,
  "addon_total": 20.00,
  "subtotal": 120.00,
  "membership_credit_consumed": 2.5,
  "membership_discount_amount": 18.00,
  "promo_discount_amount": 10.00,
  "loyalty_points_discount": 5.00,
  "gift_card_discount": 15.00,
  "package_session_used": false,
  "final_amount": 72.00,
  "points_earned": 72,
  "credits_balance_after": 7.5,
  "breakdown": [ ...ordered line items... ],
  "membership_id": "uuid",
  "membership_plan_name": "Gold",
  "applied_benefits": ["membership_discount","promo_discount",...]
}

The function reads the tenant's application_order and
combination_rules and applies benefits in order, respecting
exclusivity rules and percentage caps.

## Security
- EXECUTE revoked from PUBLIC, granted to service_role +
  authenticated + anon (the booking flow can calculate before
  sign-in; credit consumption happens at confirmation time).

## Notes
1. This function is read-only — it calculates but does not modify
   any balances. Actual credit/points consumption happens in
   confirm_booking_from_hold and consume_membership_credits.
2. If no tenant_settings rows exist for 'benefits', sensible
   defaults are used (membership credit first, then discount, then
   promo, then points, then gift card).
3. Package sessions are handled separately in the booking flow; this
   function reports whether a package session would cover the
   service but does not consume it.
*/

-- ============================================================
-- SEED DEFAULT BENEFIT SETTINGS for existing tenants
-- ============================================================

INSERT INTO tenant_settings (tenant_id, setting_group, setting_key, setting_value)
SELECT t.id, 'benefits', 'application_order',
  '["membership_credit","membership_discount","promo_discount","loyalty_points","gift_card","cash"]'::jsonb
FROM tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM tenant_settings ts
  WHERE ts.tenant_id = t.id
    AND ts.setting_group = 'benefits'
    AND ts.setting_key = 'application_order'
)
ON CONFLICT DO NOTHING;

INSERT INTO tenant_settings (tenant_id, setting_group, setting_key, setting_value)
SELECT t.id, 'benefits', 'combination_rules',
  '{
    "membership_credit_exclusive_with_discount": true,
    "loyalty_points_max_pct": 50,
    "gift_card_max_pct": 100,
    "promo_stacks_with_membership_discount": false
  }'::jsonb
FROM tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM tenant_settings ts
  WHERE ts.tenant_id = t.id
    AND ts.setting_group = 'benefits'
    AND ts.setting_key = 'combination_rules'
)
ON CONFLICT DO NOTHING;

INSERT INTO tenant_settings (tenant_id, setting_group, setting_key, setting_value)
SELECT t.id, 'benefits', 'points_earn_basis',
  '"final_amount"'::jsonb
FROM tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM tenant_settings ts
  WHERE ts.tenant_id = t.id
    AND ts.setting_group = 'benefits'
    AND ts.setting_key = 'points_earn_basis'
)
ON CONFLICT DO NOTHING;

-- ============================================================
-- FUNCTION: calculate_booking_total
-- ============================================================

CREATE OR REPLACE FUNCTION public.calculate_booking_total(
  p_service_id uuid,
  p_addon_ids uuid[] DEFAULT '{}',
  p_user_id uuid DEFAULT NULL,
  p_promo_code_id uuid DEFAULT NULL,
  p_points_to_redeem integer DEFAULT 0,
  p_gift_card_id uuid DEFAULT NULL,
  p_use_membership_credit boolean DEFAULT false,
  p_customer_package_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service services;
  v_tenant_id uuid;
  v_addon_total numeric(10,2) := 0;
  v_base_price numeric(10,2);
  v_subtotal numeric(10,2);
  v_remaining numeric(10,2);
  v_membership_credit_consumed numeric(10,2) := 0;
  v_membership_discount_amount numeric(10,2) := 0;
  v_promo_discount_amount numeric(10,2) := 0;
  v_loyalty_points_discount numeric(10,2) := 0;
  v_gift_card_discount numeric(10,2) := 0;
  v_final_amount numeric(10,2);
  v_points_earned integer := 0;
  v_credits_balance_after numeric(10,2) := 0;
  v_membership_id uuid := NULL;
  v_membership_plan_name text := NULL;
  v_applied_benefits text[] := '{}';
  v_breakdown jsonb := '[]'::jsonb;
  v_application_order jsonb;
  v_combination_rules jsonb;
  v_points_earn_basis text;
  v_cm customer_memberships;
  v_plan membership_plans;
  v_credit_cost numeric(10,2);
  v_promo promo_codes;
  v_gift_card gift_cards;
  v_loyalty_program loyalty_programs;
  v_loyalty_points integer := 0;
  v_points_per_currency numeric(12,4);
  v_redeem_value_per_point numeric(12,4);
  v_loyalty_points_max_pct integer := 50;
  v_gift_card_max_pct integer := 100;
  v_promo_stacks_with_membership boolean := false;
  v_credit_exclusive_with_discount boolean := true;
  v_pkg customer_packages;
  v_pkg_def service_packages;
  v_covered_by_package boolean := false;
  v_step jsonb;
BEGIN
  -- Load service
  SELECT * INTO v_service FROM services WHERE id = p_service_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'service_not_found');
  END IF;

  v_tenant_id := v_service.tenant_id;
  v_base_price := v_service.price;

  -- Calculate addon total
  IF array_length(p_addon_ids, 1) > 0 THEN
    SELECT COALESCE(sum(price), 0) INTO v_addon_total
    FROM service_addons
    WHERE id = ANY(p_addon_ids) AND is_active = true;
  END IF;

  v_subtotal := v_base_price + v_addon_total;
  v_remaining := v_subtotal;
  v_final_amount := v_subtotal;

  -- Load tenant benefit settings
  SELECT setting_value INTO v_application_order
  FROM tenant_settings
  WHERE tenant_id = v_tenant_id AND setting_group = 'benefits' AND setting_key = 'application_order'
  LIMIT 1;
  IF v_application_order IS NULL THEN
    v_application_order := '["membership_credit","membership_discount","promo_discount","loyalty_points","gift_card","cash"]'::jsonb;
  END IF;

  SELECT setting_value INTO v_combination_rules
  FROM tenant_settings
  WHERE tenant_id = v_tenant_id AND setting_group = 'benefits' AND setting_key = 'combination_rules'
  LIMIT 1;
  IF v_combination_rules IS NULL THEN
    v_combination_rules := '{"membership_credit_exclusive_with_discount": true, "loyalty_points_max_pct": 50, "gift_card_max_pct": 100, "promo_stacks_with_membership_discount": false}'::jsonb;
  END IF;

  SELECT setting_value->>0 INTO v_points_earn_basis
  FROM tenant_settings
  WHERE tenant_id = v_tenant_id AND setting_group = 'benefits' AND setting_key = 'points_earn_basis'
  LIMIT 1;
  IF v_points_earn_basis IS NULL THEN
    v_points_earn_basis := 'final_amount';
  END IF;

  -- Parse combination rules
  v_loyalty_points_max_pct := COALESCE((v_combination_rules->>'loyalty_points_max_pct')::integer, 50);
  v_gift_card_max_pct := COALESCE((v_combination_rules->>'gift_card_max_pct')::integer, 100);
  v_promo_stacks_with_membership := COALESCE((v_combination_rules->>'promo_stacks_with_membership_discount')::boolean, false);
  v_credit_exclusive_with_discount := COALESCE((v_combination_rules->>'membership_credit_exclusive_with_discount')::boolean, true);

  -- Check for active membership
  IF p_user_id IS NOT NULL THEN
    SELECT cm.* INTO v_cm
    FROM customer_memberships cm
    WHERE cm.user_id = p_user_id AND cm.is_active = true
      AND (cm.paused_at IS NULL OR cm.pause_ends_at < now())
    ORDER BY cm.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      SELECT * INTO v_plan FROM membership_plans WHERE id = v_cm.membership_id;
      v_membership_id := v_cm.id;
      v_membership_plan_name := v_plan.name;
      v_credits_balance_after := v_cm.credits_balance;
    END IF;
  END IF;

  -- Check for package coverage
  IF p_customer_package_id IS NOT NULL THEN
    SELECT * INTO v_pkg FROM customer_packages WHERE id = p_customer_package_id AND sessions_remaining > 0;
    IF FOUND THEN
      SELECT * INTO v_pkg_def FROM service_packages WHERE id = v_pkg.package_id;
      IF v_pkg_def.service_id = p_service_id THEN
        v_covered_by_package := true;
      END IF;
    END IF;
  END IF;

  -- If package covers this service, the service base price is free (only addons are charged)
  IF v_covered_by_package THEN
    v_remaining := v_addon_total;
    v_final_amount := v_addon_total;
    v_breakdown := v_breakdown || jsonb_build_object(
      'benefit', 'package_session',
      'label', 'Package session applied',
      'amount', v_base_price,
      'type', 'credit'
    );
    v_applied_benefits := array_append(v_applied_benefits, 'package_session');
  END IF;

  -- Load loyalty program
  IF v_tenant_id IS NOT NULL THEN
    SELECT * INTO v_loyalty_program
    FROM loyalty_programs
    WHERE tenant_id = v_tenant_id AND is_active = true
    LIMIT 1;
  END IF;
  v_points_per_currency := COALESCE(v_loyalty_program.points_per_currency, 1);
  v_redeem_value_per_point := COALESCE(v_loyalty_program.redeem_value_per_point, 0.01);

  -- Load promo code
  IF p_promo_code_id IS NOT NULL THEN
    SELECT * INTO v_promo FROM promo_codes WHERE id = p_promo_code_id AND is_active = true;
  END IF;

  -- Load gift card
  IF p_gift_card_id IS NOT NULL THEN
    SELECT * INTO v_gift_card FROM gift_cards WHERE id = p_gift_card_id AND is_active = true AND balance > 0;
  END IF;

  -- Load user loyalty points
  IF p_user_id IS NOT NULL THEN
    SELECT loyalty_points INTO v_loyalty_points FROM profiles WHERE id = p_user_id;
  END IF;

  -- Apply benefits in configured order
  FOR v_step IN SELECT jsonb_array_elements(v_application_order) LOOP
    CASE v_step#>>'{}'
      WHEN 'membership_credit' THEN
        -- Membership credit: consume credits to cover the service
        IF p_use_membership_credit AND v_cm.id IS NOT NULL AND NOT v_covered_by_package THEN
          SELECT credit_cost INTO v_credit_cost
          FROM membership_credit_costs
          WHERE plan_id = v_plan.id AND service_id = p_service_id;

          IF v_credit_cost IS NOT NULL AND v_cm.credits_balance >= v_credit_cost THEN
            -- Credits cover the base service price
            v_membership_credit_consumed := v_credit_cost;
            v_credits_balance_after := v_cm.credits_balance - v_credit_cost;
            v_remaining := GREATEST(v_remaining - v_base_price, 0);
            v_final_amount := v_remaining;
            v_breakdown := v_breakdown || jsonb_build_object(
              'benefit', 'membership_credit',
              'label', concat('Membership credit: ', v_credit_cost, ' credits consumed'),
              'amount', v_base_price,
              'type', 'credit'
            );
            v_applied_benefits := array_append(v_applied_benefits, 'membership_credit');

            -- If credit exclusive with discount, skip the membership discount
            IF v_credit_exclusive_with_discount THEN
              v_plan.discount_percent := 0;
            END IF;
          END IF;
        END IF;

      WHEN 'membership_discount' THEN
        -- Membership percentage discount
        IF v_plan.id IS NOT NULL AND v_plan.discount_percent > 0 AND NOT v_covered_by_package THEN
          v_membership_discount_amount := round(v_remaining * v_plan.discount_percent / 100, 2);
          v_remaining := GREATEST(v_remaining - v_membership_discount_amount, 0);
          v_final_amount := v_remaining;
          v_breakdown := v_breakdown || jsonb_build_object(
            'benefit', 'membership_discount',
            'label', concat('Membership discount: ', v_plan.discount_percent, '% off'),
            'amount', v_membership_discount_amount,
            'type', 'discount'
          );
          v_applied_benefits := array_append(v_applied_benefits, 'membership_discount');
        END IF;

      WHEN 'promo_discount' THEN
        -- Promo code discount
        IF v_promo.id IS NOT NULL THEN
          -- Check if promo stacks with membership discount
          IF NOT v_promo_stacks_with_membership AND v_membership_discount_amount > 0 THEN
            -- Skip promo if it doesn't stack and membership discount was applied
            NULL;
          ELSE
            IF v_promo.type = 'percentage' THEN
              v_promo_discount_amount := round(v_remaining * v_promo.value / 100, 2);
            ELSE
              v_promo_discount_amount := LEAST(v_promo.value, v_remaining);
            END IF;
            v_remaining := GREATEST(v_remaining - v_promo_discount_amount, 0);
            v_final_amount := v_remaining;
            v_breakdown := v_breakdown || jsonb_build_object(
              'benefit', 'promo_discount',
              'label', concat('Promo code: ', v_promo.code),
              'amount', v_promo_discount_amount,
              'type', 'discount'
            );
            v_applied_benefits := array_append(v_applied_benefits, 'promo_discount');
          END IF;
        END IF;

      WHEN 'loyalty_points' THEN
        -- Loyalty points redemption
        IF p_points_to_redeem > 0 AND v_loyalty_points >= p_points_to_redeem AND NOT v_covered_by_package THEN
          v_loyalty_points_discount := LEAST(
            round(p_points_to_redeem * v_redeem_value_per_point, 2),
            round(v_remaining * v_loyalty_points_max_pct / 100, 2)
          );
          v_remaining := GREATEST(v_remaining - v_loyalty_points_discount, 0);
          v_final_amount := v_remaining;
          v_breakdown := v_breakdown || jsonb_build_object(
            'benefit', 'loyalty_points',
            'label', concat('Loyalty points: ', p_points_to_redeem, ' points redeemed'),
            'amount', v_loyalty_points_discount,
            'type', 'discount'
          );
          v_applied_benefits := array_append(v_applied_benefits, 'loyalty_points');
        END IF;

      WHEN 'gift_card' THEN
        -- Gift card
        IF v_gift_card.id IS NOT NULL AND NOT v_covered_by_package THEN
          v_gift_card_discount := LEAST(
            round(Number(v_gift_card.balance), 2),
            round(v_remaining * v_gift_card_max_pct / 100, 2)
          );
          v_remaining := GREATEST(v_remaining - v_gift_card_discount, 0);
          v_final_amount := v_remaining;
          v_breakdown := v_breakdown || jsonb_build_object(
            'benefit', 'gift_card',
            'label', concat('Gift card: ', v_gift_card.code),
            'amount', v_gift_card_discount,
            'type', 'discount'
          );
          v_applied_benefits := array_append(v_applied_benefits, 'gift_card');
        END IF;

      WHEN 'cash' THEN
        -- Cash/card payment for remaining amount
        IF v_remaining > 0 THEN
          v_breakdown := v_breakdown || jsonb_build_object(
            'benefit', 'cash',
            'label', 'Amount due',
            'amount', v_remaining,
            'type', 'payment'
          );
        END IF;

      ELSE
        NULL;
    END CASE;
  END LOOP;

  -- Calculate points earned
  IF v_points_earn_basis = 'original_amount' THEN
    v_points_earned := floor(v_subtotal * v_points_per_currency);
  ELSE
    v_points_earned := floor(v_final_amount * v_points_per_currency);
  END IF;

  -- Use service override if set
  IF v_service.loyalty_points_override IS NOT NULL THEN
    v_points_earned := v_service.loyalty_points_override;
  END IF;

  RETURN jsonb_build_object(
    'base_price', v_base_price,
    'addon_total', v_addon_total,
    'subtotal', v_subtotal,
    'membership_credit_consumed', v_membership_credit_consumed,
    'membership_discount_amount', v_membership_discount_amount,
    'promo_discount_amount', v_promo_discount_amount,
    'loyalty_points_discount', v_loyalty_points_discount,
    'gift_card_discount', v_gift_card_discount,
    'package_session_used', v_covered_by_package,
    'final_amount', v_final_amount,
    'points_earned', v_points_earned,
    'credits_balance_after', v_credits_balance_after,
    'breakdown', v_breakdown,
    'membership_id', v_membership_id,
    'membership_plan_name', v_membership_plan_name,
    'applied_benefits', to_jsonb(v_applied_benefits)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.calculate_booking_total(uuid, uuid[], uuid, uuid, integer, uuid, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calculate_booking_total(uuid, uuid[], uuid, uuid, integer, uuid, boolean, uuid) TO service_role, authenticated, anon;
