import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import {
  getAdminFeedbackList,
  type AdminFeedbackRecord,
} from '../services/adminFeedbackData'
import { AdminFeedbackPage } from './AdminFeedbackPage'

vi.mock('../services/adminFeedbackData', () => ({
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
    expect(screen.getByText('5 dari 5 bintang')).toBeVisible()
    expect(screen.getByText('Belum dibaca')).toBeVisible()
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
})
