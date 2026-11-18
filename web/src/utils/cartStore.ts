import type { MenuProduct } from '../services/customerData'

const STORAGE_KEY = 'makankuy.cart.v1'

export type CartOptionSelection = {
  groupId: string
  choiceId: string
  groupName: string
  choiceName: string
  priceDeltaRupiah: number
}

export type CartLineItem = {
  key: string
  productId: string
  name: string
  categoryName: string
  unitPriceRupiah: number
  quantity: number
  options: CartOptionSelection[]
  note: string
  imagePath: string | null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isOption(value: unknown): value is CartOptionSelection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const option = value as Record<string, unknown>
  return (
    isNonEmptyString(option.groupId) &&
    isNonEmptyString(option.choiceId) &&
    isNonEmptyString(option.groupName) &&
    isNonEmptyString(option.choiceName) &&
    typeof option.priceDeltaRupiah === 'number' &&
    Number.isSafeInteger(option.priceDeltaRupiah) &&
    option.priceDeltaRupiah >= 0
  )
}

function isLineItem(value: unknown): value is CartLineItem {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const line = value as Record<string, unknown>
  return (
    isNonEmptyString(line.productId) &&
    isNonEmptyString(line.name) &&
    isNonEmptyString(line.categoryName) &&
    typeof line.unitPriceRupiah === 'number' &&
    Number.isSafeInteger(line.unitPriceRupiah) &&
    line.unitPriceRupiah >= 0 &&
    typeof line.quantity === 'number' &&
    Number.isSafeInteger(line.quantity) &&
    line.quantity > 0 &&
    Array.isArray(line.options) &&
    line.options.every(isOption) &&
    typeof line.note === 'string' &&
    line.note.length <= 140 &&
    (line.imagePath === null || typeof line.imagePath === 'string')
  )
}

export function cartLineKey(
  productId: string,
  options: CartOptionSelection[],
  note: string,
): string {
  const optionKeys = options
    .map((option) => [option.groupId, option.choiceId])
    .sort(([leftGroup, leftChoice], [rightGroup, rightChoice]) =>
      `${leftGroup}:${leftChoice}`.localeCompare(`${rightGroup}:${rightChoice}`),
    )
  return JSON.stringify([productId, optionKeys, note.trim()])
}

function makeLine(
  product: MenuProduct,
  quantity: number,
  options: CartOptionSelection[],
  note: string,
): CartLineItem {
  const normalizedNote = note.trim()
  const optionDelta = options.reduce(
    (total, option) => total + option.priceDeltaRupiah,
    0,
  )

  return {
    key: cartLineKey(product.id, options, normalizedNote),
    productId: product.id,
    name: product.name,
    categoryName: product.categoryName,
    unitPriceRupiah: product.priceRupiah + optionDelta,
    quantity,
    options,
    note: normalizedNote,
    imagePath: product.imagePath,
  }
}

export function addCartLine(
  lines: CartLineItem[],
  product: MenuProduct,
  options: CartOptionSelection[] = [],
  note = '',
): CartLineItem[] {
  const normalizedNote = note.trim()
  if (!product.isAvailable) {
    throw new Error('Menu ini sudah habis dan tidak dapat ditambahkan.')
  }
  if (!product.hasOptionGroups && options.length > 0) {
    throw new Error('Pilihan tidak sesuai dengan menu.')
  }
  if (normalizedNote.length > 140) {
    throw new Error('Catatan menu maksimal 140 karakter.')
  }

  const newLine = makeLine(product, 1, options, normalizedNote)
  const existingIndex = lines.findIndex((line) => line.key === newLine.key)
  if (existingIndex < 0) return [...lines, newLine]

  return lines.map((line, index) =>
    index === existingIndex ? { ...line, quantity: line.quantity + 1 } : line,
  )
}

export function loadCart(): CartLineItem[] {
  const storedValue = window.localStorage.getItem(STORAGE_KEY)
  if (!storedValue) return []

  const parsedValue: unknown = JSON.parse(storedValue)

  if (!Array.isArray(parsedValue) || !parsedValue.every(isLineItem)) {
    throw new Error('Data keranjang tersimpan tidak valid.')
  }

  return parsedValue.map((line) => ({
    ...line,
    key: cartLineKey(line.productId, line.options, line.note),
  }))
}

export function saveCart(lines: CartLineItem[]): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines))
}

export function clearSavedCart(): void {
  window.localStorage.removeItem(STORAGE_KEY)
}

export function reconcileCart(
  lines: CartLineItem[],
  products: MenuProduct[],
): CartLineItem[] {
  const productsById = new Map(products.map((product) => [product.id, product]))
  const reconciled = new Map<string, CartLineItem>()

  for (const line of lines) {
    const product = productsById.get(line.productId)
    if (
      !product ||
      !product.isAvailable ||
      (line.options.length > 0 && !product.hasOptionGroups)
    ) {
      continue
    }

    const updatedLine = makeLine(product, line.quantity, line.options, line.note)
    const existing = reconciled.get(updatedLine.key)
    reconciled.set(
      updatedLine.key,
      existing
        ? { ...updatedLine, quantity: existing.quantity + updatedLine.quantity }
        : updatedLine,
    )
  }

  return [...reconciled.values()]
}

export function incrementCart(
  lines: CartLineItem[],
  product: MenuProduct,
): CartLineItem[] {
  if (!product.isAvailable || product.hasOptionGroups) return lines
  return addCartLine(lines, product)
}

export function decrementCart(
  lines: CartLineItem[],
  productId: string,
): CartLineItem[] {
  let index = -1
  for (let cursor = lines.length - 1; cursor >= 0; cursor -= 1) {
    if (lines[cursor].productId === productId && lines[cursor].options.length === 0) {
      index = cursor
      break
    }
  }
  if (index < 0) return lines

  return lines.flatMap((line, lineIndex) => {
    if (lineIndex !== index) return [line]
    return line.quantity > 1 ? [{ ...line, quantity: line.quantity - 1 }] : []
  })
}

export function incrementCartLine(
  lines: CartLineItem[],
  lineKey: string,
): CartLineItem[] {
  return lines.map((line) =>
    line.key === lineKey ? { ...line, quantity: line.quantity + 1 } : line,
  )
}

export function decrementCartLine(
  lines: CartLineItem[],
  lineKey: string,
): CartLineItem[] {
  return lines.flatMap((line) => {
    if (line.key !== lineKey) return [line]
    return line.quantity > 1 ? [{ ...line, quantity: line.quantity - 1 }] : []
  })
}

export function removeCartLine(lines: CartLineItem[], lineKey: string): CartLineItem[] {
  return lines.filter((line) => line.key !== lineKey)
}

export function getProductQuantity(lines: CartLineItem[], productId: string): number {
  return lines.reduce(
    (total, line) => total + (line.productId === productId ? line.quantity : 0),
    0,
  )
}

export function getCartItemCount(lines: CartLineItem[]): number {
  return lines.reduce((total, line) => total + line.quantity, 0)
}

export function getCartSubtotal(lines: CartLineItem[]): number {
  return lines.reduce((total, line) => total + line.unitPriceRupiah * line.quantity, 0)
}
