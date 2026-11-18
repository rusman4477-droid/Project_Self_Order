BEGIN;

INSERT INTO public.dining_tables (id, public_code, label, is_active)
VALUES (
  'a9100000-0000-4000-8000-000000000001',
  '2345678d',
  'Meja Midtrans test',
  true
);

INSERT INTO public.orders (
  id,
  token,
  order_number,
  customer_name,
  table_id,
  payment_status,
  payment_method,
  fulfillment_mode,
  subtotal_rupiah,
  total_rupiah,
  created_at,
  expires_at
)
VALUES
  (
    'b9100000-0000-4000-8000-000000000001',
    'c9100000-0000-4000-8000-000000000001',
    'MK-181126-991',
    'Uji terlambat',
    'a9100000-0000-4000-8000-000000000001',
    'menunggu_pembayaran',
    'qris',
    'antar',
    26450,
    26450,
    now() - interval '16 minutes',
    now() - interval '1 minute'
  ),
  (
    'b9100000-0000-4000-8000-000000000002',
    'c9100000-0000-4000-8000-000000000002',
    'MK-181126-992',
    'Uji pembatasan',
    'a9100000-0000-4000-8000-000000000001',
    'menunggu_pembayaran',
    'qris',
    'antar',
    10000,
    10000,
    now(),
    now() + interval '15 minutes'
  ),
  (
    'b9100000-0000-4000-8000-000000000003',
    'c9100000-0000-4000-8000-000000000003',
    'MK-181126-993',
    'Uji retry',
    'a9100000-0000-4000-8000-000000000001',
    'menunggu_pembayaran',
    'qris',
    'antar',
    12000,
    12000,
    now(),
    now() + interval '15 minutes'
  );

INSERT INTO public.payment_attempts (
  id,
  order_id,
  provider_order_id,
  status,
  amount_rupiah
)
VALUES
  (
    'd9100000-0000-4000-8000-000000000001',
    'b9100000-0000-4000-8000-000000000001',
    'MK-181126-991-1',
    'menunggu_pembayaran',
    26450
  ),
  (
    'd9100000-0000-4000-8000-000000000002',
    'b9100000-0000-4000-8000-000000000002',
    'MK-181126-992-1',
    'menunggu_pembayaran',
    10000
  ),
  (
    'd9100000-0000-4000-8000-000000000003',
    'b9100000-0000-4000-8000-000000000003',
    'MK-181126-993-1',
    'menunggu_pembayaran',
    12000
  );

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

DO $$
DECLARE
  v_result jsonb;
  v_claim jsonb;
  v_paid_at timestamptz;
  v_event_count integer;
