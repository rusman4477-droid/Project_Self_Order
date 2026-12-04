ALTER TABLE public.cafe_settings
  ADD CONSTRAINT cafe_settings_requires_payment_method
  CHECK (qris_enabled OR cash_enabled);
