import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReceiptDetails } from './Receipt'
import { ReceiptPdfDownload } from './ReceiptPdfDownload'
import type { OrderReceiptData } from '../services/orderData'

const pdfMock = vi.hoisted(() => ({
  loading: false,
  url: 'blob:nota.pdf' as string | null,
  error: null as string | null,
  update: vi.fn(),
}))

vi.mock('@react-pdf/renderer', () => ({
  Document: ({ children }: { children: ReactNode }) => <>{children}</>,
  Font: { register: vi.fn() },
  Image: () => null,
  Page: ({ children }: { children: ReactNode }) => <>{children}</>,
  StyleSheet: { create: (styles: object) => styles },
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  usePDF: () => [
    { loading: pdfMock.loading, url: pdfMock.url, error: pdfMock.error },
    pdfMock.update,
  ],
}))

const receipt: OrderReceiptData = {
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

const receiptProps = {
  orderNumber: 'MK-181126-001',
  receipt,
  sandboxMode: true,
  paymentStatus: 'lunas' as const,
  kitchenStatus: 'baru' as const,
}

describe('receipt presentation and PDF retry', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    pdfMock.loading = false
    pdfMock.url = 'blob:nota.pdf'
    pdfMock.error = null
    pdfMock.update.mockClear()
  })

  it('shows server details, optional amounts, and the server-provided Sandbox marker', () => {
    render(<ReceiptDetails {...receiptProps} />)

    expect(screen.getByText('Makan Kuy')).toBeInTheDocument()
    expect(screen.getByText('LUNAS')).toBeInTheDocument()
    expect(
      screen.getByText('MODE UJI COBA: bukan bukti pembayaran sah'),
    ).toBeInTheDocument()
    expect(screen.getByText('Harga satuan: Rp 23.000')).toBeInTheDocument()
    expect(screen.getByText('Subtotal item: Rp 23.000')).toBeInTheDocument()
    expect(screen.queryByText('Pajak')).not.toBeInTheDocument()
    expect(screen.queryByText('Biaya layanan')).not.toBeInTheDocument()
    expect(screen.queryByText(/123e4567/)).not.toBeInTheDocument()
  })

  it('shows a retry action when PDF generation fails without losing the receipt', () => {
    pdfMock.error = 'render failed'
    render(
      <>
        <ReceiptDetails {...receiptProps} />
        <ReceiptPdfDownload {...receiptProps} />
      </>,
    )

    expect(screen.getByText('Makan Kuy')).toBeInTheDocument()
    expect(
      screen.getByText(/PDF gagal dibuat/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(pdfMock.update).toHaveBeenCalledTimes(1)
  })

  it('downloads the generated PDF using the order number in the filename', () => {
    const clickDownload = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('Nota-MK-181126-001.pdf')
        expect(this.href).toBe('blob:nota.pdf')
      })

    render(<ReceiptPdfDownload {...receiptProps} />)
    fireEvent.click(screen.getByRole('button', { name: 'Unduh Nota (PDF)' }))

    expect(clickDownload).toHaveBeenCalledOnce()
    clickDownload.mockRestore()
  })

  it('marks a refunded cancellation and hides the Sandbox marker for production', () => {
    render(
      <ReceiptDetails
        {...receiptProps}
        sandboxMode={false}
        paymentStatus="perlu_dikembalikan"
        kitchenStatus="dibatalkan"
      />,
    )

    expect(screen.getByText('DIBATALKAN')).toBeInTheDocument()
    expect(
      screen.getByText(/Pengembalian dana dicatat untuk ditangani manual/),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('MODE UJI COBA: bukan bukti pembayaran sah'),
    ).not.toBeInTheDocument()
  })
})
