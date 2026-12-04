-- Safe, additive, idempotent migration for Paystack Temporary Bank Transfer Accounts
-- Preserves all existing tables, rows, UUIDs, admin roles, GTBank settings, and RLS policies.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_channel text,
  ADD COLUMN IF NOT EXISTS paid_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS bank_transfer_details jsonb;

CREATE INDEX IF NOT EXISTS idx_orders_reference ON public.orders(reference);
