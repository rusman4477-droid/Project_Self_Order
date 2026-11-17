export const CUSTOMER_NAME_MAX_LENGTH = 40

const STORAGE_KEY = 'makankuy.customer-session.v1'

export type CustomerSession = {
  name: string
  tableId: string
  tableLabel: string
}

export function normalizeCustomerName(name: string): string {
  return name.trim()
}

export function customerNameLength(name: string): number {
  return Array.from(name).length
}

function isCustomerSession(value: unknown): value is CustomerSession {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false

  const session = value as Record<string, unknown>
  const name = typeof session.name === 'string' ? session.name.trim() : ''

  return (
    name.length > 0 &&
    customerNameLength(name) <= CUSTOMER_NAME_MAX_LENGTH &&
    typeof session.tableId === 'string' &&
    session.tableId.trim().length > 0 &&
    typeof session.tableLabel === 'string' &&
    session.tableLabel.trim().length > 0
  )
}

export function getCustomerSession(): CustomerSession | null {
  if (typeof window === 'undefined') return null

  const storedValue = window.localStorage.getItem(STORAGE_KEY)
  if (!storedValue) return null

  let parsedValue: unknown
  try {
    parsedValue = JSON.parse(storedValue)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    window.localStorage.removeItem(STORAGE_KEY)
    return null
  }

  if (!isCustomerSession(parsedValue)) {
    window.localStorage.removeItem(STORAGE_KEY)
    return null
  }

  return {
    name: normalizeCustomerName(parsedValue.name),
    tableId: parsedValue.tableId,
    tableLabel: parsedValue.tableLabel,
  }
}

export function saveCustomerSession(session: CustomerSession): void {
  const normalizedSession = {
    ...session,
    name: normalizeCustomerName(session.name),
  }

  if (!isCustomerSession(normalizedSession)) {
    throw new Error('Sesi pelanggan tidak lengkap atau tidak valid.')
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizedSession))
}
