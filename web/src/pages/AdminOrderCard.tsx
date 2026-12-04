import { useCallback, useState, type FormEvent } from 'react'
import { BellRing, ReceiptText } from 'lucide-react'
import { BottomSheet, Button } from '../components'
import type { OrderCancellationReason, StaffOrder } from '../services/orderData'
import { formatRupiah, formatWita } from '../utils/format'
import { teks } from '../teks/id'
import './AdminOrdersPage.css'

type AdminOrderCardProps = {
  order: StaffOrder
  busy: boolean
  onBeginPreparing: (order: StaffOrder) => void
  onMarkReady: (order: StaffOrder) => void
  onComplete: (order: StaffOrder) => void
  onCancel: (
    order: StaffOrder,
    reason: Exclude<OrderCancellationReason, null>,
    note: string,
  ) => Promise<void>
  onMarkPaid: (order: StaffOrder) => void
  onOpenReceipt: (order: StaffOrder) => void
}

const cancellationReasons: Exclude<OrderCancellationReason, null>[] = [
  'stok_habis',
  'salah_pesanan',
  'pembayaran_bermasalah',
  'lainnya',
]

function kitchenLabel(order: StaffOrder): string {
  if (!order.kitchenStatus) return teks.adminOrders.notInKitchen
  if (order.kitchenStatus === 'siap') {
    return order.fulfillmentMode === 'counter'
      ? teks.adminOrders.statusLabels.siapCounter
      : teks.adminOrders.statusLabels.siapAntar
  }
  return teks.adminOrders.statusLabels[order.kitchenStatus]
}

