import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  ChefHat,
  CircleCheck,
  Clock3,
  PackageCheck,
  XCircle,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button, ErrorState, Skeleton, Spinner } from '../components'
import { CustomerFeedbackPanel } from '../components/CustomerFeedbackPanel'
import { ReceiptDetails } from '../components/Receipt'
import {
  checkCustomerPaymentStatus,
  createQrisPayment,
  dismissCustomerFeedbackPrompt,
  getCustomerFeedbackPrompt,
  getCustomerOrder,
  isOrderToken,
  OrderRequestError,
  submitCustomerFeedback,
  switchCustomerOrderToCashier,
  createCustomerWaiterCall,
} from '../services/orderData'
import type {
  CustomerOrder,
  OrderItemSnapshot,
  OrderKitchenStatus,
} from '../services/orderData'
import {
  getPublicCafeInfo,
  getPublicMenu,
  getPublicProductOptions,
} from '../services/customerData'
import type { CartLineItem, CartOptionSelection } from '../utils/cartStore'
import { cartLineKey, saveCart } from '../utils/cartStore'
import { teks } from '../teks/id'
import { saveActiveOrderToken, removeActiveOrderToken } from '../utils/activeOrder'
import { saveCustomerSession } from '../utils/customerSession'
import {
  readFeedbackPromptMarker,
  saveFeedbackPromptMarker,
} from '../utils/feedbackPrompt'
import { formatRupiah, formatWita } from '../utils/format'
import './StatusPage.css'

const ORDER_POLL_INTERVAL = 5_000
const PAYMENT_CHECK_INTERVAL = 10_000

type LoadState = 'loading' | 'ready' | 'error' | 'invalid'
type FeedbackPromptUiState =
  'idle' | 'loading' | 'open' | 'closed' | 'submitted' | 'error'

function isTerminalOrder(order: CustomerOrder): boolean {
  return (
    order.paymentStatus === 'kedaluwarsa' ||
    order.paymentStatus === 'gagal' ||
    order.paymentStatus === 'dibatalkan' ||
    order.paymentStatus === 'perlu_dikembalikan' ||
    order.kitchenStatus === 'dibatalkan' ||
    order.kitchenStatus === 'selesai'
  )
}

function isCancellation(order: CustomerOrder): boolean {
  return (
    order.paymentStatus === 'dibatalkan' ||
    order.paymentStatus === 'perlu_dikembalikan' ||
    order.kitchenStatus === 'dibatalkan'
  )
}

function paymentLabel(order: CustomerOrder): string {
  return teks.pages.status.statusLabels[order.paymentStatus]
}

function progressIndex(kitchenStatus: OrderKitchenStatus): number {
  switch (kitchenStatus) {
    case 'baru':
      return 1
    case 'sedang_disiapkan':
      return 2
    case 'siap':
      return 3
    case 'selesai':
      return 4
    default:
      return 0
  }
}

function formatCountdown(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0')
  const seconds = (totalSeconds % 60).toString().padStart(2, '0')
  return `${minutes}:${seconds}`
}

function InvalidStatusLink() {
  useEffect(() => {
    document.title = `${teks.pages.invalid.title} | Makan Kuy`
  }, [])

  return (
    <main className="status-page">
      <section className="status-invalid" aria-labelledby="status-title">
        <h1 id="status-title">{teks.pages.invalid.heading}</h1>
        <p>{teks.pages.status.invalidToken}</p>
        <Link className="ui-button ui-button--primary" to="/">
          {teks.homeLink}
        </Link>
      </section>
    </main>
  )
}

