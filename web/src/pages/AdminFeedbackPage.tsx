import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, Spinner } from '../components'
import {
  getAdminFeedbackList,
  type AdminFeedbackRecord,
  type FeedbackFollowupStatus,
} from '../services/adminFeedbackData'
import { teks } from '../teks/id'
import { formatWita } from '../utils/format'
import './AdminFeedbackPage.css'

const feedbackText = teks.pages.adminFeedback

function statusLabel(status: FeedbackFollowupStatus): string {
  return feedbackText.statusLabels[status]
}

function FeedbackCard({ record }: { record: AdminFeedbackRecord }) {
  return (
    <article className="admin-feedback-card">
      <header className="admin-feedback-card__header">
        <div>
          <h2>
            <Link to={`/status/${record.orderToken}`}>{record.orderNumber}</Link>
          </h2>
          <time dateTime={record.createdAt}>{formatWita(record.createdAt)}</time>
        </div>
        <p className="admin-feedback-card__rating">
          {feedbackText.ratingValue(record.rating)}
        </p>
      </header>
      <p className="admin-feedback-card__comment">
        {record.privateComment ?? feedbackText.noComment}
      </p>
      <p className="admin-feedback-card__status">
        <span>{feedbackText.followupLabel}</span>
        <strong>{statusLabel(record.followupStatus)}</strong>
      </p>
    </article>
  )
}

export function AdminFeedbackPage() {
  const [records, setRecords] = useState<AdminFeedbackRecord[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    getAdminFeedbackList()
      .then((result) => {
        if (!active) return
        setRecords(result.records)
        setTotalCount(result.totalCount)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [reloadKey])

  const retryLoading = useCallback(() => {
    setLoading(true)
    setLoadError(false)
    setReloadKey((key) => key + 1)
  }, [])

  return (
    <main className="admin-feedback" aria-labelledby="admin-feedback-title">
      <header className="admin-feedback__header">
        <div>
          <h1 id="admin-feedback-title">{feedbackText.heading}</h1>
          <p>{feedbackText.description}</p>
        </div>
      </header>

      {loading ? (
        <p className="admin-feedback__loading" role="status">
          <Spinner label={feedbackText.loading} />
        </p>
      ) : loadError ? (
        <ErrorState
          title={feedbackText.loadErrorTitle}
          description={feedbackText.loadErrorDescription}
          onRetry={retryLoading}
        />
      ) : records.length === 0 ? (
        <EmptyState
          title={feedbackText.emptyTitle}
          description={feedbackText.emptyDescription}
        />
      ) : (
        <>
          <p className="admin-feedback__count">
            {feedbackText.totalCount(totalCount)}
          </p>
          <ul className="admin-feedback__list">
            {records.map((record) => (
              <li key={record.id}>
                <FeedbackCard record={record} />
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  )
}
