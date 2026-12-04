CREATE TYPE public.feedback_followup_status AS ENUM (
  'belum_dibaca',
  'sudah_dibaca',
  'ditangani'
);

ALTER TABLE public.feedback
  ALTER COLUMN followup_status DROP DEFAULT;

ALTER TABLE public.feedback
  ALTER COLUMN followup_status TYPE public.feedback_followup_status
  USING (
    CASE followup_status::text
      WHEN 'baru' THEN 'belum_dibaca'
      WHEN 'ditangani' THEN 'ditangani'
    END
  )::public.feedback_followup_status,
  ALTER COLUMN followup_status
    SET DEFAULT 'belum_dibaca'::public.feedback_followup_status,
  ADD COLUMN followup_updated_at timestamptz,
  ADD CONSTRAINT feedback_internal_note_length_check
    CHECK (internal_note IS NULL OR char_length(internal_note) <= 500);

DROP TYPE public.feedback_status;

CREATE FUNCTION public.set_feedback_followup_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.followup_status IS DISTINCT FROM OLD.followup_status
     OR NEW.internal_note IS DISTINCT FROM OLD.internal_note THEN
    NEW.followup_updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER feedback_followup_updated_at
  BEFORE UPDATE OF followup_status, internal_note ON public.feedback
  FOR EACH ROW EXECUTE FUNCTION public.set_feedback_followup_updated_at();

REVOKE ALL ON FUNCTION public.set_feedback_followup_updated_at() FROM PUBLIC;
REVOKE ALL ON public.feedback FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.feedback FROM authenticated;
GRANT SELECT ON public.feedback TO authenticated;
GRANT UPDATE (followup_status, internal_note)
  ON public.feedback TO authenticated;

CREATE FUNCTION public.get_admin_feedback_summary(
  p_from date,
  p_to date
)
RETURNS TABLE (rating_count bigint, rating_average numeric)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'Rentang tanggal feedback tidak valid'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT count(*)::bigint, avg(feedback.rating)::numeric
  FROM public.feedback AS feedback
  WHERE (
      p_from IS NULL
      OR feedback.created_at >= (
        p_from::timestamp AT TIME ZONE 'Asia/Makassar'
      )
    )
    AND (
      p_to IS NULL
      OR feedback.created_at < (
        (p_to + 1)::timestamp AT TIME ZONE 'Asia/Makassar'
      )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_feedback_summary(date, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_feedback_summary(date, date)
  TO authenticated;
