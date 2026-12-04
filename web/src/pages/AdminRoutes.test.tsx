import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { PropsWithChildren } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import { AdminRoutes } from './AdminRoutes'
import { signInAdmin, signOutAdmin } from '../services/adminAuth'
import { useAdminAuth } from '../services/useAdminAuth'

const menuService = vi.hoisted(() => ({
  getAdminMenuData: vi.fn(),
}))

const feedbackService = vi.hoisted(() => ({
  getAdminFeedbackList: vi.fn(),
  getAdminFeedbackSummary: vi.fn(),
  saveAdminFeedbackFollowup: vi.fn(),
}))

vi.mock('../services/AdminAuthProvider', () => ({
  AdminAuthProvider: ({ children }: PropsWithChildren) => children,
}))

vi.mock('../services/useAdminAuth', () => ({
  useAdminAuth: vi.fn(),
}))

vi.mock('../services/adminAuth', () => ({
  signInAdmin: vi.fn(),
  signOutAdmin: vi.fn(),
}))
vi.mock('../services/adminMenuData', () => ({
  archiveCategory: vi.fn(),
  archiveProduct: vi.fn(),
  getAdminMenuData: menuService.getAdminMenuData,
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
vi.mock('../services/adminFeedbackData', () => ({
  ADMIN_FEEDBACK_PAGE_SIZE: 20,
  getAdminFeedbackList: feedbackService.getAdminFeedbackList,
  getAdminFeedbackSummary: feedbackService.getAdminFeedbackSummary,
  saveAdminFeedbackFollowup: feedbackService.saveAdminFeedbackFollowup,
}))

vi.mock('../hooks/useAdminNavigationCounts', () => ({
  useAdminNavigationCounts: () => ({
    counts: { pendingPayments: 2, newOrders: 3, activeWaiterCalls: 1 },
    loading: false,
    loadError: null,
    realtimeError: false,
    retry: vi.fn(),
  }),
}))

const session = { user: { id: 'test-staff' } } as Session

function authState(
  overrides: Partial<ReturnType<typeof useAdminAuth>> = {},
): ReturnType<typeof useAdminAuth> {
  return {
    session: null,
    role: null,
    authLoading: false,
    roleLoading: false,
    authError: null,
    roleError: null,
    retryAuth: vi.fn(),
    retryRole: vi.fn(),
    ...overrides,
  }
}

function CurrentPath() {
  const location = useLocation()
  return <output data-testid="current-path">{location.pathname}</output>
}

function renderAdmin(entry: string | { pathname: string; state?: unknown }) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/admin/*" element={<AdminRoutes />} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  )
}

describe('admin authentication and navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    menuService.getAdminMenuData.mockResolvedValue({
      categories: [],
      products: [],
      optionGroups: [],
    })
    vi.mocked(useAdminAuth).mockReturnValue(authState())
    vi.mocked(signInAdmin).mockResolvedValue(session)
    vi.mocked(signOutAdmin).mockResolvedValue()
  })

  afterEach(() => {
    cleanup()
  })

  it('redirects an unauthenticated direct route to login', async () => {
    renderAdmin('/admin/pelayan')

    expect(
      await screen.findByRole('heading', { name: 'Masuk dashboard' }),
    ).toBeVisible()
    expect(screen.getByTestId('current-path')).toHaveTextContent('/admin/masuk')
  })

  it('returns an authenticated user to the requested admin route', async () => {
    vi.mocked(useAdminAuth).mockReturnValue(authState({ session, role: 'admin' }))

    renderAdmin({
      pathname: '/admin/masuk',
      state: { returnTo: '/admin/menu' },
    })

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Manajemen menu' })).toBeVisible()
    })
    expect(screen.getByTestId('current-path')).toHaveTextContent('/admin/menu')
  })

  it('shows no-access state for staff and omits admin-only navigation', async () => {
    vi.mocked(useAdminAuth).mockReturnValue(authState({ session, role: 'staf' }))

    renderAdmin('/admin/feedback')

    expect(
      await screen.findByRole('heading', { name: 'Tidak punya akses' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Rating dan masukan' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Feedback' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Pengaturan' })).not.toBeInTheDocument()
    expect(feedbackService.getAdminFeedbackList).not.toHaveBeenCalled()
    expect(feedbackService.getAdminFeedbackSummary).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(document.title).toBe('Tidak punya akses | Makan Kuy')
    })
  })

  it('blocks staff from opening the settings route', async () => {
    vi.mocked(useAdminAuth).mockReturnValue(authState({ session, role: 'staf' }))

    renderAdmin('/admin/pengaturan')

    expect(
      await screen.findByRole('heading', { name: 'Tidak punya akses' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Pengaturan' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Pengaturan' })).not.toBeInTheDocument()
  })

  it('allows staff to open the menu page and shows real count labels', async () => {
    vi.mocked(useAdminAuth).mockReturnValue(authState({ session, role: 'staf' }))

    renderAdmin('/admin/menu')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Manajemen menu' })).toBeVisible()
    })
    expect(screen.getAllByText('2 menunggu bayar')).toHaveLength(2)
    expect(screen.getAllByText('3 pesanan baru')).toHaveLength(2)
    expect(screen.getAllByText('1 panggilan aktif')).toHaveLength(2)
  })

  it('submits the email and password without exposing registration', async () => {
    const user = userEvent.setup()
    renderAdmin('/admin/masuk')

    await user.type(screen.getByLabelText('Email'), 'staf@contoh.test')
    await user.type(screen.getByLabelText('Kata sandi'), 'local-test-password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    await waitFor(() => {
      expect(signInAdmin).toHaveBeenCalledWith(
        'staf@contoh.test',
        'local-test-password',
      )
    })
    expect(screen.queryByRole('link', { name: /daftar/i })).not.toBeInTheDocument()
  })

  it('rejects an invalid email before requesting authentication', async () => {
    const user = userEvent.setup()
    renderAdmin('/admin/masuk')

    await user.type(screen.getByLabelText('Email'), 'bukan-email')
    await user.type(screen.getByLabelText('Kata sandi'), 'local-test-password')
    await user.click(screen.getByRole('button', { name: 'Masuk' }))

    expect(signInAdmin).not.toHaveBeenCalled()
  })

  it('runs logout from the dashboard shell', async () => {
    const user = userEvent.setup()
    vi.mocked(useAdminAuth).mockReturnValue(authState({ session, role: 'admin' }))

    renderAdmin('/admin')
    await user.click((await screen.findAllByRole('button', { name: 'Keluar' }))[0])

    expect(signOutAdmin).toHaveBeenCalledOnce()
  })
})
