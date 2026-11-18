import { lazy, Suspense, useEffect } from 'react'
import { Link, Route, Routes, useParams } from 'react-router-dom'
import { CustomerSessionGuard } from './components/CustomerSessionGuard'
import { HomePage } from './pages/HomePage'
import { MenuPage } from './pages/MenuPage'
import { CartPage } from './pages/CartPage'
import { StatusPage } from './pages/StatusPage'
import { ReceiptPage } from './pages/ReceiptPage'
import { teks } from './teks/id'

const AdminRoutes = lazy(() =>
  import('./pages/AdminRoutes').then((module) => ({
    default: module.AdminRoutes,
  })),
)

function InvalidLinkPage() {
  useEffect(() => {
    document.title = `${teks.pages.invalid.title} | Makan Kuy`
  }, [])

  return (
    <main className="page-shell" aria-labelledby="page-title">
      <h1 id="page-title">{teks.pages.invalid.heading}</h1>
      <p>{teks.pages.invalid.description}</p>
      <Link to="/">{teks.homeLink}</Link>
    </main>
  )
}

function CodeHomePage() {
  const { kode } = useParams()
  return <HomePage key={kode} />
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/m/:kode" element={<CodeHomePage />} />
      <Route
        path="/menu"
        element={
          <CustomerSessionGuard>
            <MenuPage />
          </CustomerSessionGuard>
        }
      />
      <Route
        path="/keranjang"
        element={
          <CustomerSessionGuard>
            <CartPage />
          </CustomerSessionGuard>
        }
      />
      <Route path="/status/:token" element={<StatusPage />} />
      <Route path="/status/:token/nota" element={<ReceiptPage />} />
      <Route
        path="/admin/*"
        element={
          <Suspense
            fallback={
              <main className="page-shell">
                <p>{teks.ui.loading}</p>
              </main>
            }
          >
            <AdminRoutes />
          </Suspense>
        }
      />
      <Route path="*" element={<InvalidLinkPage />} />
    </Routes>
  )
}

export default App
