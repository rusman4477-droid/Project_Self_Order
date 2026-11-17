BEGIN;

INSERT INTO public.option_groups (id, name, is_active, sort_order)
VALUES
  ('b2000000-0000-4000-8000-000000000001', 'Ukuran', true, 1),
  ('b2000000-0000-4000-8000-000000000002', 'Panas atau dingin', true, 2),
  ('b2000000-0000-4000-8000-000000000003', 'Topping roti', true, 3)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order;

INSERT INTO public.option_choices (
  id,
  group_id,
  name,
  price_delta_rupiah,
  is_active,
  sort_order
)
VALUES
  ('b3000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', 'Reguler', 0, true, 1),
  ('b3000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000001', 'Sedang', 5000, true, 2),
  ('b3000000-0000-4000-8000-000000000003', 'b2000000-0000-4000-8000-000000000001', 'Besar', 10000, true, 3),
  ('b3000000-0000-4000-8000-000000000004', 'b2000000-0000-4000-8000-000000000002', 'Panas', 0, true, 1),
  ('b3000000-0000-4000-8000-000000000005', 'b2000000-0000-4000-8000-000000000002', 'Dingin', 0, true, 2),
  ('b3000000-0000-4000-8000-000000000006', 'b2000000-0000-4000-8000-000000000003', 'Keju', 4000, true, 1),
  ('b3000000-0000-4000-8000-000000000007', 'b2000000-0000-4000-8000-000000000003', 'Cokelat', 3000, true, 2),
  ('b3000000-0000-4000-8000-000000000008', 'b2000000-0000-4000-8000-000000000003', 'Pisang', 4000, true, 3)
ON CONFLICT (id) DO UPDATE
SET group_id = EXCLUDED.group_id,
    name = EXCLUDED.name,
    price_delta_rupiah = EXCLUDED.price_delta_rupiah,
    is_active = EXCLUDED.is_active,
    sort_order = EXCLUDED.sort_order;

INSERT INTO public.product_option_groups (
  product_id,
  group_id,
  is_required,
  min_selections,
  max_selections,
  sort_order
)
VALUES
  ('c2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', true, 1, 1, 1),
  ('c2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', true, 1, 1, 2),
  ('c2000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000001', true, 1, 1, 1),
  ('c2000000-0000-4000-8000-000000000010', 'b2000000-0000-4000-8000-000000000003', false, 0, 2, 1)
ON CONFLICT (product_id, group_id) DO UPDATE
SET is_required = EXCLUDED.is_required,
    min_selections = EXCLUDED.min_selections,
    max_selections = EXCLUDED.max_selections,
    sort_order = EXCLUDED.sort_order;

COMMIT;
