import { getSupabaseClient } from './supabaseClient'

export type FeedbackFollowupStatus =
  | 'belum_dibaca'
  | 'sudah_dibaca'
  | 'ditangani'

export type AdminFeedbackRecord = {
  id: string
  orderId: string
  orderNumber: string
  orderToken: string
  rating: number
  privateComment: string | null
  followupStatus: FeedbackFollowupStatus
  internalNote: string | null
  createdAt: string
  followupUpdatedAt: string | null
}

export type AdminFeedbackList = {
  records: AdminFeedbackRecord[]
  totalCount: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function rows(value: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`Data ${label} dari server tidak valid.`)
  }
  return value
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Data feedback dari server tidak lengkap: ${field}.`)
  }
  return value
}

function nullableText(value: unknown, field: string): string | null {
  if (value === null) return null
  return text(value, field)
}

function status(value: unknown): FeedbackFollowupStatus {
  if (
    value === 'belum_dibaca' ||
    value === 'sudah_dibaca' ||
    value === 'ditangani'
  ) {
    return value
  }
  throw new Error('Status tindak lanjut feedback dari server tidak valid.')
}

function mapFeedbackRows(
  feedbackRows: Record<string, unknown>[],
  orderRows: Record<string, unknown>[],
): AdminFeedbackRecord[] {
  const ordersById = new Map(
    orderRows.map((row) => [
      text(row.id, 'ID pesanan'),
      {
        number: text(row.order_number, 'nomor pesanan'),
        token: text(row.token, 'token pesanan'),
      },
    ]),
  )

  return feedbackRows.map((row) => {
    const orderId = text(row.order_id, 'ID pesanan')
    const order = ordersById.get(orderId)
    if (!order) throw new Error('Nomor pesanan untuk feedback tidak ditemukan.')

    const rating = row.rating
    if (
      typeof rating !== 'number' ||
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5
    ) {
      throw new Error('Rating feedback dari server tidak valid.')
    }

    return {
      id: text(row.id, 'ID feedback'),
      orderId,
      orderNumber: order.number,
      orderToken: order.token,
      rating,
      privateComment: nullableText(row.private_comment, 'komentar privat'),
      followupStatus: status(row.followup_status),
      internalNote: nullableText(row.internal_note, 'catatan internal'),
      createdAt: text(row.created_at, 'waktu feedback'),
      followupUpdatedAt: nullableText(
        row.followup_updated_at,
        'waktu tindak lanjut',
      ),
    }
  })
}

export async function getAdminFeedbackList(): Promise<AdminFeedbackList> {
  const result = await getSupabaseClient()
    .from('feedback')
    .select(
      'id, order_id, rating, private_comment, followup_status, internal_note, followup_updated_at, created_at',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(0, 49)

  if (result.error) throw result.error
  if (result.count === null) {
    throw new Error('Jumlah feedback tidak dikembalikan server.')
  }

  const feedbackRows = rows(result.data, 'feedback')
  const orderIds = feedbackRows.map((row) => text(row.order_id, 'ID pesanan'))
  const orderResult =
    orderIds.length > 0
      ? await getSupabaseClient()
          .from('orders')
          .select('id, order_number, token')
          .in('id', orderIds)
      : { data: [], error: null }

  if (orderResult.error) throw orderResult.error

  return {
    records: mapFeedbackRows(feedbackRows, rows(orderResult.data, 'pesanan')),
    totalCount: result.count,
  }
}
