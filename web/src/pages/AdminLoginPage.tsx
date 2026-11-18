import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../components/Button'
import { ErrorState } from '../components/ErrorState'
import { Spinner } from '../components/Spinner'
import { useAdminAuth } from '../services/useAdminAuth'
import { teks } from '../teks/id'
import { signInAdmin, signOutAdmin } from '../services/adminAuth'
import { SupabaseConfigurationError } from '../services/supabaseClient'
import './AdminLoginPage.css'

export function AdminLoginPage() {
  const navigate = useNavigate()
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
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    document.title = `${teks.pages.adminLogin.title} | Makan Kuy`
  }, [])

  useEffect(() => {
    if (!session || roleLoading || roleError || !role) return

    const state = location.state
    const requestedPath =
      typeof state === 'object' &&
      state !== null &&
      'returnTo' in state &&
      typeof state.returnTo === 'string'
        ? state.returnTo
        : '/admin'
    const destination =
      requestedPath === '/admin' ||
      (requestedPath.startsWith('/admin/') &&
        !requestedPath.startsWith('/admin/masuk'))
        ? requestedPath
        : '/admin'

    navigate(destination, { replace: true })
  }, [location.state, navigate, role, roleError, roleLoading, session])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!event.currentTarget.reportValidity()) return

    setSubmitting(true)
    setErrorMessage(null)

    try {
      await signInAdmin(email, password)
    } catch (error) {
      setErrorMessage(
        error instanceof SupabaseConfigurationError
          ? teks.admin.configurationError
          : error instanceof Error && error.name === 'AuthRetryableFetchError'
            ? teks.admin.loginNetworkError
            : teks.admin.loginFailed,
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (authLoading || (session && roleLoading)) {
    return (
      <main className="page-shell">
        <Spinner label={teks.admin.checkingSession} />
      </main>
    )
  }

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

  if (session && roleError) {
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

  if (session && !role) {
    return (
      <main className="page-shell" aria-labelledby="admin-login-title">
        <h1 id="admin-login-title">{teks.admin.noProfileTitle}</h1>
        <p>{teks.admin.noProfileDescription}</p>
        <Button
          variant="secondary"
          onClick={() => {
            void signOutAdmin().catch(() => {
              setErrorMessage(teks.admin.logoutError)
            })
          }}
        >
          {teks.admin.logoutAction}
        </Button>
        {errorMessage && <p role="alert">{errorMessage}</p>}
      </main>
    )
  }

  return (
    <main className="admin-login" aria-labelledby="admin-login-title">
      <section className="admin-login__panel">
        <p className="admin-login__brand">Makan Kuy</p>
        <h1 id="admin-login-title">{teks.pages.adminLogin.heading}</h1>
        <p className="admin-login__description">{teks.admin.loginDescription}</p>

        <form className="admin-login__form" onSubmit={handleSubmit} noValidate>
          <label className="ui-field">
            <span className="ui-field__label">{teks.admin.emailLabel}</span>
            <input
              className="ui-field__input"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(errorMessage)}
              aria-describedby={errorMessage ? 'admin-login-error' : undefined}
            />
          </label>

          <label className="ui-field">
            <span className="ui-field__label">{teks.admin.passwordLabel}</span>
            <input
              className="ui-field__input"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(errorMessage)}
              aria-describedby={errorMessage ? 'admin-login-error' : undefined}
            />
          </label>

          {errorMessage && (
            <p className="admin-login__error" id="admin-login-error" role="alert">
              {errorMessage}
            </p>
          )}

          <button
            className="ui-button ui-button--primary"
            type="submit"
            disabled={submitting || !email.trim() || !password}
          >
            {submitting ? teks.admin.loggingIn : teks.admin.loginAction}
          </button>
        </form>
      </section>
    </main>
  )
}
