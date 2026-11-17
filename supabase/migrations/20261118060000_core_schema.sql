CREATE TYPE public.kitchen_status AS ENUM (
  'baru',
  'sedang_disiapkan',
  'siap',
  'selesai',
  'dibatalkan'
);

CREATE TYPE public.payment_status AS ENUM (
  'menunggu_pembayaran',
  'lunas',
  'gagal',
  'kedaluwarsa',
  'dibatalkan',
  'perlu_dikembalikan'
);

CREATE TYPE public.staff_role AS ENUM ('admin', 'staf');
CREATE TYPE public.payment_method AS ENUM ('qris', 'kasir');
CREATE TYPE public.fulfillment_mode AS ENUM ('antar', 'counter');
CREATE TYPE public.waiter_call_status AS ENUM ('baru', 'diterima', 'selesai');

CREATE TYPE public.cancellation_reason AS ENUM (
  'stok_habis',
  'salah_pesanan',
  'pembayaran_bermasalah',
  'lainnya'
);

CREATE TYPE public.feedback_status AS ENUM ('baru', 'ditangani');

CREATE TABLE public.cafe_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  display_name text NOT NULL,
  order_prefix text NOT NULL DEFAULT 'MK' CHECK (order_prefix = 'MK'),
  logo_url text,
  address text,
  contact text,
  timezone_name text NOT NULL DEFAULT 'Asia/Makassar',
  google_maps_url text,
  tax_basis_points integer NOT NULL DEFAULT 0
    CHECK (tax_basis_points BETWEEN 0 AND 10000),
  service_fee_basis_points integer NOT NULL DEFAULT 0
    CHECK (service_fee_basis_points BETWEEN 0 AND 10000),
  payment_timeout_minutes integer NOT NULL DEFAULT 15
    CHECK (payment_timeout_minutes > 0),
  qris_enabled boolean NOT NULL DEFAULT true,
  cash_enabled boolean NOT NULL DEFAULT true,
  fulfillment_mode public.fulfillment_mode NOT NULL DEFAULT 'antar',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.dining_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code text NOT NULL UNIQUE
    CHECK (public_code ~ '^[23456789abcdefghijkmnpqrstuvwxyz]{8}$'),
  label text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  price_rupiah integer NOT NULL CHECK (price_rupiah >= 0),
  image_path text,
  is_available boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  is_top boolean NOT NULL DEFAULT false,
  is_recommended boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.option_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.option_choices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.option_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  price_delta_rupiah integer NOT NULL DEFAULT 0 CHECK (price_delta_rupiah >= 0),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, name)
);

CREATE TABLE public.product_option_groups (
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.option_groups(id) ON DELETE RESTRICT,
  is_required boolean NOT NULL DEFAULT false,
  min_selections integer NOT NULL DEFAULT 0 CHECK (min_selections >= 0),
  max_selections integer NOT NULL DEFAULT 1 CHECK (max_selections > 0),
  sort_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, group_id),
  CHECK (min_selections <= max_selections),
  CHECK (is_required = (min_selections > 0))
);

