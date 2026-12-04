import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorState } from '../components/ErrorState'
import { Spinner } from '../components/Spinner'
import { AdminLayout } from '../components/AdminLayout'
import { AdminAuthProvider } from '../services/AdminAuthProvider'
import { useAdminAuth } from '../services/useAdminAuth'
import { teks } from '../teks/id'

type AdminPageContent = {
  title: string
  heading: string
}

const AdminLoginPage = lazy(() =>
  import('./AdminLoginPage').then((module) => ({
    default: module.AdminLoginPage,
  })),
)

const AdminOrdersPage = lazy(() =>
  import('./AdminOrdersPage').then((module) => ({
    default: module.AdminOrdersPage,
  })),
)

const AdminMenuPage = lazy(() =>
  import('./AdminMenuPage').then((module) => ({
    default: module.AdminMenuPage,
  })),
)

const AdminWaiterPage = lazy(() =>
  import('./AdminWaiterPage').then((module) => ({
    default: module.AdminWaiterPage,
  })),
)

const AdminFeedbackPage = lazy(() =>
  import('./AdminFeedbackPage').then((module) => ({
    default: module.AdminFeedbackPage,
  })),
)

const AdminSettingsPage = lazy(() =>
  import('./AdminSettingsPage').then((module) => ({
    default: module.AdminSettingsPage,
  })),
)

function AdminPage({ page }: { page: AdminPageContent }) {
  return (
    <AdminPageTitle page={page}>
      <main className="page-shell" aria-labelledby="admin-page-title">
        <h1 id="admin-page-title">{page.heading}</h1>
        <p>{teks.placeholder}</p>
      </main>
    </AdminPageTitle>
  )
}

function AdminPageTitle({
  page,
  children,
}: {
  page: AdminPageContent
  children: ReactNode
}) {
  useEffect(() => {
    document.title = `${page.title} | Makan Kuy`
  }, [page.title])

  return children
}

function AdminAccessDenied() {
  useEffect(() => {
    document.title = `${teks.admin.accessDeniedTitle} | Makan Kuy`
  }, [])

  return (
    <main className="page-shell" aria-labelledby="admin-access-title">
      <h1 id="admin-access-title">{teks.admin.accessDeniedTitle}</h1>
      <p>{teks.admin.accessDeniedDescription}</p>
    </main>
  )
}

function AdminOnlyPage({
  page,
  children,
}: {
  page: AdminPageContent
  children?: ReactNode
}) {
  const { role } = useAdminAuth()

  if (role !== 'admin') return <AdminAccessDenied />
  if (!children) return <AdminPage page={page} />
  return <AdminPageTitle page={page}>{children}</AdminPageTitle>
}

function RequireAdminAuth() {
  const location = useLocation()
  const {
    session,
    role,
    authLoading,
    roleLoading,
    authError,
    roleError,
    retryAuth,
    retryRole,
  } = useAdminAuth()

  if (authLoading) return <Spinner label={teks.admin.checkingSession} />

  if (authError) {
    return (
      <main className="page-shell">
        <ErrorState
          title={teks.admin.sessionErrorTitle}
          description={authError}
          onRetry={retryAuth}
        />
      </main>
    )
  }

  if (!session) {
    return (
      <Navigate
        to="/admin/masuk"
        replace
        state={{
          returnTo: `${location.pathname}${location.search}${location.hash}`,
        }}
      />
    )
  }

  if (roleLoading) return <Spinner label={teks.admin.checkingRole} />

  if (roleError) {
    return (
      <main className="page-shell">
        <ErrorState
          title={teks.admin.roleErrorTitle}
          description={roleError}
          onRetry={retryRole}
        />
      </main>
    )
  }

  if (!role) {
    return (
      <Navigate
        to="/admin/masuk"
        replace
        state={{
          returnTo: `${location.pathname}${location.search}${location.hash}`,
          reason: 'profile',
        }}
      />
    )
  }

  return <Outlet />
}

function AdminRouteTree() {
  return (
    <Routes>
      <Route
        path="masuk"
        element={
          <Suspense fallback={<Spinner label={teks.admin.loadingLogin} />}>
            <AdminLoginPage />
          </Suspense>
        }
      />
      <Route element={<RequireAdminAuth />}>
        <Route element={<AdminLayout />}>
          <Route
            index
            element={
              <Suspense fallback={<Spinner label={teks.pages.adminOrders.loading} />}>
                <AdminOrdersPage />
              </Suspense>
            }
          />
          <Route
            path="pelayan"
            element={
              <Suspense fallback={<Spinner label={teks.pages.adminWaiter.loading} />}>
                <AdminWaiterPage />
              </Suspense>
            }
          />
          <Route
            path="menu"
            element={
              <Suspense fallback={<Spinner label={teks.pages.adminMenu.loading} />}>
                <AdminMenuPage />
              </Suspense>
            }
          />
          <Route
            path="feedback"
            element={
              <AdminOnlyPage page={teks.pages.adminFeedback}>
                <Suspense
                  fallback={<Spinner label={teks.pages.adminFeedback.loading} />}
                >
                  <AdminFeedbackPage />
                </Suspense>
              </AdminOnlyPage>
            }
          />
          <Route
            path="pengaturan"
            element={
              <AdminOnlyPage page={teks.pages.adminSettings}>
                <Suspense
                  fallback={<Spinner label={teks.pages.adminSettings.loading} />}
                >
                  <AdminSettingsPage />
                </Suspense>
              </AdminOnlyPage>
            }
          />
          <Route path="*" element={<AdminPage page={teks.pages.invalid} />} />
        </Route>
      </Route>
    </Routes>
  )
}

export function AdminRoutes() {
  return (
    <AdminAuthProvider>
      <AdminRouteTree />
    </AdminAuthProvider>
  )
}
