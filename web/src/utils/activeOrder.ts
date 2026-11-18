const STORAGE_KEY = 'makankuy.active-order-tokens.v1'
const LEGACY_STORAGE_KEY = 'makankuy.active-order-token.v1'
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function getActiveOrderTokens(): string[] {
  const stored = window.localStorage.getItem(STORAGE_KEY)
  if (!stored) {
    const legacyToken = window.localStorage.getItem(LEGACY_STORAGE_KEY)?.trim() ?? ''
    return UUID_V4_PATTERN.test(legacyToken) ? [legacyToken] : []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(stored)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    window.localStorage.removeItem(STORAGE_KEY)
    return []
  }
  if (!Array.isArray(parsed)) {
    window.localStorage.removeItem(STORAGE_KEY)
    return []
  }

  return [...new Set(parsed.filter(
    (token): token is string =>
      typeof token === 'string' && UUID_V4_PATTERN.test(token),
  ))]
}

export function getActiveOrderToken(): string | null {
  const tokens = getActiveOrderTokens()
  return tokens[tokens.length - 1] ?? null
}

export function saveActiveOrderToken(token: string): void {
  if (!UUID_V4_PATTERN.test(token)) {
    throw new Error('Token pesanan dari server tidak valid.')
  }

  const tokens = getActiveOrderTokens()
  const nextTokens = [...tokens.filter((savedToken) => savedToken !== token), token]
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTokens))
  window.localStorage.setItem(LEGACY_STORAGE_KEY, token)
}

export function removeActiveOrderToken(token: string): void {
  const nextTokens = getActiveOrderTokens().filter(
    (savedToken) => savedToken !== token,
  )
  if (nextTokens.length === 0) {
    window.localStorage.removeItem(STORAGE_KEY)
    window.localStorage.removeItem(LEGACY_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTokens))
  window.localStorage.setItem(LEGACY_STORAGE_KEY, nextTokens[nextTokens.length - 1])
}
