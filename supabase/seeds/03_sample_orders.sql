BEGIN;

WITH seed_context AS (
  SELECT
    now() AS seeded_at,
    'MK-' || to_char(
      (now() AT TIME ZONE 'Asia/Makassar')::date,
      'DDMMYY'
    ) || '-' AS order_prefix
),
sample_orders (
  id,
  order_suffix,
  customer_name,
  table_id,
  kitchen_status,
  payment_status,
  payment_method,
  created_offset,
  paid_offset,
  subtotal_rupiah
) AS (
  VALUES
    (
      'd1000000-0000-4000-8000-000000000001'::uuid,
      '901',
      'Pelanggan Uji 1',
      'a1000000-0000-4000-8000-000000000001'::uuid,
      NULL::public.kitchen_status,
      'menunggu_pembayaran'::public.payment_status,
      'kasir'::public.payment_method,
      interval '1 minute',
      NULL::interval,
      32000
    ),
    (
      'd1000000-0000-4000-8000-000000000002'::uuid,
      '902',
      'Pelanggan Uji 2',
      'a1000000-0000-4000-8000-000000000002'::uuid,
      'baru'::public.kitchen_status,
      'lunas'::public.payment_status,
      'qris'::public.payment_method,
      interval '5 minutes',
      interval '2 minutes',
      54000
    ),
    (
      'd1000000-0000-4000-8000-000000000003'::uuid,
      '903',
      'Pelanggan Uji 3',
      'a1000000-0000-4000-8000-000000000003'::uuid,
      'sedang_disiapkan'::public.kitchen_status,
      'lunas'::public.payment_status,
      'qris'::public.payment_method,
      interval '18 minutes',
      interval '15 minutes',
      28000
    ),
    (
      'd1000000-0000-4000-8000-000000000004'::uuid,
      '904',
      'Pelanggan Uji 4',
      'a1000000-0000-4000-8000-000000000004'::uuid,
      'siap'::public.kitchen_status,
      'lunas'::public.payment_status,
      'qris'::public.payment_method,
      interval '30 minutes',
      interval '27 minutes',
      18000
    ),
    (
      'd1000000-0000-4000-8000-000000000005'::uuid,
      '905',
      'Pelanggan Uji 5',
      'a1000000-0000-4000-8000-000000000005'::uuid,
      'selesai'::public.kitchen_status,
      'lunas'::public.payment_status,
      'qris'::public.payment_method,
      interval '50 minutes',
      interval '47 minutes',
      20000
    ),
    (
      'd1000000-0000-4000-8000-000000000006'::uuid,
      '906',
      'Pelanggan Uji 6',
      'a1000000-0000-4000-8000-000000000006'::uuid,
      NULL::public.kitchen_status,
      'kedaluwarsa'::public.payment_status,
      'qris'::public.payment_method,
      interval '45 minutes',
      NULL::interval,
      16000
    ),
    (
      'd1000000-0000-4000-8000-000000000007'::uuid,
      '907',
      'Pelanggan Uji 7',
      'a1000000-0000-4000-8000-000000000007'::uuid,
      NULL::public.kitchen_status,
      'gagal'::public.payment_status,
      'qris'::public.payment_method,
      interval '25 minutes',
      NULL::interval,
      18000
    ),
    (
      'd1000000-0000-4000-8000-000000000008'::uuid,
      '908',
      'Pelanggan Uji 8',
      'a1000000-0000-4000-8000-000000000008'::uuid,
      'dibatalkan'::public.kitchen_status,
      'perlu_dikembalikan'::public.payment_status,
      'qris'::public.payment_method,
      interval '90 minutes',
      interval '87 minutes',
      30000
    )
)
INSERT INTO public.orders (
  id,
  order_number,
  customer_name,
  table_id,
  kitchen_status,
  payment_status,
  payment_method,
  fulfillment_mode,
  subtotal_rupiah,
  tax_rupiah,
  service_fee_rupiah,
  total_rupiah,
  created_at,
  expires_at,
  paid_at,
  cancel_reason,
  cancel_note
)
SELECT
  sample.id,
  seed_context.order_prefix || sample.order_suffix,
  sample.customer_name,
  sample.table_id,
  sample.kitchen_status,
  sample.payment_status,
  sample.payment_method,
  'antar',
  sample.subtotal_rupiah,
  0,
  0,
  sample.subtotal_rupiah,
  seed_context.seeded_at - sample.created_offset,
  seed_context.seeded_at - sample.created_offset + interval '15 minutes',
  CASE
    WHEN sample.paid_offset IS NOT NULL
      THEN seed_context.seeded_at - sample.created_offset + sample.paid_offset
    ELSE NULL
  END,
  CASE
    WHEN sample.payment_status = 'perlu_dikembalikan'
      THEN 'stok_habis'::public.cancellation_reason
    ELSE NULL
  END,
  CASE
    WHEN sample.payment_status = 'perlu_dikembalikan'
      THEN 'Data contoh untuk menguji pembatalan.'
    ELSE NULL
  END
