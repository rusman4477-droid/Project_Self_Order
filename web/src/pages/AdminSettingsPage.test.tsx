import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminSettingsPage } from './AdminSettingsPage'

const settingsService = vi.hoisted(() => ({
  addAdminDiningTable: vi.fn(),
  getAdminCafeSettings: vi.fn(),
  getAdminDiningTables: vi.fn(),
  regenerateAdminDiningTableCode: vi.fn(),
  removeCafeLogo: vi.fn(),
  saveAdminCafeSettings: vi.fn(),
  setAdminDiningTableActive: vi.fn(),
  uploadCafeLogo: vi.fn(),
}))
const staffService = vi.hoisted(() => ({
  createAdminStaffAccount: vi.fn(),
  deactivateAdminStaffAccount: vi.fn(),
  getAdminStaffAccounts: vi.fn(),
  resetAdminStaffPassword: vi.fn(),
  StaffManagementError: class StaffManagementError extends Error {
    code: string
    constructor(code: string) {
      super(code)
      this.code = code
    }
  },
}))
const authState = vi.hoisted(() => ({ role: 'admin' as 'admin' | 'staf' }))
const qr = vi.hoisted(() => ({ toDataURL: vi.fn() }))

vi.mock(
  '../services/adminSettingsData',
  async (
    importOriginal: () => Promise<typeof import('../services/adminSettingsData')>,
  ) => {
    const actual = await importOriginal()
    return { ...actual, ...settingsService }
  },
)
vi.mock('../services/adminStaffData', () => staffService)
vi.mock('../services/useAdminAuth', () => ({
  useAdminAuth: () => ({ role: authState.role }),
}))
vi.mock('qrcode', () => ({ default: qr }))

const cafe = {
  displayName: 'Makan Kuy',
  logoUrl: null,
  address: 'Alamat simulasi',
  contact: '',
  timezoneName: 'Asia/Makassar',
  googleMapsUrl: 'https://maps.google.com/?q=Makan+Kuy',
  taxBasisPoints: 0,
  serviceFeeBasisPoints: 0,
  paymentTimeoutMinutes: 15,
  qrisEnabled: true,
  cashEnabled: true,
  fulfillmentMode: 'antar' as const,
}
const table = {
  id: 'table-1',
  publicCode: 'abc23456',
  label: 'Meja 1',
  isActive: true,
}
const staff = {
  userId: '00000000-0000-4000-8000-000000000001',
  email: 'crew@example.test',
  isActive: true,
}

function renderSettings() {
  return render(<AdminSettingsPage />)
}

