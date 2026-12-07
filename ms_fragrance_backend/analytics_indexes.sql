-- analytics_indexes.sql — Read-only performance indexes for the admin
-- analytics dashboard. Safe to apply with CREATE INDEX IF NOT EXISTS.
-- Do NOT run automatically; apply out-of-band against the target database.
--
-- These support the aggregate queries in
-- src/modules/analytics/analytics.repository.js:
--   * orders filtered by created_at window + status/payment_status
--   * order_items joined by product_id (future product insights)
--   * returns / return_refunds by their timestamps
--   * users by created_at for new-customer windows

CREATE INDEX IF NOT EXISTS orders_created_at_idx ON public.orders (created_at);
CREATE INDEX IF NOT EXISTS orders_status_idx ON public.orders (status);
CREATE INDEX IF NOT EXISTS orders_payment_status_idx ON public.orders (payment_status);
CREATE INDEX IF NOT EXISTS order_items_product_idx ON public.order_items (product_id);
CREATE INDEX IF NOT EXISTS returns_created_at_idx ON public.returns (created_at);
CREATE INDEX IF NOT EXISTS return_refunds_refunded_at_idx ON public.return_refunds (refunded_at);
CREATE INDEX IF NOT EXISTS users_created_at_idx ON public.users (created_at);