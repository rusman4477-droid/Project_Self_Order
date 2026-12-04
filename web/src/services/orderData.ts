import { getSupabaseClient } from './supabaseClient'

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const paymentStatuses = [
  'menunggu_pembayaran',
  'lunas',
  'gagal',
  'kedaluwarsa',
  'dibatalkan',
  'perlu_dikembalikan',
] as const
const kitchenStatuses = [
  'baru',
  'sedang_disiapkan',
  'siap',
  'selesai',
  'dibatalkan',
] as const
const cancellationReasons = [
  'stok_habis',
  'salah_pesanan',
  'pembayaran_bermasalah',
  'lainnya',
] as const

export type OrderPaymentStatus = (typeof paymentStatuses)[number]
export type OrderKitchenStatus = (typeof kitchenStatuses)[number] | null
export type OrderCancellationReason = (typeof cancellationReasons)[number] | null
export type OrderPaymentMethod = 'qris' | 'kasir'
export type OrderFulfillmentMode = 'antar' | 'counter'
export type WaiterCallStatus = 'baru' | 'diterima' | 'selesai'

export type CustomerWaiterCallResult =
  | { outcome: 'created'; retryAfterSeconds: number }
  | { outcome: 'already_active'; status: Exclude<WaiterCallStatus, 'selesai'> }
  | { outcome: 'cooldown'; retryAfterSeconds: number }

export type CustomerFeedbackPrompt = {
  showPrompt: boolean
  feedbackSubmitted: boolean
}

export type StaffWaiterCall = {
  id: string
  orderNumber: string
  tableLabel: string
  status: WaiterCallStatus
  createdAt: string
  handledBy: string | null
  handledAt: string | null
}

export type OrderItemSnapshot = {
  productId: string | null
  name: string
  unitPriceRupiah: number
  optionsTotalRupiah: number
  unitTotalRupiah: number
  quantity: number
  options: {
    group: string
    choice: string
    priceDeltaRupiah: number
  }[]
  note: string | null
  subtotalRupiah: number
}

export type OrderReceiptData = {
  cafeName: string
  logoUrl: string | null
  address: string | null
  contact: string | null
  customerName: string
  tableLabel: string
  createdAt: string
  paidAt: string
  subtotalRupiah: number
  taxRupiah: number
  serviceFeeRupiah: number
  totalRupiah: number
  paymentMethod: OrderPaymentMethod
  paymentReference: string | null
  items: OrderItemSnapshot[]
}

export type CustomerOrder = {
  sandboxMode: boolean
  orderNumber: string
  paymentStatus: OrderPaymentStatus
  kitchenStatus: OrderKitchenStatus
  paymentMethod: OrderPaymentMethod
  fulfillmentMode: OrderFulfillmentMode
  expiresAt: string
  cancelReason: OrderCancellationReason
  cancelNote: string | null
  totalRupiah: number
  subtotalRupiah: number
  taxRupiah: number
  serviceFeeRupiah: number
  createdAt: string
  paidAt: string | null
  customerName: string
  tableId: string
  tableLabel: string
  cashEnabled: boolean
  latestAttemptStatus: OrderPaymentStatus | null
  qrCodeUrl: string | null
  items: OrderItemSnapshot[]
  receipt: OrderReceiptData | null
}

export type StaffOrderReceipt = {
  sandboxMode: boolean
  orderNumber: string
  paymentStatus: OrderPaymentStatus
  kitchenStatus: OrderKitchenStatus
  cancelReason: OrderCancellationReason
  cancelNote: string | null
  receipt: OrderReceiptData
}

export type StaffOrder = {
  id: string
  orderNumber: string
  customerName: string
  tableId: string
  tableLabel: string
  kitchenStatus: OrderKitchenStatus
  paymentStatus: OrderPaymentStatus
  paymentMethod: OrderPaymentMethod
  fulfillmentMode: OrderFulfillmentMode
  subtotalRupiah: number
  taxRupiah: number
  serviceFeeRupiah: number
  totalRupiah: number
  createdAt: string
  expiresAt: string
  paidAt: string | null
  cancelReason: OrderCancellationReason
  cancelNote: string | null
  items: OrderItemSnapshot[]
}

