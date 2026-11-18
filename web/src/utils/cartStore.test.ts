import { beforeEach, describe, expect, it } from 'vitest'
import type { MenuProduct } from '../services/customerData'
import {
  addCartLine,
  cartLineKey,
  decrementCart,
  getCartItemCount,
  getCartSubtotal,
  getProductQuantity,
  incrementCart,
  loadCart,
  reconcileCart,
  saveCart,
} from './cartStore'
import type { CartLineItem, CartOptionSelection } from './cartStore'

const coffee: MenuProduct = {
  id: 'coffee',
  categoryId: 'drinks',
  categoryName: 'Minuman',
  name: 'Kopi Tarakan',
  description: 'Kopi susu.',
  priceRupiah: 22000,
  imagePath: null,
  isAvailable: true,
  isTop: true,
  isRecommended: false,
  sortOrder: 1,
  hasOptionGroups: false,
}

const tea: MenuProduct = {
  ...coffee,
  id: 'tea',
  name: 'Teh',
  priceRupiah: 12000,
  hasOptionGroups: true,
}

const sugarOption: CartOptionSelection = {
  groupId: 'sugar',
  choiceId: 'less',
  groupName: 'Tingkat gula',
  choiceName: 'Kurang manis',
  priceDeltaRupiah: 0,
}

function line(
  product: MenuProduct,
  options: CartOptionSelection[] = [],
  note = '',
): CartLineItem {
  const key = cartLineKey(product.id, options, note)
  return {
    key,
    productId: product.id,
    name: product.name,
    categoryName: product.categoryName,
    unitPriceRupiah:
      product.priceRupiah +
      options.reduce((total, option) => total + option.priceDeltaRupiah, 0),
    quantity: 1,
    options,
    note,
    imagePath: product.imagePath,
  }
}

describe('cart store', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('keys rows by product, selected choices, and note', () => {
    const otherOption = { ...sugarOption, choiceId: 'normal' }
    expect(cartLineKey('tea', [sugarOption], 'tanpa es')).not.toBe(
      cartLineKey('tea', [sugarOption], ''),
    )
    expect(cartLineKey('tea', [sugarOption], '')).not.toBe(
      cartLineKey('tea', [otherOption], ''),
    )
    expect(cartLineKey('tea', [sugarOption], '')).toBe(
      cartLineKey('tea', [{ ...sugarOption }], ''),
    )
  })

  it('persists and restores option-aware lines', () => {
    const savedLine = line(tea, [sugarOption], 'tanpa es')
    saveCart([savedLine])

    expect(loadCart()).toEqual([savedLine])
  })

  it('creates distinct option-aware rows and merges matching product, options, and notes', () => {
    const first = addCartLine([], tea, [sugarOption], 'tanpa es')
    const matching = addCartLine(first, tea, [sugarOption], 'tanpa es')
    const differentNote = addCartLine(matching, tea, [sugarOption], 'es sedikit')
    const differentChoice = addCartLine(
      differentNote,
      tea,
      [{ ...sugarOption, choiceId: 'normal', choiceName: 'Normal' }],
      'tanpa es',
    )

    expect(matching).toHaveLength(1)
    expect(matching[0].quantity).toBe(2)
    expect(differentNote).toHaveLength(2)
    expect(differentChoice).toHaveLength(3)
  })

  it('adds and decrements quantities without drifting from the cart rows', () => {
    const added = incrementCart([], coffee)
    const doubled = incrementCart(added, coffee)
    expect(getProductQuantity(doubled, coffee.id)).toBe(2)
    expect(getCartItemCount(doubled)).toBe(2)
    expect(getCartSubtotal(doubled)).toBe(44000)

    const once = decrementCart(doubled, coffee.id)
    expect(getProductQuantity(once, coffee.id)).toBe(1)
    expect(decrementCart(once, coffee.id)).toEqual([])
  })

  it('revalidates availability and current price against the loaded menu', () => {
    const soldOutCoffee = { ...coffee, isAvailable: false }
    const updatedTea = { ...tea, priceRupiah: 15000 }
    const rows = [
      line(coffee),
      line(tea, [sugarOption]),
      line({ ...coffee, id: 'removed' }),
    ]

    expect(reconcileCart(rows, [soldOutCoffee, updatedTea])).toEqual([
      line(updatedTea, [sugarOption]),
    ])
  })

  it('rejects malformed saved cart data instead of treating it as an empty cart', () => {
    window.localStorage.setItem('makankuy.cart.v1', '{')

    expect(() => loadCart()).toThrow(SyntaxError)
  })
})
