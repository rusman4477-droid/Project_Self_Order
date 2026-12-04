import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminCafeSettingsInput } from './adminSettingsData'

const client = vi.hoisted(() => ({
  get: vi.fn(),
}))

vi.mock('./supabaseClient', () => ({
  getSupabaseClient: client.get,
}))

import {
  createPublicTableUrl,
  getGoogleMapsUrlError,
  saveAdminCafeSettings,
  validateCafeSettingsInput,
} from './adminSettingsData'

const validInput: AdminCafeSettingsInput = {
  displayName: 'Makan Kuy',
  address: '',
  contact: '',
  googleMapsUrl: 'https://maps.google.com/?q=Makan+Kuy',
  taxPercent: '8.25',
  serviceFeePercent: '1.50',
  paymentTimeoutMinutes: '15',
  qrisEnabled: true,
  cashEnabled: true,
  fulfillmentMode: 'antar',
}

describe('admin cafe settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('VITE_PUBLIC_URL', 'https://makan.example')
  })

  it('converts percentage values to exact integer basis points on save', async () => {
    const builder = {
      update: vi.fn(),
      eq: vi.fn(),
      select: vi.fn(),
      maybeSingle: vi.fn(),
    }
    builder.update.mockReturnValue(builder)
    builder.eq.mockReturnValue(builder)
    builder.select.mockReturnValue(builder)
    builder.maybeSingle.mockResolvedValue({
      data: { singleton: true },
      error: null,
    })
    client.get.mockReturnValue({
      from: vi.fn(() => builder),
    })

    await saveAdminCafeSettings(validInput, null)

    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        tax_basis_points: 825,
        service_fee_basis_points: 150,
        payment_timeout_minutes: 15,
        timezone_name: 'Asia/Makassar',
      }),
    )
    expect(builder.update.mock.calls[0][0]).not.toHaveProperty('order_prefix')
    expect(builder.eq).toHaveBeenCalledWith('singleton', true)
  })

  it('requires at least one active payment method', () => {
    expect(
      validateCafeSettingsInput({
        ...validInput,
        qrisEnabled: false,
        cashEnabled: false,
      }),
    ).toBe('Aktifkan setidaknya satu metode pembayaran.')
  })

  it('accepts known Google Maps hosts and rejects lookalike domains', () => {
    expect(getGoogleMapsUrlError('https://maps.app.goo.gl/example')).toBeNull()
    expect(getGoogleMapsUrlError('https://google.com.attacker.test/maps')).toBe(
      'Masukkan tautan Google Maps yang valid dan menggunakan HTTPS.',
    )
    expect(getGoogleMapsUrlError('http://maps.google.com/?q=test')).not.toBeNull()
  })

  it('builds a QR destination from VITE_PUBLIC_URL and rejects nested app paths', () => {
    expect(createPublicTableUrl('abc23456')).toBe('https://makan.example/m/abc23456')
    vi.stubEnv('VITE_PUBLIC_URL', '')
    expect(() => createPublicTableUrl('abc23456')).toThrow(
      'VITE_PUBLIC_URL harus dikonfigurasi untuk membuat QR meja.',
    )
    vi.stubEnv('VITE_PUBLIC_URL', 'https://makan.example/menu')
    expect(() => createPublicTableUrl('abc23456')).toThrow(
      'VITE_PUBLIC_URL harus berupa alamat dasar HTTPS yang valid.',
    )
  })
})
