import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StatusPage } from './StatusPage'
import {
  getPublicCafeInfo,
  getPublicMenu,
  getPublicProductOptions,
} from '../services/customerData'
import type { MenuProduct } from '../services/customerData'
import {
  checkCustomerPaymentStatus,
  createCustomerWaiterCall,
  createQrisPayment,
  dismissCustomerFeedbackPrompt,
  getCustomerFeedbackPrompt,
  getCustomerOrder,
  OrderRequestError,
  submitCustomerFeedback,
  switchCustomerOrderToCashier,
} from '../services/orderData'
import type { CustomerOrder } from '../services/orderData'
import { getCustomerSession } from '../utils/customerSession'
import { loadCart } from '../utils/cartStore'

vi.mock('../services/orderData', () => ({
  checkCustomerPaymentStatus: vi.fn(),
  createCustomerWaiterCall: vi.fn(),
  createQrisPayment: vi.fn(),
  dismissCustomerFeedbackPrompt: vi.fn(),
  getCustomerFeedbackPrompt: vi.fn(),
  getCustomerOrder: vi.fn(),
  isOrderToken: (value: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    ),
  OrderRequestError: class OrderRequestError extends Error {
    code: string
    constructor(code: string, message: string) {
      super(message)
      this.code = code
    }
  },
  submitCustomerFeedback: vi.fn(),
  switchCustomerOrderToCashier: vi.fn(),
}))

vi.mock('../services/customerData', () => ({
  getPublicCafeInfo: vi.fn(),
  getPublicMenu: vi.fn(),
  getPublicProductOptions: vi.fn(),
}))

const token = '123e4567-e89b-42d3-a456-426614174000'
const product: MenuProduct = {
  id: 'product-1',
  categoryId: 'coffee',
  categoryName: 'Kopi',
  name: 'Kopi Tarakan',
  description: null,
  priceRupiah: 23000,
  imagePath: null,
  isAvailable: true,
  isTop: false,
  isRecommended: false,
  sortOrder: 1,
  hasOptionGroups: false,
}

function order(overrides: Partial<CustomerOrder> = {}): CustomerOrder {
  return {
    sandboxMode: false,
    orderNumber: 'MK-181126-001',
    paymentStatus: 'menunggu_pembayaran',
    kitchenStatus: null,
    paymentMethod: 'qris',
    fulfillmentMode: 'antar',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    cancelReason: null,
    cancelNote: null,
    totalRupiah: 23000,
    subtotalRupiah: 23000,
    taxRupiah: 0,
    serviceFeeRupiah: 0,
    createdAt: new Date().toISOString(),
    paidAt: null,
    customerName: 'Rani',
    tableId: 'table-1',
    tableLabel: 'Meja 1',
    cashEnabled: true,
    latestAttemptStatus: 'menunggu_pembayaran',
    qrCodeUrl: 'https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code',
    items: [
      {
        productId: 'product-1',
        name: 'Kopi Tarakan',
        unitPriceRupiah: 23000,
        optionsTotalRupiah: 0,
        unitTotalRupiah: 23000,
        quantity: 1,
        options: [],
        note: null,
        subtotalRupiah: 23000,
      },
    ],
    receipt: null,
    ...overrides,
  }
}

function StatusTarget() {
  const { token: routeToken } = useParams()
  return <p>keranjang:{routeToken ?? 'dibuka'}</p>
}

