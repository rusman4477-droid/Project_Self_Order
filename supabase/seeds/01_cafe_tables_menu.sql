BEGIN;

INSERT INTO public.cafe_settings (
  singleton,
  display_name,
  order_prefix,
  logo_url,
  address,
  contact,
  timezone_name,
  google_maps_url,
  tax_basis_points,
  service_fee_basis_points,
  payment_timeout_minutes,
  qris_enabled,
  cash_enabled,
  fulfillment_mode
)
VALUES (
  true,
  'Makan Kuy',
  'MK',
  NULL,
  'Jl. Contoh Simulasi No. 0, Tarakan (alamat fiktif)',
  '08xx-xxx-0000 (kontak fiktif)',
  'Asia/Makassar',
  'https://maps.google.com/?q=Makan+Kuy+Tarakan+Contoh',
  0,
  0,
  15,
  true,
  true,
  'antar'
)
ON CONFLICT (singleton) DO UPDATE
SET display_name = EXCLUDED.display_name,
    order_prefix = EXCLUDED.order_prefix,
    logo_url = EXCLUDED.logo_url,
    address = EXCLUDED.address,
    contact = EXCLUDED.contact,
    timezone_name = EXCLUDED.timezone_name,
    google_maps_url = EXCLUDED.google_maps_url,
    tax_basis_points = EXCLUDED.tax_basis_points,
    service_fee_basis_points = EXCLUDED.service_fee_basis_points,
    payment_timeout_minutes = EXCLUDED.payment_timeout_minutes,
    qris_enabled = EXCLUDED.qris_enabled,
    cash_enabled = EXCLUDED.cash_enabled,
    fulfillment_mode = EXCLUDED.fulfillment_mode;

WITH table_seed (id, label, is_active) AS (
  VALUES
    ('a1000000-0000-4000-8000-000000000001'::uuid, 'Meja 1', true),
    ('a1000000-0000-4000-8000-000000000002'::uuid, 'Meja 2', true),
    ('a1000000-0000-4000-8000-000000000003'::uuid, 'Meja 3', true),
    ('a1000000-0000-4000-8000-000000000004'::uuid, 'Meja 4', true),
    ('a1000000-0000-4000-8000-000000000005'::uuid, 'Meja 5', true),
    ('a1000000-0000-4000-8000-000000000006'::uuid, 'Meja 6', true),
    ('a1000000-0000-4000-8000-000000000007'::uuid, 'Meja 7', true),
    ('a1000000-0000-4000-8000-000000000008'::uuid, 'Meja 8', true),
    ('a1000000-0000-4000-8000-000000000009'::uuid, 'Meja 9', true),
    ('a1000000-0000-4000-8000-000000000010'::uuid, 'Meja 10', false)
)
INSERT INTO public.dining_tables (id, public_code, label, is_active)
SELECT
  table_seed.id,
  string_agg(
    substr(
      '23456789abcdefghjkmnpqrstuvwxyz',
      floor(random() * 31)::integer + 1,
      1
    ),
    '' ORDER BY code_position.position
  ),
  table_seed.label,
  table_seed.is_active
FROM table_seed
CROSS JOIN generate_series(1, 8) AS code_position(position)
GROUP BY table_seed.id, table_seed.label, table_seed.is_active
ON CONFLICT (id) DO UPDATE
SET label = EXCLUDED.label,
    is_active = EXCLUDED.is_active;

INSERT INTO public.categories (id, name, sort_order, is_active)
VALUES
  ('b1000000-0000-4000-8000-000000000001', 'Kopi', 1, true),
  ('b1000000-0000-4000-8000-000000000002', 'Minuman Non-Kopi', 2, true),
  ('b1000000-0000-4000-8000-000000000003', 'Camilan', 3, true),
  ('b1000000-0000-4000-8000-000000000004', 'Makanan Berat', 4, true)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    sort_order = EXCLUDED.sort_order,
    is_active = EXCLUDED.is_active;

