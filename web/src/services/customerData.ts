import { callSupabaseRpc } from './supabaseRpc'

export type CafeInfo = {
  displayName: string
  logoUrl: string | null
}

export type ActiveTable = {
  id: string
  label: string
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

export async function getPublicCafeInfo(): Promise<CafeInfo | null> {
  const rows = asRows(await callSupabaseRpc('get_public_cafe_info'))
  if (rows.length === 0) return null

  const row = asRecord(rows[0])
  if (
    typeof row.display_name !== 'string' ||
    (row.logo_url !== null && typeof row.logo_url !== 'string')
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
