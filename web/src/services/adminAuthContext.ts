import { createContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { AdminRole } from './adminAuth'

export type AdminAuthContextValue = {
  session: Session | null
  role: AdminRole | null
  authLoading: boolean
  roleLoading: boolean
  authError: string | null
  roleError: string | null
  retryAuth: () => void
  retryRole: () => void
}

export const AdminAuthContext = createContext<AdminAuthContextValue | null>(null)
