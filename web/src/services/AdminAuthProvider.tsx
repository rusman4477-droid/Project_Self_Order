import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { getAdminRole, type AdminRole } from './adminAuth'
import {
  getSupabaseClient,
  SupabaseConfigurationError,
} from './supabaseClient'
import { teks } from '../teks/id'
import { AdminAuthContext } from './adminAuthContext'
import type { AdminAuthContextValue } from './adminAuthContext'

function getSessionError(error: unknown): string {
  return error instanceof SupabaseConfigurationError
    ? teks.admin.configurationError
    : teks.admin.sessionCheckError
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [roleState, setRoleState] = useState<{
    userId: string
    attempt: number
    role: AdminRole | null
    error: string | null
  } | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)
  const [authAttempt, setAuthAttempt] = useState(0)
  const [roleAttempt, setRoleAttempt] = useState(0)

  const retryAuth = useCallback(() => {
    setAuthError(null)
    setAuthLoading(true)
    setAuthAttempt((attempt) => attempt + 1)
  }, [])

  const retryRole = useCallback(() => {
    setRoleAttempt((attempt) => attempt + 1)
  }, [])

  useEffect(() => {
    let active = true
    let authEventReceived = false
    let unsubscribe: (() => void) | undefined

    void Promise.resolve()
      .then(() => getSupabaseClient())
      .then((client) => {
        if (!active) return
        const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
          authEventReceived = true
          if (!active) return
          setSession(nextSession)
          setAuthError(null)
          setAuthLoading(false)
        })
        unsubscribe = () => data.subscription.unsubscribe()

        return client.auth.getSession().then(({ data: sessionData, error }) => {
          if (!active || authEventReceived) return
          if (error) {
            setAuthError(getSessionError(error))
          } else {
            setSession(sessionData.session)
          }
          setAuthLoading(false)
        })
      })
      .catch((error: unknown) => {
        if (active && !authEventReceived) {
          setAuthError(getSessionError(error))
          setAuthLoading(false)
        }
      })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [authAttempt])

  const activeRoleState =
    session &&
    roleState?.userId === session.user.id &&
    roleState.attempt === roleAttempt
      ? roleState
      : null
  const role = activeRoleState?.role ?? null
  const roleLoading = Boolean(session && !activeRoleState)
  const roleError = activeRoleState?.error ?? null

  useEffect(() => {
    if (!session) return
    let active = true

    void getAdminRole()
      .then((nextRole) => {
        if (active) {
          setRoleState({
            userId: session.user.id,
            attempt: roleAttempt,
            role: nextRole,
            error: null,
          })
        }
      })
      .catch(() => {
        if (active) {
          setRoleState({
            userId: session.user.id,
            attempt: roleAttempt,
            role: null,
            error: teks.admin.roleCheckError,
          })
        }
      })
    return () => {
      active = false
    }
  }, [roleAttempt, session])

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      session,
      role,
      authLoading,
      roleLoading,
      authError,
      roleError,
      retryAuth,
      retryRole,
    }),
    [
      session,
      role,
      authLoading,
      roleLoading,
      authError,
      roleError,
      retryAuth,
      retryRole,
    ],
  )

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}
