import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import {
  getActiveTables,
  getPublicCafeInfo,
  getPublicMenu,
  validateTableCode,
} from '../services/customerData'
import type { ActiveTable } from '../services/customerData'
import { getCustomerSession, saveCustomerSession } from '../utils/customerSession'

vi.mock('../services/customerData', () => ({
  getActiveTables: vi.fn(),
  getPublicCafeInfo: vi.fn(),
  getPublicMenu: vi.fn(),
  validateTableCode: vi.fn(),
}))

const tables: ActiveTable[] = [
  { id: 'table-5', label: 'Meja 5' },
  { id: 'table-2', label: 'Meja 2' },
]

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

describe('customer landing page and route guard', () => {
  afterEach(() => {
    cleanup()
  })

  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(getPublicCafeInfo).mockResolvedValue({
      displayName: 'Makan Kuy',
      logoUrl: null,
      googleMapsUrl: null,
      taxBasisPoints: 0,
      serviceFeeBasisPoints: 0,
      qrisEnabled: true,
      cashEnabled: true,
    })
    vi.mocked(getPublicMenu).mockResolvedValue({
      categories: [],
      products: [],
    })
    vi.mocked(getActiveTables).mockResolvedValue(tables)
    vi.mocked(validateTableCode).mockResolvedValue(tables[0])
  })

  it('uses the server-validated QR table and stores a manually changed selection', async () => {
    const user = userEvent.setup()
    renderAt('/m/qr-meja-lima')

    await screen.findByText('Meja 5')
    expect(validateTableCode).toHaveBeenCalledWith('qr-meja-lima')
    expect(screen.queryByText('qr-meja-lima')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Nama panggilan'), '  Rani  ')
    await user.click(screen.getByRole('button', { name: 'Ubah meja' }))
    await user.selectOptions(screen.getByLabelText('Pilih meja'), 'table-2')
    await user.click(screen.getByRole('button', { name: 'Mulai pesan' }))

    await screen.findByRole('heading', { name: 'Pilih menu' })
    expect(getCustomerSession()).toEqual({
      name: 'Rani',
      tableId: 'table-2',
      tableLabel: 'Meja 2',
    })
    expect(getActiveTables).toHaveBeenCalledTimes(2)

    cleanup()
    renderAt('/')
    expect(await screen.findByLabelText('Nama panggilan')).toHaveValue('Rani')
    expect(await screen.findByLabelText('Pilih meja')).toHaveValue('table-2')
  })

  it('revalidates an unchanged QR table when the customer starts ordering', async () => {
    const user = userEvent.setup()
    renderAt('/m/abcd2345')

    await user.type(await screen.findByLabelText('Nama panggilan'), 'Rani')
    await user.click(screen.getByRole('button', { name: 'Mulai pesan' }))

    await screen.findByRole('heading', { name: 'Pilih menu' })
    expect(validateTableCode).toHaveBeenCalledTimes(2)
    expect(getCustomerSession()?.tableId).toBe('table-5')
  })

  it('shows an invalid or inactive QR message and offers only active tables', async () => {
    const user = userEvent.setup()
    vi.mocked(validateTableCode).mockResolvedValue(null)
    renderAt('/m/kode-tidak-aktif')

    expect(await screen.findByText(/tautan meja tidak valid/i)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Meja 5' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Meja 2' })).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nama panggilan'), 'Dina')
    await user.selectOptions(screen.getByLabelText('Pilih meja'), 'table-5')
    await user.click(screen.getByRole('button', { name: 'Mulai pesan' }))

    await screen.findByRole('heading', { name: 'Pilih menu' })
    expect(getCustomerSession()?.tableId).toBe('table-5')
  })

  it('shows field-level validation for a missing nickname', async () => {
    const user = userEvent.setup()
    renderAt('/m/qr-meja-lima')

    await screen.findByText('Meja 5')
    await user.click(screen.getByRole('button', { name: 'Mulai pesan' }))

    expect(await screen.findByText('Isi nama panggilan kamu dulu.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nama panggilan')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('rejects a nickname longer than forty characters', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.type(await screen.findByLabelText('Nama panggilan'), 'a'.repeat(41))
    await user.selectOptions(screen.getByLabelText('Pilih meja'), 'table-5')
    await user.click(screen.getByRole('button', { name: 'Mulai pesan' }))

    expect(
      await screen.findByText('Nama panggilan maksimal 40 karakter.'),
    ).toBeInTheDocument()
    expect(getCustomerSession()).toBeNull()
  })

  it('can complete the form with keyboard navigation', async () => {
    const user = userEvent.setup()
    saveCustomerSession({
      name: 'Ayu',
      tableId: 'table-5',
      tableLabel: 'Meja 5',
    })
    renderAt('/')
    await screen.findByLabelText('Nama panggilan')

    await user.tab()
    expect(screen.getByLabelText('Nama panggilan')).toHaveFocus()
    await user.tab()
    expect(screen.getByLabelText('Pilih meja')).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Mulai pesan' })).toHaveFocus()
    await user.keyboard('{Enter}')

    await screen.findByRole('heading', { name: 'Pilih menu' })
    expect(getCustomerSession()).toEqual({
      name: 'Ayu',
      tableId: 'table-5',
      tableLabel: 'Meja 5',
    })
  })

  it('rejects a manually selected table that became inactive before submission', async () => {
    const user = userEvent.setup()
    vi.mocked(getActiveTables)
      .mockResolvedValueOnce(tables)
      .mockResolvedValueOnce([tables[1]])
    renderAt('/')

    await user.type(await screen.findByLabelText('Nama panggilan'), 'Dina')
    await user.selectOptions(screen.getByLabelText('Pilih meja'), 'table-5')
    await user.click(screen.getByRole('button', { name: 'Mulai pesan' }))

    expect(
      await screen.findByText(
        'Meja yang tersimpan sudah tidak aktif. Pilih meja lain untuk melanjutkan.',
      ),
    ).toBeInTheDocument()
    expect(getCustomerSession()).toBeNull()
    expect(
      screen.queryByRole('heading', { name: 'Pilih menu' }),
    ).not.toBeInTheDocument()
  })

  it('offers retry when the active table list cannot be loaded', async () => {
    const user = userEvent.setup()
    vi.mocked(getActiveTables)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(tables)
    renderAt('/')

    expect(
      await screen.findByRole('heading', { name: 'Daftar meja gagal dimuat' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    await screen.findByLabelText('Pilih meja')
    expect(getActiveTables).toHaveBeenCalledTimes(2)
  })

  it('shows a clear state when no cafe record exists', async () => {
    vi.mocked(getPublicCafeInfo).mockResolvedValue(null)
    renderAt('/')

    expect(
      await screen.findByRole('heading', { name: 'Data kafe belum tersedia' }),
    ).toBeInTheDocument()
  })

  it.each([
    { path: '/menu', pageHeading: 'Pilih menu' },
    { path: '/keranjang', pageHeading: 'Keranjang dan checkout' },
  ])(
    'redirects $path visits without a saved session',
    async ({ path, pageHeading }) => {
      renderAt(path)

      await waitFor(() => {
        expect(
          screen.getByText('Isi nama dan pilih meja dulu sebelum membuka halaman itu.'),
        ).toBeInTheDocument()
      })
      expect(
        screen.queryByRole('heading', { name: pageHeading }),
      ).not.toBeInTheDocument()
    },
  )
})
