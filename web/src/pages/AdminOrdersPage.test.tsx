import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AdminOrdersPage } from './AdminOrdersPage'
import type { StaffOrder } from '../services/orderData'

const service = vi.hoisted(() => ({
  cancelStaffOrder: vi.fn(),
  getStaffOrderPaymentStatus: vi.fn(),
  getStaffOrderReceipt: vi.fn(),
  getStaffOrders: vi.fn(),
  markStaffOrderPaid: vi.fn(),
  transitionStaffOrder: vi.fn(),
}))
const realtime = vi.hoisted(() => ({
  onEvent: null as (() => void) | null,
}))

vi.mock('../services/orderData', () => ({
  ...service,
  OrderRequestError: class OrderRequestError extends Error {
    code: string
    constructor(code: string, message: string) {
      super(message)
      this.code = code
    }
  },
}))

vi.mock('../services/supabaseClient', () => ({
  getSupabaseClient: () => ({
    channel: () => ({
      on: (_event: string, _filter: unknown, listener: () => void) => {
        realtime.onEvent = listener
        return {
          subscribe: (callback: (status: string) => void) => {
            callback('SUBSCRIBED')
            return {}
          },
        }
      },
    }),
    removeChannel: vi.fn(),
  }),
}))

vi.mock('../services/useAdminAuth', () => ({
  useAdminAuth: () => ({
    session: { access_token: 'staff-token' },
  }),
}))

vi.mock('../components/ReceiptPdfDownload', () => ({
  ReceiptPdfDownload: () => null,
}))

const item: StaffOrder['items'][number] = {
  productId: '00000000-0000-4000-8000-000000000099',
  name: 'Kopi susu',
  unitPriceRupiah: 18000,
  optionsTotalRupiah: 0,
  unitTotalRupiah: 18000,
  quantity: 1,
  options: [{ group: 'Suhu', choice: 'Dingin', priceDeltaRupiah: 0 }],
  note: 'Es sedikit',
  subtotalRupiah: 18000,
}

const baseOrder: StaffOrder = {
  id: '00000000-0000-4000-8000-000000000001',
  orderNumber: 'MK-231126-001',
  customerName: 'Rani',
  tableId: '00000000-0000-4000-8000-000000000010',
  tableLabel: 'Meja 1',
  kitchenStatus: 'baru',
  paymentStatus: 'lunas',
  paymentMethod: 'qris',
  fulfillmentMode: 'antar',
  subtotalRupiah: 18000,
  taxRupiah: 0,
  serviceFeeRupiah: 0,
  totalRupiah: 18000,
  createdAt: '2026-11-23T12:00:00.000Z',
  expiresAt: '2026-11-23T12:15:00.000Z',
  paidAt: '2026-11-23T12:03:00.000Z',
  cancelReason: null,
  cancelNote: null,
  items: [item],
}

const orders: StaffOrder[] = [
  baseOrder,
  {
    ...baseOrder,
    id: '00000000-0000-4000-8000-000000000002',
    orderNumber: 'MK-231126-002',
    kitchenStatus: 'sedang_disiapkan',
    customerName: 'Dina',
  },
  {
    ...baseOrder,
    id: '00000000-0000-4000-8000-000000000003',
    orderNumber: 'MK-231126-003',
    kitchenStatus: 'siap',
    customerName: 'Bima',
    fulfillmentMode: 'counter',
  },
  {
    ...baseOrder,
    id: '00000000-0000-4000-8000-000000000004',
    orderNumber: 'MK-231126-004',
    kitchenStatus: null,
    paymentStatus: 'menunggu_pembayaran',
    paymentMethod: 'kasir',
    paidAt: null,
    customerName: 'Sari',
  },
  {
    ...baseOrder,
    id: '00000000-0000-4000-8000-000000000005',
    orderNumber: 'MK-231126-005',
    kitchenStatus: null,
    paymentStatus: 'menunggu_pembayaran',
    paymentMethod: 'qris',
    paidAt: null,
    customerName: 'Tono',
  },
]

function renderOrdersPage() {
  return render(
    <MemoryRouter>
      <AdminOrdersPage />
    </MemoryRouter>,
  )
}

