CREATE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'admin'
      AND profile.is_active
  );
$$;

CREATE FUNCTION public.is_staf()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.role = 'staf'
      AND profile.is_active
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staf() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staf() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO service_role;
GRANT EXECUTE ON FUNCTION public.is_staf() TO service_role;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;

CREATE FUNCTION public.is_public_product(p_product_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.products AS product
    JOIN public.categories AS category ON category.id = product.category_id
    WHERE product.id = p_product_id
      AND product.is_active
      AND category.is_active
  );
$$;

CREATE FUNCTION public.is_public_option_group(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.option_groups AS option_group
    JOIN public.product_option_groups AS product_group
      ON product_group.group_id = option_group.id
    JOIN public.products AS product ON product.id = product_group.product_id
    JOIN public.categories AS category ON category.id = product.category_id
    WHERE option_group.id = p_group_id
      AND option_group.is_active
      AND product.is_active
      AND category.is_active
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_product(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_public_option_group(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_product(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_public_option_group(uuid) TO anon, authenticated;

CREATE FUNCTION public.guard_staff_order_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
BEGIN
  IF (SELECT auth.role()) = 'service_role'
     OR (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
    IF OLD.payment_status = 'menunggu_pembayaran'
       AND NEW.payment_status = 'lunas' THEN
      NEW.paid_at := now();

      IF OLD.payment_method <> 'kasir'
         OR OLD.expires_at <= now()
         OR NEW.paid_marked_by IS DISTINCT FROM (SELECT auth.uid())
         OR NEW.kitchen_status IS DISTINCT FROM 'baru'
         OR v_old - ARRAY['payment_status', 'paid_at', 'paid_marked_by', 'kitchen_status', 'updated_at']
            IS DISTINCT FROM
            v_new - ARRAY['payment_status', 'paid_at', 'paid_marked_by', 'kitchen_status', 'updated_at'] THEN
        RAISE EXCEPTION 'Pembayaran hanya dapat ditandai lunas untuk kasir yang belum kedaluwarsa';
      END IF;

      RETURN NEW;
    END IF;

    IF OLD.payment_status = 'lunas'
       AND NEW.payment_status = 'perlu_dikembalikan' THEN
      IF OLD.kitchen_status NOT IN ('baru', 'sedang_disiapkan')
         OR NEW.kitchen_status <> 'dibatalkan'
         OR NEW.cancel_reason IS NULL
         OR v_old - ARRAY['payment_status', 'kitchen_status', 'cancel_reason', 'cancel_note', 'updated_at']
            IS DISTINCT FROM
            v_new - ARRAY['payment_status', 'kitchen_status', 'cancel_reason', 'cancel_note', 'updated_at'] THEN
        RAISE EXCEPTION 'Pesanan hanya dapat dibatalkan sebelum status siap dan dengan alasan';
      END IF;

      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Perubahan status pembayaran harus berasal dari server atau pembayaran kasir';
  END IF;

  IF NEW.paid_at IS DISTINCT FROM OLD.paid_at
     OR NEW.paid_marked_by IS DISTINCT FROM OLD.paid_marked_by THEN
    RAISE EXCEPTION 'Informasi pelunasan hanya dapat diubah saat pembayaran tervalidasi';
  END IF;

  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_staf() THEN
    RAISE EXCEPTION 'Pengguna tidak berwenang mengubah pesanan';
  END IF;

  IF OLD.payment_status = 'lunas'
     AND NEW.payment_status = OLD.payment_status
     AND NEW.kitchen_status IS DISTINCT FROM OLD.kitchen_status THEN
    IF NOT (
      (OLD.kitchen_status = 'baru' AND NEW.kitchen_status = 'sedang_disiapkan')
      OR (OLD.kitchen_status = 'sedang_disiapkan' AND NEW.kitchen_status = 'siap')
      OR (OLD.kitchen_status = 'siap' AND NEW.kitchen_status = 'selesai')
    )
       OR v_old - ARRAY['kitchen_status', 'updated_at']
          IS DISTINCT FROM
          v_new - ARRAY['kitchen_status', 'updated_at'] THEN
      RAISE EXCEPTION 'Perubahan status dapur tidak valid';
    END IF;

    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Staf tidak berwenang mengubah kolom pesanan tersebut';
END;
$$;

CREATE TRIGGER orders_staff_guard
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_staff_order_update();
REVOKE ALL ON FUNCTION public.guard_staff_order_update() FROM PUBLIC;

CREATE FUNCTION public.guard_staff_product_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF public.is_staf()
     AND NOT public.is_admin()
     AND to_jsonb(OLD) - ARRAY['is_available', 'updated_at']
         IS DISTINCT FROM
         to_jsonb(NEW) - ARRAY['is_available', 'updated_at'] THEN
    RAISE EXCEPTION 'Staf hanya dapat mengubah ketersediaan produk';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER products_staff_guard
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_staff_product_update();
REVOKE ALL ON FUNCTION public.guard_staff_product_update() FROM PUBLIC;

CREATE FUNCTION public.guard_staff_waiter_call_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_staf() OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF to_jsonb(OLD) - ARRAY['status', 'handled_by', 'handled_at']
     IS DISTINCT FROM
     to_jsonb(NEW) - ARRAY['status', 'handled_by', 'handled_at'] THEN
    RAISE EXCEPTION 'Staf tidak berwenang mengubah kolom panggilan tersebut';
  END IF;

  IF OLD.status = 'baru'
     AND NEW.status = 'diterima'
     AND NEW.handled_by = (SELECT auth.uid())
     AND NEW.handled_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'diterima'
     AND NEW.status = 'selesai'
     AND OLD.handled_by = (SELECT auth.uid())
     AND NEW.handled_by = OLD.handled_by
     AND NEW.handled_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Perubahan status panggilan tidak valid';
END;
$$;

CREATE TRIGGER waiter_calls_staff_guard
  BEFORE UPDATE ON public.waiter_calls
  FOR EACH ROW EXECUTE FUNCTION public.guard_staff_waiter_call_update();
REVOKE ALL ON FUNCTION public.guard_staff_waiter_call_update() FROM PUBLIC;

ALTER TABLE public.cafe_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dining_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.option_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.option_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_option_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waiter_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_number_counters ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON
  public.categories,
  public.products,
  public.option_groups,
  public.option_choices,
  public.product_option_groups
TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.cafe_settings,
  public.dining_tables,
  public.categories,
  public.products,
  public.option_groups,
  public.option_choices,
  public.product_option_groups,
  public.staff_profiles,
  public.orders,
  public.order_items,
  public.payment_attempts,
  public.feedback,
  public.waiter_calls
TO authenticated;

CREATE POLICY cafe_settings_admin_all
  ON public.cafe_settings FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY dining_tables_admin_all
  ON public.dining_tables FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY categories_public_menu_select
  ON public.categories FOR SELECT TO anon, authenticated
  USING (is_active);
CREATE POLICY categories_admin_all
  ON public.categories FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY products_public_menu_select
  ON public.products FOR SELECT TO anon, authenticated
  USING (
    is_active
    AND EXISTS (
      SELECT 1
      FROM public.categories AS category
      WHERE category.id = products.category_id
        AND category.is_active
    )
  );
CREATE POLICY products_admin_all
  ON public.products FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY products_staff_availability_update
  ON public.products FOR UPDATE TO authenticated
  USING (public.is_staf() AND is_active)
  WITH CHECK (public.is_staf() AND is_active);

CREATE POLICY option_groups_public_menu_select
  ON public.option_groups FOR SELECT TO anon, authenticated
  USING (public.is_public_option_group(id));
CREATE POLICY option_groups_admin_all
  ON public.option_groups FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY option_choices_public_menu_select
  ON public.option_choices FOR SELECT TO anon, authenticated
  USING (is_active AND public.is_public_option_group(group_id));
CREATE POLICY option_choices_admin_all
  ON public.option_choices FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY product_option_groups_public_menu_select
  ON public.product_option_groups FOR SELECT TO anon, authenticated
  USING (
    public.is_public_option_group(group_id)
    AND public.is_public_product(product_id)
  );
CREATE POLICY product_option_groups_admin_all
  ON public.product_option_groups FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY staff_profiles_admin_all
  ON public.staff_profiles FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY orders_staff_select
  ON public.orders FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_staf());
CREATE POLICY orders_admin_all
  ON public.orders FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY orders_staff_update
  ON public.orders FOR UPDATE TO authenticated
  USING (public.is_staf())
  WITH CHECK (public.is_staf());

CREATE POLICY order_items_staff_select
  ON public.order_items FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_staf());
CREATE POLICY order_items_admin_all
  ON public.order_items FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY payment_attempts_admin_all
  ON public.payment_attempts FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY feedback_admin_all
  ON public.feedback FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY waiter_calls_staff_select
  ON public.waiter_calls FOR SELECT TO authenticated
  USING (public.is_admin() OR public.is_staf());
CREATE POLICY waiter_calls_admin_all
  ON public.waiter_calls FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY waiter_calls_staff_update
  ON public.waiter_calls FOR UPDATE TO authenticated
  USING (public.is_staf())
  WITH CHECK (public.is_staf());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'waiter_calls'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.waiter_calls;
  END IF;
END;
$$;
