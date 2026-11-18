import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MenuProduct } from '../services/customerData'
import {
  addCartLine,
  clearSavedCart,
  decrementCart,
  getCartItemCount,
  getCartSubtotal,
  getProductQuantity,
  incrementCart,
  incrementCartLine,
  loadCart,
  reconcileCart,
  decrementCartLine,
  removeCartLine,
  saveCart,
} from '../utils/cartStore'
import type { CartLineItem } from '../utils/cartStore'

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Penyimpanan keranjang tidak tersedia.'
}

export function useCartStore(products: MenuProduct[], menuLoaded: boolean) {
  const [initialCart] = useState(() => {
    try {
      return { lines: loadCart(), error: null }
    } catch (loadError) {
      return { lines: [], error: errorMessage(loadError) }
    }
  })
  const [storedLines, setStoredLines] = useState<CartLineItem[]>(initialCart.lines)
  const [error, setError] = useState<string | null>(initialCart.error)
  const lines = useMemo(
    () => (menuLoaded ? reconcileCart(storedLines, products) : storedLines),
    [menuLoaded, products, storedLines],
  )

  useEffect(() => {
    if (!menuLoaded || error) return

    let active = true
    void Promise.resolve()
      .then(() => saveCart(lines))
      .catch((saveError: unknown) => {
        if (active) setError(errorMessage(saveError))
      })

    return () => {
      active = false
    }
  }, [error, lines, menuLoaded])

  const commit = useCallback((nextLines: CartLineItem[]) => {
    setStoredLines(nextLines)
    try {
      saveCart(nextLines)
    } catch (saveError) {
      setError(errorMessage(saveError))
    }
  }, [])

  const add = useCallback(
    (product: MenuProduct) => {
      commit(incrementCart(lines, product))
    },
    [commit, lines],
  )

  const addConfigured = useCallback(
    (
      product: MenuProduct,
      options: Parameters<typeof addCartLine>[2],
      note: string,
    ) => {
      commit(addCartLine(lines, product, options, note))
    },
    [commit, lines],
  )

  const removeOne = useCallback(
    (productId: string) => {
      commit(decrementCart(lines, productId))
    },
    [commit, lines],
  )

  const incrementLine = useCallback(
    (lineKey: string) => {
      commit(incrementCartLine(lines, lineKey))
    },
    [commit, lines],
  )

  const decrementLine = useCallback(
    (lineKey: string) => {
      commit(decrementCartLine(lines, lineKey))
    },
    [commit, lines],
  )

  const removeLine = useCallback(
    (lineKey: string) => {
      commit(removeCartLine(lines, lineKey))
    },
    [commit, lines],
  )

  const reset = useCallback((): boolean => {
    try {
      clearSavedCart()
      setStoredLines([])
      setError(null)
      return true
    } catch (clearError) {
      setError(errorMessage(clearError))
      return false
    }
  }, [])

  return {
    lines,
    initialized: true,
    error,
    itemCount: getCartItemCount(lines),
    subtotalRupiah: getCartSubtotal(lines),
    quantityForProduct: (productId: string) => getProductQuantity(lines, productId),
    add,
    addConfigured,
    removeOne,
    incrementLine,
    decrementLine,
    removeLine,
    reset,
  }
}
