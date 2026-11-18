import type {
  OrderKitchenStatus,
  OrderPaymentStatus,
  OrderReceiptData,
} from '../services/orderData'
import { formatRupiah, formatWita } from '../utils/format'
import { teks } from '../teks/id'
import './Receipt.css'

type ReceiptProps = {
  orderNumber: string
  receipt: OrderReceiptData
  sandboxMode: boolean
  paymentStatus: OrderPaymentStatus
  kitchenStatus: OrderKitchenStatus
}

function isCancelled({
  paymentStatus,
  kitchenStatus,
}: Pick<ReceiptProps, 'paymentStatus' | 'kitchenStatus'>): boolean {
  return paymentStatus === 'perlu_dikembalikan' || kitchenStatus === 'dibatalkan'
}

function ReceiptItemList({ receipt }: { receipt: OrderReceiptData }) {
  return (
    <ol className="receipt-paper__items">
      {receipt.items.map((item, index) => (
        <li key={`${item.productId ?? item.name}-${index}`}>
          <div className="receipt-paper__item-heading">
            <strong>
              {item.quantity} × {item.name}
            </strong>
          </div>
          {item.options.length > 0 ? (
            <p>
              {item.options
                .map((option) => `${option.group}: ${option.choice}`)
                .join(' · ')}
            </p>
          ) : null}
          {item.note ? (
            <p>
              {teks.pages.receipt.note}: {item.note}
            </p>
          ) : null}
          <p>
            {teks.pages.receipt.unitPrice}:{' '}
            {formatRupiah(item.unitTotalRupiah)}
          </p>
          <p>
            {teks.pages.receipt.itemSubtotal}:{' '}
            {formatRupiah(item.subtotalRupiah)}
          </p>
        </li>
      ))}
    </ol>
  )
}

export function ReceiptDetails(props: ReceiptProps) {
  const { orderNumber, receipt, sandboxMode, paymentStatus, kitchenStatus } =
    props
  const cancelled = isCancelled({ paymentStatus, kitchenStatus })

  return (
    <article className="receipt-paper" aria-label={teks.pages.receipt.heading}>
      <header className="receipt-paper__header">
        {receipt.logoUrl ? (
          <img
            src={receipt.logoUrl}
            alt=""
            onError={(event) => {
              event.currentTarget.hidden = true
            }}
          />
        ) : null}
        <h2>{receipt.cafeName}</h2>
        {receipt.address?.trim() ? <p>{receipt.address}</p> : null}
        {receipt.contact?.trim() ? <p>{receipt.contact}</p> : null}
      </header>

      {sandboxMode ? (
        <p className="receipt-paper__sandbox" role="note">
          {teks.pages.receipt.sandboxMarker}
        </p>
      ) : null}

      <dl className="receipt-paper__metadata">
        <div>
          <dt>{teks.pages.receipt.orderNumber}</dt>
          <dd>{orderNumber}</dd>
        </div>
        <div>
          <dt>{teks.pages.receipt.paidAt}</dt>
          <dd>{formatWita(receipt.paidAt)}</dd>
        </div>
        <div>
          <dt>{teks.pages.receipt.customer}</dt>
          <dd>{receipt.customerName}</dd>
        </div>
        <div>
          <dt>{teks.pages.receipt.table}</dt>
          <dd>{receipt.tableLabel}</dd>
        </div>
      </dl>

      <section className="receipt-paper__section">
        <h3>{teks.pages.receipt.items}</h3>
        <ReceiptItemList receipt={receipt} />
      </section>

      <dl className="receipt-paper__totals">
        <div>
          <dt>{teks.pages.cart.subtotal}</dt>
          <dd>{formatRupiah(receipt.subtotalRupiah)}</dd>
        </div>
        {receipt.taxRupiah > 0 ? (
          <div>
            <dt>{teks.pages.cart.tax}</dt>
            <dd>{formatRupiah(receipt.taxRupiah)}</dd>
          </div>
        ) : null}
        {receipt.serviceFeeRupiah > 0 ? (
          <div>
            <dt>{teks.pages.cart.serviceFee}</dt>
            <dd>{formatRupiah(receipt.serviceFeeRupiah)}</dd>
          </div>
        ) : null}
        <div className="receipt-paper__grand-total">
          <dt>{teks.pages.cart.total}</dt>
          <dd>{formatRupiah(receipt.totalRupiah)}</dd>
        </div>
      </dl>

      <dl className="receipt-paper__metadata">
        <div>
          <dt>{teks.pages.cart.paymentTitle}</dt>
          <dd>
            {receipt.paymentMethod === 'qris'
              ? teks.pages.cart.qris
              : teks.pages.cart.cashier}
          </dd>
        </div>
        <div>
          <dt>{teks.pages.receipt.paymentReference}</dt>
          <dd>{receipt.paymentReference ?? teks.pages.receipt.referencePending}</dd>
        </div>
      </dl>

      <p
        className={`receipt-paper__status${cancelled ? ' receipt-paper__status--cancelled' : ''}`}
      >
        {cancelled
          ? teks.pages.receipt.cancelled
          : teks.pages.receipt.paid}
      </p>
      {cancelled ? (
        <p className="receipt-paper__refund">
          {teks.pages.receipt.refundNote}
        </p>
      ) : null}
      <p className="receipt-paper__closing">{teks.pages.receipt.closing}</p>
    </article>
  )
}