BEGIN
  v_result := public.apply_midtrans_payment_status(
    'MK-UNKNOWN-1',
    'unknown-transaction',
    'settlement',
    26450,
    '{"transaction_status":"settlement"}'::jsonb,
    repeat('1', 64)
  );
  IF v_result ->> 'code' <> 'UNKNOWN_ORDER' THEN
    RAISE EXCEPTION 'GAGAL: order_id Midtrans tidak dikenal tidak ditolak';
  END IF;

  v_result := public.apply_midtrans_payment_status(
    'MK-181126-991-1',
    'test-transaction',
    'settlement',
    26451,
    '{"transaction_status":"settlement"}'::jsonb,
    repeat('2', 64)
  );
  IF v_result ->> 'code' <> 'AMOUNT_MISMATCH'
     OR (SELECT notification_summary IS NOT NULL
         FROM public.payment_attempts
         WHERE id = 'd9100000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'GAGAL: nominal tidak cocok mengubah data percobaan';
  END IF;

  PERFORM public.expire_order_if_overdue(
    'b9100000-0000-4000-8000-000000000001'
  );
  IF (SELECT payment_status
      FROM public.orders
      WHERE id = 'b9100000-0000-4000-8000-000000000001') <> 'kedaluwarsa' THEN
    RAISE EXCEPTION 'GAGAL: fixture order tidak kedaluwarsa';
  END IF;

  v_result := public.apply_midtrans_payment_status(
    'MK-181126-991-1',
    'test-transaction',
    'settlement',
    26450,
    '{"transaction_status":"settlement","transaction_time":"2026-11-18 10:00:00"}'::jsonb,
    repeat('3', 64)
  );
  IF v_result ->> 'ok' <> 'true'
     OR (SELECT payment_status
         FROM public.orders
         WHERE id = 'b9100000-0000-4000-8000-000000000001') <> 'lunas'
     OR (SELECT kitchen_status
         FROM public.orders
         WHERE id = 'b9100000-0000-4000-8000-000000000001') <> 'baru' THEN
    RAISE EXCEPTION 'GAGAL: settlement sah terlambat tidak melunasi order';
  END IF;

  SELECT paid_at
  INTO v_paid_at
  FROM public.orders
  WHERE id = 'b9100000-0000-4000-8000-000000000001';

  v_result := public.apply_midtrans_payment_status(
    'MK-181126-991-1',
    'test-transaction',
    'settlement',
    26450,
    '{"transaction_status":"settlement","transaction_time":"2026-11-18 10:00:00"}'::jsonb,
    repeat('3', 64)
  );
  IF v_result ->> 'duplicate' <> 'true'
     OR (SELECT count(*)
         FROM public.payment_attempts AS attempts,
           LATERAL jsonb_array_elements(
             attempts.notification_summary -> 'events'
           ) AS event(value)
         WHERE attempts.id = 'd9100000-0000-4000-8000-000000000001') <> 1
     OR (SELECT paid_at
         FROM public.orders
         WHERE id = 'b9100000-0000-4000-8000-000000000001') <> v_paid_at THEN
    RAISE EXCEPTION 'GAGAL: webhook duplikat mengubah data untuk kedua kalinya';
  END IF;

  v_result := public.apply_midtrans_payment_status(
    'MK-181126-991-1',
    'test-transaction',
    'pending',
    26450,
    '{"transaction_status":"pending","transaction_time":"2026-11-18 09:59:00"}'::jsonb,
    repeat('4', 64)
  );
  IF (SELECT payment_status
      FROM public.orders
      WHERE id = 'b9100000-0000-4000-8000-000000000001') <> 'lunas'
     OR (SELECT status
         FROM public.payment_attempts
         WHERE id = 'd9100000-0000-4000-8000-000000000001') <> 'lunas'
     OR (SELECT provider_status
         FROM public.payment_attempts
         WHERE id = 'd9100000-0000-4000-8000-000000000001') <> 'settlement' THEN
    RAISE EXCEPTION 'GAGAL: notifikasi pending terlambat menurunkan status lunas';
  END IF;

  v_claim := public.claim_midtrans_status_check(
    'c9100000-0000-4000-8000-000000000002'
  );
  IF v_claim ->> 'should_check' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: status check pertama tidak lolos';
  END IF;

  v_claim := public.claim_midtrans_status_check(
    'c9100000-0000-4000-8000-000000000002'
  );
  IF v_claim ->> 'code' <> 'RATE_LIMITED' THEN
    RAISE EXCEPTION 'GAGAL: status check kedua tidak dibatasi';
  END IF;

  v_result := public.apply_midtrans_payment_status(
    'MK-181126-993-1',
    'retry-transaction',
    'deny',
    12000,
    '{"transaction_status":"deny"}'::jsonb,
    repeat('5', 64)
  );
  IF (SELECT payment_status
      FROM public.orders
      WHERE id = 'b9100000-0000-4000-8000-000000000003') <> 'menunggu_pembayaran'
     OR (SELECT status
         FROM public.payment_attempts
         WHERE id = 'd9100000-0000-4000-8000-000000000003') <> 'gagal' THEN
    RAISE EXCEPTION 'GAGAL: percobaan gagal menutup order sebelum tenggat';
  END IF;

  v_result := public.begin_qris_payment(
    'c9100000-0000-4000-8000-000000000003'
  );
  IF v_result ->> 'ok' <> 'true'
     OR v_result ->> 'provider_order_id' <> 'MK-181126-993-2' THEN
    RAISE EXCEPTION 'GAGAL: retry tidak membuat order_id Midtrans baru';
  END IF;

  v_event_count := (
    SELECT count(*)
    FROM public.payment_attempts AS attempts,
      LATERAL jsonb_array_elements(
        attempts.notification_summary -> 'events'
      ) AS event(value)
    WHERE attempts.id = 'd9100000-0000-4000-8000-000000000001'
  );
  IF v_event_count <> 2 THEN
    RAISE EXCEPTION 'GAGAL: ringkasan status berbeda tidak tersimpan';
  END IF;
END;
$$;

ROLLBACK;
