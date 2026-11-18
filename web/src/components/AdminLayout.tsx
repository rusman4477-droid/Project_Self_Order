import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { signOutAdmin } from '../services/adminAuth'
import { useAdminAuth } from '../services/useAdminAuth'
import { teks } from '../teks/id'
import './AdminLayout.css'

type AdminNavItem = {
  to: string
  label: string
  end?: boolean
  adminOnly?: boolean
}

const navigation: AdminNavItem[] = [
  { to: '/admin', label: teks.admin.navOrders, end: true },
  { to: '/admin/pelayan', label: teks.admin.navWaiter },
  { to: '/admin/menu', label: teks.admin.navMenu },
  { to: '/admin/feedback', label: teks.admin.navFeedback, adminOnly: true },
  { to: '/admin/pengaturan', label: teks.admin.navSettings, adminOnly: true },
]

function SignOutButton({ className = '' }: { className?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSignOut() {
    if (busy) return
    setBusy(true)
    setError(null)

    try {
      await signOutAdmin()
    } catch {
      setError(teks.admin.logoutError)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={className}>
      <button
        className="admin-layout__logout"
        type="button"
        onClick={handleSignOut}
        disabled={busy}
      >
        {busy ? teks.admin.loggingOut : teks.admin.logoutAction}
      </button>
      {error && (
        <p className="admin-layout__logout-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const { role } = useAdminAuth()

  return (
    <nav
      className={mobile ? 'admin-mobile-nav' : 'admin-side-nav'}
      aria-label={teks.admin.navigationLabel}
    >
      {navigation
        .filter((item) => !item.adminOnly || role === 'admin')
        .map((item) => (
          <NavLink
            key={item.to}
            className={({ isActive }) =>
              `admin-nav-link${isActive ? ' admin-nav-link--active' : ''}`
            }
            to={item.to}
            end={item.end}
          >
            {item.label}
          </NavLink>
        ))}
    </nav>
  )
}

export function AdminLayout() {
  const { role } = useAdminAuth()

  return (
    <div className="admin-layout">
      <aside className="admin-layout__sidebar">
        <NavLink className="admin-layout__brand" to="/admin" aria-label="Makan Kuy, dashboard">
          Makan Kuy
        </NavLink>
        <p className="admin-layout__role">
          {role === 'admin' ? teks.admin.roleAdmin : teks.admin.roleStaff}
        </p>
        <Navigation />
        <SignOutButton className="admin-layout__sidebar-footer" />
      </aside>

      <div className="admin-layout__content">
        <header className="admin-layout__mobile-header">
          <div>
            <p className="admin-layout__brand-name">Makan Kuy</p>
            <p className="admin-layout__role">
              {role === 'admin' ? teks.admin.roleAdmin : teks.admin.roleStaff}
            </p>
          </div>
          <SignOutButton />
        </header>
        <div className="admin-layout__page">
          <Outlet />
        </div>
      </div>

      <Navigation mobile />
    </div>
  )
}
