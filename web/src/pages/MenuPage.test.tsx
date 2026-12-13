import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MenuPage } from './MenuPage'
import {
  getActiveTables,
  getPublicCafeInfo,
  getPublicMenu,
  getPublicProductOptions,
} from '../services/customerData'
import type {
  ActiveTable,
  CafeInfo,
  MenuCategory,
  MenuProduct,
} from '../services/customerData'
import { getCustomerSession, saveCustomerSession } from '../utils/customerSession'

vi.mock('../services/customerData', () => ({
  getActiveTables: vi.fn(),
  getPublicCafeInfo: vi.fn(),
  getPublicMenu: vi.fn(),
  getPublicProductOptions: vi.fn(),
  validateTableCode: vi.fn(),
}))

const cafe: CafeInfo = {
  displayName: 'Makan Kuy',
  logoUrl: null,
  googleMapsUrl: 'https://maps.google.com/?q=Makan+Kuy',
  taxBasisPoints: 0,
  serviceFeeBasisPoints: 0,
  qrisEnabled: true,
  cashEnabled: true,
}

const tables: ActiveTable[] = [
  { id: 'table-1', label: 'Meja 1' },
  { id: 'table-2', label: 'Meja 2' },
]

const categories: MenuCategory[] = [
  { id: 'coffee', name: 'Kopi', sortOrder: 1 },
  { id: 'snack', name: 'Camilan', sortOrder: 2 },
]

const products: MenuProduct[] = [
  {
    id: 'kopi-tarakan',
    categoryId: 'coffee',
    categoryName: 'Kopi',
    name: 'Kopi Tarakan',
    description: 'Kopi susu gula aren.',
    priceRupiah: 22000,
    imagePath: null,
    isAvailable: true,
    isTop: true,
    isRecommended: false,
    sortOrder: 1,
    hasOptionGroups: false,
  },
  {
    id: 'matcha',
    categoryId: 'coffee',
    categoryName: 'Kopi',
    name: 'Matcha Latte',
    description: 'Matcha dengan susu.',
    priceRupiah: 24000,
    imagePath: null,
    isAvailable: true,
    isTop: false,
    isRecommended: true,
    sortOrder: 2,
    hasOptionGroups: true,
  },
  {
    id: 'pisang',
    categoryId: 'snack',
    categoryName: 'Camilan',
    name: 'Pisang Goreng',
    description: 'Pisang goreng renyah.',
    priceRupiah: 18000,
    imagePath: null,
    isAvailable: true,
    isTop: true,
    isRecommended: true,
    sortOrder: 1,
    hasOptionGroups: false,
  },
  {
    id: 'teh-habis',
    categoryId: 'coffee',
    categoryName: 'Kopi',
    name: 'Teh Habis',
    description: 'Teh seduh.',
    priceRupiah: 12000,
    imagePath: null,
    isAvailable: false,
    isTop: true,
    isRecommended: false,
    sortOrder: 3,
    hasOptionGroups: false,
  },
  {
    id: 'roti',
    categoryId: 'snack',
    categoryName: 'Camilan',
    name: 'Roti Kaya',
    description: 'Roti panggang.',
    priceRupiah: 17000,
    imagePath: null,
    isAvailable: true,
    isTop: false,
    isRecommended: false,
    sortOrder: 2,
    hasOptionGroups: false,
  },
]

function renderMenu() {
  return render(
    <MemoryRouter initialEntries={['/menu']}>
      <MenuPage />
    </MemoryRouter>,
  )
}

