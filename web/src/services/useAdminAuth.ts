import { useContext } from 'react'
import { AdminAuthContext } from './adminAuthContext'

export function useAdminAuth() {
  const context = useContext(AdminAuthContext)
  if (!context) {
    throw new Error('useAdminAuth harus digunakan di dalam AdminAuthProvider.')
  }
  return context
}