describe('admin cafe settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('VITE_PUBLIC_URL', 'https://makan.example')
    authState.role = 'admin'
    settingsService.getAdminCafeSettings.mockResolvedValue({ ...cafe })
    settingsService.getAdminDiningTables.mockResolvedValue([{ ...table }])
    settingsService.addAdminDiningTable.mockResolvedValue({
      ...table,
      id: 'table-2',
      publicCode: 'def23456',
      label: 'Meja 2',
    })
    settingsService.regenerateAdminDiningTableCode.mockResolvedValue('new23456')
    settingsService.removeCafeLogo.mockResolvedValue(undefined)
    settingsService.saveAdminCafeSettings.mockResolvedValue(undefined)
    settingsService.setAdminDiningTableActive.mockResolvedValue(undefined)
    settingsService.uploadCafeLogo.mockResolvedValue(
      'https://project.example/storage/v1/object/public/menu-photos/logos/logo.png',
    )
    staffService.getAdminStaffAccounts.mockResolvedValue([{ ...staff }])
    staffService.createAdminStaffAccount.mockResolvedValue({
      ...staff,
      userId: '00000000-0000-4000-8000-000000000002',
    })
    staffService.deactivateAdminStaffAccount.mockResolvedValue(undefined)
    staffService.resetAdminStaffPassword.mockResolvedValue(undefined)
    qr.toDataURL.mockImplementation(async () => 'data:image/png;base64,cXI=')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('loads settings, persists configured values, and keeps the fixed WITA zone', async () => {
    const user = userEvent.setup()
    renderSettings()

    expect(await screen.findByDisplayValue('Makan Kuy')).toBeVisible()
    expect(screen.getByDisplayValue('WITA (Asia/Makassar)')).toHaveAttribute('readonly')
    await user.clear(screen.getByLabelText('Pajak (%)'))
    await user.type(screen.getByLabelText('Pajak (%)'), '8.25')
    await user.clear(screen.getByLabelText('Batas waktu bayar (menit)'))
    await user.type(screen.getByLabelText('Batas waktu bayar (menit)'), '20')
    await user.clear(screen.getByLabelText('URL Google Maps'))
    await user.type(
      screen.getByLabelText('URL Google Maps'),
      'https://maps.google.com/?q=Tarakan',
    )
    await user.click(screen.getByRole('button', { name: 'Simpan pengaturan' }))

    await waitFor(() => {
      expect(settingsService.saveAdminCafeSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          taxPercent: '8.25',
          paymentTimeoutMinutes: '20',
          googleMapsUrl: 'https://maps.google.com/?q=Tarakan',
        }),
        null,
      )
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Pengaturan kafe berhasil disimpan.',
    )
  })

  it('does not save when both payment methods are disabled', async () => {
    const user = userEvent.setup()
    renderSettings()

    await screen.findByDisplayValue('Makan Kuy')
    await user.click(screen.getByLabelText('QRIS aktif'))
    await user.click(screen.getByLabelText('Bayar di kasir aktif'))
    await user.click(screen.getByRole('button', { name: 'Simpan pengaturan' }))

    expect(
      await screen.findByText('Aktifkan setidaknya satu metode pembayaran.'),
    ).toBeVisible()
    expect(settingsService.saveAdminCafeSettings).not.toHaveBeenCalled()
  })

  it('adds a table and toggles its active status', async () => {
    const user = userEvent.setup()
    renderSettings()
    await screen.findByText('Kode: abc23456')

    await user.type(screen.getByLabelText('Nama meja baru'), 'Meja 2')
    await user.click(screen.getByRole('button', { name: 'Tambah meja' }))
    await waitFor(() => {
      expect(settingsService.addAdminDiningTable).toHaveBeenCalledWith('Meja 2')
    })
    expect(await screen.findByRole('heading', { name: 'Meja 2' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Nonaktifkan Meja 1' }))
    await waitFor(() => {
      expect(settingsService.setAdminDiningTableActive).toHaveBeenCalledWith(
        'table-1',
        false,
      )
    })
    await user.click(screen.getByRole('button', { name: 'Aktifkan Meja 1' }))
    await waitFor(() => {
      expect(settingsService.setAdminDiningTableActive).toHaveBeenLastCalledWith(
        'table-1',
        true,
      )
    })
  })

  it('regenerates a table code before showing a downloadable QR for the new URL', async () => {
    const user = userEvent.setup()
    renderSettings()
    await screen.findByText('Kode: abc23456')

    await user.click(screen.getByRole('button', { name: 'Buat ulang kode' }))
    expect(window.confirm).toHaveBeenCalledWith(
      'Buat ulang kode untuk Meja 1? QR lama langsung berhenti berlaku.',
    )
    await waitFor(() => {
      expect(screen.getByText('Kode: new23456')).toBeVisible()
    })
    await user.click(screen.getByRole('button', { name: 'Tampilkan QR' }))

    await waitFor(() => {
      expect(qr.toDataURL).toHaveBeenCalledWith(
        'https://makan.example/m/new23456',
        expect.objectContaining({ errorCorrectionLevel: 'H' }),
      )
    })
    expect(await screen.findByRole('link', { name: 'Unduh QR' })).toHaveAttribute(
      'download',
      'QR-meja-1.png',
    )
  })

  it('prints active table QRs together and labels inactive tables', async () => {
    const user = userEvent.setup()
    const inactiveTable = {
      ...table,
      id: 'table-2',
      publicCode: 'def23456',
      label: 'Meja 2',
      isActive: false,
    }
    settingsService.getAdminDiningTables.mockResolvedValue([
      { ...table },
      inactiveTable,
    ])
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    renderSettings()
    await screen.findByText('Kode: abc23456')

    await user.click(screen.getByRole('button', { name: 'Cetak semua meja' }))

    await waitFor(() => expect(print).toHaveBeenCalledOnce())
    expect(qr.toDataURL).toHaveBeenCalledOnce()
    expect(
      screen.getByText('QR tidak dicetak untuk meja nonaktif.'),
    ).toBeInTheDocument()
  })

  it('uploads a selected logo before saving the cafe record', async () => {
    const user = userEvent.setup()
    renderSettings()
    await screen.findByDisplayValue('Makan Kuy')
    await user.upload(
      screen.getByLabelText('Logo kafe'),
      new File(['logo'], 'logo.png', { type: 'image/png' }),
    )
    await user.click(screen.getByRole('button', { name: 'Simpan pengaturan' }))

    await waitFor(() => {
      expect(settingsService.uploadCafeLogo).toHaveBeenCalledOnce()
      expect(settingsService.saveAdminCafeSettings).toHaveBeenCalledWith(
        expect.any(Object),
        'https://project.example/storage/v1/object/public/menu-photos/logos/logo.png',
      )
    })
  })

  it('confirms logo removal before saving the cafe settings', async () => {
    const user = userEvent.setup()
    const logoUrl =
      'https://project.example/storage/v1/object/public/menu-photos/logos/logo.png'
    settingsService.getAdminCafeSettings.mockResolvedValue({
      ...cafe,
      logoUrl,
    })
    renderSettings()
    await screen.findByDisplayValue('Makan Kuy')

    await user.click(screen.getByRole('button', { name: 'Hapus logo' }))
    await user.click(screen.getByRole('button', { name: 'Simpan pengaturan' }))

    await waitFor(() => {
      expect(settingsService.saveAdminCafeSettings).toHaveBeenCalledWith(
        expect.any(Object),
        null,
      )
      expect(settingsService.removeCafeLogo).toHaveBeenCalledWith(logoUrl)
    })
    expect(window.confirm).toHaveBeenCalledWith(
      'Simpan perubahan ini dan ganti atau hapus logo kafe yang tersimpan?',
    )
  })

  it('rejects unsupported logo files with logo-specific guidance', async () => {
    renderSettings()
    await screen.findByDisplayValue('Makan Kuy')
    fireEvent.change(screen.getByLabelText('Logo kafe'), {
      target: {
        files: [new File(['not an image'], 'logo.txt', { type: 'text/plain' })],
      },
    })

    expect(
      await screen.findByText('Pilih logo JPG, PNG, atau WebP maksimal 2 MB.'),
    ).toBeVisible()
    expect(settingsService.uploadCafeLogo).not.toHaveBeenCalled()
  })

  it('creates, resets, and deactivates staff accounts through the account service', async () => {
    const user = userEvent.setup()
    renderSettings()
    await screen.findByText('crew@example.test')

    await user.type(screen.getByLabelText('Email staf'), 'new@example.test')
    const creationPasswords = screen.getAllByLabelText(/kata sandi/i)
    await user.type(creationPasswords[0], 'strong-password-123')
    await user.type(creationPasswords[1], 'strong-password-123')
    await user.click(screen.getByRole('button', { name: 'Buat akun staf' }))
    await waitFor(() => {
      expect(staffService.createAdminStaffAccount).toHaveBeenCalledWith({
        email: 'new@example.test',
        password: 'strong-password-123',
      })
    })
    expect(await screen.findByText('Akun staf berhasil dibuat.')).toBeVisible()

    await user.click(
      screen.getAllByRole('button', { name: 'Atur ulang kata sandi' })[0],
    )
    const resetPasswords = screen.getAllByLabelText(/kata sandi baru/i)
    await user.type(resetPasswords[0], 'replacement-pass-123')
    await user.type(resetPasswords[1], 'replacement-pass-123')
    await user.click(screen.getByRole('button', { name: 'Simpan kata sandi baru' }))
    await waitFor(() => {
      expect(staffService.resetAdminStaffPassword).toHaveBeenCalledWith({
        userId: staff.userId,
        password: 'replacement-pass-123',
      })
    })

    await user.click(screen.getAllByRole('button', { name: 'Nonaktifkan akun' })[0])
    await waitFor(() => {
      expect(staffService.deactivateAdminStaffAccount).toHaveBeenCalledWith(
        staff.userId,
      )
    })
    expect(await screen.findByText('Nonaktif', { selector: 'span' })).toBeVisible()
  })

  it('does not load or render admin settings for a staff role', async () => {
    authState.role = 'staf'
    renderSettings()

    expect(
      await screen.findByRole('heading', { name: 'Tidak punya akses' }),
    ).toBeVisible()
    expect(settingsService.getAdminCafeSettings).not.toHaveBeenCalled()
    expect(settingsService.getAdminDiningTables).not.toHaveBeenCalled()
    expect(staffService.getAdminStaffAccounts).not.toHaveBeenCalled()
  })

  it('offers retry after a settings load error', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    settingsService.getAdminCafeSettings
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...cafe })
    renderSettings()

    expect(
      await screen.findByRole('heading', { name: 'Pengaturan gagal dimuat' }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Muat ulang pengaturan' }))

    expect(await screen.findByDisplayValue('Makan Kuy')).toBeVisible()
    expect(settingsService.getAdminCafeSettings).toHaveBeenCalledTimes(2)
  })
})
