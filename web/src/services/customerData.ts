import { callSupabaseRpc } from './supabaseRpc'

export type CafeInfo = {
  displayName: string
  logoUrl: string | null
  googleMapsUrl: string | null
  taxBasisPoints: number
  serviceFeeBasisPoints: number
  qrisEnabled: boolean
  cashEnabled: boolean
}

export type ActiveTable = {
  id: string
  label: string
}

export type MenuCategory = {
  id: string
  name: string
  sortOrder: number
}

export type MenuProduct = {
  id: string
  categoryId: string
  categoryName: string
  name: string
  description: string | null
  priceRupiah: number
  imagePath: string | null
  isAvailable: boolean
  isTop: boolean
  isRecommended: boolean
  sortOrder: number
  hasOptionGroups: boolean
}

export type PublicMenu = {
  categories: MenuCategory[]
  products: MenuProduct[]
}

export type ProductOptionChoice = {
  id: string
  name: string
  priceDeltaRupiah: number
  sortOrder: number
}

export type ProductOptionGroup = {
  id: string
  name: string
  isRequired: boolean
  minSelections: number
  maxSelections: number
  sortOrder: number
  choices: ProductOptionChoice[]
}

export type CartPreview = {
  isValid: boolean
  issueCode: string | null
  issueMessage: string | null
  subtotalRupiah: number
  taxRupiah: number
  serviceFeeRupiah: number
  totalRupiah: number
}

function asRows(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error('Respons data dari server tidak valid.')
  }
  return value
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Respons data dari server tidak valid.')
  }
  return value as Record<string, unknown>
}

function nullableString(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string') {
    throw new Error('Respons data dari server tidak valid.')
  }
  return value
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

function asHttpUrl(value: string | null): string | null {
  if (!value) return null

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('URL ulasan kafe dari server tidak valid.')
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('URL ulasan kafe dari server tidak valid.')
  }

  return value
}

export async function getPublicCafeInfo(): Promise<CafeInfo | null> {
  const rows = asRows(await callSupabaseRpc('get_public_cafe_info'))
  if (rows.length === 0) return null

  const row = asRecord(rows[0])
  if (
    typeof row.display_name !== 'string' ||
    (row.logo_url !== null && typeof row.logo_url !== 'string') ||
    (row.google_maps_url !== null && typeof row.google_maps_url !== 'string') ||
    !isInteger(row.tax_basis_points) ||
    row.tax_basis_points < 0 ||
    row.tax_basis_points > 10000 ||
    !isInteger(row.service_fee_basis_points) ||
    row.service_fee_basis_points < 0 ||
    row.service_fee_basis_points > 10000 ||
    typeof row.qris_enabled !== 'boolean' ||
    typeof row.cash_enabled !== 'boolean'
  ) {
    throw new Error('Informasi kafe dari server tidak lengkap.')
  }

  const displayName = row.display_name.trim()
  if (!displayName) {
    throw new Error('Nama kafe dari server tidak lengkap.')
  }

  return {
    displayName,
    logoUrl: typeof row.logo_url === 'string' ? row.logo_url.trim() || null : null,
    googleMapsUrl: asHttpUrl(
      typeof row.google_maps_url === 'string'
        ? row.google_maps_url.trim() || null
        : null,
    ),
    taxBasisPoints: row.tax_basis_points,
    serviceFeeBasisPoints: row.service_fee_basis_points,
    qrisEnabled: row.qris_enabled,
    cashEnabled: row.cash_enabled,
  }
}

export async function getPublicMenu(): Promise<PublicMenu> {
  const rows = asRows(await callSupabaseRpc('get_public_menu'))
  const categories = new Map<string, MenuCategory>()
  const products = new Map<string, MenuProduct>()

  for (const value of rows) {
    const row = asRecord(value)
    if (
      typeof row.category_id !== 'string' ||
      !row.category_id.trim() ||
      typeof row.category_name !== 'string' ||
      !row.category_name.trim() ||
      !isInteger(row.category_sort_order)
    ) {
      throw new Error('Daftar kategori dari server tidak lengkap.')
    }

    categories.set(row.category_id, {
      id: row.category_id,
      name: row.category_name.trim(),
      sortOrder: row.category_sort_order,
    })

    if (row.product_id === null) continue
    if (
      typeof row.product_id !== 'string' ||
      !row.product_id.trim() ||
      typeof row.product_name !== 'string' ||
      !row.product_name.trim() ||
      typeof row.is_available !== 'boolean' ||
      typeof row.is_top !== 'boolean' ||
      typeof row.is_recommended !== 'boolean' ||
      typeof row.has_option_groups !== 'boolean' ||
      !isInteger(row.price_rupiah) ||
      row.price_rupiah < 0 ||
      !isInteger(row.product_sort_order)
    ) {
      throw new Error('Daftar menu dari server tidak lengkap.')
    }

    products.set(row.product_id, {
      id: row.product_id,
      categoryId: row.category_id,
      categoryName: row.category_name.trim(),
      name: row.product_name.trim(),
      description: nullableString(row.description)?.trim() || null,
      priceRupiah: row.price_rupiah,
      imagePath: nullableString(row.image_path)?.trim() || null,
      isAvailable: row.is_available,
      isTop: row.is_top,
      isRecommended: row.is_recommended,
      sortOrder: row.product_sort_order,
      hasOptionGroups: row.has_option_groups,
    })
  }

  return {
    categories: [...categories.values()].sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
    ),
    products: [...products.values()].sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
    ),
  }
}

