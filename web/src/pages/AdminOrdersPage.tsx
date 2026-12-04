import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { Button, BottomSheet, ErrorState, Spinner } from '../components'
import { ReceiptDetails } from '../components/Receipt'
import { getSupabaseClient } from '../services/supabaseClient'
import {
  cancelStaffOrder,
  getStaffOrderPaymentStatus,
  getStaffOrderReceipt,
  getStaffOrders,
  markStaffOrderPaid,
  OrderRequestError,
  transitionStaffOrder,
} from '../services/orderData'
import type {
  OrderCancellationReason,
  OrderKitchenStatus,
  StaffOrder,
  StaffOrderReceipt,
} from '../services/orderData'
import { useAdminAuth } from '../services/useAdminAuth'
import { formatWita } from '../utils/format'
import { teks } from '../teks/id'
import { AdminOrderCard } from './AdminOrderCard'
import './AdminOrdersPage.css'

const ReceiptPdfDownload = lazy(() =>
  import('../components/ReceiptPdfDownload').then((module) => ({
    default: module.ReceiptPdfDownload,
  })),
)

const ORDER_POLL_INTERVAL = 10_000
type OrdersView = 'board' | 'payments'
type LaneStatus = Exclude<OrderKitchenStatus, null>

const laneStatuses: LaneStatus[] = ['baru', 'sedang_disiapkan', 'siap']

function statusColumn(status: LaneStatus): string {
  if (status === 'baru') return teks.adminOrders.newColumn
  if (status === 'sedang_disiapkan') return teks.adminOrders.preparingColumn
  return teks.adminOrders.readyColumn
}

function emptyDescription(status: LaneStatus): string {
  if (status === 'baru') return teks.adminOrders.emptyNew
  if (status === 'sedang_disiapkan') return teks.adminOrders.emptyPreparing
  return teks.adminOrders.emptyReady
}

