import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { getCustomerSession } from '../utils/customerSession'
import { teks } from '../teks/id'

type CustomerSessionGuardProps = {
  children: ReactNode
}

export function CustomerSessionGuard({ children }: CustomerSessionGuardProps) {
  const location = useLocation()
  let hasSession = false
  let notice: string = teks.session.missing

  try {
    hasSession = getCustomerSession() !== null
  } catch {
    notice = teks.session.storageUnavailable
  }

  if (!hasSession) {
    return <Navigate to="/" replace state={{ notice, from: location.pathname }} />
  }

  return children
}
