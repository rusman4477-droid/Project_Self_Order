import { getSupabaseClient } from './supabaseClient'
import { getMenuPhotoExtension, resizeMenuPhoto } from '../utils/menuPhoto'

export const CAFE_TIMEZONE = 'Asia/Makassar'

export type AdminCafeSettings = {
  displayName: string
  logoUrl: string | null
  address: string | null
  contact: string | null
  timezoneName: string
  googleMapsUrl: string | null
  taxBasisPoints: number
  serviceFeeBasisPoints: number
  paymentTimeoutMinutes: number
  qrisEnabled: boolean
  cashEnabled: boolean
  fulfillmentMode: 'antar' | 'counter'
}

export type AdminCafeSettingsInput = {
  displayName: string
  address: string
  contact: string
  googleMapsUrl: string
  taxPercent: string
  serviceFeePercent: string
  paymentTimeoutMinutes: string
  qrisEnabled: boolean
  cashEnabled: boolean
  fulfillmentMode: 'antar' | 'counter'
}

export type AdminDiningTable = {
  id: string
  publicCode: string
  label: string
  isActive: boolean
}

const tableCodeAlphabet = '23456789abcdefghjkmnpqrstuvwxyz'
const tableCodeByteLimit =
  Math.floor(256 / tableCodeAlphabet.length) * tableCodeAlphabet.length
const tableCodePattern = /^[23456789abcdefghjkmnpqrstuvwxyz]{8}$/
const mapsHosts = new Set([
  'google.com',
  'www.google.com',
  'maps.google.com',
  'goo.gl',
  'maps.app.goo.gl',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Data pengaturan dari server tidak valid.')
  return value
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Data pengaturan dari server tidak lengkap: ${field}.`)
  }
  return value
}

function requireNullableString(value: unknown, field: string): string | null {
  if (value === null) return null
  return requireString(value, field)
}

function requireInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error(`Data pengaturan dari server tidak valid: ${field}.`)
  }
  return value
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Data pengaturan dari server tidak valid: ${field}.`)
  }
  return value
}

function mapCafeSettings(value: unknown): AdminCafeSettings {
  const row = requireRecord(value)
  const timezoneName = requireString(row.timezone_name, 'zona waktu')
  if (timezoneName !== CAFE_TIMEZONE) {
    throw new Error('Zona waktu pengaturan harus tetap WITA (Asia/Makassar).')
  }

  const fulfillmentMode = row.fulfillment_mode
  if (fulfillmentMode !== 'antar' && fulfillmentMode !== 'counter') {
    throw new Error('Mode penyerahan dari server tidak valid.')
  }

  return {
    displayName: requireString(row.display_name, 'nama kafe'),
    logoUrl: requireNullableString(row.logo_url, 'logo'),
    address: requireNullableString(row.address, 'alamat'),
    contact: requireNullableString(row.contact, 'kontak'),
    timezoneName,
    googleMapsUrl: requireNullableString(row.google_maps_url, 'Google Maps'),
    taxBasisPoints: requireInteger(row.tax_basis_points, 'pajak'),
    serviceFeeBasisPoints: requireInteger(
      row.service_fee_basis_points,
      'biaya layanan',
    ),
    paymentTimeoutMinutes: requireInteger(
      row.payment_timeout_minutes,
      'batas waktu bayar',
    ),
    qrisEnabled: requireBoolean(row.qris_enabled, 'status QRIS'),
    cashEnabled: requireBoolean(row.cash_enabled, 'status kasir'),
    fulfillmentMode,
  }
}

function mapDiningTable(value: unknown): AdminDiningTable {
  const row = requireRecord(value)
  const id = requireString(row.id, 'ID meja')
  const publicCode = requireString(row.public_code, 'kode meja')
  const label = requireString(row.label, 'label meja')
  const isActive = requireBoolean(row.is_active, 'status meja')

  if (!tableCodePattern.test(publicCode)) {
    throw new Error('Kode meja dari server tidak valid.')
  }

  return { id, publicCode, label, isActive }
}

export function getGoogleMapsUrlError(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  try {
    const url = new URL(trimmed)
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !mapsHosts.has(url.hostname.toLowerCase())
    ) {
      return 'Masukkan tautan Google Maps yang valid dan menggunakan HTTPS.'
    }
    return null
  } catch {
    return 'Masukkan tautan Google Maps yang valid dan menggunakan HTTPS.'
  }
}

