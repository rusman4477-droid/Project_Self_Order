import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  dismissCustomerFeedbackPrompt,
  getCustomerFeedbackPrompt,
  getCustomerOrder,
  getStaffOrderReceipt,
  submitCustomerFeedback,
} from './orderData'

const orderId = '123e4567-e89b-42d3-a456-426614174000'
const token = '123e4567-e89b-42d3-a456-426614174001'
const accessToken = 'staff-access-token'

const receipt = {
  cafe_name: 'Makan Kuy',
  logo_url: null,
  address: '',
  contact: null,
  customer_name: 'Rani',
  table_label: 'Meja 1',
  created_at: '2026-11-18T04:00:00Z',
  paid_at: '2026-11-18T04:03:00Z',
  subtotal_rupiah: 23000,
  tax_rupiah: 0,
  service_fee_rupiah: 0,
  total_rupiah: 23000,
  payment_method: 'qris',
  payment_reference: 'MIDTRANS1...',
  items: [
    {
      product_id: '223e4567-e89b-42d3-a456-426614174000',
      name: 'Kopi Tarakan',
      unit_price_rupiah: 20000,
      options_total_rupiah: 3000,
      unit_total_rupiah: 23000,
      quantity: 1,
      options: [{ group: 'Ukuran', choice: 'Besar', price_delta_rupiah: 3000 }],
      note: 'Es sedikit',
      subtotal_rupiah: 23000,
    },
  ],
}

function order(overrides: Record<string, unknown> = {}) {
  return {
    order_number: 'MK-181126-001',
    payment_status: 'lunas',
    kitchen_status: 'baru',
    payment_method: 'qris',
    fulfillment_mode: 'antar',
    expires_at: '2026-11-18T04:15:00Z',
    cancel_reason: null,
    cancel_note: null,
    total_rupiah: 23000,
    subtotal_rupiah: 23000,
    tax_rupiah: 0,
    service_fee_rupiah: 0,
    created_at: '2026-11-18T04:00:00Z',
    paid_at: receipt.paid_at,
    customer_name: 'Rani',
    table_id: '323e4567-e89b-42d3-a456-426614174000',
    table_label: 'Meja 1',
    cash_enabled: true,
    latest_attempt_status: 'lunas',
    qr_code_url: null,
    items: receipt.items,
    receipt,
    ...overrides,
  }
}

function configureSupabase() {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
}

describe('order data and receipt snapshots', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('uses the server receipt and Sandbox mode without calculating totals', async () => {
    configureSupabase()
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ order: order(), sandbox_mode: true }), {
          status: 200,
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const result = await getCustomerOrder(token)

    expect(result.sandboxMode).toBe(true)
    expect(result.receipt?.cafeName).toBe('Makan Kuy')
    expect(result.receipt?.address).toBeNull()
    expect(result.receipt?.totalRupiah).toBe(23000)
    expect(result.receipt?.items[0].unitTotalRupiah).toBe(23000)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.example.supabase.co/functions/v1/get-order',
      expect.objectContaining({
        body: JSON.stringify({ token }),
      }),
    )
  })

  it('accepts a paid order whose receipt is still being completed', async () => {
    configureSupabase()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            order: order({ receipt: null }),
            sandbox_mode: false,
          }),
          { status: 200 },
        ),
      ),
    )

    await expect(getCustomerOrder(token)).resolves.toMatchObject({
      paymentStatus: 'lunas',
      receipt: null,
      sandboxMode: false,
    })
  })

  it('forwards a staff access token only to the protected receipt endpoint', async () => {
    configureSupabase()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          order: {
            order_number: 'MK-181126-001',
            payment_status: 'perlu_dikembalikan',
            kitchen_status: 'dibatalkan',
            cancel_reason: 'stok_habis',
            cancel_note: 'Menu habis',
            receipt,
          },
          sandbox_mode: false,
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await getStaffOrderReceipt(orderId, accessToken)

    expect(result).toMatchObject({
      orderNumber: 'MK-181126-001',
      paymentStatus: 'perlu_dikembalikan',
      kitchenStatus: 'dibatalkan',
      cancelReason: 'stok_habis',
      sandboxMode: false,
      receipt: { paymentReference: 'MIDTRANS1...' },
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.example.supabase.co/functions/v1/get-order-for-staff',
      expect.objectContaining({
        headers: expect.objectContaining({
          apikey: 'public-anon-key',
          Authorization: `Bearer ${accessToken}`,
        }),
        body: JSON.stringify({ order_id: orderId }),
      }),
    )
  })

  it('rejects invalid staff order IDs before making a request', async () => {
    configureSupabase()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(getStaffOrderReceipt('MK-181126-001', accessToken)).rejects.toThrow(
      'Sesi staf atau pesanan tidak valid.',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses the token-protected endpoint for feedback prompt state', async () => {
    configureSupabase()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            show_prompt: true,
            feedback_submitted: false,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ dismissed: true, feedback_submitted: false }), {
          status: 200,
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCustomerFeedbackPrompt(token)).resolves.toEqual({
      showPrompt: true,
      feedbackSubmitted: false,
    })
    await expect(dismissCustomerFeedbackPrompt(token)).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://project.example.supabase.co/functions/v1/feedback-prompt',
      expect.objectContaining({
        body: JSON.stringify({ token, action: 'check' }),
      }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://project.example.supabase.co/functions/v1/feedback-prompt',
      expect.objectContaining({
        body: JSON.stringify({ token, action: 'dismiss' }),
      }),
    )
  })

  it('submits one rating and a private comment through the token endpoint', async () => {
    configureSupabase()
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ submitted: true }), { status: 200 }),
      )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      submitCustomerFeedback(token, 5, 'Pelayan ramah'),
    ).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.example.supabase.co/functions/v1/submit-feedback',
      expect.objectContaining({
        body: JSON.stringify({
          token,
          rating: 5,
          comment: 'Pelayan ramah',
        }),
      }),
    )
  })

  it('rejects oversized feedback locally and preserves server duplicate errors', async () => {
    configureSupabase()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'FEEDBACK_ALREADY_SUBMITTED',
            message: 'Sudah terkirim.',
          },
        }),
        { status: 409 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(submitCustomerFeedback(token, 3, 'x'.repeat(501))).rejects.toThrow(
      'Masukan belum valid.',
    )
    expect(fetchMock).not.toHaveBeenCalled()

    await expect(submitCustomerFeedback(token, 3, 'sudah')).rejects.toMatchObject({
      code: 'FEEDBACK_ALREADY_SUBMITTED',
    })
  })
})
