import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CartPage } from './CartPage'
import { getActiveTables, getPublicCartPreview } from '../services/customerData'
import { createOrder } from '../services/orderData'
import type { MenuProduct } from '../services/customerData'
import { saveCustomerSession } from '../utils/customerSession'
import { saveCart } from '../utils/cartStore'
import { saveActiveOrderToken } from '../utils/activeOrder'

vi.mock('../services/customerData', () => ({
  getActiveTables: vi.fn(),
  getPublicCartPreview: vi.fn(),
}))

vi.mock('../services/orderData', () => ({
  createOrder: vi.fn(),
}))

vi.mock('../hooks/useMenuCatalog', () => ({
  useMenuCatalog: () => ({
    status: 'ready',
    retry: vi.fn(),
    cafe: {
      displayName: 'Makan Kuy',
      logoUrl: null,
      googleMapsUrl: null,
      taxBasisPoints: 0,
      serviceFeeBasisPoints: 0,
      qrisEnabled: true,
      cashEnabled: true,
    },
    products: [
      {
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
      },
    ] satisfies MenuProduct[],
  }),
}))

const token = '123e4567-e89b-42d3-a456-426614174000'

function StatusTarget() {
  const { token: routeToken } = useParams()
  return <p>status:{routeToken}</p>
}

function renderCart() {
  return render(
    <MemoryRouter initialEntries={['/keranjang']}>
      <Routes>
        <Route path="/keranjang" element={<CartPage />} />
        <Route path="/status/:token" element={<StatusTarget />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('cart order submission', () => {
  beforeEach(() => {
    window.localStorage.clear()
    saveCustomerSession({
      name: 'Rani',
      tableId: 'table-1',
      tableLabel: 'Meja 1',
    })
    saveCart([
      {
        key: 'product-1',
        productId: 'product-1',
        name: 'Kopi Tarakan',
        categoryName: 'Kopi',
        unitPriceRupiah: 23000,
        quantity: 1,
        options: [],
        note: '',
        imagePath: null,
      },
    ])
    vi.clearAllMocks()
    vi.mocked(getActiveTables).mockResolvedValue([
      { id: 'table-1', label: 'Meja 1' },
    ])
    vi.mocked(getPublicCartPreview).mockResolvedValue({
      isValid: true,
      issueCode: null,
      issueMessage: null,
      subtotalRupiah: 23000,
      taxRupiah: 0,
      serviceFeeRupiah: 0,
      totalRupiah: 23000,
    })
  })

  afterEach(() => cleanup())

  it('keeps the cart and retries with the same idempotency key after a server error', async () => {
    const user = userEvent.setup()
    vi.mocked(createOrder)
      .mockRejectedValueOnce(new Error('Koneksi terputus'))
      .mockResolvedValueOnce({
        order_number: 'MK-181126-001',
        token,
        total_rupiah: 23000,
        expires_at: '2026-11-18T04:15:00Z',
        payment_method: 'qris',
      })

    renderCart()
    const checkoutButton = await screen.findByRole('button', {
      name: 'Bayar dengan QRIS',
    })
    await waitFor(() => expect(checkoutButton).toBeEnabled())
    await user.click(checkoutButton)
    const confirmButton = screen.getByRole('button', { name: 'Konfirmasi pesanan' })
    await user.click(confirmButton)

    await waitFor(() => {
      expect(screen.getAllByText('Koneksi terputus').length).toBeGreaterThan(0)
    })
    expect(JSON.parse(window.localStorage.getItem('makankuy.cart.v1') ?? '[]')).toHaveLength(
      1,
    )

    await user.click(screen.getByRole('button', { name: 'Konfirmasi pesanan' }))
    expect(await screen.findByText(`status:${token}`)).toBeInTheDocument()
    await waitFor(() => {
      expect(window.localStorage.getItem('makankuy.cart.v1')).toBe('[]')
    })

    const firstRequest = vi.mocked(createOrder).mock.calls[0][0]
    const retryRequest = vi.mocked(createOrder).mock.calls[1][0]
    expect(retryRequest.idempotency_key).toBe(firstRequest.idempotency_key)
  })

  it('saves the order token and clears the cart only after creation succeeds', async () => {
    const user = userEvent.setup()
    vi.mocked(createOrder).mockResolvedValue({
      order_number: 'MK-181126-002',
      token,
      total_rupiah: 23000,
      expires_at: '2026-11-18T04:15:00Z',
      payment_method: 'qris',
    })

    renderCart()
    const checkoutButton = await screen.findByRole('button', {
      name: 'Bayar dengan QRIS',
    })
    await waitFor(() => expect(checkoutButton).toBeEnabled())
    await user.click(checkoutButton)
    await user.click(screen.getByRole('button', { name: 'Konfirmasi pesanan' }))

    expect(await screen.findByText(`status:${token}`)).toBeInTheDocument()
    expect(window.localStorage.getItem('makankuy.cart.v1')).toBe('[]')
    expect(window.localStorage.getItem('makankuy.active-order-tokens.v1')).toBe(
      JSON.stringify([token]),
    )
  })

  it('links table-correction help to an active order status page', async () => {
    const user = userEvent.setup()
    saveActiveOrderToken(token)
    renderCart()

    await user.click(
      await screen.findByRole('link', { name: 'Buka status pesanan' }),
    )

    expect(await screen.findByText(`status:${token}`)).toBeInTheDocument()
  })
})
