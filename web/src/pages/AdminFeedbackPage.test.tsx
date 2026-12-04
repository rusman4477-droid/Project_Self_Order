import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import {
  getAdminFeedbackList,
  type AdminFeedbackRecord,
} from '../services/adminFeedbackData'
import { AdminFeedbackPage } from './AdminFeedbackPage'

vi.mock('../services/adminFeedbackData', () => ({
  ADMIN_FEEDBACK_PAGE_SIZE: 20,
  getAdminFeedbackList: vi.fn(),
}))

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
    expect(within(screen.getByRole('article')).getByText('Belum dibaca')).toBeVisible()
  })

  it('explains when there are no submitted ratings', async () => {
    vi.mocked(getAdminFeedbackList).mockResolvedValue({
      records: [],
      totalCount: 0,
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
    await user.clear(screen.getByLabelText('Dari tanggal'))
    await user.type(screen.getByLabelText('Dari tanggal'), '2026-12-01')
    await user.type(screen.getByLabelText('Sampai tanggal'), '2026-12-04')
    await user.selectOptions(screen.getByLabelText('Bintang'), '3')
    await user.selectOptions(
      screen.getByLabelText('Status tindak lanjut'),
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
})
