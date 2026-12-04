import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AdminMenuPage } from './AdminMenuPage'
import type {
  AdminMenuCategory,
  AdminMenuData,
  AdminMenuProduct,
} from '../services/adminMenuData'

const service = vi.hoisted(() => ({
  archiveCategory: vi.fn(),
  archiveProduct: vi.fn(),
  getAdminMenuData: vi.fn(),
  MenuPartialSaveError: class MenuPartialSaveError extends Error {
    recordId: string
    constructor(message: string, recordId: string) {
      super(message)
      this.recordId = recordId
    }
  },
  removeMenuPhoto: vi.fn(),
  restoreCategory: vi.fn(),
  restoreProduct: vi.fn(),
  saveCategory: vi.fn(),
  saveOptionGroup: vi.fn(),
  saveProduct: vi.fn(),
  setProductAvailability: vi.fn(),
  uploadMenuPhoto: vi.fn(),
}))
const auth = vi.hoisted(() => ({ role: 'admin' as 'admin' | 'staf' }))

vi.mock('../services/adminMenuData', () => service)
vi.mock('../services/useAdminAuth', () => ({
  useAdminAuth: () => ({ role: auth.role }),
}))

const category: AdminMenuCategory = {
  id: 'category-drinks',
  name: 'Minuman',
  sortOrder: 1,
  isActive: true,
}
const product: AdminMenuProduct = {
  id: 'product-coffee',
  categoryId: category.id,
  name: 'Kopi Susu',
  description: 'Kopi dengan susu',
  priceRupiah: 18000,
  imagePath: null,
  isAvailable: true,
  isActive: true,
  isTop: false,
  isRecommended: false,
  sortOrder: 1,
  optionGroups: [],
}
const menu: AdminMenuData = {
  categories: [category],
  products: [product],
  optionGroups: [],
}

function renderMenu(role: 'admin' | 'staf' = 'admin') {
  auth.role = role
  return render(
    <MemoryRouter>
      <AdminMenuPage />
    </MemoryRouter>,
  )
}

describe('admin menu management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    service.getAdminMenuData.mockResolvedValue(menu)
    service.archiveCategory.mockResolvedValue(undefined)
    service.archiveProduct.mockResolvedValue(undefined)
    service.restoreCategory.mockResolvedValue(undefined)
    service.restoreProduct.mockResolvedValue(undefined)
    service.saveCategory.mockResolvedValue(undefined)
    service.saveOptionGroup.mockResolvedValue(undefined)
    service.saveProduct.mockResolvedValue(product.id)
    service.setProductAvailability.mockResolvedValue(undefined)
    service.uploadMenuPhoto.mockResolvedValue('products/photo.jpg')
    service.removeMenuPhoto.mockResolvedValue(undefined)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('lets an admin create a product with an integer price', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Tambah produk' }))
    await user.type(screen.getByLabelText('Nama produk'), 'Teh Tarik')
    await user.type(screen.getByLabelText('Harga (Rupiah)'), '15000')
    await user.click(screen.getByRole('button', { name: 'Simpan produk' }))

    await waitFor(() => {
      expect(service.saveProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Teh Tarik',
          priceRupiah: 15000,
          categoryId: category.id,
        }),
      )
    })
  })

  it('shows field-level validation before saving an incomplete product', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Tambah produk' }))
    await user.click(screen.getByRole('button', { name: 'Simpan produk' }))

    expect(await screen.findByText('Nama produk wajib diisi.')).toBeVisible()
    expect(
      screen.getByText('Harga harus berupa bilangan Rupiah bulat, minimal Rp 0.'),
    ).toBeVisible()
    expect(service.saveProduct).not.toHaveBeenCalled()
  })

  it('rejects a menu photo over 2 MB before upload', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Tambah produk' }))
    await user.type(screen.getByLabelText('Nama produk'), 'Teh Tarik')
    await user.type(screen.getByLabelText('Harga (Rupiah)'), '15000')
    await user.upload(
      screen.getByLabelText(/Foto produk/),
      new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'besar.jpg', {
        type: 'image/jpeg',
      }),
    )
    expect(await screen.findByText('Ukuran foto maksimal 2 MB.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Simpan produk' }))
    expect(service.uploadMenuPhoto).not.toHaveBeenCalled()
    expect(service.saveProduct).not.toHaveBeenCalled()
  })

  it('prevents a duplicate category name with an inline error', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Kategori' }))
    await user.click(screen.getByRole('button', { name: 'Tambah kategori' }))
    await user.type(screen.getByLabelText('Nama kategori'), 'minuman')
    await user.click(screen.getByRole('button', { name: 'Simpan kategori' }))

    expect(await screen.findByText('Nama kategori sudah digunakan.')).toBeVisible()
    expect(service.saveCategory).not.toHaveBeenCalled()
  })

  it('lets an admin create an option group and choice', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Grup opsi' }))
    await user.click(screen.getByRole('button', { name: 'Tambah grup opsi' }))
    await user.type(screen.getByLabelText('Nama grup opsi'), 'Ukuran')
    await user.click(screen.getByRole('button', { name: 'Tambah pilihan' }))
    await user.type(screen.getByLabelText('Nama pilihan'), 'Besar')
    await user.click(screen.getByRole('button', { name: 'Simpan grup opsi' }))

    await waitFor(() => {
      expect(service.saveOptionGroup).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Ukuran',
          choices: [
            expect.objectContaining({
              name: 'Besar',
              priceDeltaRupiah: 0,
              isActive: true,
            }),
          ],
        }),
      )
    })
  })

  it('limits staff to availability changes in the menu UI', async () => {
    const user = userEvent.setup()
    renderMenu('staf')

    expect(await screen.findByText('Kopi Susu')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ubah' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Tambah produk' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Kategori' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Grup opsi' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tandai Kopi Susu habis' }))
    expect(service.setProductAvailability).toHaveBeenCalledWith(product.id, false)
    expect(service.saveProduct).not.toHaveBeenCalled()
    expect(service.saveOptionGroup).not.toHaveBeenCalled()
  })

  it('confirms archiving and lets an admin restore the product', async () => {
    const user = userEvent.setup()
    renderMenu()

    expect(await screen.findByText('Kopi Susu')).toBeVisible()
    service.getAdminMenuData.mockResolvedValue({
      ...menu,
      products: [{ ...product, isActive: false }],
    })
    await user.click(await screen.findByRole('button', { name: 'Arsipkan' }))
    expect(window.confirm).toHaveBeenCalledWith(
      'Arsipkan produk "Kopi Susu"? Produk tidak akan tampil lagi di katalog pelanggan.',
    )
    expect(service.archiveProduct).toHaveBeenCalledWith(product.id)
    await waitFor(() => {
      expect(service.getAdminMenuData).toHaveBeenCalledTimes(2)
    })
    await user.click(screen.getByRole('button', { name: 'Arsip' }))
    await user.click(screen.getByRole('button', { name: 'Pulihkan' }))
    expect(service.restoreProduct).toHaveBeenCalledWith(product.id)
  })
})
