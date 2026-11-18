CREATE OR REPLACE FUNCTION public.guard_staff_order_update()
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
       AND NEW.payment_status = 'kedaluwarsa' THEN
      IF OLD.expires_at > clock_timestamp()
         OR v_old - ARRAY['payment_status', 'updated_at']
            IS DISTINCT FROM
            v_new - ARRAY['payment_status', 'updated_at'] THEN
        RAISE EXCEPTION 'Pesanan hanya dapat ditandai kedaluwarsa setelah batas pembayaran';
      END IF;

      RETURN NEW;
    END IF;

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

REVOKE ALL ON FUNCTION public.guard_staff_order_update() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.mark_order_paid(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_actor uuid := auth.uid();
  v_is_service_role boolean := coalesce(auth.role() = 'service_role', false);
  v_now timestamptz;
BEGIN
  IF v_is_service_role THEN
    NULL;
  ELSIF v_actor IS NULL OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'User is not allowed to mark orders paid'
      USING ERRCODE = '42501';
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders
  WHERE orders.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order was not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_is_service_role AND v_order.payment_method <> 'qris' THEN
    RAISE EXCEPTION 'Server payment confirmation is restricted to QRIS orders'
      USING ERRCODE = '42501';
  ELSIF NOT v_is_service_role AND v_order.payment_method <> 'kasir' THEN
    RAISE EXCEPTION 'Staff can only mark cashier orders paid'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.payment_status = 'lunas' THEN
    RETURN true;
  END IF;
  IF v_order.payment_status <> 'menunggu_pembayaran' THEN
    RETURN false;
  END IF;

  v_now := clock_timestamp();
  IF v_order.expires_at <= v_now THEN
    UPDATE public.orders
    SET payment_status = 'kedaluwarsa'
    WHERE id = p_order_id
      AND payment_status = 'menunggu_pembayaran';
    RETURN false;
  END IF;

  UPDATE public.orders
  SET payment_status = 'lunas',
      kitchen_status = 'baru',
      paid_at = v_now,
      paid_marked_by = CASE WHEN v_is_service_role THEN NULL ELSE v_actor END
  WHERE id = p_order_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_order_paid(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_order_paid(uuid) TO authenticated, service_role;