export type CreateOrderInput = {
  table_id: string
  customer_name: string
  items: {
    product_id: string
    quantity: number
    option_ids: string[]
    note: string | null
  }[]
  payment_method: OrderPaymentMethod
  idempotency_key: string
}

export type CreatedOrder = {
  order_number: string
  token: string
  total_rupiah: number
  expires_at: string
  payment_method: OrderPaymentMethod
}

export class OrderRequestError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'OrderRequestError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Data pesanan dari server tidak valid.')
  return value
}

function string(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Data pesanan dari server tidak lengkap.')
  }
  return value
}

function timestamp(value: unknown): string {
  const result = string(value)
  if (Number.isNaN(Date.parse(result))) {
    throw new Error('Waktu pesanan dari server tidak valid.')
  }
  return result
}

function nullableString(value: unknown): string | null {
  if (value === null) return null
  return string(value)
}

function optionalText(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string') {
    throw new Error('Data nota dari server tidak valid.')
  }
  return value.trim() ? value : null
}

function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Data pesanan dari server tidak valid.')
  }
  return value
}

function enumValue<const T extends readonly string[]>(
  value: unknown,
  values: T,
): T[number] {
  if (typeof value !== 'string' || !values.includes(value)) {
    throw new Error('Status pesanan dari server tidak valid.')
  }
  return value as T[number]
}

function paymentMethod(value: unknown): OrderPaymentMethod {
  return enumValue(value, ['qris', 'kasir'])
}

function paymentStatus(value: unknown): OrderPaymentStatus {
  return enumValue(value, paymentStatuses)
}

function isQrCodeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      ['api.sandbox.midtrans.com', 'api.sandbox.veritrans.co.id'].includes(
        url.hostname,
      ) &&
      url.pathname.endsWith('/qr-code')
    )
  } catch {
    return false
  }
}

async function callOrderFunction(
  functionName: string,
  body: Record<string, unknown>,
  accessToken?: string,
): Promise<unknown> {
  const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!projectUrl || !anonKey) {
    throw new Error('Supabase belum dikonfigurasi untuk aplikasi web.')
  }

  const response = await fetch(
    `${projectUrl}/functions/v1/${encodeURIComponent(functionName)}`,
    {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken ?? anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  )

  let result: unknown
  try {
    result = await response.json()
  } catch {
    throw new Error('Respons layanan pesanan tidak dapat dibaca.')
  }

  if (!response.ok) {
    const payload = record(result)
    const detail = isRecord(payload.error) ? payload.error : payload
    const code =
      typeof detail.code === 'string'
        ? detail.code
        : typeof payload.error === 'string'
          ? payload.error
          : 'REQUEST_FAILED'
    const message =
      typeof detail.message === 'string'
        ? detail.message
        : 'Permintaan pesanan gagal. Coba lagi.'
    throw new OrderRequestError(code, message)
  }

  return result
}

function parseItem(value: unknown): OrderItemSnapshot {
  const item = record(value)
  if (!Array.isArray(item.options)) {
    throw new Error('Rincian item pesanan dari server tidak valid.')
  }

  return {
    productId: nullableString(item.product_id),
    name: string(item.name),
    unitPriceRupiah: integer(item.unit_price_rupiah),
    optionsTotalRupiah: integer(item.options_total_rupiah),
    unitTotalRupiah: integer(item.unit_total_rupiah),
    quantity: integer(item.quantity),
    options: item.options.map((value) => {
      const option = record(value)
      return {
        group: string(option.group),
        choice: string(option.choice),
        priceDeltaRupiah: integer(option.price_delta_rupiah),
      }
    }),
    note: nullableString(item.note),
    subtotalRupiah: integer(item.subtotal_rupiah),
  }
}

