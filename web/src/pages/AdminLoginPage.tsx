import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { teks } from '../teks/id'
import { signInAdmin } from '../services/adminAuth'
import { SupabaseConfigurationError } from '../services/supabaseClient'
import './AdminLoginPage.css'

export function AdminLoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    document.title = `${teks.pages.adminLogin.title} | Makan Kuy`
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    setSubmitting(true)
    setErrorMessage(null)

    try {
      await signInAdmin(email, password)
      navigate('/admin', { replace: true })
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
