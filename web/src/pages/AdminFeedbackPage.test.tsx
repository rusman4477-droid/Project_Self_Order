import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import {
  getAdminFeedbackList,
  getAdminFeedbackSummary,
  saveAdminFeedbackFollowup,
  type AdminFeedbackRecord,
} from '../services/adminFeedbackData'
import { AdminFeedbackPage } from './AdminFeedbackPage'

const feedbackService = vi.hoisted(() => ({
  getAdminFeedbackList: vi.fn(),
  getAdminFeedbackSummary: vi.fn(),
  saveAdminFeedbackFollowup: vi.fn(),
}))

vi.mock('../services/adminFeedbackData', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../services/adminFeedbackData')>()
  return {
    ...actual,
    getAdminFeedbackList: feedbackService.getAdminFeedbackList,
    getAdminFeedbackSummary: feedbackService.getAdminFeedbackSummary,
    saveAdminFeedbackFollowup: feedbackService.saveAdminFeedbackFollowup,
  }
})

const record: AdminFeedbackRecord = {
  id: 'feedback-1',
  orderId: 'order-1',
  orderNumber: 'MK-041226-001',
  orderToken: '123e4567-e89b-42d3-a456-426614174000',
  rating: 5,
  privateComment: 'Pelayan ramah.',
  followupStatus: 'belum_dibaca',
  internalNote: null,
  createdAt: '2026-12-04T02:00:00.000Z',
  followupUpdatedAt: null,
}

describe('admin feedback page', () => {
  beforeEach(() => {
    vi.mocked(getAdminFeedbackList).mockResolvedValue({
      records: [record],
      totalCount: 1,
    })
    vi.mocked(getAdminFeedbackSummary).mockResolvedValue({
      ratingCount: 1,
      ratingAverage: 5,
    })
    vi.mocked(saveAdminFeedbackFollowup).mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('shows private feedback with its order link and follow-up status', async () => {
    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Pelayan ramah.')).toBeVisible()
    const orderLink = screen.getByRole('link', { name: record.orderNumber })
    expect(orderLink).toHaveAttribute('href', `/status/${record.orderToken}`)
    expect(
      within(screen.getByRole('article')).getByText('5 dari 5 bintang'),
    ).toBeVisible()
    expect(
      within(screen.getByRole('article')).getByText('Belum dibaca', {
        selector: 'strong',
      }),
    ).toBeVisible()
    expect(screen.getByText('Jumlah rating')).toBeVisible()
    expect(screen.getByText('Rata-rata rating').nextElementSibling).toHaveTextContent(
      '5,0',
    )
    expect(screen.getByText('Rentang ringkasan: semua tanggal')).toBeVisible()
  })

  it('explains when there are no submitted ratings', async () => {
    vi.mocked(getAdminFeedbackList).mockResolvedValue({
      records: [],
      totalCount: 0,
    })
    vi.mocked(getAdminFeedbackSummary).mockResolvedValue({
      ratingCount: 0,
      ratingAverage: null,
    })

    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>,
    )

    expect(
      await screen.findByRole('heading', { name: 'Belum ada masukan' }),
    ).toBeVisible()
  })

  it('shows a retry action when loading fails', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminFeedbackList)
      .mockRejectedValueOnce(new Error('temporary error'))
      .mockResolvedValue({ records: [record], totalCount: 1 })

    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>,
    )

    expect(
      await screen.findByRole('heading', { name: 'Masukan gagal dimuat' }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(await screen.findByText('Pelayan ramah.')).toBeVisible()
  })

  it('filters by WITA dates, rating and follow-up status', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminFeedbackList).mockResolvedValue({
      records: [{ ...record, rating: 3 }],
      totalCount: 1,
    })

    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Perlu tindak lanjut')).toBeVisible()
    const filters = screen.getByRole('form', { name: 'Filter masukan' })
    await user.type(within(filters).getByLabelText('Dari tanggal'), '2026-12-01')
    await user.type(
      within(filters).getByLabelText('Sampai tanggal'),
      '2026-12-04',
    )
    await user.selectOptions(within(filters).getByLabelText('Bintang'), '3')
    await user.selectOptions(
      within(filters).getByLabelText('Status tindak lanjut'),
      'belum_dibaca',
    )
    await user.click(screen.getByRole('button', { name: 'Terapkan filter' }))

    expect(
      await within(await screen.findByRole('article')).findByText('3 dari 5 bintang'),
    ).toBeVisible()
    expect(getAdminFeedbackList).toHaveBeenLastCalledWith({
      from: '2026-12-01',
      to: '2026-12-04',
      rating: 3,
      status: 'belum_dibaca',
      page: 0,
    })
    expect(getAdminFeedbackSummary).toHaveBeenLastCalledWith({
      from: '2026-12-01',
      to: '2026-12-04',
    })
  })

  it('paginates through the matching feedback rows', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminFeedbackList)
      .mockResolvedValueOnce({ records: [record], totalCount: 21 })
      .mockResolvedValueOnce({ records: [record], totalCount: 21 })

    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Halaman 1 dari 2')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }))

    expect(await screen.findByText('Halaman 2 dari 2')).toBeVisible()
    expect(getAdminFeedbackList).toHaveBeenLastCalledWith({
      from: '',
      to: '',
      rating: 'semua',
      status: 'semua',
      page: 1,
    })
  })

  it('saves status and private notes only after explicit submission', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminFeedbackList)
      .mockResolvedValueOnce({ records: [record], totalCount: 1 })
      .mockResolvedValue({
        records: [
          { ...record, followupStatus: 'ditangani', internalNote: 'Dihubungi.' },
        ],
        totalCount: 1,
      })

    render(
      <MemoryRouter>
        <AdminFeedbackPage />
      </MemoryRouter>,
    )

    const article = await screen.findByRole('article')
    await user.selectOptions(
      within(article).getByLabelText('Status tindak lanjut'),
      'ditangani',
    )
    await user.type(within(article).getByLabelText('Catatan internal'), 'Dihubungi.')
    expect(saveAdminFeedbackFollowup).not.toHaveBeenCalled()
    await user.click(
      within(article).getByRole('button', { name: 'Simpan tindak lanjut' }),
    )

    expect(await screen.findByText('Tindak lanjut tersimpan.')).toBeVisible()
    expect(saveAdminFeedbackFollowup).toHaveBeenCalledWith({
      id: record.id,
      status: 'ditangani',
      internalNote: 'Dihubungi.',
    })
  })
})