INSERT INTO public.products (
  id,
  category_id,
  name,
  description,
  price_rupiah,
  image_path,
  is_available,
  is_active,
  is_top,
  is_recommended,
  sort_order
)
VALUES
  ('c2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Kopi Tarakan', 'Kopi susu dengan gula aren.', 22000, NULL, true, true, true, true, 1),
  ('c2000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001', 'Es Kopi Aren', 'Kopi dingin dengan manis gula aren.', 25000, NULL, true, true, true, false, 2),
  ('c2000000-0000-4000-8000-000000000003', 'b1000000-0000-4000-8000-000000000001', 'Kopi Susu Kelapa', 'Kopi susu dengan sentuhan kelapa.', 26000, NULL, true, true, false, true, 3),
  ('c2000000-0000-4000-8000-000000000004', 'b1000000-0000-4000-8000-000000000001', 'Americano', 'Kopi hitam dengan rasa ringan.', 18000, NULL, true, true, false, false, 4),
  ('c2000000-0000-4000-8000-000000000005', 'b1000000-0000-4000-8000-000000000002', 'Teh Tarakan', 'Teh seduh untuk dinikmati hangat atau dingin.', 12000, NULL, true, true, false, false, 1),
  ('c2000000-0000-4000-8000-000000000006', 'b1000000-0000-4000-8000-000000000002', 'Cokelat Susu', 'Minuman cokelat dengan susu.', 20000, NULL, true, true, false, true, 2),
  ('c2000000-0000-4000-8000-000000000007', 'b1000000-0000-4000-8000-000000000002', 'Lemon Tea', 'Teh dengan rasa lemon.', 16000, NULL, true, true, false, false, 3),
  ('c2000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000002', 'Matcha Latte', 'Matcha dengan susu.', 24000, NULL, false, true, false, false, 4),
  ('c2000000-0000-4000-8000-000000000009', 'b1000000-0000-4000-8000-000000000003', 'Pisang Goreng', 'Pisang goreng renyah untuk teman minum.', 18000, NULL, true, true, true, true, 1),
  ('c2000000-0000-4000-8000-000000000010', 'b1000000-0000-4000-8000-000000000003', 'Roti Panggang Kaya', 'Roti panggang dengan selai kaya.', 17000, NULL, true, true, false, true, 2),
  ('c2000000-0000-4000-8000-000000000011', 'b1000000-0000-4000-8000-000000000003', 'Kentang Goreng', 'Kentang goreng dengan sedikit garam.', 20000, NULL, true, true, false, false, 3),
  ('c2000000-0000-4000-8000-000000000012', 'b1000000-0000-4000-8000-000000000003', 'Singkong Goreng', 'Singkong goreng dengan tekstur renyah.', 16000, NULL, true, true, false, false, 4),
  ('c2000000-0000-4000-8000-000000000013', 'b1000000-0000-4000-8000-000000000004', 'Nasi Ayam Sambal', 'Nasi dengan ayam dan sambal.', 32000, NULL, true, true, true, true, 1),
  ('c2000000-0000-4000-8000-000000000014', 'b1000000-0000-4000-8000-000000000004', 'Nasi Goreng Kampung', 'Nasi goreng dengan bumbu sederhana.', 28000, NULL, true, true, false, true, 2),
  ('c2000000-0000-4000-8000-000000000015', 'b1000000-0000-4000-8000-000000000004', 'Mie Goreng Tarakan', 'Mie goreng dengan sayuran.', 26000, NULL, true, true, false, false, 3),
  ('c2000000-0000-4000-8000-000000000016', 'b1000000-0000-4000-8000-000000000004', 'Rice Bowl Ayam', 'Nasi dengan potongan ayam berbumbu.', 30000, NULL, true, true, false, true, 4)
ON CONFLICT (id) DO UPDATE
SET category_id = EXCLUDED.category_id,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    price_rupiah = EXCLUDED.price_rupiah,
    image_path = EXCLUDED.image_path,
    is_available = EXCLUDED.is_available,
    is_active = EXCLUDED.is_active,
    is_top = EXCLUDED.is_top,
    is_recommended = EXCLUDED.is_recommended,
    sort_order = EXCLUDED.sort_order;

COMMIT;
