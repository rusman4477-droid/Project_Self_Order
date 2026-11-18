const STORAGE_KEY = 'makankuy.active-order-token.v1'
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function getActiveOrderToken(): string | null {
  const token = window.localStorage.getItem(STORAGE_KEY)?.trim() ?? ''
  return UUID_V4_PATTERN.test(token) ? token : null
}
