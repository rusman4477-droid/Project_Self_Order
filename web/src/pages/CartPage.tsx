import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Minus, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BottomSheet, Button, EmptyState, ErrorState, Skeleton } from '../components'
import { useCartStore } from '../hooks/useCartStore'
import { useMenuCatalog } from '../hooks/useMenuCatalog'
import { getActiveTables, getPublicCartPreview } from '../services/customerData'
import type { CartPreview } from '../services/customerData'
import { teks } from '../teks/id'
import { getCustomerSession } from '../utils/customerSession'
import { formatRupiah } from '../utils/format'
import './CartPage.css'

type PaymentMethod = 'qris' | 'cash'

export function CartPage() {
  const catalog = useMenuCatalog()
  const products = catalog.status === 'ready' ? catalog.products : []
  const cart = useCartStore(products, catalog.status === 'ready')
  const session = useMemo(() => getCustomerSession(), [])
  const [preview, setPreview] = useState<CartPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const [previewRetryCount, setPreviewRetryCount] = useState(0)
  const [tableInvalid, setTableInvalid] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [confirmation, setConfirmation] = useState<string | null>(null)

  useEffect(() => {
    document.title = `${teks.pages.cart.title} | Makan Kuy`
  }, [])

  useEffect(() => {
    if (!session || catalog.status !== 'ready' || cart.lines.length === 0) {
      return
    }

    let active = true
    void Promise.resolve()
      .then(() => {
        if (active) {
          setPreviewLoading(true)
          setPreviewError(false)
          setTableInvalid(false)
        }
        return Promise.all([
          getPublicCartPreview(
            cart.lines.map((line) => ({
              product_id: line.productId,
              choice_ids: line.options.map((option) => option.choiceId),
              quantity: line.quantity,
              note: line.note,
            })),
          ),
          getActiveTables(),
        ])
      })
      .then(([nextPreview, tables]) => {
        if (!active) return
        setPreview(nextPreview)
        setTableInvalid(!tables.some((table) => table.id === session.tableId))
      })
      .catch(() => {
        if (active) setPreviewError(true)
      })
      .finally(() => {
        if (active) setPreviewLoading(false)
      })

    return () => {
      active = false
    }
  }, [catalog.status, cart.lines, previewRetryCount, session])

  const liveSubtotal = cart.subtotalRupiah
  const taxRupiah =
    preview?.isValid && catalog.status === 'ready' ? preview.taxRupiah : 0
  const serviceFeeRupiah =
    preview?.isValid && catalog.status === 'ready' ? preview.serviceFeeRupiah : 0
  const liveTotal = liveSubtotal + taxRupiah + serviceFeeRupiah
  const canPreview = preview?.isValid && !tableInvalid
  const effectivePaymentMethod =
    paymentMethod ??
    (catalog.status === 'ready'
      ? catalog.cafe.qrisEnabled
        ? 'qris'
        : catalog.cafe.cashEnabled
          ? 'cash'
          : null
      : null)

  async function confirmWithoutSending() {
    if (processing || !canPreview || !effectivePaymentMethod) return
    setProcessing(true)
    setConfirmation(null)
    await new Promise((resolve) => window.setTimeout(resolve, 350))
    setProcessing(false)
    setSummaryOpen(false)
    setConfirmation(
      'Ringkasan sudah diperiksa. Pengiriman pesanan sungguhan tersambung pada tahap berikutnya.',
    )
  }

  if (catalog.status === 'loading') {
    return (
      <main className="cart-page" aria-busy="true">
        <h1 className="sr-only">{teks.pages.cart.heading}</h1>
        <Skeleton height="3rem" />
        <Skeleton height="8rem" />
        <Skeleton height="12rem" />
      </main>
    )
  }

  if (catalog.status === 'error') {
    return (
      <main className="cart-page">
        <h1>{teks.pages.cart.heading}</h1>
        <ErrorState
          title={teks.pages.menu.loadErrorTitle}
          description={teks.pages.menu.loadErrorDescription}
          onRetry={catalog.retry}
        />
      </main>
    )
  }

  if (catalog.status === 'missing') {
    return (
      <main className="cart-page">
        <h1>{teks.pages.cart.heading}</h1>
        <EmptyState
          title={teks.pages.menu.missingCafeTitle}
          description={teks.pages.menu.missingCafeDescription}
          action={
            <Button variant="secondary" onClick={catalog.retry}>
              {teks.ui.retry}
            </Button>
          }
        />
      </main>
    )
  }

  if (cart.lines.length === 0) {
    return (
      <main className="cart-page">
        <header className="cart-header">
          <Link className="cart-header__back" to="/menu">
            <ArrowLeft aria-hidden="true" size={18} />
            {teks.pages.cart.backToMenu}
          </Link>
          <h1>{teks.pages.cart.heading}</h1>
        </header>
        <EmptyState
          title={teks.pages.cart.emptyTitle}
          description={teks.pages.cart.emptyDescription}
          action={
            <Link className="ui-button ui-button--primary" to="/menu">
              {teks.pages.cart.backToMenu}
            </Link>
          }
        />
      </main>
    )
  }

  const mainButtonLabel =
    effectivePaymentMethod === 'qris'
      ? teks.pages.cart.qrisButton
      : effectivePaymentMethod === 'cash'
        ? teks.pages.cart.cashierButton
        : teks.pages.cart.confirm

  return (
    <main className="cart-page">
      <header className="cart-header">
        <Link className="cart-header__back" to="/menu">
          <ArrowLeft aria-hidden="true" size={18} />
          {teks.pages.cart.backToMenu}
        </Link>
        <h1>{teks.pages.cart.heading}</h1>
      </header>

      {confirmation ? (
        <p className="cart-confirmation" role="status">
          {confirmation}
        </p>
      ) : null}

      {previewLoading ? (
        <p className="cart-check-status" role="status">
          {teks.pages.cart.previewLoading}
        </p>
      ) : null}
      {previewError ? (
        <ErrorState
          title={teks.pages.cart.previewLoading}
          description={teks.pages.cart.previewError}
          onRetry={() => setPreviewRetryCount((count) => count + 1)}
        />
      ) : null}
      {preview && !preview.isValid ? (
        <p className="cart-preview-error" role="alert">
          {preview.issueMessage}
        </p>
      ) : null}
      {tableInvalid ? (
        <p className="cart-preview-error" role="alert">
          Meja yang tersimpan sudah tidak aktif. Pilih meja lain dari katalog.
        </p>
      ) : null}

      <section className="cart-session" aria-labelledby="cart-session-title">
        <div>
          <h2 id="cart-session-title">{teks.pages.cart.sessionTitle}</h2>
          {session ? (
            <p>
              <strong>{teks.pages.cart.sessionName}:</strong> {session.name}
              <br />
              <strong>{teks.pages.cart.sessionTable}:</strong> {session.tableLabel}
            </p>
          ) : null}
          <p className="cart-session__lock">{teks.pages.cart.tableLocked}</p>
          <p>{teks.pages.cart.wrongTable}</p>
        </div>
        <Link className="cart-session__change" to="/menu">
          {teks.pages.cart.changeSession}
        </Link>
      </section>

      <section className="cart-lines" aria-label={teks.pages.cart.heading}>
        {cart.lines.map((line) => (
          <article className="cart-line" key={line.key}>
            <div className="cart-line__main">
              <h2>{line.name}</h2>
              {line.options.length > 0 ? (
                <p className="cart-line__options">
                  {line.options
                    .map((option) => `${option.groupName}: ${option.choiceName}`)
                    .join(' · ')}
                </p>
              ) : null}
              {line.note ? (
                <p className="cart-line__note">Catatan: {line.note}</p>
              ) : null}
              <p className="cart-line__unit">
                Harga satuan {formatRupiah(line.unitPriceRupiah)}
              </p>
            </div>
            <div className="cart-line__actions">
              <strong>{formatRupiah(line.unitPriceRupiah * line.quantity)}</strong>
              <div className="cart-stepper" aria-label={line.name}>
                <button
                  type="button"
                  aria-label={teks.pages.cart.decrementItem(line.name)}
                  onClick={() => cart.decrementLine(line.key)}
                  disabled={!cart.initialized}
                >
                  <Minus aria-hidden="true" size={18} />
                </button>
                <span aria-live="polite">{line.quantity}</span>
                <button
                  type="button"
                  aria-label={teks.pages.cart.incrementItem(line.name)}
                  onClick={() => cart.incrementLine(line.key)}
                  disabled={!cart.initialized}
                >
                  <Plus aria-hidden="true" size={18} />
                </button>
              </div>
              <button
                className="cart-line__remove"
                type="button"
                onClick={() => cart.removeLine(line.key)}
              >
                <Trash2 aria-hidden="true" size={17} />
                {teks.pages.cart.removeItem}
              </button>
            </div>
          </article>
        ))}
      </section>

      <section className="cart-breakdown" aria-label="Rincian biaya">
        <dl>
          <div>
            <dt>{teks.pages.cart.subtotal}</dt>
            <dd>{formatRupiah(liveSubtotal)}</dd>
          </div>
          {taxRupiah > 0 ? (
            <div>
              <dt>{teks.pages.cart.tax}</dt>
              <dd>{formatRupiah(taxRupiah)}</dd>
            </div>
          ) : null}
          {serviceFeeRupiah > 0 ? (
            <div>
              <dt>{teks.pages.cart.serviceFee}</dt>
              <dd>{formatRupiah(serviceFeeRupiah)}</dd>
            </div>
          ) : null}
          <div className="cart-breakdown__total">
            <dt>{teks.pages.cart.total}</dt>
            <dd>{formatRupiah(liveTotal)}</dd>
          </div>
        </dl>
      </section>

      <section className="cart-payment" aria-labelledby="cart-payment-title">
        <h2 id="cart-payment-title">{teks.pages.cart.paymentTitle}</h2>
        {catalog.cafe.qrisEnabled || catalog.cafe.cashEnabled ? (
          <>
            {catalog.cafe.qrisEnabled ? (
              <label className="cart-payment__option">
                <input
                  type="radio"
                  name="payment"
                  checked={effectivePaymentMethod === 'qris'}
                  onChange={() => setPaymentMethod('qris')}
                />
                <span>
                  <strong>{teks.pages.cart.qris}</strong>
                  <small>{teks.pages.cart.qrisDescription}</small>
                </span>
              </label>
            ) : null}
            {catalog.cafe.cashEnabled ? (
              <label className="cart-payment__option">
                <input
                  type="radio"
                  name="payment"
                  checked={effectivePaymentMethod === 'cash'}
                  onChange={() => setPaymentMethod('cash')}
                />
                <span>
                  <strong>{teks.pages.cart.cashier}</strong>
                  <small>{teks.pages.cart.cashierDescription}</small>
                </span>
              </label>
            ) : null}
            <p className="cart-payment__pay-first">{teks.pages.cart.payFirst}</p>
          </>
        ) : (
          <p className="cart-preview-error" role="alert">
            {teks.pages.cart.noPayment}
          </p>
        )}
      </section>

      <Button
        type="button"
        loading={processing}
        disabled={
          processing ||
          previewLoading ||
          !canPreview ||
          !effectivePaymentMethod ||
          (!catalog.cafe.qrisEnabled && !catalog.cafe.cashEnabled)
        }
        onClick={() => setSummaryOpen(true)}
      >
        {processing ? teks.pages.cart.processing : mainButtonLabel}
      </Button>

      <BottomSheet
        open={summaryOpen}
        title={teks.pages.cart.summaryTitle}
        onClose={() => setSummaryOpen(false)}
      >
        <div className="cart-summary">
          <p>{session ? `${session.name} · ${session.tableLabel}` : ''}</p>
          <p>{teks.pages.cart.summaryItemCount(cart.itemCount)}</p>
          <p>
            {effectivePaymentMethod === 'qris'
              ? teks.pages.cart.qris
              : teks.pages.cart.cashier}
          </p>
          <dl>
            <div>
              <dt>{teks.pages.cart.subtotal}</dt>
              <dd>{formatRupiah(liveSubtotal)}</dd>
            </div>
            {taxRupiah > 0 ? (
              <div>
                <dt>{teks.pages.cart.tax}</dt>
                <dd>{formatRupiah(taxRupiah)}</dd>
              </div>
            ) : null}
            {serviceFeeRupiah > 0 ? (
              <div>
                <dt>{teks.pages.cart.serviceFee}</dt>
                <dd>{formatRupiah(serviceFeeRupiah)}</dd>
              </div>
            ) : null}
            <div className="cart-breakdown__total">
              <dt>{teks.pages.cart.total}</dt>
              <dd>{formatRupiah(liveTotal)}</dd>
            </div>
          </dl>
          <Button
            type="button"
            loading={processing}
            disabled={processing}
            onClick={() => void confirmWithoutSending()}
          >
            {processing ? teks.pages.cart.processing : teks.pages.cart.confirm}
          </Button>
        </div>
      </BottomSheet>
    </main>
  )
}
