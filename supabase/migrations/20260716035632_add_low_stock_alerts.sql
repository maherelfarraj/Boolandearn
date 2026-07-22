/*
# Low-stock alerts for products

Fires a tenant notification whenever a product's on-hand quantity crosses the
configured `low_stock_threshold` (including hitting zero). One-shot per
crossing: staying below the threshold across many small movements does not
re-alert until stock rises back above and then re-crosses.

1. New trigger function
- `public.alert_low_stock()` — SECURITY DEFINER PL/pgSQL. Reads the tenant
  slug for the deep-link, then inserts one notification row per active tenant
  member so anyone with admin access is alerted in-app.

2. New trigger
- `trg_alert_low_stock` on `public.products` AFTER UPDATE OF stock_quantity.
  The `WHEN` clause guards against no-op updates.

3. Notification schema
- Uses the existing tenant-scoped `notifications` table (kind: `inventory_low`,
  severity: `warning` normally, `critical` when stock hits zero). Deep-links to
  `/t/<slug>/inventory` so the recipient can restock immediately.

4. Safety
- Skips when threshold is NULL or <= 0 (feature not configured for that SKU).
- Skips when new stock is above threshold.
- Skips when stock was already at/below threshold before the update — this
  prevents notification storms from repeated small sales while backorder.
*/

CREATE OR REPLACE FUNCTION public.alert_low_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tenant_slug text;
BEGIN
  IF NEW.stock_quantity IS NULL OR NEW.low_stock_threshold IS NULL OR NEW.low_stock_threshold <= 0 THEN
    RETURN NEW;
  END IF;

  IF NEW.stock_quantity > NEW.low_stock_threshold THEN
    RETURN NEW;
  END IF;

  IF OLD.stock_quantity IS NOT NULL AND OLD.stock_quantity <= NEW.low_stock_threshold THEN
    RETURN NEW;
  END IF;

  SELECT slug INTO tenant_slug FROM public.tenants WHERE id = NEW.tenant_id;

  INSERT INTO public.notifications (
    tenant_id, branch_id, profile_id, kind, title, body,
    entity_type, entity_id, href, severity
  )
  SELECT
    NEW.tenant_id,
    NEW.branch_id,
    tm.profile_id,
    'inventory_low',
    CASE WHEN NEW.stock_quantity <= 0
      THEN 'Out of stock: ' || NEW.name
      ELSE 'Low stock: ' || NEW.name
    END,
    'Only ' || NEW.stock_quantity || ' on hand (threshold ' || NEW.low_stock_threshold || '). Reorder soon.',
    'product',
    NEW.id,
    '/t/' || COALESCE(tenant_slug, '') || '/inventory',
    CASE WHEN NEW.stock_quantity <= 0 THEN 'critical' ELSE 'warning' END
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = NEW.tenant_id
    AND tm.membership_status = 'active';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_alert_low_stock ON public.products;
CREATE TRIGGER trg_alert_low_stock
AFTER UPDATE OF stock_quantity ON public.products
FOR EACH ROW
WHEN (NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity)
EXECUTE FUNCTION public.alert_low_stock();