function percentToBasisPoints(value: string, label: string): number {
  const normalized = value.trim()
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized)
  if (!match) {
    throw new Error(
      `${label} harus antara 0 sampai 100 dengan maksimal 2 angka desimal.`,
    )
  }
  const whole = Number(match[1])
  const fraction = Number((match[2] ?? '').padEnd(2, '0'))
  const basisPoints = whole * 100 + fraction
  if (!Number.isSafeInteger(basisPoints) || basisPoints > 10000) {
    throw new Error(
      `${label} harus antara 0 sampai 100 dengan maksimal 2 angka desimal.`,
    )
  }
  return basisPoints
}

export function validateCafeSettingsInput(
  input: AdminCafeSettingsInput,
): string | null {
  if (!input.displayName.trim() || input.displayName.trim().length > 100) {
    return 'Nama kafe wajib diisi dan maksimal 100 karakter.'
  }
  if (input.address.trim().length > 250) {
    return 'Alamat maksimal 250 karakter.'
  }
  if (input.contact.trim().length > 100) {
    return 'Kontak maksimal 100 karakter.'
  }
  if (input.googleMapsUrl.trim().length > 2048) {
    return 'Tautan Google Maps maksimal 2048 karakter.'
  }
  const mapsError = getGoogleMapsUrlError(input.googleMapsUrl)
  if (mapsError) return mapsError

  try {
    percentToBasisPoints(input.taxPercent, 'Pajak')
    percentToBasisPoints(input.serviceFeePercent, 'Biaya layanan')
  } catch (error) {
    return error instanceof Error ? error.message : 'Persentase biaya tidak valid.'
  }

  const timeout = Number(input.paymentTimeoutMinutes)
  if (
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    input.paymentTimeoutMinutes.trim() === ''
  ) {
    return 'Batas waktu bayar harus berupa bilangan bulat positif.'
  }
  if (!input.qrisEnabled && !input.cashEnabled) {
    return 'Aktifkan setidaknya satu metode pembayaran.'
  }
  return null
}

function settingsValues(input: AdminCafeSettingsInput, logoUrl: string | null) {
  const validationError = validateCafeSettingsInput(input)
  if (validationError) throw new Error(validationError)

  return {
    display_name: input.displayName.trim(),
    logo_url: logoUrl,
    address: input.address.trim() || null,
    contact: input.contact.trim() || null,
    timezone_name: CAFE_TIMEZONE,
    google_maps_url: input.googleMapsUrl.trim() || null,
    tax_basis_points: percentToBasisPoints(input.taxPercent, 'Pajak'),
    service_fee_basis_points: percentToBasisPoints(
      input.serviceFeePercent,
      'Biaya layanan',
    ),
    payment_timeout_minutes: Number(input.paymentTimeoutMinutes),
    qris_enabled: input.qrisEnabled,
    cash_enabled: input.cashEnabled,
    fulfillment_mode: input.fulfillmentMode,
  }
}

export async function getAdminCafeSettings(): Promise<AdminCafeSettings | null> {
  const { data, error } = await getSupabaseClient()
    .from('cafe_settings')
    .select(
      'display_name, logo_url, address, contact, timezone_name, google_maps_url, tax_basis_points, service_fee_basis_points, payment_timeout_minutes, qris_enabled, cash_enabled, fulfillment_mode',
    )
    .eq('singleton', true)
    .maybeSingle()

  if (error) throw error
  return data ? mapCafeSettings(data) : null
}

export async function saveAdminCafeSettings(
  input: AdminCafeSettingsInput,
  logoUrl: string | null,
): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from('cafe_settings')
    .update(settingsValues(input, logoUrl))
    .eq('singleton', true)
    .select('singleton')
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new Error('Pengaturan kafe tidak ditemukan atau tidak dapat diubah.')
  }
}

export async function getAdminDiningTables(): Promise<AdminDiningTable[]> {
  const { data, error } = await getSupabaseClient()
    .from('dining_tables')
    .select('id, public_code, label, is_active')
    .order('label', { ascending: true })
    .order('id', { ascending: true })

  if (error) throw error
  if (!Array.isArray(data)) {
    throw new Error('Daftar meja dari server tidak valid.')
  }
  return data.map(mapDiningTable)
}

function createTableCode(): string {
  const bytes = new Uint8Array(16)
  const characters: string[] = []
  while (characters.length < 8) {
    crypto.getRandomValues(bytes)
    for (const byte of bytes) {
      if (byte < tableCodeByteLimit) {
        characters.push(tableCodeAlphabet[byte % tableCodeAlphabet.length])
        if (characters.length === 8) break
      }
    }
  }
  return characters.join('')
}