FROM sample_orders AS sample
CROSS JOIN seed_context
ON CONFLICT (id) DO UPDATE
SET order_number = EXCLUDED.order_number,
    customer_name = EXCLUDED.customer_name,
    table_id = EXCLUDED.table_id,
    kitchen_status = EXCLUDED.kitchen_status,
    payment_status = EXCLUDED.payment_status,
    payment_method = EXCLUDED.payment_method,
    fulfillment_mode = EXCLUDED.fulfillment_mode,
    subtotal_rupiah = EXCLUDED.subtotal_rupiah,
    tax_rupiah = EXCLUDED.tax_rupiah,
    service_fee_rupiah = EXCLUDED.service_fee_rupiah,
    total_rupiah = EXCLUDED.total_rupiah,
    created_at = EXCLUDED.created_at,
    expires_at = EXCLUDED.expires_at,
    paid_at = EXCLUDED.paid_at,
    paid_marked_by = NULL,
    cancel_reason = EXCLUDED.cancel_reason,
    cancel_note = EXCLUDED.cancel_note;

WITH sample_items (
  id,
  order_id,
  product_id,
  product_name_snapshot,
  unit_price_rupiah,
  options_total_rupiah,
  quantity,
  selected_options_snapshot
) AS (
  VALUES
    ('f1000000-0000-4000-8000-000000000001'::uuid, 'd1000000-0000-4000-8000-000000000001'::uuid, 'c2000000-0000-4000-8000-000000000013'::uuid, 'Nasi Ayam Sambal', 32000, 0, 1, '[]'::jsonb),
    ('f1000000-0000-4000-8000-000000000002'::uuid, 'd1000000-0000-4000-8000-000000000002'::uuid, 'c2000000-0000-4000-8000-000000000001'::uuid, 'Kopi Tarakan', 22000, 5000, 2, '[{"group":"Ukuran","choice":"Sedang","price_delta_rupiah":5000},{"group":"Panas atau dingin","choice":"Dingin","price_delta_rupiah":0}]'::jsonb),
    ('f1000000-0000-4000-8000-000000000003'::uuid, 'd1000000-0000-4000-8000-000000000003'::uuid, 'c2000000-0000-4000-8000-000000000014'::uuid, 'Nasi Goreng Kampung', 28000, 0, 1, '[]'::jsonb),
    ('f1000000-0000-4000-8000-000000000004'::uuid, 'd1000000-0000-4000-8000-000000000004'::uuid, 'c2000000-0000-4000-8000-000000000009'::uuid, 'Pisang Goreng', 18000, 0, 1, '[]'::jsonb),
    ('f1000000-0000-4000-8000-000000000005'::uuid, 'd1000000-0000-4000-8000-000000000005'::uuid, 'c2000000-0000-4000-8000-000000000010'::uuid, 'Roti Panggang Kaya', 17000, 3000, 1, '[{"group":"Topping roti","choice":"Cokelat","price_delta_rupiah":3000}]'::jsonb),
    ('f1000000-0000-4000-8000-000000000006'::uuid, 'd1000000-0000-4000-8000-000000000006'::uuid, 'c2000000-0000-4000-8000-000000000007'::uuid, 'Lemon Tea', 16000, 0, 1, '[]'::jsonb),
    ('f1000000-0000-4000-8000-000000000007'::uuid, 'd1000000-0000-4000-8000-000000000007'::uuid, 'c2000000-0000-4000-8000-000000000004'::uuid, 'Americano', 18000, 0, 1, '[]'::jsonb),
    ('f1000000-0000-4000-8000-000000000008'::uuid, 'd1000000-0000-4000-8000-000000000008'::uuid, 'c2000000-0000-4000-8000-000000000016'::uuid, 'Rice Bowl Ayam', 30000, 0, 1, '[]'::jsonb)
)
INSERT INTO public.order_items (
  id,
  order_id,
  product_id,
  product_name_snapshot,
  unit_price_rupiah,
  options_total_rupiah,
  quantity,
  selected_options_snapshot,
  note,
  subtotal_rupiah
)
SELECT
  id,
  order_id,
  product_id,
  product_name_snapshot,
  unit_price_rupiah,
  options_total_rupiah,
  quantity,
  selected_options_snapshot,
  NULL,
  quantity * (unit_price_rupiah + options_total_rupiah)
FROM sample_items
ON CONFLICT (id) DO UPDATE
SET order_id = EXCLUDED.order_id,
    product_id = EXCLUDED.product_id,
    product_name_snapshot = EXCLUDED.product_name_snapshot,
    unit_price_rupiah = EXCLUDED.unit_price_rupiah,
    options_total_rupiah = EXCLUDED.options_total_rupiah,
    quantity = EXCLUDED.quantity,
    selected_options_snapshot = EXCLUDED.selected_options_snapshot,
    note = EXCLUDED.note,
    subtotal_rupiah = EXCLUDED.subtotal_rupiah;

COMMIT;
