ALTER TABLE public.staff_commissions_ledger
  ADD COLUMN IF NOT EXISTS payout_id uuid REFERENCES public.payouts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_staff_commissions_ledger_payout
  ON public.staff_commissions_ledger(payout_id);