export async function addAdminDiningTable(label: string): Promise<AdminDiningTable> {
  const normalizedLabel = label.trim()
  if (!normalizedLabel || normalizedLabel.length > 50) {
    throw new Error('Nama meja wajib diisi dan maksimal 50 karakter.')
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data, error } = await getSupabaseClient()
      .from('dining_tables')
      .insert({ label: normalizedLabel, public_code: createTableCode() })
      .select('id, public_code, label, is_active')
      .maybeSingle()

    if (!error) {
      if (!data) throw new Error('Meja baru tidak dikembalikan server.')
      return mapDiningTable(data)
    }
    if (error.code !== '23505') throw error
  }
  throw new Error('Kode meja unik belum dapat dibuat. Coba lagi.')
}

export async function setAdminDiningTableActive(
  id: string,
  isActive: boolean,
): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from('dining_tables')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('Meja tidak ditemukan atau tidak dapat diubah.')
}

export async function regenerateAdminDiningTableCode(id: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const publicCode = createTableCode()
    const { data, error } = await getSupabaseClient()
      .from('dining_tables')
      .update({ public_code: publicCode })
      .eq('id', id)
      .select('public_code')
      .maybeSingle()

    if (!error) {
      if (!data) throw new Error('Meja tidak ditemukan atau tidak dapat diubah.')
      const row = requireRecord(data)
      return requireString(row.public_code, 'kode meja')
    }
    if (error.code !== '23505') throw error
  }
  throw new Error('Kode meja unik belum dapat dibuat. Coba lagi.')
}

export async function uploadCafeLogo(file: File): Promise<string> {
  const resized = await resizeMenuPhoto(file)
  const path = `logos/${crypto.randomUUID()}.${getMenuPhotoExtension(resized.type)}`
  const storage = getSupabaseClient().storage.from('menu-photos')
  const { error } = await storage.upload(path, resized, {
    contentType: resized.type,
    cacheControl: '3600',
    upsert: false,
  })
  if (error) throw error

  const { data } = storage.getPublicUrl(path)
  const logoUrl = data.publicUrl
  if (!logoUrl) {
    await storage.remove([path])
    throw new Error('Tautan logo dari penyimpanan tidak tersedia.')
  }
  return logoUrl
}

export async function removeCafeLogo(logoUrl: string): Promise<void> {
  const projectUrlValue = import.meta.env.VITE_SUPABASE_URL?.trim()
  if (!projectUrlValue) {
    throw new Error('VITE_SUPABASE_URL belum dikonfigurasi.')
  }

  let projectUrl: URL
  let currentLogoUrl: URL
  try {
    projectUrl = new URL(projectUrlValue)
    currentLogoUrl = new URL(logoUrl)
  } catch {
    return
  }
  if (currentLogoUrl.origin !== projectUrl.origin) return

  const prefix = '/storage/v1/object/public/menu-photos/'
  if (!currentLogoUrl.pathname.startsWith(prefix)) return

  const path = currentLogoUrl.pathname.slice(prefix.length)
  const segments = path.split('/').map((segment) => decodeURIComponent(segment))
  if (
    segments.length < 2 ||
    segments.some(
      (segment) =>
        !segment || segment.includes('/') || segment === '.' || segment === '..',
    ) ||
    segments[0] !== 'logos'
  ) {
    return
  }

  const { error } = await getSupabaseClient()
    .storage.from('menu-photos')
    .remove([segments.join('/')])
  if (error) throw error
}

export function createPublicTableUrl(publicCode: string): string {
  if (!tableCodePattern.test(publicCode)) {
    throw new Error('Kode meja untuk QR tidak valid.')
  }

  const configuredUrl = import.meta.env.VITE_PUBLIC_URL?.trim()
  if (!configuredUrl) {
    throw new Error('VITE_PUBLIC_URL harus dikonfigurasi untuk membuat QR meja.')
  }
  let url: URL
  try {
    url = new URL(configuredUrl)
  } catch {
    throw new Error('VITE_PUBLIC_URL harus berupa URL yang valid.')
  }
  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (url.protocol === 'http:' &&
      url.hostname !== 'localhost' &&
      url.hostname !== '127.0.0.1')
  ) {
    throw new Error('VITE_PUBLIC_URL harus berupa alamat dasar HTTPS yang valid.')
  }

  return new URL(`/m/${publicCode}`, url.origin).toString()
}
