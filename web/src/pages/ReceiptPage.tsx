import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, ErrorState, Skeleton, Spinner } from '../components'
import {
  checkCustomerPaymentStatus,
  getCustomerOrder,
  isOrderToken,
  OrderRequestError,
} from '../services/orderData'
import type { CustomerOrder } from '../services/orderData'
import { ReceiptDetails } from '../components/Receipt'
import { teks } from '../teks/id'

const ReceiptPdfDownload = lazy(() =>
  import('../components/ReceiptPdfDownload').then((module) => ({
    default: module.ReceiptPdfDownload,
  })),
)

const ORDER_POLL_INTERVAL = 5_000
const PAYMENT_CHECK_INTERVAL = 10_000

type LoadState = 'loading' | 'ready' | 'error' | 'invalid'

function InvalidReceiptLink() {
  return (
    <main className="receipt-page">
      <h1>{teks.pages.receipt.heading}</h1>
      <p>{teks.pages.receipt.invalidToken}</p>
      <Link className="receipt-page__back" to="/">
        {teks.homeLink}
      </Link>
    </main>
  )
}

export function ReceiptPage() {
  const { token = '' } = useParams()
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [order, setOrder] = useState<CustomerOrder | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [verificationError, setVerificationError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const refreshInFlight = useRef(false)
  const paymentCheckInFlight = useRef(false)

  useEffect(() => {
    document.title = `${teks.pages.receipt.title} | Makan Kuy`
  }, [])

  const refreshOrder = useCallback(async () => {
    if (!isOrderToken(token) || refreshInFlight.current) return
    refreshInFlight.current = true
    try {
      const nextOrder = await getCustomerOrder(token)
      setOrder((current) =>
        current && JSON.stringify(current) === JSON.stringify(nextOrder)
          ? current
          : nextOrder,
      )
      setLoadState('ready')
      setLoadError(null)
    } catch (error) {
      if (
        error instanceof OrderRequestError &&
        error.code === 'ORDER_NOT_FOUND'
      ) {
        setLoadState('invalid')
        return
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : teks.pages.receipt.loadErrorDescription,
      )
      setLoadState((current) => (current === 'ready' ? current : 'error'))
    } finally {
      refreshInFlight.current = false
    }
  }, [token])

  useEffect(() => {
    if (!isOrderToken(token)) return
    const refresh = async () => {
      await refreshOrder()
    }
    void refresh()
    const interval = window.setInterval(() => void refreshOrder(), ORDER_POLL_INTERVAL)
    return () => window.clearInterval(interval)
  }, [refreshOrder, retryCount, token])

  const shouldCheckPayment =
    order?.paymentStatus === 'menunggu_pembayaran' &&
    order.paymentMethod === 'qris' &&
    order.latestAttemptStatus === 'menunggu_pembayaran'

  useEffect(() => {
    if (!shouldCheckPayment) return
    let active = true
    const check = async () => {
      if (paymentCheckInFlight.current) return
      paymentCheckInFlight.current = true
      try {
        await checkCustomerPaymentStatus(token)
        if (active) setVerificationError(false)
      } catch (error) {
        if (
          active &&
          (!(error instanceof OrderRequestError) ||
            error.code !== 'RATE_LIMITED')
        ) {
          setVerificationError(true)
        }
      } finally {
        paymentCheckInFlight.current = false
      }
    }

    void check()
    const interval = window.setInterval(
      () => void check(),
      PAYMENT_CHECK_INTERVAL,
    )
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [shouldCheckPayment, token])

  if (!isOrderToken(token) || loadState === 'invalid') {
    return <InvalidReceiptLink />
  }

  if (loadState === 'error') {
    return (
      <main className="receipt-page">
        <h1>{teks.pages.receipt.heading}</h1>
        <ErrorState
          title={teks.pages.receipt.loadErrorTitle}
          description={loadError ?? teks.pages.receipt.loadErrorDescription}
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
      <main className="receipt-page" aria-busy="true">
        <h1>{teks.pages.receipt.heading}</h1>
        <p>
          <Spinner label={teks.pages.receipt.loading} />
        </p>
        <Skeleton height="5rem" />
        <Skeleton height="16rem" />
      </main>
    )
  }

  const receiptAvailable = order.paidAt !== null && order.receipt !== null
  const isVerifying =
    shouldCheckPayment ||
    (order.paidAt !== null && order.receipt === null)

  return (
    <main className="receipt-page">
      <header className="receipt-page__header">
        <Link className="receipt-page__back" to={`/status/${token}`}>
          {teks.pages.status.heading}
        </Link>
        <h1>{teks.pages.receipt.heading}</h1>
        <p>{teks.pages.receipt.description}</p>
      </header>

      {loadError ? (
        <p className="receipt-page__error" role="status">
          {loadError}
        </p>
      ) : null}
      {verificationError ? (
        <p className="receipt-page__error" role="status">
          {teks.pages.receipt.verifyingDescription}
        </p>
      ) : null}

      {receiptAvailable && order.receipt ? (
        <ReceiptDetails
          orderNumber={order.orderNumber}
          receipt={order.receipt}
          sandboxMode={order.sandboxMode}
          paymentStatus={order.paymentStatus}
          kitchenStatus={order.kitchenStatus}
        />
      ) : (
        <section
          className="receipt-page__verification"
          aria-live="polite"
          role="status"
        >
          <h2>
            {isVerifying
              ? teks.pages.receipt.verifying
              : teks.pages.receipt.unavailableTitle}
          </h2>
          <p>
            {isVerifying
              ? teks.pages.receipt.verifyingDescription
              : teks.pages.receipt.unavailableDescription}
          </p>
        </section>
      )}

      {receiptAvailable && order.receipt ? (
        <Suspense
          fallback={
            <Button type="button" disabled>
              {teks.pages.receipt.preparingPdf}
            </Button>
          }
        >
          <ReceiptPdfDownload
            orderNumber={order.orderNumber}
            receipt={order.receipt}
            sandboxMode={order.sandboxMode}
            paymentStatus={order.paymentStatus}
            kitchenStatus={order.kitchenStatus}
          />
        </Suspense>
      ) : (
        <Button type="button" disabled>
          {teks.pages.receipt.downloadPdf}
        </Button>
      )}
    </main>
  )
}
