CREATE FUNCTION public.get_public_menu()
RETURNS TABLE (
  category_id uuid,
  category_name text,
  category_sort_order integer,
  product_id uuid,
  product_name text,
  description text,
  price_rupiah integer,
  image_path text,
  is_available boolean,
  is_top boolean,
  is_recommended boolean,
  product_sort_order integer,
  has_option_groups boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    category.id,
    category.name,
    category.sort_order,
    product.id,
    product.name,
    product.description,
    product.price_rupiah,
    product.image_path,
    product.is_available,
    product.is_top,
    product.is_recommended,
    product.sort_order,
    COALESCE(
      EXISTS (
        SELECT 1
        FROM public.product_option_groups AS product_group
        JOIN public.option_groups AS option_group
          ON option_group.id = product_group.group_id
        WHERE product_group.product_id = product.id
          AND option_group.is_active
          AND public.is_public_option_group(option_group.id)
      ),
      false
    )
  FROM public.categories AS category
  LEFT JOIN public.products AS product
    ON product.category_id = category.id
    AND product.is_active
  WHERE category.is_active
    AND EXISTS (
      SELECT 1
      FROM public.products AS active_product
      WHERE active_product.category_id = category.id
        AND active_product.is_active
    )
  ORDER BY category.sort_order, category.name, product.sort_order, product.name;
$$;

REVOKE ALL ON FUNCTION public.get_public_menu() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_menu() TO anon, authenticated;

REVOKE SELECT ON TABLE
  public.categories,
  public.products,
  public.option_groups,
  public.option_choices,
  public.product_option_groups
FROM anon;
