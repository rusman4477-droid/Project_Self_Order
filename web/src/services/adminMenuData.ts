import { getSupabaseClient } from './supabaseClient'
import type { AdminRole } from './adminAuth'
import { teks } from '../teks/id'

export type AdminMenuCategory = {
  id: string
  name: string
  sortOrder: number
  isActive: boolean
}

export type AdminMenuChoice = {
  id: string
  groupId: string
  name: string
  priceDeltaRupiah: number
  isActive: boolean
  sortOrder: number
}

export type AdminMenuOptionGroup = {
  id: string
  name: string
  isActive: boolean
  sortOrder: number
  choices: AdminMenuChoice[]
}

export type ProductOptionAssignment = {
  groupId: string
  isRequired: boolean
  minSelections: number
  maxSelections: number
  sortOrder: number
}

export type AdminMenuProduct = {
  id: string
  categoryId: string
  name: string
  description: string | null
  priceRupiah: number
  imagePath: string | null
  isAvailable: boolean
  isActive: boolean
  isTop: boolean
  isRecommended: boolean
  sortOrder: number
  optionGroups: ProductOptionAssignment[]
}

export type AdminMenuData = {
  categories: AdminMenuCategory[]
  products: AdminMenuProduct[]
  optionGroups: AdminMenuOptionGroup[]
}

export type ProductDraft = Omit<AdminMenuProduct, 'id' | 'optionGroups'> & {
  id?: string
  optionGroups: ProductOptionAssignment[]
}

export type OptionGroupDraft = Omit<AdminMenuOptionGroup, 'id' | 'choices'> & {
  id?: string
  choices: (Omit<AdminMenuChoice, 'groupId' | 'id'> & { id?: string })[]
}

export class MenuPartialSaveError extends Error {
  recordId: string

  constructor(message: string, recordId: string) {
    super(message)
    this.name = 'MenuPartialSaveError'
    this.recordId = recordId
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function rows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error('Data menu dari server tidak valid.')
  }
  return value
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Data menu dari server tidak lengkap: ${field}.`)
  }
  return value
}

function nullableText(value: unknown, field: string): string | null {
  if (value === null) return null
  return text(value, field)
}

function integer(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error(`Data menu dari server tidak valid: ${field}.`)
  }
  return value
}

function bool(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Data menu dari server tidak valid: ${field}.`)
  }
  return value
}

function requireData<T>(result: {
  data: T | null
  error: { message: string } | null
}): T {
  if (result.error) throw new Error(result.error.message)
  if (result.data === null) throw new Error('Data menu tidak dikembalikan server.')
  return result.data
}

