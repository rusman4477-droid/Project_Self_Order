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

export type AdminFeedbackSummary = {
  ratingCount: number
  ratingAverage: number | null
}

export type AdminFeedbackFilters = {
  from: string
  to: string
  rating: number | 'semua'
  status: FeedbackFollowupStatus | 'semua'
}

export type AdminFeedbackPageRequest = AdminFeedbackFilters & {
  page: number
}

export const ADMIN_FEEDBACK_PAGE_SIZE = 20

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

function witaBoundary(date: string): string {
  return new Date(`${date}T00:00:00+08:00`).toISOString()
}

function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

export async function getAdminFeedbackList({
  from,
  to,
  rating,
  status: followupStatus,
  page,
}: AdminFeedbackPageRequest): Promise<AdminFeedbackList> {
  const client = getSupabaseClient()
  let query = client
    .from('feedback')
    .select(
      'id, order_id, rating, private_comment, followup_status, internal_note, followup_updated_at, created_at',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
  if (from) query = query.gte('created_at', witaBoundary(from))
  if (to) query = query.lt('created_at', witaBoundary(nextDate(to)))
  if (rating !== 'semua') query = query.eq('rating', rating)
  if (followupStatus !== 'semua') {
    query = query.eq('followup_status', followupStatus)
  }
  const start = page * ADMIN_FEEDBACK_PAGE_SIZE
  const result = await query.range(start, start + ADMIN_FEEDBACK_PAGE_SIZE - 1)

  if (result.error) throw result.error
  if (result.count === null) {
    throw new Error('Jumlah feedback tidak dikembalikan server.')
  }

  const feedbackRows = rows(result.data, 'feedback')
  const orderIds = feedbackRows.map((row) => text(row.order_id, 'ID pesanan'))
  const orderResult =
    orderIds.length > 0
      ? await client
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

export async function saveAdminFeedbackFollowup(input: {
  id: string
  status: FeedbackFollowupStatus
  internalNote: string
}): Promise<void> {
  if (Array.from(input.internalNote).length > 500) {
    throw new Error('Catatan internal maksimal 500 karakter.')
  }

  const { data, error } = await getSupabaseClient()
    .from('feedback')
    .update({
      followup_status: input.status,
      internal_note: input.internalNote.trim() || null,
    })
    .eq('id', input.id)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) {
    throw new Error('Masukan tidak ditemukan atau tidak dapat diperbarui.')
  }
}

export async function getAdminFeedbackSummary(input: {
  from: string
  to: string
}): Promise<AdminFeedbackSummary> {
  const { data, error } = await getSupabaseClient().rpc(
    'get_admin_feedback_summary',
    {
      p_from: input.from || null,
      p_to: input.to || null,
    },
  )

  if (error) throw error
  const [summary] = rows(data, 'ringkasan rating')
  if (!summary) {
    throw new Error('Ringkasan rating tidak dikembalikan server.')
  }

  const rawCount = summary.rating_count
  const ratingCount =
    typeof rawCount === 'number'
      ? rawCount
      : typeof rawCount === 'string'
        ? Number(rawCount)
        : Number.NaN
  if (!Number.isSafeInteger(ratingCount) || ratingCount < 0) {
    throw new Error('Jumlah rating dari server tidak valid.')
  }

  const rawAverage = summary.rating_average
  const ratingAverage =
    rawAverage === null
      ? null
      : typeof rawAverage === 'number' || typeof rawAverage === 'string'
        ? Number(rawAverage)
        : Number.NaN
  if (
    (ratingCount === 0 && ratingAverage !== null) ||
    (ratingCount > 0 &&
      (ratingAverage === null ||
        !Number.isFinite(ratingAverage) ||
        ratingAverage < 1 ||
        ratingAverage > 5))
  ) {
    throw new Error('Rata-rata rating dari server tidak valid.')
  }

  return { ratingCount, ratingAverage }
}