export async function getActiveTables(): Promise<ActiveTable[]> {
  const rows = asRows(await callSupabaseRpc('list_active_tables'))

  return rows.map((value) => {
    const row = asRecord(value)
    if (
      typeof row.table_id !== 'string' ||
      typeof row.label !== 'string' ||
      !row.table_id.trim() ||
      !row.label.trim()
    ) {
      throw new Error('Daftar meja dari server tidak lengkap.')
    }

    return { id: row.table_id, label: row.label.trim() }
  })
}

export async function validateTableCode(code: string): Promise<ActiveTable | null> {
  const rows = asRows(await callSupabaseRpc('validate_table_code', { p_code: code }))

  if (rows.length === 0) {
    throw new Error('Respons validasi meja dari server tidak lengkap.')
  }
  const row = asRecord(rows[0])

  if (typeof row.is_valid !== 'boolean') {
    throw new Error('Respons validasi meja dari server tidak lengkap.')
  }

  if (!row.is_valid) {
    return null
  }

  if (
    typeof row.table_id !== 'string' ||
    typeof row.label !== 'string' ||
    !row.table_id.trim() ||
    !row.label.trim()
  ) {
    throw new Error('Respons validasi meja dari server tidak lengkap.')
  }

  return { id: row.table_id, label: row.label.trim() }
}

export async function getPublicProductOptions(
  productId: string,
): Promise<ProductOptionGroup[]> {
  const rows = asRows(
    await callSupabaseRpc('get_public_product_options', {
      p_product_id: productId,
    }),
  )
  const groups = new Map<string, ProductOptionGroup>()

  for (const value of rows) {
    const row = asRecord(value)
    if (
      typeof row.group_id !== 'string' ||
      typeof row.group_name !== 'string' ||
      typeof row.is_required !== 'boolean' ||
      !isInteger(row.min_selections) ||
      !isInteger(row.max_selections) ||
      !isInteger(row.sort_order) ||
      typeof row.choice_id !== 'string' ||
      typeof row.choice_name !== 'string' ||
      !isInteger(row.price_delta_rupiah) ||
      row.price_delta_rupiah < 0 ||
      !isInteger(row.choice_sort_order)
    ) {
      throw new Error('Pilihan produk dari server tidak lengkap.')
    }

    const existing = groups.get(row.group_id)
    const group = existing ?? {
      id: row.group_id,
      name: row.group_name.trim(),
      isRequired: row.is_required,
      minSelections: row.min_selections,
      maxSelections: row.max_selections,
      sortOrder: row.sort_order,
      choices: [],
    }
    group.choices.push({
      id: row.choice_id,
      name: row.choice_name.trim(),
      priceDeltaRupiah: row.price_delta_rupiah,
      sortOrder: row.choice_sort_order,
    })
    groups.set(row.group_id, group)
  }

  return [...groups.values()]
    .sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
    )
    .map((group) => ({
      ...group,
      choices: [...group.choices].sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
      ),
    }))
}

export async function getPublicCartPreview(
  items: {
    product_id: string
    choice_ids: string[]
    quantity: number
    note: string
  }[],
): Promise<CartPreview> {
  const rows = asRows(
    await callSupabaseRpc('get_public_cart_preview', { p_items: items }),
  )
  if (rows.length !== 1) {
    throw new Error('Respons pemeriksaan keranjang dari server tidak lengkap.')
  }

  const row = asRecord(rows[0])
  if (
    typeof row.is_valid !== 'boolean' ||
    (row.issue_code !== null && typeof row.issue_code !== 'string') ||
    (row.issue_message !== null && typeof row.issue_message !== 'string') ||
    !isInteger(row.subtotal_rupiah) ||
    !isInteger(row.tax_rupiah) ||
    !isInteger(row.service_fee_rupiah) ||
    !isInteger(row.total_rupiah)
  ) {
    throw new Error('Respons pemeriksaan keranjang dari server tidak lengkap.')
  }

  return {
    isValid: row.is_valid,
    issueCode: typeof row.issue_code === 'string' ? row.issue_code : null,
    issueMessage: typeof row.issue_message === 'string' ? row.issue_message : null,
    subtotalRupiah: row.subtotal_rupiah,
    taxRupiah: row.tax_rupiah,
    serviceFeeRupiah: row.service_fee_rupiah,
    totalRupiah: row.total_rupiah,
  }
}