describe('menu catalog', () => {
  beforeEach(() => {
    window.localStorage.clear()
    saveCustomerSession({
      name: 'Rani',
      tableId: 'table-1',
      tableLabel: 'Meja 1',
    })
    vi.clearAllMocks()
    vi.mocked(getPublicCafeInfo).mockResolvedValue(cafe)
    vi.mocked(getPublicMenu).mockResolvedValue({ categories, products })
    vi.mocked(getActiveTables).mockResolvedValue(tables)
    vi.mocked(getPublicProductOptions).mockResolvedValue([
      {
        id: 'size',
        name: 'Ukuran',
        isRequired: true,
        minSelections: 1,
        maxSelections: 1,
        sortOrder: 1,
        choices: [
          { id: 'regular', name: 'Reguler', priceDeltaRupiah: 0, sortOrder: 1 },
          { id: 'large', name: 'Besar', priceDeltaRupiah: 10000, sortOrder: 2 },
        ],
      },
    ])
  })

  afterEach(() => {
    cleanup()
  })

  it('shows top picks horizontally, recommendations vertically, and uncategorized menu items', async () => {
    renderMenu()

    const topList = await screen.findByRole('list', { name: 'Teratas' })
    const recommendedList = screen.getByRole('list', { name: 'Rekomendasi' })
    expect(topList.className).toContain('menu-section__items--horizontal')
    expect(recommendedList.className).toContain('menu-section__items--vertical')
    expect(
      within(topList).getByRole('button', { name: 'Tambah Kopi Tarakan' }),
    ).toHaveTextContent('Tambah')
    expect(screen.getByRole('list', { name: 'Menu lainnya' })).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Tulis ulasan di Google Maps' }),
    ).toHaveAttribute('href', cafe.googleMapsUrl)
    expect(
      screen.queryByRole('link', { name: 'Status pesanan' }),
    ).not.toBeInTheDocument()
  })

  it('shows the active-order link only when a valid token is stored', async () => {
    const token = '123e4567-e89b-42d3-a456-426614174000'
    window.localStorage.setItem('makankuy.active-order-token.v1', token)
    renderMenu()

    expect(await screen.findByRole('link', { name: 'Status pesanan' })).toHaveAttribute(
      'href',
      `/status/${token}`,
    )
  })

  it('debounces search and filters the catalog by category', async () => {
    const user = userEvent.setup()
    renderMenu()

    const search = await screen.findByRole('searchbox', { name: 'Cari menu' })
    await user.type(search, 'Matcha')
    expect(
      await screen.findByRole('heading', { name: 'Hasil pencarian' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Matcha Latte')).toBeInTheDocument()
    expect(screen.queryByText('Kopi Tarakan')).not.toBeInTheDocument()

    await user.clear(search)
    expect(await screen.findByRole('list', { name: 'Teratas' })).toBeInTheDocument()
    expect(search).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'Camilan' }))
    expect(
      await screen.findByRole('heading', { name: 'Hasil pencarian' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Roti Kaya')).toBeInTheDocument()
    expect(screen.queryByText('Kopi Tarakan')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Semua' }))
    expect(await screen.findByRole('list', { name: 'Teratas' })).toBeInTheDocument()
  })

  it('shows sold-out items as disabled and opens option configuration for option products', async () => {
    const user = userEvent.setup()
    renderMenu()

    await screen.findByRole('list', { name: 'Teratas' })
    expect(screen.getByRole('button', { name: 'Habis' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Pilih' }))
    expect(await screen.findByRole('dialog', { name: 'Matcha Latte' })).toBeVisible()
    expect(screen.getByText('Ukuran')).toBeInTheDocument()
  })

  it('rejects adding an option product until required options are selected', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Pilih' }))
    const addButton = await screen.findByRole('button', { name: /Pilih \(Rp/ })
    await user.click(addButton)

    expect(screen.getByText('Ukuran wajib dipilih.')).toBeInTheDocument()
  })

  it('keeps stepper quantities and subtotal aligned with the persisted cart after remount', async () => {
    const user = userEvent.setup()
    const firstRender = renderMenu()

    const topList = await screen.findByRole('list', { name: 'Teratas' })
    const topCard = within(topList).getByRole('listitem', { name: 'Kopi Tarakan' })
    await user.click(
      within(topCard).getByRole('button', { name: 'Tambah Kopi Tarakan' }),
    )
    expect(
      within(topCard).getByRole('button', { name: 'Kurangi Kopi Tarakan' }),
    ).toBeInTheDocument()
    await user.click(
      within(topCard).getByRole('button', { name: 'Tambah Kopi Tarakan' }),
    )
    expect(
      screen.getByText('2', { selector: '.menu-stepper__quantity' }),
    ).toBeInTheDocument()

    const cartBar = screen.getByLabelText('Lihat Keranjang')
    expect(within(cartBar).getByText('2 item')).toBeInTheDocument()
    expect(within(cartBar).getByText('Rp 44.000')).toBeInTheDocument()

    firstRender.unmount()
    renderMenu()
    await screen.findByRole('list', { name: 'Teratas' })
    expect(
      screen.getByText('2', { selector: '.menu-stepper__quantity' }),
    ).toBeInTheDocument()
    expect(getCustomerSession()?.name).toBe('Rani')
  })

  it('revalidates the edited table before saving the customer session', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: /ubah nama dan meja/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Nama dan meja' })
    await user.clear(within(dialog).getByLabelText('Nama panggilan'))
    await user.type(within(dialog).getByLabelText('Nama panggilan'), 'Dina')
    await user.selectOptions(within(dialog).getByLabelText('Pilih meja'), 'table-2')
    await user.click(within(dialog).getByRole('button', { name: 'Simpan perubahan' }))

    await waitFor(() => {
      expect(getCustomerSession()).toEqual({
        name: 'Dina',
        tableId: 'table-2',
        tableLabel: 'Meja 2',
      })
    })
    expect(getActiveTables).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('rejects a table that became inactive before editing was saved', async () => {
    const user = userEvent.setup()
    vi.mocked(getActiveTables)
      .mockResolvedValueOnce(tables)
      .mockResolvedValueOnce([tables[0]])
    renderMenu()

    await user.click(await screen.findByRole('button', { name: /ubah nama dan meja/i }))
    const dialog = await screen.findByRole('dialog', { name: 'Nama dan meja' })
    const tableSelect = within(dialog).getByLabelText('Pilih meja')
    await waitFor(() => expect(tableSelect).not.toBeDisabled())
    await user.selectOptions(tableSelect, 'table-2')
    await user.click(within(dialog).getByRole('button', { name: 'Simpan perubahan' }))

    expect(
      await within(dialog).findByText(
        'Meja yang dipilih sudah tidak aktif. Pilih meja lain.',
      ),
    ).toBeInTheDocument()
    expect(getCustomerSession()?.tableId).toBe('table-1')
  })

  it('reloads menu data when the browser window regains focus', async () => {
    renderMenu()
    await screen.findByRole('list', { name: 'Teratas' })
    const callCount = vi.mocked(getPublicMenu).mock.calls.length

    window.dispatchEvent(new Event('focus'))

    await waitFor(() => expect(getPublicMenu).toHaveBeenCalledTimes(callCount + 1))
  })

  it('shows an honest empty-menu state and hides an unset maps link', async () => {
    vi.mocked(getPublicCafeInfo).mockResolvedValue({
      ...cafe,
      googleMapsUrl: null,
    })
    vi.mocked(getPublicMenu).mockResolvedValue({ categories: [], products: [] })
    const user = userEvent.setup()
    renderMenu()

    expect(
      await screen.findByRole('heading', { name: 'Menu belum tersedia' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Tulis ulasan di Google Maps' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(getPublicMenu).toHaveBeenCalledTimes(2)
  })

  it('offers retry on menu load errors and an action when filtering has no matches', async () => {
    const user = userEvent.setup()
    vi.mocked(getPublicMenu)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ categories, products })
    renderMenu()

    expect(
      await screen.findByRole('heading', { name: 'Menu gagal dimuat' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))
    const search = await screen.findByRole('searchbox', { name: 'Cari menu' })
    await user.type(search, 'tidak ada')
    expect(
      await screen.findByRole('heading', { name: 'Menu tidak ditemukan' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hapus filter' }))
    expect(await screen.findByRole('list', { name: 'Teratas' })).toBeInTheDocument()
  })
})
