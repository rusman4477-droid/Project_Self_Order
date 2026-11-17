CREATE FUNCTION public.get_public_cafe_info()
RETURNS TABLE (
  display_name text,
  logo_url text,
  address text,
  contact text,
  timezone_name text,
  google_maps_url text,
  tax_basis_points integer,
  service_fee_basis_points integer,
  payment_timeout_minutes integer,
  qris_enabled boolean,
  cash_enabled boolean,
  fulfillment_mode public.fulfillment_mode
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    settings.display_name,
    settings.logo_url,
    settings.address,
    settings.contact,
    settings.timezone_name,
    settings.google_maps_url,
    settings.tax_basis_points,
    settings.service_fee_basis_points,
    settings.payment_timeout_minutes,
    settings.qris_enabled,
    settings.cash_enabled,
    settings.fulfillment_mode
  FROM public.cafe_settings AS settings
  WHERE settings.singleton;
$$;

CREATE FUNCTION public.list_active_tables()
RETURNS TABLE (
  table_id uuid,
  label text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT dining_table.id, dining_table.label
  FROM public.dining_tables AS dining_table
  WHERE dining_table.is_active
  ORDER BY dining_table.label, dining_table.id;
$$;

CREATE FUNCTION public.validate_table_code(p_code text)
RETURNS TABLE (
  is_valid boolean,
  table_id uuid,
  label text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT true, dining_table.id, dining_table.label
  FROM public.dining_tables AS dining_table
  WHERE dining_table.is_active
    AND dining_table.public_code = lower(trim(p_code));

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_cafe_info() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_active_tables() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_table_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_cafe_info() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_active_tables() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_table_code(text) TO anon, authenticated;