CREATE TABLE public.staff_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.staff_role NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
    CHECK (
      substring(token::text FROM 15 FOR 1) = '4'
      AND substring(token::text FROM 20 FOR 1) IN ('8', '9', 'a', 'b')
    ),
  order_number text NOT NULL UNIQUE
    CHECK (order_number ~ '^MK-[0-9]{6}-[0-9]{3,}$'),
  customer_name text NOT NULL CHECK (length(trim(customer_name)) > 0),
  table_id uuid NOT NULL REFERENCES public.dining_tables(id) ON DELETE RESTRICT,
  kitchen_status public.kitchen_status,
  payment_status public.payment_status NOT NULL DEFAULT 'menunggu_pembayaran',
  payment_method public.payment_method NOT NULL,
  fulfillment_mode public.fulfillment_mode NOT NULL,
  subtotal_rupiah integer NOT NULL CHECK (subtotal_rupiah >= 0),
  tax_rupiah integer NOT NULL DEFAULT 0 CHECK (tax_rupiah >= 0),
  service_fee_rupiah integer NOT NULL DEFAULT 0 CHECK (service_fee_rupiah >= 0),
  total_rupiah integer NOT NULL CHECK (total_rupiah >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  paid_marked_by uuid REFERENCES public.staff_profiles(user_id) ON DELETE SET NULL,
  cancel_reason public.cancellation_reason,
  cancel_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at),
  CHECK (total_rupiah = subtotal_rupiah + tax_rupiah + service_fee_rupiah),
  CHECK (
    kitchen_status IS NULL
    OR payment_status IN ('lunas', 'perlu_dikembalikan', 'dibatalkan')
  ),
  CHECK (kitchen_status <> 'baru' OR payment_status = 'lunas'),
  CHECK (payment_status <> 'lunas' OR kitchen_status IS NOT NULL),
  CHECK (
    payment_status <> 'perlu_dikembalikan'
    OR kitchen_status = 'dibatalkan'
  ),
  CHECK (
    (payment_status IN ('lunas', 'perlu_dikembalikan')) = (paid_at IS NOT NULL)
  ),
  CHECK (paid_marked_by IS NULL OR payment_method = 'kasir'),
  CHECK (
    payment_method <> 'kasir'
    OR payment_status NOT IN ('lunas', 'perlu_dikembalikan')
    OR paid_marked_by IS NOT NULL
  ),
  CHECK (
    (kitchen_status = 'dibatalkan') = (cancel_reason IS NOT NULL)
  ),
  CHECK (cancel_note IS NULL OR length(cancel_note) <= 500)
);

CREATE INDEX orders_table_created_at_idx
  ON public.orders (table_id, created_at DESC);
CREATE INDEX orders_payment_status_idx
  ON public.orders (payment_status);
CREATE INDEX orders_kitchen_status_idx
  ON public.orders (kitchen_status)
  WHERE kitchen_status IS NOT NULL;

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name_snapshot text NOT NULL,
  unit_price_rupiah integer NOT NULL CHECK (unit_price_rupiah >= 0),
  options_total_rupiah integer NOT NULL DEFAULT 0 CHECK (options_total_rupiah >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  selected_options_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(selected_options_snapshot) = 'array'),
  note text CHECK (note IS NULL OR length(note) <= 140),
  subtotal_rupiah integer NOT NULL CHECK (subtotal_rupiah >= 0),
  CHECK (
    subtotal_rupiah = quantity * (unit_price_rupiah + options_total_rupiah)
  )
);

CREATE TABLE public.payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  provider_order_id text NOT NULL UNIQUE,
  provider_transaction_id text,
  provider_status text,
  status public.payment_status NOT NULL DEFAULT 'menunggu_pembayaran',
  amount_rupiah integer NOT NULL CHECK (amount_rupiah >= 0),
  notification_summary jsonb
    CHECK (
      notification_summary IS NULL
      OR jsonb_typeof(notification_summary) = 'object'
    ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX payment_attempts_one_pending_per_order_idx
  ON public.payment_attempts (order_id)
  WHERE status = 'menunggu_pembayaran';

CREATE TABLE public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  private_comment text CHECK (private_comment IS NULL OR length(private_comment) <= 500),
  internal_note text,
  followup_status public.feedback_status NOT NULL DEFAULT 'baru',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  handled_by uuid REFERENCES public.staff_profiles(user_id) ON DELETE SET NULL
);

CREATE TABLE public.waiter_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  table_id uuid NOT NULL REFERENCES public.dining_tables(id) ON DELETE RESTRICT,
  status public.waiter_call_status NOT NULL DEFAULT 'baru',
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_by uuid REFERENCES public.staff_profiles(user_id) ON DELETE SET NULL,
  handled_at timestamptz
);

CREATE UNIQUE INDEX waiter_calls_one_active_per_table_idx
  ON public.waiter_calls (table_id)
  WHERE status IN ('baru', 'diterima');

CREATE TABLE public.order_number_counters (
  local_order_date date PRIMARY KEY,
  next_number integer NOT NULL CHECK (next_number > 0)
);

CREATE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER cafe_settings_set_updated_at
  BEFORE UPDATE ON public.cafe_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER categories_set_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER products_set_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER option_groups_set_updated_at
  BEFORE UPDATE ON public.option_groups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER option_choices_set_updated_at
  BEFORE UPDATE ON public.option_choices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER staff_profiles_set_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER orders_set_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER payment_attempts_set_updated_at
  BEFORE UPDATE ON public.payment_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER feedback_set_updated_at
  BEFORE UPDATE ON public.feedback
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