export function AdminOrdersPage() {
  const { session } = useAdminAuth()
  const [orders, setOrders] = useState<StaffOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [realtimeDegraded, setRealtimeDegraded] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [view, setView] = useState<OrdersView>('board')
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [receiptOrder, setReceiptOrder] = useState<StaffOrder | null>(null)
  const [receipt, setReceipt] = useState<StaffOrderReceipt | null>(null)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [receiptError, setReceiptError] = useState(false)
  const refreshInFlight = useRef(false)
  const initialLoadComplete = useRef(false)
  const knownOrders = useRef<StaffOrder[]>([])
  const receiptRequest = useRef(0)

  useEffect(() => {
    document.title = `${teks.pages.adminOrders.title} | Makan Kuy`
  }, [])

  const refreshOrders = useCallback(async () => {
    if (refreshInFlight.current) return
    refreshInFlight.current = true
    try {
      const nextOrders = await getStaffOrders()
      if (initialLoadComplete.current) {
        const knownIds = new Set(knownOrders.current.map((order) => order.id))
        const incoming = nextOrders.filter(
          (order) =>
            !knownIds.has(order.id) &&
            order.paymentStatus === 'lunas' &&
            order.kitchenStatus === 'baru',
        )
        if (incoming.length > 0) {
          setAnnouncement(
            incoming
              .map((order) => teks.adminOrders.incomingOrder(order.orderNumber))
              .join(' '),
          )
        }
      }

      knownOrders.current = nextOrders
      initialLoadComplete.current = true
      setOrders(nextOrders)
      setLastUpdated(new Date().toISOString())
      setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
      refreshInFlight.current = false
    }
  }, [])

  useEffect(() => {
    let active = true
    let channel: RealtimeChannel | null = null
    try {
      channel = getSupabaseClient()
        .channel('admin-orders-live')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders' },
          () => {
            if (active) void refreshOrders()
          },
        )
        .subscribe((status) => {
          if (!active) return
          setRealtimeDegraded(status !== 'SUBSCRIBED')
        })
    } catch (error) {
      console.error('Realtime order subscription could not start.', error)
      window.setTimeout(() => {
        if (active) setRealtimeDegraded(true)
      }, 0)
    }

    void refreshOrders()
    const intervalId = window.setInterval(
      () => void refreshOrders(),
      ORDER_POLL_INTERVAL,
    )

    return () => {
      active = false
      window.clearInterval(intervalId)
      if (channel) void getSupabaseClient().removeChannel(channel)
    }
  }, [refreshOrders])

  async function runAction(
    order: StaffOrder,
    action: () => Promise<void>,
    propagateError = false,
  ): Promise<void> {
    setBusyOrderId(order.id)
    setActionError(null)
    try {
      await action()
      await refreshOrders()
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : teks.adminOrders.actionFailed,
      )
      await refreshOrders()
      if (propagateError) throw error
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleMarkPaid(order: StaffOrder) {
    setBusyOrderId(order.id)
    setActionError(null)
    try {
      const paid = await markStaffOrderPaid(order.id)
      if (!paid) {
        const status = await getStaffOrderPaymentStatus(order.id)
        setActionError(
          status === 'kedaluwarsa'
            ? teks.adminOrders.expiredPayment
            : teks.adminOrders.paidElsewhere,
        )
      }
      await refreshOrders()
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : teks.adminOrders.actionFailed,
      )
      await refreshOrders()
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleCancel(
    order: StaffOrder,
    reason: Exclude<OrderCancellationReason, null>,
    note: string,
  ) {
    await runAction(order, () => cancelStaffOrder(order.id, reason, note), true)
  }

  async function openReceipt(order: StaffOrder) {
    const requestId = ++receiptRequest.current
    setReceiptOrder(order)
    setReceipt(null)
    setReceiptError(false)
    setReceiptLoading(true)
    try {
      if (!session?.access_token) {
        throw new OrderRequestError('FORBIDDEN', teks.adminOrders.staffAccessRequired)
      }
      const result = await getStaffOrderReceipt(order.id, session.access_token)
      if (receiptRequest.current === requestId) setReceipt(result)
    } catch {
      if (receiptRequest.current === requestId) setReceiptError(true)
    } finally {
      if (receiptRequest.current === requestId) setReceiptLoading(false)
    }
  }

  const closeReceipt = useCallback(() => {
    receiptRequest.current += 1
    setReceiptOrder(null)
    setReceipt(null)
    setReceiptError(false)
    setReceiptLoading(false)
  }, [])

  const pendingPayments = orders.filter(
    (order) =>
      order.paymentMethod === 'kasir' && order.paymentStatus === 'menunggu_pembayaran',
  )

  if (loading && orders.length === 0) {
    return (
      <main className="admin-orders" aria-busy="true">
        <h1>{teks.pages.adminOrders.heading}</h1>
        <Spinner label={teks.adminOrders.loading} />
      </main>
    )
  }

  if (loadError && orders.length === 0) {
    return (
      <main className="admin-orders">
        <h1>{teks.pages.adminOrders.heading}</h1>
        <ErrorState
          title={teks.adminOrders.loadErrorTitle}
          description={teks.adminOrders.loadErrorDescription}
          onRetry={() => {
            setLoading(true)
            void refreshOrders()
          }}
        />
        <p className="admin-orders__last-updated">
          {teks.adminOrders.connectionError}
          {lastUpdated ? formatWita(lastUpdated) : teks.adminOrders.refreshError}
        </p>
      </main>
    )
  }

  return (
    <main className="admin-orders" aria-labelledby="admin-orders-title">
      <header className="admin-orders__header">
        <div>
          <h1 id="admin-orders-title">{teks.pages.adminOrders.heading}</h1>
          <p>
            {teks.adminOrders.lastUpdated}:{' '}
            {lastUpdated ? formatWita(lastUpdated) : 'Belum tersedia'}
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={() => void refreshOrders()}>
          {teks.ui.retry}
        </Button>
      </header>

      <div className="admin-orders__live" aria-live="polite" role="status">
        {announcement}
      </div>

      {loadError ? (
        <div className="admin-orders__connection-error" role="alert">
          <p>
            {teks.adminOrders.connectionError}
            {lastUpdated ? formatWita(lastUpdated) : teks.adminOrders.refreshError}
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void refreshOrders()}
          >
            {teks.ui.retry}
          </Button>
        </div>
      ) : realtimeDegraded ? (
        <p className="admin-orders__realtime-note" role="status">
          {teks.adminOrders.realtimeFallback}
        </p>
      ) : null}

      {actionError ? (
        <p className="admin-orders__action-error" role="alert">
          {actionError}
        </p>
      ) : null}

      <div
        className="admin-orders__views"
        role="group"
        aria-label={teks.adminOrders.viewLabel}
      >
        <button
          type="button"
          className={view === 'board' ? 'is-selected' : ''}
          aria-pressed={view === 'board'}
          onClick={() => setView('board')}
        >
          {teks.adminOrders.boardTab}
        </button>
        <button
          type="button"
          className={view === 'payments' ? 'is-selected' : ''}
          aria-pressed={view === 'payments'}
          onClick={() => setView('payments')}
        >
          {teks.adminOrders.paymentTab}
          <span>{pendingPayments.length}</span>
        </button>
      </div>

      {view === 'board' ? (
        <section className="admin-orders__board" aria-label={teks.adminOrders.boardTab}>
          {laneStatuses.map((status) => {
            const laneOrders = orders
              .filter(
                (order) =>
                  order.paymentStatus === 'lunas' && order.kitchenStatus === status,
              )
              .sort(
                (first, second) =>
                  Date.parse(first.createdAt) - Date.parse(second.createdAt),
              )

            return (
              <section
                className="admin-orders__lane"
                key={status}
                aria-labelledby={`lane-${status}`}
              >
                <header className="admin-orders__lane-header">
                  <h2 id={`lane-${status}`}>{statusColumn(status)}</h2>
                  <span>{laneOrders.length}</span>
                </header>
                {laneOrders.length === 0 ? (
                  <p className="admin-orders__empty">{emptyDescription(status)}</p>
                ) : (
                  <div className="admin-orders__cards">
                    {laneOrders.map((order) => (
                      <AdminOrderCard
                        key={order.id}
                        order={order}
                        busy={busyOrderId === order.id}
                        onBeginPreparing={(target) =>
                          void runAction(target, () =>
                            transitionStaffOrder(target.id, 'sedang_disiapkan'),
                          )
                        }
                        onMarkReady={(target) =>
                          void runAction(target, () =>
                            transitionStaffOrder(target.id, 'siap'),
                          )
                        }
                        onComplete={(target) =>
                          void runAction(target, () =>
                            transitionStaffOrder(target.id, 'selesai'),
                          )
                        }
                        onCancel={handleCancel}
                        onMarkPaid={(target) => void handleMarkPaid(target)}
                        onOpenReceipt={(target) => void openReceipt(target)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </section>
      ) : (
        <section
          className="admin-orders__payments"
          aria-labelledby="admin-orders-payments-title"
        >
          <h2 id="admin-orders-payments-title">{teks.adminOrders.paymentTab}</h2>
          {pendingPayments.length === 0 ? (
            <p className="admin-orders__empty">{teks.adminOrders.emptyPayments}</p>
          ) : (
            <div className="admin-orders__payment-cards">
              {pendingPayments
                .sort(
                  (first, second) =>
                    Date.parse(first.createdAt) - Date.parse(second.createdAt),
                )
                .map((order) => (
                  <AdminOrderCard
                    key={order.id}
                    order={order}
                    busy={busyOrderId === order.id}
                    onBeginPreparing={() => undefined}
                    onMarkReady={() => undefined}
                    onComplete={() => undefined}
                    onCancel={handleCancel}
                    onMarkPaid={(target) => void handleMarkPaid(target)}
                    onOpenReceipt={(target) => void openReceipt(target)}
                  />
                ))}
            </div>
          )}
        </section>
      )}

      {receiptOrder ? (
        <BottomSheet
          open
          title={`${teks.pages.receipt.heading} ${receiptOrder.orderNumber}`}
          onClose={closeReceipt}
        >
          {receiptLoading ? (
            <Spinner label={teks.adminOrders.receiptLoading} />
          ) : receiptError || !receipt ? (
            <div className="admin-orders__receipt-error" role="alert">
              <p>{teks.adminOrders.receiptError}</p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void openReceipt(receiptOrder)}
              >
                {teks.ui.retry}
              </Button>
            </div>
          ) : (
            <>
              <ReceiptDetails
                orderNumber={receipt.orderNumber}
                receipt={receipt.receipt}
                sandboxMode={receipt.sandboxMode}
                paymentStatus={receipt.paymentStatus}
                kitchenStatus={receipt.kitchenStatus}
              />
              <Suspense fallback={<Spinner label={teks.pages.receipt.preparingPdf} />}>
                <ReceiptPdfDownload
                  orderNumber={receipt.orderNumber}
                  receipt={receipt.receipt}
                  sandboxMode={receipt.sandboxMode}
                  paymentStatus={receipt.paymentStatus}
                  kitchenStatus={receipt.kitchenStatus}
                />
              </Suspense>
            </>
          )}
        </BottomSheet>
      ) : null}
    </main>
  )
}
