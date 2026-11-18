import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { getSupabaseClient } from '../services/supabaseClient'
import { teks } from '../teks/id'

export type AdminNavigationCounts = {
  pendingPayments: number
  newOrders: number
  activeWaiterCalls: number
}

export function useAdminNavigationCounts() {
  const [counts, setCounts] = useState<AdminNavigationCounts | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [realtimeError, setRealtimeError] = useState(false)
  const activeRef = useRef(false)

  const refreshCounts = useCallback(async () => {
    try {
      await Promise.resolve()
      const client = getSupabaseClient()
      const [pendingPayments, newOrders, activeWaiterCalls] = await Promise.all([
        client
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('payment_status', 'menunggu_pembayaran'),
        client
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('payment_status', 'lunas')
          .eq('kitchen_status', 'baru'),
        client
          .from('waiter_calls')
          .select('id', { count: 'exact', head: true })
          .neq('status', 'selesai'),
      ])

      const queryError = [pendingPayments.error, newOrders.error, activeWaiterCalls.error].find(
        (error) => error !== null,
      )
      if (queryError) throw queryError

      if (
        pendingPayments.count === null ||
        newOrders.count === null ||
        activeWaiterCalls.count === null
      ) {
        throw new Error('Hitungan navigasi tidak tersedia.')
      }

      const nextCounts = {
        pendingPayments: pendingPayments.count,
        newOrders: newOrders.count,
        activeWaiterCalls: activeWaiterCalls.count,
      }

      if (activeRef.current) {
        setCounts(nextCounts)
        setLoadError(null)
      }
    } catch {
      if (activeRef.current) setLoadError(teks.admin.countsLoadError)
    } finally {
      if (activeRef.current) setLoading(false)
    }
  }, [])

  const retry = useCallback(() => {
    setLoading(true)
    void refreshCounts()
  }, [refreshCounts])

  useEffect(() => {
    activeRef.current = true
    void Promise.resolve().then(() => refreshCounts())

    let channel: RealtimeChannel | null = null
    void Promise.resolve()
      .then(() => getSupabaseClient())
      .then((client) => {
        if (!activeRef.current) return
        channel = client
          .channel('admin-navigation-counts')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'orders' },
            () => void refreshCounts(),
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'waiter_calls' },
            () => void refreshCounts(),
          )
          .subscribe((status) => {
            if (!activeRef.current) return
            if (status === 'SUBSCRIBED') setRealtimeError(false)
            if (
              status === 'CHANNEL_ERROR' ||
              status === 'TIMED_OUT' ||
              status === 'CLOSED'
            ) {
              setRealtimeError(true)
            }
          })
      })
      .catch(() => {
        if (activeRef.current) setRealtimeError(true)
      })

    const intervalId = window.setInterval(() => {
      void refreshCounts()
    }, 10_000)

    return () => {
      activeRef.current = false
      window.clearInterval(intervalId)
      if (channel) void channel.unsubscribe()
    }
  }, [refreshCounts])

  return {
    counts,
    loading,
    loadError,
    realtimeError,
    retry,
  }
}
