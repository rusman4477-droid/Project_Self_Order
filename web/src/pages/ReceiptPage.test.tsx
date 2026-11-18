import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReceiptPage } from './ReceiptPage'
import {
  checkCustomerPaymentStatus,
  getCustomerOrder,
} from '../services/orderData'
import type { CustomerOrder } from '../services/orderData'

vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children: ReactNode }) => <>{children}</>,
  Font: { register: vi.fn() },
  Image: () => null,
  Page: ({ children }: { children: ReactNode }) => <>{children}</>,
  StyleSheet: { create: (styles: object) => styles },
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  usePDF: () => [
    { loading: false, url: 'blob:nota.pdf', error: null },
    vi.fn(),
  ],
}))

vi.mock('../services/orderData', () => ({
  checkCustomerPaymentStatus: vi.fn(),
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
}))

const token = '123e4567-e89b-42d3-a456-426614174000'
const receipt = {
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
  paymentMethod: 'qris' as const,
  paymentReference: 'MIDTRANS1...',
  items: [
    {
      productId: '223e4567-e89b-42d3-a456-426614174000',
      name: 'Kopi Tarakan',
      unitPriceRupiah: 20000,
      optionsTotalRupiah: 3000,
      unitTotalRupiah: 23000,
      quantity: 1,
      options: [{ group: 'Ukuran', choice: 'Besar', priceDeltaRupiah: 3000 }],
      note: 'Es sedikit',
      subtotalRupiah: 23000,
    },
  ],
}

function order(overrides: Partial<CustomerOrder> = {}): CustomerOrder {
  return {
    sandboxMode: true,
    orderNumber: 'MK-181126-001',
    paymentStatus: 'menunggu_pembayaran',
    kitchenStatus: null,
    paymentMethod: 'qris',
    fulfillmentMode: 'antar',
    expiresAt: '2026-11-18T04:15:00Z',
    cancelReason: null,
    cancelNote: null,
    totalRupiah: 23000,
    subtotalRupiah: 23000,
    taxRupiah: 0,
    serviceFeeRupiah: 0,
    createdAt: '2026-11-18T04:00:00Z',
    paidAt: null,
    customerName: 'Rani',
    tableId: '323e4567-e89b-42d3-a456-426614174000',
    tableLabel: 'Meja 1',
    cashEnabled: true,
    latestAttemptStatus: 'menunggu_pembayaran',
    qrCodeUrl: null,
    items: receipt.items,
    receipt: null,
    ...overrides,
  }
}

function renderReceipt(path = `/status/${token}/nota`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/status/:token/nota" element={<ReceiptPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('customer receipt page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCustomerOrder).mockResolvedValue(order())
    vi.mocked(checkCustomerPaymentStatus).mockResolvedValue()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('does not show receipt details before payment and keeps download disabled', async () => {
    renderReceipt()

    expect(await screen.findByText('Memverifikasi pembayaran...')).toBeInTheDocument()
    expect(screen.queryByText('Makan Kuy')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Unduh Nota (PDF)' }),
    ).toBeDisabled()
    expect(checkCustomerPaymentStatus).toHaveBeenCalledWith(token)
  })

  it('renders the server receipt and derives cancellation labeling from server status', async () => {
    vi.mocked(getCustomerOrder).mockResolvedValue(
      order({
        paymentStatus: 'perlu_dikembalikan',
        kitchenStatus: 'dibatalkan',
        paidAt: receipt.paidAt,
        latestAttemptStatus: 'lunas',
        receipt,
      }),
    )

    renderReceipt()

    expect(await screen.findByText('Makan Kuy')).toBeInTheDocument()
    expect(screen.getByText('DIBATALKAN')).toBeInTheDocument()
    expect(
      screen.getByText(/Pengembalian dana dicatat untuk ditangani manual/),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Unduh Nota (PDF)' }),
    ).toBeEnabled()
    expect(document.title).toBe('Nota | Makan Kuy')
  })

  it('rejects a guessed order number without requesting customer data', async () => {
    renderReceipt('/status/MK-181126-001/nota')

    expect(
      await screen.findByText(/Tautan nota tidak valid atau pesanan tidak ditemukan/),
    ).toBeInTheDocument()
    expect(getCustomerOrder).not.toHaveBeenCalled()
  })

  it('offers retry when the initial server request fails', async () => {
    vi.mocked(getCustomerOrder)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(order())

    renderReceipt()
    const retry = await screen.findByRole('button', { name: 'Coba lagi' })
    await userEvent.click(retry)

    await waitFor(() => expect(getCustomerOrder).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Nota pesanan')).toBeInTheDocument()
  })
})