function parseReceipt(value: unknown): OrderReceiptData {
  const receipt = record(value)
  if (!Array.isArray(receipt.items)) {
    throw new Error('Data nota dari server tidak valid.')
  }

  return {
    cafeName: string(receipt.cafe_name),
    logoUrl: optionalText(receipt.logo_url),
    address: optionalText(receipt.address),
    contact: optionalText(receipt.contact),
    customerName: string(receipt.customer_name),
    tableLabel: string(receipt.table_label),
    createdAt: timestamp(receipt.created_at),
    paidAt: timestamp(receipt.paid_at),
    subtotalRupiah: integer(receipt.subtotal_rupiah),
    taxRupiah: integer(receipt.tax_rupiah),
    serviceFeeRupiah: integer(receipt.service_fee_rupiah),
    totalRupiah: integer(receipt.total_rupiah),
    paymentMethod: paymentMethod(receipt.payment_method),
    paymentReference: nullableString(receipt.payment_reference),
    items: receipt.items.map(parseItem),
  }
}

function parseStaffOrder(value: unknown): StaffOrder {
  const order = record(value)
  if (!Array.isArray(order.items)) {
    throw new Error('Daftar item pesanan dari server tidak valid.')
  }

  const kitchenStatus =
    order.kitchen_status === null
      ? null
      : enumValue(order.kitchen_status, kitchenStatuses)
  const cancelReason =
    order.cancel_reason === null
      ? null
      : enumValue(order.cancel_reason, cancellationReasons)
  const orderNumber = string(order.order_number)
  if (!/^[A-Z0-9-]+$/.test(orderNumber)) {
    throw new Error('Nomor pesanan dari server tidak valid.')
  }

  return {
    id: string(order.id),
    orderNumber,
    customerName: string(order.customer_name),
    tableId: string(order.table_id),
    tableLabel: string(order.table_label),
    kitchenStatus,
    paymentStatus: paymentStatus(order.payment_status),
    paymentMethod: paymentMethod(order.payment_method),
    fulfillmentMode: enumValue(order.fulfillment_mode, ['antar', 'counter']),
    subtotalRupiah: integer(order.subtotal_rupiah),
    taxRupiah: integer(order.tax_rupiah),
    serviceFeeRupiah: integer(order.service_fee_rupiah),
    totalRupiah: integer(order.total_rupiah),
    createdAt: timestamp(order.created_at),
    expiresAt: timestamp(order.expires_at),
    paidAt: order.paid_at === null ? null : timestamp(order.paid_at),
    cancelReason,
    cancelNote: nullableString(order.cancel_note),
    items: order.items.map(parseItem),
  }
}

function staffRpcError(error: { code?: string }): OrderRequestError {
  const code = error.code === '42501' ? 'FORBIDDEN' : 'REQUEST_FAILED'
  const message =
    code === 'FORBIDDEN'
      ? 'Akun ini tidak memiliki izin untuk memproses pesanan.'
      : 'Permintaan pesanan gagal. Periksa koneksi, lalu coba lagi.'
  return new OrderRequestError(code, message)
}

function waiterActionError(value: unknown): void {
  const result = record(value)
  if (result.ok === true) return

  const code = typeof result.code === 'string' ? result.code : 'REQUEST_FAILED'
  const message =
    code === 'CALL_HANDLED_BY_OTHER'
      ? 'Panggilan ini diterima oleh staf lain dan hanya dapat diselesaikan oleh staf tersebut.'
      : code === 'CALL_NOT_FOUND'
        ? 'Panggilan tidak ditemukan. Muat ulang daftar permintaan.'
        : code === 'INVALID_TRANSITION'
          ? 'Status panggilan sudah berubah. Muat ulang daftar permintaan.'
          : 'Perubahan status panggilan gagal. Periksa koneksi, lalu coba lagi.'
  throw new OrderRequestError(code, message)
}

function parseStaffWaiterCall(value: unknown): StaffWaiterCall {
  const call = record(value)
  if (call.handled_by !== null && typeof call.handled_by !== 'string') {
    throw new Error('Data staf penanganan dari server tidak valid.')
  }
  return {
    id: string(call.id),
    orderNumber: string(call.order_number),
    tableLabel: string(call.table_label),
    status: enumValue(call.status, ['baru', 'diterima', 'selesai']),
    createdAt: timestamp(call.created_at),
    handledBy: nullableString(call.handled_by),
    handledAt: call.handled_at === null ? null : timestamp(call.handled_at),
  }
}