export function AdminOrderCard({
  order,
  busy,
  onBeginPreparing,
  onMarkReady,
  onComplete,
  onCancel,
  onMarkPaid,
  onOpenReceipt,
}: AdminOrderCardProps) {
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState<
    Exclude<OrderCancellationReason, null> | ''
  >('')
  const [cancelNote, setCancelNote] = useState('')
  const [cancelError, setCancelError] = useState<string | null>(null)
  const enteredAt = formatWita(order.createdAt)

  const closeCancellation = useCallback(() => {
    if (!busy) setCancelOpen(false)
  }, [busy])

  async function submitCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!cancelReason) {
      setCancelError(teks.adminOrders.cancelReasonPlaceholder)
      return
    }

    setCancelError(null)
    try {
      await onCancel(order, cancelReason, cancelNote)
      setCancelOpen(false)
      setCancelReason('')
      setCancelNote('')
    } catch (error) {
      setCancelError(
        error instanceof Error ? error.message : teks.adminOrders.actionFailed,
      )
    }
  }

  return (
    <>
      <article className="admin-order-card" aria-labelledby={`admin-order-${order.id}`}>
        <header className="admin-order-card__header">
          <div>
            <h3 id={`admin-order-${order.id}`}>{order.orderNumber}</h3>
            {order.kitchenStatus === 'baru' ? (
              <span className="admin-order-card__new">
                <BellRing size={16} aria-hidden="true" />
                {teks.adminOrders.newOrderIndicator}
              </span>
            ) : null}
          </div>
          <time
            dateTime={order.createdAt}
            aria-label={`${teks.adminOrders.orderTime}: ${enteredAt}`}
          >
            {teks.adminOrders.orderTime}: {enteredAt}
          </time>
        </header>

        <dl className="admin-order-card__metadata">
          <div>
            <dt>{teks.adminOrders.customer}</dt>
            <dd>{order.customerName}</dd>
          </div>
          <div>
            <dt>{teks.adminOrders.table}</dt>
            <dd>{order.tableLabel}</dd>
          </div>
          <div>
            <dt>{teks.adminOrders.paymentMethod}</dt>
            <dd>{teks.adminOrders.paymentMethods[order.paymentMethod]}</dd>
          </div>
          <div>
            <dt>{teks.adminOrders.paymentStatus}</dt>
            <dd>{teks.adminOrders.statusLabels[order.paymentStatus]}</dd>
          </div>
        </dl>

        <section
          className="admin-order-card__items"
          aria-label={teks.adminOrders.items}
        >
          <h4>{teks.adminOrders.items}</h4>
          <ul>
            {order.items.map((item, index) => (
              <li key={`${item.productId ?? item.name}-${index}`}>
                <div className="admin-order-card__item-heading">
                  <strong>
                    {item.quantity} × {item.name}
                  </strong>
                  <span>{formatRupiah(item.subtotalRupiah)}</span>
                </div>
                {item.options.length > 0 ? (
                  <ul className="admin-order-card__options">
                    {item.options.map((option, optionIndex) => (
                      <li key={`${option.group}-${option.choice}-${optionIndex}`}>
                        {option.group}: {option.choice}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.note ? (
                  <p className="admin-order-card__note">
                    {teks.pages.receipt.note}: {item.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <footer className="admin-order-card__footer">
          <div className="admin-order-card__total">
            <span>{teks.adminOrders.total}</span>
            <strong>{formatRupiah(order.totalRupiah)}</strong>
          </div>
          <p className="admin-order-card__kitchen-status">
            {teks.adminOrders.kitchenStatus}: {kitchenLabel(order)}
          </p>
          {order.paymentStatus === 'menunggu_pembayaran' ? (
            <Button
              type="button"
              onClick={() => onMarkPaid(order)}
              disabled={busy}
              aria-busy={busy || undefined}
            >
              {busy ? teks.adminOrders.markingPaid : teks.adminOrders.markPaid}
            </Button>
          ) : (
            <div className="admin-order-card__actions">
              {order.kitchenStatus === 'baru' ? (
                <Button
                  type="button"
                  onClick={() => onBeginPreparing(order)}
                  disabled={busy}
                >
                  {teks.adminOrders.beginPreparing}
                </Button>
              ) : null}
              {order.kitchenStatus === 'sedang_disiapkan' ? (
                <Button
                  type="button"
                  onClick={() => onMarkReady(order)}
                  disabled={busy}
                >
                  {teks.adminOrders.markReady}
                </Button>
              ) : null}
              {order.kitchenStatus === 'siap' ? (
                <Button type="button" onClick={() => onComplete(order)} disabled={busy}>
                  {teks.adminOrders.completeOrder}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setCancelError(null)
                  setCancelOpen(true)
                }}
                disabled={busy}
              >
                {teks.adminOrders.cancelOrder}
              </Button>
              {order.paidAt ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onOpenReceipt(order)}
                  disabled={busy}
                >
                  <ReceiptText size={18} aria-hidden="true" />
                  {teks.adminOrders.receipt}
                </Button>
              ) : null}
            </div>
          )}
        </footer>
      </article>

      <BottomSheet
        open={cancelOpen}
        title={teks.adminOrders.cancelTitle}
        onClose={closeCancellation}
      >
        <form className="admin-order-cancel" onSubmit={submitCancellation}>
          <p>{teks.adminOrders.cancelDescription}</p>
          <label htmlFor={`cancel-reason-${order.id}`}>
            {teks.adminOrders.cancelReasonLabel}
          </label>
          <select
            id={`cancel-reason-${order.id}`}
            value={cancelReason}
            onChange={(event) =>
              setCancelReason(
                event.target.value as Exclude<OrderCancellationReason, null> | '',
              )
            }
            required
            disabled={busy}
          >
            <option value="">{teks.adminOrders.cancelReasonPlaceholder}</option>
            {cancellationReasons.map((reason) => (
              <option key={reason} value={reason}>
                {teks.pages.status.cancellationReasons[reason]}
              </option>
            ))}
          </select>

          <label htmlFor={`cancel-note-${order.id}`}>
            {teks.adminOrders.cancelNoteLabel}
          </label>
          <textarea
            id={`cancel-note-${order.id}`}
            value={cancelNote}
            onChange={(event) => setCancelNote(event.target.value)}
            placeholder={teks.adminOrders.cancelNotePlaceholder}
            maxLength={500}
            rows={3}
            disabled={busy}
          />
          {cancelError ? (
            <p className="admin-order-cancel__error" role="alert">
              {cancelError}
            </p>
          ) : null}
          <Button type="submit" disabled={busy || !cancelReason}>
            {busy ? teks.adminOrders.cancelling : teks.adminOrders.confirmCancel}
          </Button>
        </form>
      </BottomSheet>
    </>
  )
}