describe('live staff order page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    realtime.onEvent = null
    service.getStaffOrders.mockResolvedValue(orders)
    service.getStaffOrderReceipt.mockResolvedValue({
      sandboxMode: true,
      orderNumber: 'MK-231126-001',
      paymentStatus: 'lunas',
      kitchenStatus: 'baru',
      cancelReason: null,
      cancelNote: null,
      receipt: {
        cafeName: 'Makan Kuy',
        logoUrl: null,
        address: null,
        contact: null,
        customerName: 'Rani',
        tableLabel: 'Meja 1',
        createdAt: baseOrder.createdAt,
        paidAt: baseOrder.paidAt,
        subtotalRupiah: 18000,
        taxRupiah: 0,
        serviceFeeRupiah: 0,
        totalRupiah: 18000,
        paymentMethod: 'qris',
        paymentReference: 'ref-123',
        items: [item],
      },
    })
    service.markStaffOrderPaid.mockResolvedValue(true)
    service.getStaffOrderPaymentStatus.mockResolvedValue('kedaluwarsa')
    service.transitionStaffOrder.mockResolvedValue(undefined)
    service.cancelStaffOrder.mockResolvedValue(undefined)
  })

  afterEach(() => cleanup())

  it('shows paid orders by kitchen status and keeps QRIS pending out of cashier payments', async () => {
    const user = userEvent.setup()
    renderOrdersPage()

    expect(await screen.findByRole('heading', { name: 'Baru' })).toBeVisible()
    expect(screen.getByText('MK-231126-001')).toBeVisible()
    expect(screen.getAllByText('Suhu: Dingin').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Catatan: Es sedikit').length).toBeGreaterThan(0)
    expect(screen.getByText(/Siap diambil di counter/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Menunggu Pembayaran/ }))
    expect(screen.getByText('MK-231126-004')).toBeVisible()
    expect(screen.queryByText('MK-231126-005')).not.toBeInTheDocument()
  })

  it('marks a cashier order paid and explains an expired payment', async () => {
    const user = userEvent.setup()
    service.markStaffOrderPaid.mockResolvedValue(false)
    renderOrdersPage()

    await user.click(await screen.findByRole('button', { name: /Menunggu Pembayaran/ }))
    await user.click(screen.getByRole('button', { name: 'Tandai Lunas' }))

    expect(service.markStaffOrderPaid).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000004',
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pembayaran kedaluwarsa. Minta pelanggan membuat pesanan ulang.',
    )
  })

  it('announces an order delivered by the realtime subscription', async () => {
    const arrivingOrder: StaffOrder = {
      ...baseOrder,
      id: '00000000-0000-4000-8000-000000000006',
      orderNumber: 'MK-231126-006',
      customerName: 'Ayu',
    }
    service.getStaffOrders
      .mockResolvedValueOnce(orders)
      .mockResolvedValueOnce([...orders, arrivingOrder])
    renderOrdersPage()

    expect(await screen.findByText('MK-231126-001')).toBeVisible()
    realtime.onEvent?.()

    expect(await screen.findByText('MK-231126-006')).toBeVisible()
    expect(screen.getByText('Pesanan baru MK-231126-006 masuk.')).toBeInTheDocument()
  })

  it('requests the next server-validated kitchen status', async () => {
    const user = userEvent.setup()
    renderOrdersPage()

    await user.click(await screen.findByRole('button', { name: 'Mulai menyiapkan' }))

    expect(service.transitionStaffOrder).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'sedang_disiapkan',
    )
  })

  it('uses the next action for preparing and ready orders', async () => {
    const user = userEvent.setup()
    renderOrdersPage()

    await user.click(await screen.findByRole('button', { name: 'Tandai siap' }))
    await user.click(screen.getByRole('button', { name: 'Selesaikan' }))

    expect(service.transitionStaffOrder).toHaveBeenNthCalledWith(
      1,
      '00000000-0000-4000-8000-000000000002',
      'siap',
    )
    expect(service.transitionStaffOrder).toHaveBeenNthCalledWith(
      2,
      '00000000-0000-4000-8000-000000000003',
      'selesai',
    )
  })

  it('opens the staff-checked receipt snapshot from a paid order', async () => {
    const user = userEvent.setup()
    renderOrdersPage()

    await user.click(
      (
        await screen.findAllByRole('button', {
          name: 'Buka nota dan unduh PDF',
        })
      )[0],
    )

    expect(service.getStaffOrderReceipt).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000001',
      'staff-token',
    )
    expect(await screen.findByRole('heading', { name: 'Makan Kuy' })).toBeVisible()
  })

  it('shows empty messages for the lanes and cashier tab', async () => {
    const user = userEvent.setup()
    service.getStaffOrders.mockResolvedValueOnce([])
    renderOrdersPage()

    expect(
      await screen.findByText('Belum ada pesanan lunas yang menunggu dapur.'),
    ).toBeVisible()
    expect(screen.getByText('Belum ada pesanan yang sedang disiapkan.')).toBeVisible()
    expect(screen.getByText('Belum ada pesanan siap diserahkan.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Menunggu Pembayaran/ }))
    expect(screen.getByText('Tidak ada pembayaran kasir yang menunggu.')).toBeVisible()
  })

  it('offers retry after the first order load fails', async () => {
    const user = userEvent.setup()
    service.getStaffOrders
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(orders)
    renderOrdersPage()

    expect(
      await screen.findByRole('heading', { name: 'Pesanan gagal dimuat' }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(await screen.findByText('MK-231126-001')).toBeVisible()
  })

  it('requires a cancellation reason and submits the optional note', async () => {
    const user = userEvent.setup()
    renderOrdersPage()

    await user.click((await screen.findAllByRole('button', { name: 'Batalkan' }))[0])

    const submit = screen.getByRole('button', {
      name: 'Konfirmasi pembatalan',
    })
    expect(submit).toBeDisabled()

    const reason = screen.getByLabelText('Alasan pembatalan')
    await user.selectOptions(reason, 'stok_habis')
    expect(reason).toHaveValue('stok_habis')
    await user.type(
      screen.getByLabelText('Catatan tambahan (opsional)'),
      'Bahan tidak tersedia',
    )
    expect(submit).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Konfirmasi pembatalan' }))

    await waitFor(() => {
      expect(service.cancelStaffOrder).toHaveBeenCalledWith(
        '00000000-0000-4000-8000-000000000001',
        'stok_habis',
        'Bahan tidak tersedia',
      )
    })
  })
})