function assertSuccessfulAction(value: unknown): void {
  const result = record(value)
  if (result.ok === true) return

  const code = typeof result.code === 'string' ? result.code : 'REQUEST_FAILED'
  const message =
    code === 'ORDER_NOT_PAID'
      ? 'Pesanan belum lunas dan tidak dapat diproses di dapur.'
      : code === 'ORDER_NOT_CANCELLABLE'
        ? 'Pesanan sudah berubah dan tidak dapat dibatalkan. Perbarui antrean.'
        : code === 'INVALID_TRANSITION'
          ? 'Status pesanan sudah berubah. Perbarui antrean sebelum mencoba lagi.'
          : code === 'INVALID_REQUEST'
            ? 'Alasan pembatalan belum valid.'
            : code === 'ORDER_NOT_FOUND'
              ? 'Pesanan tidak ditemukan. Perbarui antrean.'
              : 'Perubahan pesanan gagal. Periksa status terbaru, lalu coba lagi.'
  throw new OrderRequestError(code, message)
}

function parseOrder(value: unknown, sandboxMode: boolean): CustomerOrder {
  const order = record(value)
  if (!Array.isArray(order.items)) {
    throw new Error('Daftar item pesanan dari server tidak valid.')
  }

  const qrCodeUrl = nullableString(order.qr_code_url)
  if (qrCodeUrl && !isQrCodeUrl(qrCodeUrl)) {
    throw new Error('Alamat QR pembayaran dari server tidak valid.')
  }

  const kitchenStatus =
    order.kitchen_status === null
      ? null
      : enumValue(order.kitchen_status, kitchenStatuses)
  const cancelReason =
    order.cancel_reason === null
      ? null
      : enumValue(order.cancel_reason, cancellationReasons)
  const receipt = order.receipt === null ? null : parseReceipt(order.receipt)
  if (typeof order.cash_enabled !== 'boolean') {
    throw new Error('Metode pembayaran dari server tidak valid.')
  }

  const orderNumber = string(order.order_number)
  if (!/^[A-Z0-9-]+$/.test(orderNumber)) {
    throw new Error('Nomor pesanan dari server tidak valid.')
  }

  return {
    sandboxMode,
    orderNumber,
    paymentStatus: paymentStatus(order.payment_status),
    kitchenStatus,
    paymentMethod: paymentMethod(order.payment_method),
    fulfillmentMode: enumValue(order.fulfillment_mode, ['antar', 'counter']),
    expiresAt: timestamp(order.expires_at),
    cancelReason,
    cancelNote: nullableString(order.cancel_note),
    totalRupiah: integer(order.total_rupiah),
    subtotalRupiah: integer(order.subtotal_rupiah),
    taxRupiah: integer(order.tax_rupiah),
    serviceFeeRupiah: integer(order.service_fee_rupiah),
    createdAt: timestamp(order.created_at),
    paidAt: order.paid_at === null ? null : timestamp(order.paid_at),
    customerName: string(order.customer_name),
    tableId: string(order.table_id),
    tableLabel: string(order.table_label),
    cashEnabled: order.cash_enabled,
    latestAttemptStatus:
      order.latest_attempt_status === null
        ? null
        : paymentStatus(order.latest_attempt_status),
    qrCodeUrl,
    items: order.items.map(parseItem),
    receipt,
  }
}

export async function createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
  if (!UUID_V4_PATTERN.test(input.idempotency_key)) {
    throw new Error('Kunci pengiriman pesanan tidak valid.')
  }
  const result = record(await callOrderFunction('create-order', input))
  const token = string(result.token)
  const method = paymentMethod(result.payment_method)
  if (
    !UUID_V4_PATTERN.test(token) ||
    !/^[A-Z0-9-]+$/.test(string(result.order_number))
  ) {
    throw new Error('Respons pembuatan pesanan dari server tidak valid.')
  }

  return {
    order_number: string(result.order_number),
    token,
    total_rupiah: integer(result.total_rupiah),
    expires_at: timestamp(result.expires_at),
    payment_method: method,
  }
}