function renderStatus(path = `/status/${token}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/status/:token" element={<StatusPage />} />
        <Route path="/keranjang" element={<StatusTarget />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('customer order status', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    vi.clearAllMocks()
    vi.mocked(getCustomerOrder).mockResolvedValue(order())
    vi.mocked(getCustomerFeedbackPrompt).mockResolvedValue({
      showPrompt: false,
      feedbackSubmitted: false,
    })
    vi.mocked(dismissCustomerFeedbackPrompt).mockResolvedValue()
    vi.mocked(submitCustomerFeedback).mockResolvedValue()
    vi.mocked(getPublicCafeInfo).mockResolvedValue({
      displayName: 'Makan Kuy',
      logoUrl: null,
      googleMapsUrl: null,
      taxBasisPoints: 0,
      serviceFeeBasisPoints: 0,
      qrisEnabled: true,
      cashEnabled: true,
    })
    vi.mocked(createCustomerWaiterCall).mockResolvedValue({
      outcome: 'created',
      retryAfterSeconds: 120,
    })
    vi.mocked(createQrisPayment).mockResolvedValue({
      qrCodeUrl: 'https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code',
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    })
    vi.mocked(checkCustomerPaymentStatus).mockResolvedValue()
    vi.mocked(switchCustomerOrderToCashier).mockResolvedValue()
    vi.mocked(getPublicMenu).mockResolvedValue({
      categories: [],
      products: [product],
    })
    vi.mocked(getPublicProductOptions).mockResolvedValue([])
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows the order number, QR payment, and text-and-icon progress steps', async () => {
    renderStatus()

    expect(await screen.findByText('MK-181126-001')).toBeInTheDocument()
    expect(screen.getByAltText('Bayar dengan QRIS, MK-181126-001')).toHaveAttribute(
      'src',
      'https://api.sandbox.midtrans.com/v2/gopay/tx/qr-code',
    )
    expect(screen.getByText('Memverifikasi pembayaran...')).toBeInTheDocument()
    const progress = screen.getByRole('region', { name: 'Progres pesanan' })
    expect(within(progress).getByText('Menunggu pembayaran')).toBeInTheDocument()
    expect(within(progress).getByText('Pesanan diterima')).toBeInTheDocument()
    expect(within(progress).getByText('Sedang disiapkan')).toBeInTheDocument()
    expect(within(progress).getByText('Siap diantar')).toBeInTheDocument()
    expect(within(progress).getByText('Selesai')).toBeInTheDocument()
    expect(checkCustomerPaymentStatus).toHaveBeenCalledWith(token)
  })

  it('sends one waiter call and shows server cooldown confirmation', async () => {
    const user = userEvent.setup()
    renderStatus()
    const button = await screen.findByRole('button', { name: 'Panggil Pelayan' })

    await user.click(button)
    await waitFor(() => {
      expect(createCustomerWaiterCall).toHaveBeenCalledOnce()
    })

    expect(createCustomerWaiterCall).toHaveBeenCalledWith(token)
    expect(button).toBeDisabled()
    expect(
      await screen.findByText(
        'Panggilan terkirim. Kamu dapat meminta bantuan lagi dalam 02:00.',
      ),
    ).toBeInTheDocument()
  })

  it('ignores repeated waiter-call clicks while the request is in flight', async () => {
    const user = userEvent.setup()
    let resolveCall!: (
      result: Awaited<ReturnType<typeof createCustomerWaiterCall>>,
    ) => void
    const pendingCall = new Promise<
      Awaited<ReturnType<typeof createCustomerWaiterCall>>
    >((resolve) => {
      resolveCall = resolve
    })
    vi.mocked(createCustomerWaiterCall).mockReturnValue(pendingCall)
    renderStatus()
    const button = await screen.findByRole('button', { name: 'Panggil Pelayan' })

    await user.click(button)
    await waitFor(() => expect(button).toBeDisabled())
    await user.click(button)

    expect(createCustomerWaiterCall).toHaveBeenCalledOnce()

    resolveCall({ outcome: 'created', retryAfterSeconds: 120 })
    expect(
      await screen.findByText(
        'Panggilan terkirim. Kamu dapat meminta bantuan lagi dalam 02:00.',
      ),
    ).toBeInTheDocument()
  })

  it('shows a countdown and disables the waiter call while the server cooldown applies', async () => {
    const user = userEvent.setup()
    vi.mocked(createCustomerWaiterCall).mockResolvedValue({
      outcome: 'cooldown',
      retryAfterSeconds: 45,
    })
    renderStatus()

    await user.click(await screen.findByRole('button', { name: 'Panggil Pelayan' }))

    expect(
      await screen.findByText(
        'Kamu baru saja memanggil pelayan. Coba lagi dalam 00:45.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Panggil Pelayan' })).toBeDisabled()
  })

  it('hides the waiter call for expired, cancelled, and completed orders', async () => {
    for (const overrides of [
      { paymentStatus: 'kedaluwarsa' as const },
      { paymentStatus: 'dibatalkan' as const },
      { paymentStatus: 'lunas' as const, kitchenStatus: 'selesai' as const },
    ]) {
      vi.mocked(getCustomerOrder).mockResolvedValue(order(overrides))
      const { unmount } = renderStatus()

      expect(await screen.findByText('MK-181126-001')).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Panggil Pelayan' }),
      ).not.toBeInTheDocument()
      unmount()
    }
  })

  it('creates the first QRIS attempt automatically and offers a retry after failure', async () => {
    const user = userEvent.setup()
    vi.mocked(getCustomerOrder)
      .mockResolvedValueOnce(order({ latestAttemptStatus: null, qrCodeUrl: null }))
      .mockResolvedValue(order({ latestAttemptStatus: 'gagal', qrCodeUrl: null }))

    renderStatus()
    await waitFor(() => {
      expect(createQrisPayment).toHaveBeenCalledWith(token)
    })
    await user.click(await screen.findByRole('button', { name: 'Buat QRIS baru' }))
    expect(createQrisPayment).toHaveBeenCalledTimes(2)
  })

  it('shows cashier instructions and updates status when the server confirms the switch', async () => {
    const user = userEvent.setup()
    vi.mocked(getCustomerOrder)
      .mockResolvedValueOnce(order({ latestAttemptStatus: 'gagal', qrCodeUrl: null }))
      .mockResolvedValue(
        order({ paymentMethod: 'kasir', latestAttemptStatus: 'gagal' }),
      )

    renderStatus()
    await user.click(
      await screen.findByRole('button', { name: 'Pindah ke bayar di kasir' }),
    )

    expect(switchCustomerOrderToCashier).toHaveBeenCalledWith(token)
    expect(
      await screen.findByText(/Tunjukkan nomor pesanan ini di kasir/),
    ).toBeInTheDocument()
  })

  it('re-polls server status without a manual page refresh', async () => {
    vi.mocked(getCustomerOrder)
      .mockResolvedValueOnce(order())
      .mockResolvedValue(order({ paymentStatus: 'lunas', kitchenStatus: 'baru' }))

    renderStatus()
    expect(await screen.findByText('MK-181126-001')).toBeInTheDocument()

    await waitFor(
      () => {
        expect(getCustomerOrder).toHaveBeenCalledTimes(2)
        expect(screen.getByText('Lunas')).toBeInTheDocument()
      },
      { timeout: 8_000 },
    )
  }, 12_000)

  it('shows the receipt and a reusable note link once payment is complete', async () => {
    vi.mocked(getCustomerOrder).mockResolvedValue(
      order({
        paymentStatus: 'lunas',
        paidAt: '2026-11-18T04:03:00Z',
        kitchenStatus: 'baru',
        latestAttemptStatus: 'lunas',
        qrCodeUrl: null,
        receipt: {
          cafeName: 'Makan Kuy',
          logoUrl: null,
          address: null,
          contact: null,
          customerName: 'Rani',
          tableLabel: 'Meja 1',
          createdAt: '2026-11-18T04:00:00Z',
          paidAt: '2026-11-18T04:03:00Z',
          subtotalRupiah: 23000,
          taxRupiah: 0,
          serviceFeeRupiah: 0,
          totalRupiah: 23000,
          paymentMethod: 'qris',
          paymentReference: 'MIDTRANS1...',
          items: order().items,
        },
      }),
    )

    renderStatus()

    expect(await screen.findByText('Makan Kuy')).toBeInTheDocument()
    expect(screen.getByText('LUNAS')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Buka nota dan unduh PDF' }),
    ).toHaveAttribute('href', `/status/${token}/nota`)
  })

  it('offers the same Google Maps option on a completed order regardless of rating', async () => {
    const user = userEvent.setup()
    vi.mocked(getCustomerOrder).mockResolvedValue(
      order({
        paymentStatus: 'lunas',
        kitchenStatus: 'selesai',
        paidAt: new Date().toISOString(),
      }),
    )
    vi.mocked(getCustomerFeedbackPrompt).mockResolvedValue({
      showPrompt: true,
      feedbackSubmitted: false,
    })
    vi.mocked(getPublicCafeInfo).mockResolvedValue({
      displayName: 'Makan Kuy',
      logoUrl: null,
      googleMapsUrl: 'https://maps.google.com/?q=Makan+Kuy',
      taxBasisPoints: 0,
      serviceFeeBasisPoints: 0,
      qrisEnabled: true,
      cashEnabled: true,
    })

    renderStatus()
    const mapLink = await screen.findByRole('link', {
      name: 'Tulis ulasan di Google Maps',
    })
    expect(mapLink).toHaveAttribute('href', 'https://maps.google.com/?q=Makan+Kuy')
    for (const rating of [1, 2, 3, 4, 5]) {
      await user.click(screen.getByRole('radio', { name: `${rating} bintang` }))
      expect(mapLink).toBeInTheDocument()
      expect(mapLink).toHaveAttribute('href', 'https://maps.google.com/?q=Makan+Kuy')
    }
    expect(getCustomerFeedbackPrompt).toHaveBeenCalledWith(token)
  })

  it('keeps the feedback panel visible with confirmation after submission', async () => {
    const user = userEvent.setup()
    vi.mocked(getCustomerOrder).mockResolvedValue(
      order({
        paymentStatus: 'lunas',
        kitchenStatus: 'selesai',
        paidAt: new Date().toISOString(),
      }),
    )
    vi.mocked(getCustomerFeedbackPrompt).mockResolvedValue({
      showPrompt: true,
      feedbackSubmitted: false,
    })
    vi.mocked(getPublicCafeInfo).mockResolvedValue({
      displayName: 'Makan Kuy',
      logoUrl: null,
      googleMapsUrl: null,
      taxBasisPoints: 0,
      serviceFeeBasisPoints: 0,
      qrisEnabled: true,
      cashEnabled: true,
    })

    renderStatus()
    const panel = await screen.findByRole('region', {
      name: 'Bagaimana pengalamanmu?',
    })
    await user.click(within(panel).getByRole('radio', { name: '5 bintang' }))
    await user.click(within(panel).getByRole('button', { name: 'Kirim masukan' }))

    expect(submitCustomerFeedback).toHaveBeenCalledWith(token, 5, '')
    expect(
      await within(panel).findByText('Terima kasih, masukanmu sudah terkirim.'),
    ).toBeInTheDocument()
  })

  it('reopens a dismissed prompt once and keeps it closed on the following visit', async () => {
    const user = userEvent.setup()
    vi.mocked(getCustomerOrder).mockResolvedValue(
      order({
        paymentStatus: 'lunas',
        kitchenStatus: 'selesai',
        paidAt: new Date().toISOString(),
      }),
    )
    vi.mocked(getCustomerFeedbackPrompt)
      .mockResolvedValueOnce({ showPrompt: true, feedbackSubmitted: false })
      .mockResolvedValueOnce({ showPrompt: true, feedbackSubmitted: false })
      .mockResolvedValueOnce({ showPrompt: false, feedbackSubmitted: false })

    const firstVisit = renderStatus()
    await screen.findByRole('region', { name: 'Bagaimana pengalamanmu?' })
    await user.click(screen.getByRole('button', { name: 'Tutup panel masukan' }))
    await waitFor(() => {
      expect(dismissCustomerFeedbackPrompt).toHaveBeenCalledWith(token)
    })
    expect(
      screen.queryByRole('region', { name: 'Bagaimana pengalamanmu?' }),
    ).not.toBeInTheDocument()
    firstVisit.unmount()

    const secondVisit = renderStatus()
    expect(
      await screen.findByRole('region', { name: 'Bagaimana pengalamanmu?' }),
    ).toBeInTheDocument()
    secondVisit.unmount()

    renderStatus()
    await waitFor(() => {
      expect(getCustomerFeedbackPrompt).toHaveBeenCalledTimes(3)
    })
    expect(
      screen.queryByRole('region', { name: 'Bagaimana pengalamanmu?' }),
    ).not.toBeInTheDocument()
  })

  it('restores an expired order snapshot into the cart with its customer session', async () => {
    const user = userEvent.setup()
    vi.mocked(getCustomerOrder).mockResolvedValue(
      order({
        paymentStatus: 'kedaluwarsa',
        latestAttemptStatus: 'kedaluwarsa',
        qrCodeUrl: null,
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    )

    renderStatus()
    await user.click(
      await screen.findByRole('button', { name: 'Pesan ulang dari item ini' }),
    )

    expect(await screen.findByText('keranjang:dibuka')).toBeInTheDocument()
    expect(loadCart()).toHaveLength(1)
    expect(loadCart()[0].productId).toBe('product-1')
    expect(getCustomerSession()).toEqual({
      name: 'Rani',
      tableId: 'table-1',
      tableLabel: 'Meja 1',
    })
  })

  it('uses the invalid-link page for unknown tokens', async () => {
    vi.mocked(getCustomerOrder).mockRejectedValue(
      new OrderRequestError('ORDER_NOT_FOUND', 'not found'),
    )
    renderStatus()

    expect(
      await screen.findByRole('heading', { name: 'Tautan tidak valid' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Kembali ke halaman awal' }),
    ).toHaveAttribute('href', '/')
  })
})