export async function getAdminMenuData(role: AdminRole): Promise<AdminMenuData> {
  const client = getSupabaseClient()
  const [categoryResult, productResult] = await Promise.all([
    client
      .from('categories')
      .select('id, name, sort_order, is_active')
      .order('sort_order')
      .order('name'),
    client
      .from('products')
      .select(
        'id, category_id, name, description, price_rupiah, image_path, is_available, is_active, is_top, is_recommended, sort_order',
      )
      .order('sort_order')
      .order('name'),
  ])
  const categoryRows = rows(requireData(categoryResult))
  const productRows = rows(requireData(productResult))

  const categories = categoryRows.map((row) => ({
    id: text(row.id, 'id'),
    name: text(row.name, 'nama kategori'),
    sortOrder: integer(row.sort_order, 'urutan kategori'),
    isActive: bool(row.is_active, 'status kategori'),
  }))

  let groups: AdminMenuOptionGroup[] = []
  const assignmentsByProduct = new Map<string, ProductOptionAssignment[]>()

  if (role === 'admin') {
    const [groupResult, choiceResult, assignmentResult] = await Promise.all([
      client
        .from('option_groups')
        .select('id, name, is_active, sort_order')
        .order('sort_order')
        .order('name'),
      client
        .from('option_choices')
        .select('id, group_id, name, price_delta_rupiah, is_active, sort_order')
        .order('sort_order')
        .order('name'),
      client
        .from('product_option_groups')
        .select(
          'product_id, group_id, is_required, min_selections, max_selections, sort_order',
        ),
    ])
    const groupRows = rows(requireData(groupResult))
    const choiceRows = rows(requireData(choiceResult))
    const assignmentRows = rows(requireData(assignmentResult))
    const choicesByGroup = new Map<string, AdminMenuChoice[]>()

    for (const row of choiceRows) {
      const groupId = text(row.group_id, 'grup pilihan')
      const choice: AdminMenuChoice = {
        id: text(row.id, 'id pilihan'),
        groupId,
        name: text(row.name, 'nama pilihan'),
        priceDeltaRupiah: integer(row.price_delta_rupiah, 'biaya pilihan'),
        isActive: bool(row.is_active, 'status pilihan'),
        sortOrder: integer(row.sort_order, 'urutan pilihan'),
      }
      choicesByGroup.set(groupId, [...(choicesByGroup.get(groupId) ?? []), choice])
    }

    groups = groupRows.map((row) => {
      const id = text(row.id, 'id grup opsi')
      return {
        id,
        name: text(row.name, 'nama grup opsi'),
        isActive: bool(row.is_active, 'status grup opsi'),
        sortOrder: integer(row.sort_order, 'urutan grup opsi'),
        choices: choicesByGroup.get(id) ?? [],
      }
    })

    for (const row of assignmentRows) {
      const productId = text(row.product_id, 'id produk opsi')
      const assignment: ProductOptionAssignment = {
        groupId: text(row.group_id, 'grup produk'),
        isRequired: bool(row.is_required, 'status wajib grup'),
        minSelections: integer(row.min_selections, 'minimum pilihan'),
        maxSelections: integer(row.max_selections, 'maksimum pilihan'),
        sortOrder: integer(row.sort_order, 'urutan grup produk'),
      }
      assignmentsByProduct.set(productId, [
        ...(assignmentsByProduct.get(productId) ?? []),
        assignment,
      ])
    }
  }

  const products = productRows.map((row) => {
    const id = text(row.id, 'id produk')
    return {
      id,
      categoryId: text(row.category_id, 'kategori produk'),
      name: text(row.name, 'nama produk'),
      description: nullableText(row.description, 'deskripsi produk'),
      priceRupiah: integer(row.price_rupiah, 'harga produk'),
      imagePath: nullableText(row.image_path, 'foto produk'),
      isAvailable: bool(row.is_available, 'ketersediaan produk'),
      isActive: bool(row.is_active, 'status produk'),
      isTop: bool(row.is_top, 'penanda Teratas'),
      isRecommended: bool(row.is_recommended, 'penanda Rekomendasi'),
      sortOrder: integer(row.sort_order, 'urutan produk'),
      optionGroups: (assignmentsByProduct.get(id) ?? []).sort(
        (left, right) => left.sortOrder - right.sortOrder,
      ),
    }
  })

  return { categories, products, optionGroups: groups }
}

export async function saveCategory(input: {
  id?: string
  name: string
  sortOrder: number
}): Promise<void> {
  const client = getSupabaseClient()
  const result = input.id
    ? await client
        .from('categories')
        .update({ name: input.name, sort_order: input.sortOrder })
        .eq('id', input.id)
        .select('id')
        .single()
    : await client
        .from('categories')
        .insert({ name: input.name, sort_order: input.sortOrder })
        .select('id')
        .single()
  if (result.error?.code === '23505') {
    throw new Error(teks.pages.adminMenu.categoryNameDuplicate)
  }
  requireData(result)
}

export async function archiveCategory(id: string): Promise<void> {
  const result = await getSupabaseClient()
    .from('categories')
    .update({ is_active: false })
    .eq('id', id)
    .select('id')
    .single()
  requireData(result)
}

export async function restoreCategory(id: string): Promise<void> {
  const result = await getSupabaseClient()
    .from('categories')
    .update({ is_active: true })
    .eq('id', id)
    .select('id')
    .single()
  requireData(result)
}