export async function getCustomerOrder(token: string): Promise<CustomerOrder> {
  const result = record(await callOrderFunction('get-order', { token }))
  if (typeof result.sandbox_mode !== 'boolean') {
    throw new Error('Mode pembayaran dari server tidak valid.')
  }
  return parseOrder(result.order, result.sandbox_mode)
}

export async function getCustomerFeedbackPrompt(
  token: string,
): Promise<CustomerFeedbackPrompt> {
  if (!UUID_V4_PATTERN.test(token)) {
    throw new Error('Tautan status pesanan tidak valid.')
  }
  const result = record(
    await callOrderFunction('feedback-prompt', { token, action: 'check' }),
  )
  if (
    typeof result.show_prompt !== 'boolean' ||
    typeof result.feedback_submitted !== 'boolean'
  ) {
    throw new Error('Status prompt masukan dari server tidak valid.')
  }
  return {
    showPrompt: result.show_prompt,
    feedbackSubmitted: result.feedback_submitted,
  }
}

export async function dismissCustomerFeedbackPrompt(token: string): Promise<void> {
  if (!UUID_V4_PATTERN.test(token)) {
    throw new Error('Tautan status pesanan tidak valid.')
  }
  const result = record(
    await callOrderFunction('feedback-prompt', { token, action: 'dismiss' }),
  )
  if (result.dismissed !== true && result.feedback_submitted !== true) {
    throw new Error('Pilihan menutup prompt belum tersimpan.')
  }
}

export async function submitCustomerFeedback(
  token: string,
  rating: number,
  comment: string,
): Promise<void> {
  if (!UUID_V4_PATTERN.test(token)) {
    throw new Error('Tautan status pesanan tidak valid.')
  }
  if (
    !Number.isSafeInteger(rating) ||
    rating < 1 ||
    rating > 5 ||
    Array.from(comment).length > 500
  ) {
    throw new Error('Masukan belum valid. Periksa isian, lalu coba lagi.')
  }
  const result = record(
    await callOrderFunction('submit-feedback', {
      token,
      rating,
      comment,
    }),
  )
  if (result.submitted !== true) {
    throw new Error('Respons pengiriman masukan dari server tidak valid.')
  }
}

export async function getStaffOrderReceipt(
  orderId: string,
  accessToken: string,
): Promise<StaffOrderReceipt> {
  if (!UUID_V4_PATTERN.test(orderId) || !accessToken.trim()) {
    throw new Error('Sesi staf atau pesanan tidak valid.')
  }
  const result = record(
    await callOrderFunction('get-order-for-staff', { order_id: orderId }, accessToken),
  )
  if (typeof result.sandbox_mode !== 'boolean') {
    throw new Error('Mode pembayaran dari server tidak valid.')
  }
  const order = record(result.order)
  const orderNumber = string(order.order_number)
  if (!/^[A-Z0-9-]+$/.test(orderNumber)) {
    throw new Error('Nomor pesanan dari server tidak valid.')
  }
  const kitchenStatus =
    order.kitchen_status === null
      ? null
      : enumValue(order.kitchen_status, kitchenStatuses)
  const cancelReason =
    order.cancel_reason === null
      ? null
      : enumValue(order.cancel_reason, cancellationReasons)
  return {
    sandboxMode: result.sandbox_mode,
    orderNumber,
    paymentStatus: paymentStatus(order.payment_status),
    kitchenStatus,
    cancelReason,
    cancelNote: nullableString(order.cancel_note),
    receipt: parseReceipt(order.receipt),
  }
}

export async function getStaffOrders(): Promise<StaffOrder[]> {
  const { data, error } = await getSupabaseClient().rpc('get_staff_orders')
  if (error) throw staffRpcError(error)
  if (!Array.isArray(data)) {
    throw new Error('Daftar pesanan dari server tidak valid.')
  }
  return data.map(parseStaffOrder)
}

export async function markStaffOrderPaid(orderId: string): Promise<boolean> {
  if (!UUID_V4_PATTERN.test(orderId)) {
    throw new Error('ID pesanan tidak valid.')
  }
  const { data, error } = await getSupabaseClient().rpc('mark_order_paid', {
    p_order_id: orderId,
  })
  if (error) throw staffRpcError(error)
  if (typeof data !== 'boolean') {
    throw new Error('Respons pelunasan dari server tidak valid.')
  }
  return data
}

