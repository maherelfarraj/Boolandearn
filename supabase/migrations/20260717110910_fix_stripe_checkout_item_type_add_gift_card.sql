/*
# Fix stripe_checkout_sessions item_type CHECK to include gift_card

1. Problem
   The `stripe_checkout_sessions.item_type` CHECK constraint only allows
   ('package','membership','booking'). The checkout + webhook edge functions
   already handle 'gift_card' transactions, so every gift-card purchase fails
   on INSERT with a constraint violation.

2. Change
   Drop the old CHECK and add a new one that includes 'gift_card'. No data is
   lost — existing rows already satisfy the new constraint.

3. Security
   No RLS or policy changes.
*/

ALTER TABLE public.stripe_checkout_sessions
  DROP CONSTRAINT IF EXISTS stripe_checkout_sessions_item_type_check;

ALTER TABLE public.stripe_checkout_sessions
  ADD CONSTRAINT stripe_checkout_sessions_item_type_check
  CHECK (item_type IN ('package','membership','booking','gift_card'));
