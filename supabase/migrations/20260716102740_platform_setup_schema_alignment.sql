/*
  # Book&Earn platform + tenant setup schema alignment

  Adds columns required by the platform onboarding spec and seeds the canonical
  role catalogue. Safe to run repeatedly.
*/

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS tenant_code text,
  ADD COLUMN IF NOT EXISTS secondary_color text,
  ADD COLUMN IF NOT EXISTS custom_domain text,
  ADD COLUMN IF NOT EXISTS updated_by uuid,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS tenants_tenant_code_key ON public.tenants (tenant_code) WHERE tenant_code IS NOT NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS is_main_branch boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active';

CREATE OR REPLACE FUNCTION public.stamp_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'profiles_stamp_updated_at') THEN
    CREATE TRIGGER profiles_stamp_updated_at BEFORE UPDATE ON public.profiles
      FOR EACH ROW EXECUTE FUNCTION public.stamp_updated_at();
  END IF;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('Super Admin', 'super_admin', 'Book&Earn platform super administrator', 'platform'),
    ('Tenant Admin', 'tenant_admin', 'Full administrator for a tenant workspace', 'tenant'),
    ('Branch Admin', 'branch_admin', 'Administrator scoped to a single branch', 'branch'),
    ('General Manager', 'general_manager', 'General manager for a tenant', 'tenant'),
    ('Operations Manager', 'operations_manager', 'Operations manager for a tenant', 'tenant'),
    ('Receptionist', 'receptionist', 'Front-desk receptionist', 'branch'),
    ('Booking Agent', 'booking_agent', 'Handles inbound booking requests', 'tenant'),
    ('Therapist', 'therapist', 'Wellness or spa therapist', 'branch'),
    ('Practitioner', 'practitioner', 'Clinical practitioner', 'branch'),
    ('Doctor', 'doctor', 'Medical doctor', 'branch'),
    ('Nurse', 'nurse', 'Licensed nurse', 'branch'),
    ('Beautician', 'beautician', 'Beauty therapist', 'branch'),
    ('Hair Stylist', 'hair_stylist', 'Hair styling professional', 'branch'),
    ('Barber', 'barber', 'Barber', 'branch'),
    ('Nail Technician', 'nail_technician', 'Nail technician', 'branch'),
    ('Massage Therapist', 'massage_therapist', 'Massage therapist', 'branch'),
    ('Personal Trainer', 'personal_trainer', 'Fitness trainer', 'branch'),
    ('Accountant', 'accountant', 'Financial accountant', 'tenant'),
    ('Cashier', 'cashier', 'Point-of-sale cashier', 'branch'),
    ('Marketing Manager', 'marketing_manager', 'Marketing manager', 'tenant'),
    ('Loyalty Manager', 'loyalty_manager', 'Loyalty program manager', 'tenant'),
    ('Inventory Manager', 'inventory_manager', 'Inventory and stock manager', 'tenant'),
    ('HR Manager', 'hr_manager', 'Human resources manager', 'tenant'),
    ('Customer', 'customer', 'End customer', 'customer')
  ) AS t(name, code, description, role_scope)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.roles WHERE code = r.code AND tenant_id IS NULL) THEN
      INSERT INTO public.roles (name, code, description, role_scope, is_system_role, is_active, tenant_id)
      VALUES (r.name, r.code, r.description, r.role_scope, true, true, NULL);
    ELSE
      UPDATE public.roles SET name = r.name, description = r.description, role_scope = r.role_scope, is_active = true, updated_at = now()
        WHERE code = r.code AND tenant_id IS NULL;
    END IF;
  END LOOP;
END $$;
