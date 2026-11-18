import { callSupabaseRpc } from './supabaseRpc'

export type CafeInfo = {
  displayName: string
  logoUrl: string | null
  googleMapsUrl: string | null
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
    (row.google_maps_url !== null && typeof row.google_maps_url !== 'string')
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