export async function getStaffOrderPaymentStatus(
  orderId: string,
): Promise<OrderPaymentStatus> {
  if (!UUID_V4_PATTERN.test(orderId)) {
    throw new Error('ID pesanan tidak valid.')
  }
  const { data, error } = await getSupabaseClient()
    .from('orders')
    .select('payment_status')
    .eq('id', orderId)
    .maybeSingle()
  if (error) throw staffRpcError(error)
  if (!data) throw new OrderRequestError('ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.')
  return paymentStatus(data.payment_status)
}

export async function transitionStaffOrder(
  orderId: string,
  nextStatus: Exclude<OrderKitchenStatus, null | 'dibatalkan'>,
): Promise<void> {
  const { data, error } = await getSupabaseClient().rpc(
    'transition_order_kitchen_status',
    { p_order_id: orderId, p_next_status: nextStatus },
  )
  if (error) throw staffRpcError(error)
  assertSuccessfulAction(data)
}

export async function cancelStaffOrder(
  orderId: string,
  reason: Exclude<OrderCancellationReason, null>,
  note: string,
): Promise<void> {
  const { data, error } = await getSupabaseClient().rpc('cancel_order', {
    p_order_id: orderId,
    p_reason: reason,
    p_note: note,
  })
  if (error) throw staffRpcError(error)
  assertSuccessfulAction(data)
}

export async function createCustomerWaiterCall(
  token: string,
): Promise<CustomerWaiterCallResult> {
  if (!UUID_V4_PATTERN.test(token)) {
    throw new Error('Tautan status pesanan tidak valid.')
  }
  const result = record(await callOrderFunction('create-waiter-call', { token }))
  if (result.outcome === 'created' || result.outcome === 'cooldown') {
    if (
      typeof result.retry_after_seconds !== 'number' ||
      !Number.isSafeInteger(result.retry_after_seconds) ||
      result.retry_after_seconds < 1
    ) {
      throw new Error('Batas panggilan dari server tidak valid.')
    }
    return {
      outcome: result.outcome,
      retryAfterSeconds: result.retry_after_seconds,
    }
  }
  if (
    result.outcome === 'already_active' &&
    (result.status === 'baru' || result.status === 'diterima')
  ) {
    return { outcome: result.outcome, status: result.status }
  }
  throw new Error('Respons panggilan pelayan dari server tidak valid.')
}

export async function getStaffWaiterCalls(): Promise<StaffWaiterCall[]> {
  const { data, error } = await getSupabaseClient().rpc('get_staff_waiter_calls')
  if (error) throw staffRpcError(error)
  if (!Array.isArray(data)) {
    throw new Error('Daftar panggilan dari server tidak valid.')
  }
  return data.map(parseStaffWaiterCall)
}

export async function transitionStaffWaiterCall(
  callId: string,
  nextStatus: Exclude<WaiterCallStatus, 'baru'>,
): Promise<void> {
  if (!UUID_V4_PATTERN.test(callId)) {
    throw new Error('ID panggilan tidak valid.')
  }
  const { data, error } = await getSupabaseClient().rpc('transition_waiter_call', {
    p_call_id: callId,
    p_next_status: nextStatus,
  })
  if (error) throw staffRpcError(error)
  waiterActionError(data)
}

export async function createQrisPayment(
  token: string,
): Promise<{ qrCodeUrl: string; expiresAt: string }> {
  const result = record(await callOrderFunction('create-qris-payment', { token }))
  const qrCodeUrl = string(result.qr_code_url)
  if (!isQrCodeUrl(qrCodeUrl)) {
    throw new Error('Alamat QR pembayaran dari server tidak valid.')
  }
  return { qrCodeUrl, expiresAt: string(result.expires_at) }
}

export async function checkCustomerPaymentStatus(token: string): Promise<void> {
  await callOrderFunction('check-payment-status', { token })
}

export async function switchCustomerOrderToCashier(token: string): Promise<void> {
  await callOrderFunction('switch-to-cashier', { token })
}

export function isOrderToken(value: string): boolean {
  return UUID_V4_PATTERN.test(value)
}