export async function saveProduct(input: ProductDraft): Promise<string> {
  const client = getSupabaseClient()
  const values = {
    category_id: input.categoryId,
    name: input.name,
    description: input.description,
    price_rupiah: input.priceRupiah,
    image_path: input.imagePath,
    is_available: input.isAvailable,
    is_active: input.isActive,
    is_top: input.isTop,
    is_recommended: input.isRecommended,
    sort_order: input.sortOrder,
  }
  const result = input.id
    ? await client
        .from('products')
        .update(values)
        .eq('id', input.id)
        .select('id')
        .single()
    : await client.from('products').insert(values).select('id').single()
  const data = requireData(result)
  const productId = text(data.id, 'id produk')
  const links = input.optionGroups.map((group) => ({
    product_id: productId,
    group_id: group.groupId,
    is_required: group.isRequired,
    min_selections: group.minSelections,
    max_selections: group.maxSelections,
    sort_order: group.sortOrder,
  }))

  const linkResult =
    links.length > 0
      ? await client
          .from('product_option_groups')
          .upsert(links, { onConflict: 'product_id,group_id' })
      : null
  if (linkResult?.error) {
    throw new MenuPartialSaveError(
      teks.pages.adminMenu.productPartialGroupsError(linkResult.error.message),
      productId,
    )
  }

  const removeResult =
    links.length > 0
      ? await client
          .from('product_option_groups')
          .delete()
          .eq('product_id', productId)
          .not('group_id', 'in', `(${links.map((link) => link.group_id).join(',')})`)
      : await client.from('product_option_groups').delete().eq('product_id', productId)
  if (removeResult.error) {
    throw new MenuPartialSaveError(
      teks.pages.adminMenu.productPartialRemovalError(removeResult.error.message),
      productId,
    )
  }

  return productId
}

export async function setProductAvailability(
  id: string,
  isAvailable: boolean,
): Promise<void> {
  const result = await getSupabaseClient()
    .from('products')
    .update({ is_available: isAvailable })
    .eq('id', id)
    .select('id')
    .single()
  requireData(result)
}

export async function archiveProduct(id: string): Promise<void> {
  const result = await getSupabaseClient()
    .from('products')
    .update({ is_active: false })
    .eq('id', id)
    .select('id')
    .single()
  requireData(result)
}

export async function restoreProduct(id: string): Promise<void> {
  const result = await getSupabaseClient()
    .from('products')
    .update({ is_active: true })
    .eq('id', id)
    .select('id')
    .single()
  requireData(result)
}

export async function saveOptionGroup(input: OptionGroupDraft): Promise<void> {
  const client = getSupabaseClient()
  const values = {
    name: input.name,
    is_active: input.isActive,
    sort_order: input.sortOrder,
  }
  const groupResult = input.id
    ? await client
        .from('option_groups')
        .update(values)
        .eq('id', input.id)
        .select('id')
        .single()
    : await client.from('option_groups').insert(values).select('id').single()
  const groupId = text(requireData(groupResult).id, 'id grup opsi')

  try {
    for (const choice of input.choices) {
      const choiceValues = {
        group_id: groupId,
        name: choice.name,
        price_delta_rupiah: choice.priceDeltaRupiah,
        is_active: choice.isActive,
        sort_order: choice.sortOrder,
      }
      const result = choice.id
        ? await client
            .from('option_choices')
            .update(choiceValues)
            .eq('id', choice.id)
            .eq('group_id', groupId)
            .select('id')
            .single()
        : await client.from('option_choices').insert(choiceValues).select('id').single()
      if (!choice.id) {
        requireData(result)
        continue
      }
      if (result.error) throw new Error(result.error.message)
      requireData(result)
    }
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : teks.pages.adminMenu.unknownSaveError
    throw new MenuPartialSaveError(
      teks.pages.adminMenu.optionGroupPartialChoicesError(reason),
      groupId,
    )
  }
}

export async function uploadMenuPhoto(file: File): Promise<string> {
  const { resizeMenuPhoto, getMenuPhotoExtension } = await import('../utils/menuPhoto')
  const resized = await resizeMenuPhoto(file)
  const path = `products/${crypto.randomUUID()}.${getMenuPhotoExtension(resized.type)}`
  const { error } = await getSupabaseClient()
    .storage.from('menu-photos')
    .upload(path, resized, {
      contentType: resized.type,
      cacheControl: '3600',
      upsert: false,
    })
  if (error) throw new Error(error.message)
  return path
}

export async function removeMenuPhoto(path: string): Promise<void> {
  if (
    !path ||
    path.startsWith('/') ||
    path.split('/').some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error(teks.pages.adminMenu.invalidPhotoLocation)
  }

  const { error } = await getSupabaseClient().storage.from('menu-photos').remove([path])
  if (error) throw new Error(error.message)
}
