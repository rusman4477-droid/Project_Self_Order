import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { EmptyState, ErrorState, Spinner } from '../components'
import { getSupabaseClient } from '../services/supabaseClient'
import { getStaffWaiterCalls, transitionStaffWaiterCall } from '../services/orderData'
import type { StaffWaiterCall, WaiterCallStatus } from '../services/orderData'
import { useAdminAuth } from '../services/useAdminAuth'
import { formatWita } from '../utils/format'
import { teks } from '../teks/id'
import './AdminWaiterPage.css'

const REFRESH_INTERVAL = 10_000

function isActiveCall(status: WaiterCallStatus): boolean {
  return status !== 'selesai'
}

export function AdminWaiterPage() {
  const { session } = useAdminAuth()
  const [calls, setCalls] = useState<StaffWaiterCall[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [realtimeDegraded, setRealtimeDegraded] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [busyCallId, setBusyCallId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const activeRef = useRef(false)
  const refreshInFlight = useRef(false)

  useEffect(() => {
    document.title = `${teks.pages.adminWaiter.title} | Makan Kuy`
  }, [])

  const refreshCalls = useCallback(async () => {
    if (refreshInFlight.current) return
    refreshInFlight.current = true
    try {
      const nextCalls = await getStaffWaiterCalls()
      if (activeRef.current) {
        setCalls(nextCalls)
        setLoadError(false)
        setLastUpdated(new Date().toISOString())
      }
    } catch {
      if (activeRef.current) setLoadError(true)
    } finally {
      if (activeRef.current) setLoading(false)
      refreshInFlight.current = false
    }
  }, [])

  useEffect(() => {
    activeRef.current = true
    let channel: RealtimeChannel | null = null

    try {
      channel = getSupabaseClient()
        .channel('admin-waiter-calls-live')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'waiter_calls' },
          () => {
            if (activeRef.current) void refreshCalls()
          },
        )
        .subscribe((status) => {
          if (!activeRef.current) return
          setRealtimeDegraded(status !== 'SUBSCRIBED')
        })
    } catch (error) {
      console.error('Realtime waiter-call subscription could not start.', error)
      window.setTimeout(() => {
        if (activeRef.current) setRealtimeDegraded(true)
      }, 0)
    }

    void Promise.resolve().then(() => refreshCalls())
    const intervalId = window.setInterval(() => void refreshCalls(), REFRESH_INTERVAL)

    return () => {
      activeRef.current = false
      window.clearInterval(intervalId)
      if (channel) void getSupabaseClient().removeChannel(channel)
    }
  }, [refreshCalls])

  async function handleTransition(
    call: StaffWaiterCall,
    nextStatus: Exclude<WaiterCallStatus, 'baru'>,
  ) {
    setBusyCallId(call.id)
    setActionError(null)
    try {
      await transitionStaffWaiterCall(call.id, nextStatus)
      await refreshCalls()
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : teks.pages.adminWaiter.actionError,
      )
      await refreshCalls()
    } finally {
      setBusyCallId(null)
    }
  }

  if (loading && calls.length === 0) {
    return (
      <main className="admin-waiter" aria-busy="true">
        <h1>{teks.pages.adminWaiter.heading}</h1>
        <Spinner label={teks.pages.adminWaiter.loading} />
      </main>
    )
  }

  if (loadError && calls.length === 0) {
    return (
      <main className="admin-waiter">
        <h1>{teks.pages.adminWaiter.heading}</h1>
        <ErrorState
          title={teks.pages.adminWaiter.loadErrorTitle}
          description={teks.pages.adminWaiter.loadErrorDescription}
          onRetry={() => {
            setLoading(true)
            void refreshCalls()
          }}
        />
      </main>
    )
  }

  return (
    <main className="admin-waiter" aria-labelledby="admin-waiter-title">
      <header className="admin-waiter__header">
        <div>
          <h1 id="admin-waiter-title">{teks.pages.adminWaiter.heading}</h1>
          {lastUpdated ? (
            <p className="admin-waiter__last-updated">
              {teks.pages.adminWaiter.lastUpdated}: {formatWita(lastUpdated)}
            </p>
          ) : null}
        </div>
      </header>

      {realtimeDegraded ? (
        <p className="admin-waiter__realtime-note" role="status">
          {teks.pages.adminWaiter.realtimeFallback}
        </p>
      ) : null}
      {loadError ? (
        <div className="admin-waiter__connection-error" role="alert">
          <p>{teks.pages.adminWaiter.connectionError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              void refreshCalls()
            }}
          >
            {teks.ui.retry}
          </button>
        </div>
      ) : null}
      {actionError ? (
        <p className="admin-waiter__action-error" role="alert">
          {actionError}
        </p>
      ) : null}

      {calls.length === 0 ? (
        <EmptyState
          title={teks.pages.adminWaiter.emptyTitle}
          description={teks.pages.adminWaiter.emptyDescription}
        />
      ) : (
        <ul className="admin-waiter__list" aria-label={teks.pages.adminWaiter.heading}>
          {calls.map((call) => {
            const active = isActiveCall(call.status)
            const assignedToCurrentStaff =
              call.handledBy !== null && call.handledBy === session?.user.id
            const busy = busyCallId === call.id

            return (
              <li key={call.id}>
                <article className="admin-waiter-card">
                  <header className="admin-waiter-card__header">
                    <h2>{call.tableLabel}</h2>
                    <span
                      className={`admin-waiter-card__status admin-waiter-card__status--${call.status}`}
                    >
                      {teks.pages.adminWaiter.statusLabels[call.status]}
                    </span>
                  </header>
                  {active ? (
                    <p className="admin-waiter-card__active">
                      {teks.pages.adminWaiter.active}
                    </p>
                  ) : null}
                  <dl className="admin-waiter-card__details">
                    <div>
                      <dt>{teks.pages.adminWaiter.orderNumber}</dt>
                      <dd>{call.orderNumber}</dd>
                    </div>
                    <div>
                      <dt>{teks.pages.adminWaiter.time}</dt>
                      <dd>
                        <time dateTime={call.createdAt}>
                          {formatWita(call.createdAt)}
                        </time>
                      </dd>
                    </div>
                    {call.handledBy ? (
                      <div>
                        <dt>{teks.pages.adminWaiter.handledAt}</dt>
                        <dd>
                          {teks.pages.adminWaiter.handledByStaff}
                          {call.handledAt ? `, ${formatWita(call.handledAt)}` : ''}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  {call.status === 'baru' ? (
                    <button
                      className="ui-button ui-button--primary"
                      type="button"
                      disabled={busy || !session?.user.id}
                      aria-busy={busy}
                      onClick={() => void handleTransition(call, 'diterima')}
                    >
                      {busy
                        ? teks.pages.adminWaiter.accepting
                        : teks.pages.adminWaiter.accept}
                    </button>
                  ) : null}
                  {call.status === 'diterima' && assignedToCurrentStaff ? (
                    <button
                      className="ui-button ui-button--secondary"
                      type="button"
                      disabled={busy}
                      aria-busy={busy}
                      onClick={() => void handleTransition(call, 'selesai')}
                    >
                      {busy
                        ? teks.pages.adminWaiter.completing
                        : teks.pages.adminWaiter.complete}
                    </button>
                  ) : null}
                  {call.status === 'diterima' && !assignedToCurrentStaff ? (
                    <p className="admin-waiter-card__assignment">
                      {teks.pages.adminWaiter.completeByAssignee}
                    </p>
                  ) : null}
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
