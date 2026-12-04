import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import { AdminWaiterPage } from './AdminWaiterPage'
import { getStaffWaiterCalls, transitionStaffWaiterCall } from '../services/orderData'
import type { StaffWaiterCall } from '../services/orderData'
import { useAdminAuth } from '../services/useAdminAuth'

vi.mock('../services/orderData', () => ({
  getStaffWaiterCalls: vi.fn(),
  transitionStaffWaiterCall: vi.fn(),
}))

vi.mock('../services/useAdminAuth', () => ({
  useAdminAuth: vi.fn(),
}))

vi.mock('../services/supabaseClient', () => ({
  getSupabaseClient: () => ({
    channel: () => ({
      on() {
        return this
      },
      subscribe() {
        return {}
      },
    }),
    removeChannel: vi.fn(),
  }),
}))

const session = { user: { id: 'staff-1' } } as Session
const call: StaffWaiterCall = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  orderNumber: 'MK-041226-001',
  tableLabel: 'Meja 1',
  status: 'baru',
  createdAt: '2026-12-04T07:30:00Z',
  handledBy: null,
  handledAt: null,
}

function authState() {
  return {
    session,
    role: 'staf' as const,
    authLoading: false,
    roleLoading: false,
    authError: null,
    roleError: null,
    retryAuth: vi.fn(),
    retryRole: vi.fn(),
  }
}

describe('admin waiter calls', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAdminAuth).mockReturnValue(authState())
    vi.mocked(getStaffWaiterCalls).mockResolvedValue([call])
    vi.mocked(transitionStaffWaiterCall).mockResolvedValue()
  })

  afterEach(() => cleanup())

  it('shows table, order, time, active marker, and status', async () => {
    render(<AdminWaiterPage />)

    expect(await screen.findByRole('heading', { name: 'Meja 1' })).toBeVisible()
    expect(screen.getByText('MK-041226-001')).toBeInTheDocument()
    expect(screen.getByText('Permintaan masih aktif')).toBeInTheDocument()
    expect(screen.getByText('Baru')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Terima' })).toBeEnabled()
  })

  it('records accept and done actions for the staff member who accepted the call', async () => {
    const user = userEvent.setup()
    vi.mocked(getStaffWaiterCalls)
      .mockResolvedValueOnce([call])
      .mockResolvedValueOnce([
        { ...call, status: 'diterima', handledBy: session.user.id },
      ])
      .mockResolvedValueOnce([
        {
          ...call,
          status: 'selesai',
          handledBy: session.user.id,
          handledAt: '2026-12-04T07:32:00Z',
        },
      ])
    render(<AdminWaiterPage />)

    await user.click(await screen.findByRole('button', { name: 'Terima' }))
    await waitFor(() => {
      expect(transitionStaffWaiterCall).toHaveBeenCalledWith(call.id, 'diterima')
    })
    await user.click(await screen.findByRole('button', { name: 'Selesai' }))
    await waitFor(() => {
      expect(transitionStaffWaiterCall).toHaveBeenCalledWith(call.id, 'selesai')
    })
    expect(await screen.findByText('Selesai')).toBeInTheDocument()
    expect(screen.queryByText('Permintaan masih aktif')).not.toBeInTheDocument()
  })

  it('does not offer completion to a different staff member', async () => {
    vi.mocked(getStaffWaiterCalls).mockResolvedValue([
      { ...call, status: 'diterima', handledBy: 'staff-2' },
    ])
    render(<AdminWaiterPage />)

    expect(
      await screen.findByText(
        'Panggilan ini hanya dapat diselesaikan oleh staf yang menerimanya.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Selesai' })).not.toBeInTheDocument()
  })

  it('shows clear empty and failed-load states', async () => {
    vi.mocked(getStaffWaiterCalls).mockResolvedValueOnce([])
    const empty = render(<AdminWaiterPage />)
    expect(await screen.findByText('Belum ada permintaan pelayan')).toBeInTheDocument()
    empty.unmount()

    vi.mocked(getStaffWaiterCalls).mockRejectedValueOnce(new Error('offline'))
    render(<AdminWaiterPage />)
    expect(await screen.findByText('Permintaan gagal dimuat')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument()
  })
})