function StatusProgress({ order }: { order: CustomerOrder }) {
  const readyLabel =
    order.fulfillmentMode === 'counter'
      ? teks.pages.status.readyCounter
      : teks.pages.status.readyDelivery
  const currentStep =
    order.kitchenStatus === null && order.paymentStatus !== 'menunggu_pembayaran'
      ? -1
      : progressIndex(order.kitchenStatus)
  const steps = [
    { label: teks.pages.status.paymentPending, Icon: Clock3 },
    { label: teks.pages.status.accepted, Icon: CircleCheck },
    { label: teks.pages.status.preparing, Icon: ChefHat },
    { label: readyLabel, Icon: PackageCheck },
    { label: teks.pages.status.completed, Icon: CheckCircle2 },
  ]

  return (
    <section className="status-progress" aria-labelledby="status-progress-title">
      <h2 id="status-progress-title">{teks.pages.status.kitchenProgress}</h2>
      <ol className="status-progress__steps">
        {steps.map(({ label, Icon }, index) => {
          const complete = index < currentStep
          const current = index === currentStep
          return (
            <li
              className={[
                'status-progress__step',
                complete ? 'status-progress__step--complete' : '',
                current ? 'status-progress__step--current' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              key={label}
              aria-current={current ? 'step' : undefined}
            >
              <span className="status-progress__icon" aria-hidden="true">
                <Icon size={20} strokeWidth={2} />
              </span>
              <span>{label}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function lineFromSnapshot(
  item: OrderItemSnapshot,
  product: Awaited<ReturnType<typeof getPublicMenu>>['products'][number],
  selectedOptions: CartOptionSelection[],
): CartLineItem {
  return {
    key: cartLineKey(product.id, selectedOptions, item.note ?? ''),
    productId: product.id,
    name: product.name,
    categoryName: product.categoryName,
    unitPriceRupiah:
      product.priceRupiah +
      selectedOptions.reduce((total, option) => total + option.priceDeltaRupiah, 0),
    quantity: item.quantity,
    options: selectedOptions,
    note: item.note ?? '',
    imagePath: product.imagePath,
  }
}

export function StatusPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [order, setOrder] = useState<CustomerOrder | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [serverError, setServerError] = useState<string | null>(null)
  const [qrisError, setQrisError] = useState<string | null>(null)
  const [qrisLoading, setQrisLoading] = useState(false)
  const [qrImageFailedUrl, setQrImageFailedUrl] = useState<string | null>(null)
  const [switchingPayment, setSwitchingPayment] = useState(false)
  const [reordering, setReordering] = useState(false)
  const [reorderError, setReorderError] = useState<string | null>(null)
  const [waiterCallBusy, setWaiterCallBusy] = useState(false)
  const [waiterCallError, setWaiterCallError] = useState<string | null>(null)
  const [waiterCallOutcome, setWaiterCallOutcome] = useState<
    'idle' | 'created' | 'already_active' | 'cooldown'
  >('idle')
  const [waiterCooldownUntil, setWaiterCooldownUntil] = useState<number | null>(null)
  const [feedbackPromptState, setFeedbackPromptState] =
    useState<FeedbackPromptUiState>('idle')
  const [feedbackPromptError, setFeedbackPromptError] = useState<string | null>(null)
  const [feedbackDismissError, setFeedbackDismissError] = useState(false)
  const [feedbackMapsUrl, setFeedbackMapsUrl] = useState<string | null>(null)
  const [feedbackMapsLoading, setFeedbackMapsLoading] = useState(false)
  const [feedbackMapsError, setFeedbackMapsError] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const qrisRequestRef = useRef(false)
  const paymentCheckRef = useRef(false)
  const activeTokenStateRef = useRef<boolean | null>(null)
  const feedbackPromptRequestTokenRef = useRef<string | null>(null)
  const feedbackPromptCheckedTokenRef = useRef<string | null>(null)
  const orderPaymentMethod = order?.paymentMethod
  const orderPaymentStatus = order?.paymentStatus
  const orderAttemptStatus = order?.latestAttemptStatus
  const orderQrCodeUrl = order?.qrCodeUrl

  useEffect(() => {
    document.title = `${teks.pages.status.title} | Makan Kuy`
  }, [])

  const refreshOrder = useCallback(async () => {
    if (!isOrderToken(token)) return

    try {
      const nextOrder = await getCustomerOrder(token)
      setOrder(nextOrder)
      setLoadState('ready')
      setServerError(null)
      const active = !isTerminalOrder(nextOrder)
      if (activeTokenStateRef.current !== active) {
        if (active) saveActiveOrderToken(token)
        else removeActiveOrderToken(token)
        activeTokenStateRef.current = active
      }
    } catch (error) {
      if (error instanceof OrderRequestError && error.code === 'ORDER_NOT_FOUND') {
        setLoadState('invalid')
        return
      }
      setServerError(
        error instanceof Error ? error.message : teks.pages.status.loadErrorDescription,
      )
      setLoadState((current) => (current === 'ready' ? current : 'error'))
    }
  }, [token])

  const loadFeedbackMaps = useCallback(async () => {
    setFeedbackMapsLoading(true)
    setFeedbackMapsError(false)
    try {
      const cafe = await getPublicCafeInfo()
      setFeedbackMapsUrl(cafe?.googleMapsUrl ?? null)
    } catch {
      setFeedbackMapsUrl(null)
      setFeedbackMapsError(true)
    } finally {
      setFeedbackMapsLoading(false)
    }
  }, [])

  const persistFeedbackPromptDismissal = useCallback(async () => {
    let browserMarkerFailed = false
    try {
      saveFeedbackPromptMarker(token, 'dismissal-pending')
    } catch {
      browserMarkerFailed = true
    }

    await dismissCustomerFeedbackPrompt(token)

    try {
      saveFeedbackPromptMarker(token, 'dismissed')
    } catch {
      browserMarkerFailed = true
    }
    if (browserMarkerFailed) {
      throw new Error(teks.pages.status.feedbackDismissError)
    }
  }, [token])

  const loadFeedbackPrompt = useCallback(async () => {
    if (
      !isOrderToken(token) ||
      feedbackPromptRequestTokenRef.current === token ||
      feedbackPromptCheckedTokenRef.current === token
    ) {
      return
    }
    feedbackPromptRequestTokenRef.current = token
    feedbackPromptCheckedTokenRef.current = token
    try {
      let marker = await Promise.resolve().then(() => readFeedbackPromptMarker(token))
      if (marker === 'dismissal-pending') {
        setFeedbackPromptState('loading')
        await persistFeedbackPromptDismissal()
        marker = 'dismissed'
      }

      setFeedbackPromptState('loading')
      const prompt = await getCustomerFeedbackPrompt(token)
      if (prompt.feedbackSubmitted) {
        setFeedbackPromptState('submitted')
        try {
          saveFeedbackPromptMarker(token, 'submitted')
        } catch {
          setFeedbackPromptError(teks.pages.status.feedbackBrowserMarkerError)
        }
        return
      }
      if (!prompt.showPrompt) {
        setFeedbackPromptState('closed')
        return
      }

      if (marker === 'dismissed') {
        saveFeedbackPromptMarker(token, 'reopened')
      } else if (marker !== 'reopened') {
        saveFeedbackPromptMarker(token, 'shown')
      }
      setFeedbackPromptState('open')
      void loadFeedbackMaps()
    } catch {
      feedbackPromptCheckedTokenRef.current = null
      setFeedbackPromptError(teks.pages.status.feedbackPromptLoadError)
      setFeedbackPromptState('error')
    } finally {
      if (feedbackPromptRequestTokenRef.current === token) {
        feedbackPromptRequestTokenRef.current = null
      }
    }
  }, [loadFeedbackMaps, persistFeedbackPromptDismissal, token])

  useEffect(() => {
    if (order?.kitchenStatus !== 'selesai') return

    const timer = window.setTimeout(() => {
      void loadFeedbackPrompt()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadFeedbackPrompt, order?.kitchenStatus])

  useEffect(() => {
    if (!isOrderToken(token)) return

    let active = true
    let inFlight = false
    const refresh = async () => {
      if (inFlight) return
      inFlight = true
      await refreshOrder()
      inFlight = false
    }

    void refresh()
    const interval = window.setInterval(() => {
      if (active) void refresh()
    }, ORDER_POLL_INTERVAL)

    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [refreshOrder, retryCount, token])

  useEffect(() => {
    if (orderPaymentStatus !== 'menunggu_pembayaran') return
    const interval = window.setInterval(() => setNow(Date.now()), 1_000)
    return () => window.clearInterval(interval)
  }, [orderPaymentStatus])

  useEffect(() => {
    if (waiterCooldownUntil === null) return

    const remaining = Math.max(0, waiterCooldownUntil - Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 1_000)
    const timeout = window.setTimeout(() => {
      setNow(Date.now())
      setWaiterCooldownUntil(null)
      setWaiterCallOutcome((outcome) => (outcome === 'cooldown' ? 'idle' : outcome))
    }, remaining)

    return () => {
      window.clearInterval(interval)
      window.clearTimeout(timeout)
    }
  }, [waiterCooldownUntil])

  const startQrisPayment = useCallback(async () => {
    if (qrisRequestRef.current || !isOrderToken(token)) return
    qrisRequestRef.current = true
    setQrisLoading(true)
    setQrisError(null)
    try {
      await createQrisPayment(token)
      await refreshOrder()
    } catch (error) {
      setQrisError(
        error instanceof Error ? error.message : teks.pages.status.qrisLoadError,
      )
    } finally {
      qrisRequestRef.current = false
      setQrisLoading(false)
    }
  }, [refreshOrder, token])

  useEffect(() => {
    if (
      orderPaymentMethod !== 'qris' ||
      orderPaymentStatus !== 'menunggu_pembayaran' ||
      orderQrCodeUrl ||
      orderAttemptStatus !== null ||
      qrisRequestRef.current
    ) {
      return
    }
    void startQrisPayment()
  }, [
    orderAttemptStatus,
    orderPaymentMethod,
    orderPaymentStatus,
    orderQrCodeUrl,
    startQrisPayment,
  ])

  useEffect(() => {
    if (
      orderPaymentMethod !== 'qris' ||
      orderPaymentStatus !== 'menunggu_pembayaran' ||
      orderAttemptStatus !== 'menunggu_pembayaran' ||
      !orderQrCodeUrl
    ) {
      return
    }

    let active = true
    const check = async () => {
      if (paymentCheckRef.current) return
      paymentCheckRef.current = true
      try {
        await checkCustomerPaymentStatus(token)
        if (active) setServerError(null)
      } catch (error) {
        if (
          active &&
          (!(error instanceof OrderRequestError) || error.code !== 'RATE_LIMITED')
        ) {
          setServerError(teks.pages.status.paymentVerifying)
        }
      } finally {
        paymentCheckRef.current = false
      }
    }

    void check()
    const interval = window.setInterval(() => {
      if (active) void check()
    }, PAYMENT_CHECK_INTERVAL)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [
    orderAttemptStatus,
    orderPaymentMethod,
    orderPaymentStatus,
    orderQrCodeUrl,
    token,
  ])

  async function handleSwitchToCashier() {
    if (!order || switchingPayment) return
    setSwitchingPayment(true)
    setServerError(null)
    try {
      await switchCustomerOrderToCashier(token)
      await refreshOrder()
    } catch (error) {
      setServerError(
        error instanceof OrderRequestError && error.code === 'ATTEMPT_IN_PROGRESS'
          ? teks.pages.status.switchBlocked
          : error instanceof Error
            ? error.message
            : teks.pages.status.loadErrorDescription,
      )
    } finally {
      setSwitchingPayment(false)
    }
  }

  async function handleCallWaiter() {
    if (waiterCallBusy || !isOrderToken(token)) return
    setWaiterCallBusy(true)
    setWaiterCallError(null)
    setWaiterCallOutcome('idle')
    try {
      const result = await createCustomerWaiterCall(token)
      setWaiterCallOutcome(result.outcome)
      if (result.outcome === 'created' || result.outcome === 'cooldown') {
        setWaiterCooldownUntil(Date.now() + result.retryAfterSeconds * 1_000)
        setNow(Date.now())
      }
    } catch (error) {
      setWaiterCallError(
        error instanceof OrderRequestError && error.code === 'ORDER_NOT_ACTIVE'
          ? teks.pages.status.callWaiterInactive
          : error instanceof Error
            ? error.message
            : teks.pages.status.callWaiterError,
      )
    } finally {
      setWaiterCallBusy(false)
    }
  }

  async function handleDismissFeedbackPrompt() {
    setFeedbackPromptState('closed')
    setFeedbackDismissError(false)
    try {
      await persistFeedbackPromptDismissal()
    } catch {
      setFeedbackDismissError(true)
    }
  }

  async function handleSubmitFeedback(rating: number, comment: string) {
    await submitCustomerFeedback(token, rating, comment)
  }

  function handleFeedbackSubmitted() {
    try {
      saveFeedbackPromptMarker(token, 'submitted')
    } catch {
      setFeedbackPromptError(teks.pages.status.feedbackBrowserMarkerError)
    }
  }

  async function handleReorder() {
    if (!order || reordering) return
    setReordering(true)
    setReorderError(null)
    try {
      const menu = await getPublicMenu()
      const productsById = new Map(
        menu.products.map((product) => [product.id, product]),
      )
      const optionGroupsByProduct = new Map<
        string,
        Awaited<ReturnType<typeof getPublicProductOptions>>
      >()
      const lines: CartLineItem[] = []

      for (const item of order.items) {
        if (!item.productId) throw new Error(teks.pages.status.reorderUnavailable)
        const product = productsById.get(item.productId)
        if (!product || !product.isAvailable) {
          throw new Error(teks.pages.status.reorderUnavailable)
        }

        let optionGroups = optionGroupsByProduct.get(product.id)
        if (!optionGroups && product.hasOptionGroups) {
          optionGroups = await getPublicProductOptions(product.id)
          optionGroupsByProduct.set(product.id, optionGroups)
        }

        const selections: CartOptionSelection[] = item.options.map((snapshot) => {
          const group = optionGroups?.find(
            (candidate) => candidate.name === snapshot.group,
          )
          const choice = group?.choices.find(
            (candidate) => candidate.name === snapshot.choice,
          )
          if (!group || !choice) {
            throw new Error(teks.pages.status.reorderUnavailable)
          }
          return {
            groupId: group.id,
            choiceId: choice.id,
            groupName: group.name,
            choiceName: choice.name,
            priceDeltaRupiah: choice.priceDeltaRupiah,
          }
        })
        const line = lineFromSnapshot(item, product, selections)
        const existing = lines.findIndex((candidate) => candidate.key === line.key)
        if (existing < 0) lines.push(line)
        else
          lines[existing] = {
            ...line,
            quantity: lines[existing].quantity + line.quantity,
          }
      }

      if (lines.length === 0) throw new Error(teks.pages.status.reorderUnavailable)
      saveCustomerSession({
        name: order.customerName,
        tableId: order.tableId,
        tableLabel: order.tableLabel,
      })
      saveCart(lines)
      navigate('/keranjang')
    } catch (error) {
      setReorderError(
        error instanceof Error ? error.message : teks.pages.status.reorderError,
      )
    } finally {
      setReordering(false)
    }
  }

  if (!isOrderToken(token) || loadState === 'invalid') return <InvalidStatusLink />

  if (loadState === 'error') {
    return (
      <main className="status-page">
        <h1>{teks.pages.status.heading}</h1>
        <ErrorState
          title={teks.pages.status.loadErrorTitle}
          description={serverError ?? teks.pages.status.loadErrorDescription}
          onRetry={() => {
            setLoadState('loading')
            setRetryCount((count) => count + 1)
          }}
        />
      </main>
    )
  }

  if (loadState === 'loading' || !order) {
    return (
      <main className="status-page" aria-busy="true">
        <h1>{teks.pages.status.heading}</h1>
        <p className="status-loading">
          <Spinner label={teks.pages.status.loading} />
        </p>
        <Skeleton height="5rem" />
        <Skeleton height="12rem" />
      </main>
    )
  }

  const remainingMs = Date.parse(order.expiresAt) - now
  const isPending = order.paymentStatus === 'menunggu_pembayaran'
  const isExpired = order.paymentStatus === 'kedaluwarsa'
  const isCancelled = isCancellation(order)
  const waiterCooldownSeconds =
    waiterCooldownUntil === null
      ? 0
      : Math.max(0, Math.ceil((waiterCooldownUntil - now) / 1_000))
  const canRetryQris =
    isPending &&
    order.paymentMethod === 'qris' &&
    order.latestAttemptStatus !== 'menunggu_pembayaran' &&
    remainingMs > 0
  const canSwitchToCashier = canRetryQris && order.cashEnabled && !switchingPayment

  return (
    <main className="status-page">
      <header className="status-header">
        <Link className="status-header__back" to="/">
          {teks.homeLink}
        </Link>
        <h1>{teks.pages.status.heading}</h1>
      </header>

      <section className="status-order" aria-label={teks.pages.status.orderNumber}>
        <div>
          <span>{teks.pages.status.orderNumber}</span>
          <strong>{order.orderNumber}</strong>
        </div>
        <div>
          <span>{teks.pages.status.paymentStatus}</span>
          <strong>{paymentLabel(order)}</strong>
        </div>
        <div>
          <span>{teks.pages.status.paymentMethod}</span>
          <strong>
            {order.paymentMethod === 'qris'
              ? teks.pages.cart.qris
              : teks.pages.cart.cashier}
          </strong>
        </div>
        <div className="status-order__total">
          <span>{teks.pages.status.total}</span>
          <strong>{formatRupiah(order.totalRupiah)}</strong>
        </div>
      </section>

      {!isTerminalOrder(order) ? (
        <section
          className="status-waiter-call"
          aria-labelledby="status-waiter-call-title"
        >
          <div>
            <h2 id="status-waiter-call-title">{teks.pages.status.callWaiterTitle}</h2>
            <p>{teks.pages.status.callWaiterDescription}</p>
          </div>
          <Button
            type="button"
            disabled={waiterCallBusy || waiterCooldownSeconds > 0}
            aria-busy={waiterCallBusy}
            onClick={() => void handleCallWaiter()}
          >
            {waiterCallBusy
              ? teks.pages.status.callWaiterSending
              : teks.pages.status.callWaiter}
          </Button>
          {waiterCallOutcome === 'created' ? (
            <p className="status-waiter-call__message" role="status" aria-live="polite">
              {waiterCooldownSeconds > 0
                ? teks.pages.status.callWaiterSentCooldown(
                    formatCountdown(waiterCooldownSeconds * 1_000),
                  )
                : teks.pages.status.callWaiterSent}
            </p>
          ) : waiterCallOutcome === 'already_active' ? (
            <p className="status-waiter-call__message" role="status" aria-live="polite">
              {teks.pages.status.callWaiterAlreadyActive}
            </p>
          ) : waiterCallOutcome === 'cooldown' ? (
            <p className="status-waiter-call__message" role="status" aria-live="polite">
              {teks.pages.status.callWaiterCooldown(
                formatCountdown(waiterCooldownSeconds * 1_000),
              )}
            </p>
          ) : null}
          {waiterCallError ? (
            <p className="status-inline-error" role="alert">
              {waiterCallError}
            </p>
          ) : null}
        </section>
      ) : null}

      {serverError && loadState === 'ready' ? (
        <p className="status-notice status-notice--warning" role="status">
          {serverError}
        </p>
      ) : null}

      {isPending ? (
        <section className="status-countdown" aria-live="polite">
          <div>
            <h2>{teks.pages.status.countdown}</h2>
            <p>
              {remainingMs > 0
                ? teks.pages.status.expiresIn(formatCountdown(remainingMs))
                : teks.pages.status.expired}
            </p>
            <small>{formatWita(order.expiresAt)}</small>
          </div>
          <Clock3 aria-hidden="true" size={24} />
        </section>
      ) : null}

      {isCancelled ? (
        <section className="status-notice status-notice--danger" role="status">
          <XCircle aria-hidden="true" size={22} />
          <div>
            <h2>{teks.pages.status.cancelled}</h2>
            {order.cancelReason ? (
              <p>
                <strong>{teks.pages.status.cancellationReason}:</strong>{' '}
                {teks.pages.status.cancellationReasons[order.cancelReason]}
              </p>
            ) : null}
            {order.cancelNote ? (
              <p>
                <strong>{teks.pages.status.cancellationNote}:</strong>{' '}
                {order.cancelNote}
              </p>
            ) : null}
            <p>{teks.pages.status.cancelledNext}</p>
          </div>
        </section>
      ) : isExpired ? (
        <section className="status-notice status-notice--warning" role="status">
          <Clock3 aria-hidden="true" size={22} />
          <div>
            <h2>{teks.pages.status.expiredTitle}</h2>
            <p>{teks.pages.status.expiredDescription}</p>
            <Button
              type="button"
              loading={reordering}
              disabled={reordering}
              onClick={() => void handleReorder()}
            >
              {teks.pages.status.reorder}
            </Button>
            {reorderError ? (
              <p className="status-inline-error" role="alert">
                {reorderError}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      {order.paidAt !== null && order.receipt ? (
        <section className="status-receipt" aria-labelledby="status-receipt-title">
          <h2 id="status-receipt-title">{teks.pages.receipt.heading}</h2>
          <ReceiptDetails
            orderNumber={order.orderNumber}
            receipt={order.receipt}
            sandboxMode={order.sandboxMode}
            paymentStatus={order.paymentStatus}
            kitchenStatus={order.kitchenStatus}
          />
          <Link className="ui-button ui-button--secondary" to={`/status/${token}/nota`}>
            {teks.pages.receipt.openReceipt}
          </Link>
        </section>
      ) : order.paidAt !== null ? (
        <p className="status-notice status-notice--warning" role="status">
          {teks.pages.receipt.verifying}
        </p>
      ) : null}

      {!isCancelled ? <StatusProgress order={order} /> : null}

      {isPending && order.paymentMethod === 'qris' ? (
        <section className="status-payment" aria-labelledby="status-payment-title">
          <div className="status-payment__header">
            <h2 id="status-payment-title">{teks.pages.status.qrisTitle}</h2>
            <p>{teks.pages.status.qrisInstructions}</p>
          </div>
          {order.qrCodeUrl && qrImageFailedUrl !== order.qrCodeUrl ? (
            <img
              className="status-payment__qr"
              src={order.qrCodeUrl}
              alt={`${teks.pages.status.qrisTitle}, ${order.orderNumber}`}
              referrerPolicy="no-referrer"
              onError={() => setQrImageFailedUrl(order.qrCodeUrl)}
            />
          ) : order.qrCodeUrl && qrImageFailedUrl === order.qrCodeUrl ? (
            <div className="status-payment__retry">
              <p className="status-inline-error" role="alert">
                {teks.pages.status.qrisImageError}
              </p>
              <a
                className="ui-button ui-button--secondary"
                href={order.qrCodeUrl}
                target="_blank"
                rel="noreferrer"
              >
                {teks.pages.status.openQris}
              </a>
            </div>
          ) : qrisLoading ? (
            <Spinner label={teks.pages.status.loading} />
          ) : order.latestAttemptStatus === 'menunggu_pembayaran' ? (
            <p className="status-notice status-notice--warning" role="status">
              {teks.pages.status.paymentVerifying}
            </p>
          ) : (
            <div className="status-payment__retry">
              <p className="status-inline-error" role="alert">
                {qrisError ??
                  (order.latestAttemptStatus
                    ? teks.pages.status.paymentFailed
                    : teks.pages.status.qrisLoadError)}
              </p>
              <Button
                type="button"
                loading={qrisLoading}
                disabled={qrisLoading || remainingMs <= 0}
                onClick={() => void startQrisPayment()}
              >
                {teks.pages.status.retryQris}
              </Button>
            </div>
          )}
          {order.qrCodeUrl &&
          isPending &&
          order.latestAttemptStatus === 'menunggu_pembayaran' ? (
            <p className="status-payment__verify" role="status">
              <Spinner label={teks.pages.status.paymentVerifying} />
            </p>
          ) : null}
          {canSwitchToCashier ? (
            <Button
              type="button"
              variant="secondary"
              loading={switchingPayment}
              disabled={switchingPayment}
              onClick={() => void handleSwitchToCashier()}
            >
              {teks.pages.status.switchCashier}
            </Button>
          ) : null}
        </section>
      ) : null}

      {isPending && order.paymentMethod === 'kasir' ? (
        <section className="status-payment" aria-labelledby="status-payment-title">
          <h2 id="status-payment-title">{teks.pages.status.cashierTitle}</h2>
          <p>{teks.pages.status.cashierInstructions}</p>
        </section>
      ) : null}

      {order.paymentStatus === 'gagal' ? (
        <section className="status-notice status-notice--danger" role="status">
          <XCircle aria-hidden="true" size={22} />
          <div>
            <h2>{teks.pages.status.paymentFailed}</h2>
            <p>{teks.pages.status.paymentFailedOrder}</p>
            <Link className="ui-button ui-button--secondary" to="/menu">
              {teks.pages.status.home}
            </Link>
          </div>
        </section>
      ) : null}

      {feedbackPromptState === 'loading' ? (
        <p className="status-feedback__notice" role="status">
          <Spinner label={teks.pages.status.feedbackPromptLoading} />
        </p>
      ) : feedbackPromptState === 'error' ? (
        <section
          className="status-feedback__notice"
          aria-label={teks.pages.status.feedbackTitle}
        >
          <p role="alert">
            {feedbackPromptError ?? teks.pages.status.feedbackPromptLoadError}
          </p>
          <Button type="button" onClick={() => void loadFeedbackPrompt()}>
            {teks.ui.retry}
          </Button>
        </section>
      ) : feedbackPromptState === 'open' ? (
        <CustomerFeedbackPanel
          mapsUrl={feedbackMapsUrl}
          mapsLoading={feedbackMapsLoading}
          mapsError={feedbackMapsError}
          onRetryMaps={() => void loadFeedbackMaps()}
          onClose={() => void handleDismissFeedbackPrompt()}
          onSubmit={handleSubmitFeedback}
          onSubmitted={handleFeedbackSubmitted}
        />
      ) : null}

      {feedbackDismissError ? (
        <p className="status-feedback__dismiss-error" role="alert">
          {teks.pages.status.feedbackDismissError}{' '}
          <button
            className="ui-button ui-button--secondary"
            type="button"
            onClick={() => {
              setFeedbackDismissError(false)
              void persistFeedbackPromptDismissal().catch(() =>
                setFeedbackDismissError(true),
              )
            }}
          >
            {teks.ui.retry}
          </button>
        </p>
      ) : null}

      {feedbackPromptError && feedbackPromptState === 'submitted' ? (
        <p className="status-feedback__dismiss-error" role="status">
          {feedbackPromptError}
        </p>
      ) : null}

      <section className="status-items" aria-labelledby="status-items-title">
        <h2 id="status-items-title">Isi pesanan</h2>
        <ul>
          {order.items.map((item, index) => (
            <li key={`${item.productId ?? item.name}-${index}`}>
              <div>
                <strong>
                  {item.quantity} × {item.name}
                </strong>
                {item.options.length > 0 ? (
                  <p>
                    {item.options
                      .map((option) => `${option.group}: ${option.choice}`)
                      .join(' · ')}
                  </p>
                ) : null}
                {item.note ? <p>Catatan: {item.note}</p> : null}
              </div>
              <strong>{formatRupiah(item.subtotalRupiah)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
