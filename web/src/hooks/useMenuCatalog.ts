import { useCallback, useEffect, useState } from 'react'
import { getPublicCafeInfo, getPublicMenu } from '../services/customerData'
import type { CafeInfo, MenuCategory, MenuProduct } from '../services/customerData'

type CatalogState =
  | { status: 'loading' }
  | { status: 'missing'; cafe: null; categories: []; products: [] }
  | { status: 'error'; cafe: null; categories: []; products: [] }
  | {
      status: 'ready'
      cafe: CafeInfo
      categories: MenuCategory[]
      products: MenuProduct[]
    }

export function useMenuCatalog() {
  const [state, setState] = useState<CatalogState>({ status: 'loading' })
  const [retryCount, setRetryCount] = useState(0)
  const retry = useCallback(() => setRetryCount((count) => count + 1), [])

  useEffect(() => {
    let active = true
    let requestId = 0

    async function load() {
      const currentRequestId = ++requestId
      setState({ status: 'loading' })

      try {
        const [cafe, menu] = await Promise.all([getPublicCafeInfo(), getPublicMenu()])
        if (!active || currentRequestId !== requestId) return

        if (!cafe) {
          setState({
            status: 'missing',
            cafe: null,
            categories: [],
            products: [],
          })
          return
        }

        setState({
          status: 'ready',
          cafe,
          categories: menu.categories,
          products: menu.products,
        })
      } catch {
        if (active && currentRequestId === requestId) {
          setState({
            status: 'error',
            cafe: null,
            categories: [],
            products: [],
          })
        }
      }
    }

    void load()
    window.addEventListener('focus', load)
    return () => {
      active = false
      window.removeEventListener('focus', load)
    }
  }, [retryCount])

  return {
    ...state,
    retry,
  }
}
