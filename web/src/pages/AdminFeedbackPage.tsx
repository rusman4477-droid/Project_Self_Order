import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert } from 'lucide-react'
import { Button, EmptyState, ErrorState, Spinner } from '../components'
import {
  ADMIN_FEEDBACK_PAGE_SIZE,
  getAdminFeedbackList,
  type AdminFeedbackRecord,
  type AdminFeedbackFilters,
  type FeedbackFollowupStatus,
} from '../services/adminFeedbackData'
import { teks } from '../teks/id'
import { formatWita } from '../utils/format'
import './AdminFeedbackPage.css'

const feedbackText = teks.pages.adminFeedback

function statusLabel(status: FeedbackFollowupStatus): string {
  return feedbackText.statusLabels[status]
}

function isFollowupStatus(value: string): value is FeedbackFollowupStatus {
  return (
    value === 'belum_dibaca' ||
    value === 'sudah_dibaca' ||
    value === 'ditangani'
  )
}

function FeedbackCard({ record }: { record: AdminFeedbackRecord }) {
  const needsFollowup = record.rating <= 3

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
      {needsFollowup ? (
        <p className="admin-feedback-card__priority">
          <CircleAlert aria-hidden="true" size={18} />
          <strong>{feedbackText.needsFollowup}</strong>
        </p>
      ) : null}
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

const initialFilters: AdminFeedbackFilters = {
  from: '',
  to: '',
  rating: 'semua',
  status: 'semua',
}

export function AdminFeedbackPage() {
  const [records, setRecords] = useState<AdminFeedbackRecord[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [draftFilters, setDraftFilters] = useState(initialFilters)
  const [filters, setFilters] = useState(initialFilters)
  const [filterError, setFilterError] = useState(false)
  const [page, setPage] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    getAdminFeedbackList({ ...filters, page })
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
  }, [filters, page, reloadKey])

  const retryLoading = useCallback(() => {
    setLoading(true)
    setLoadError(false)
    setReloadKey((key) => key + 1)
  }, [])

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draftFilters.from && draftFilters.to && draftFilters.from > draftFilters.to) {
      setFilterError(true)
      return
    }
    setFilterError(false)
    setLoading(true)
    setLoadError(false)
    setPage(0)
    setFilters({ ...draftFilters })
  }

  const pageCount = Math.ceil(totalCount / ADMIN_FEEDBACK_PAGE_SIZE)

  return (
    <main className="admin-feedback" aria-labelledby="admin-feedback-title">
      <header className="admin-feedback__header">
        <div>
          <h1 id="admin-feedback-title">{feedbackText.heading}</h1>
          <p>{feedbackText.description}</p>
        </div>
      </header>

      <form className="admin-feedback__filters" onSubmit={applyFilters}>
        <label>
          {feedbackText.dateFrom}
          <input
            type="date"
            value={draftFilters.from}
            onChange={(event) =>
              setDraftFilters((current) => ({ ...current, from: event.target.value }))
            }
          />
        </label>
        <label>
          {feedbackText.dateTo}
          <input
            type="date"
            value={draftFilters.to}
            onChange={(event) =>
              setDraftFilters((current) => ({ ...current, to: event.target.value }))
            }
          />
        </label>
        <label>
          {feedbackText.ratingFilter}
          <select
            value={draftFilters.rating}
            onChange={(event) =>
              {
                const value = event.target.value
                if (value === 'semua') {
                  setDraftFilters((current) => ({ ...current, rating: value }))
                } else if (/^[1-5]$/.test(value)) {
                  setDraftFilters((current) => ({
                    ...current,
                    rating: Number(value),
                  }))
                } else {
                  setFilterError(true)
                }
              }
            }
          >
            <option value="semua">{feedbackText.allRatings}</option>
            {[5, 4, 3, 2, 1].map((rating) => (
              <option key={rating} value={rating}>
                {feedbackText.ratingValue(rating)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {feedbackText.statusFilter}
          <select
            value={draftFilters.status}
            onChange={(event) =>
            {
              const value = event.target.value
              if (value === 'semua' || isFollowupStatus(value)) {
                setDraftFilters((current) => ({ ...current, status: value }))
              } else {
                setFilterError(true)
              }
            }
            }
          >
            <option value="semua">{feedbackText.allStatuses}</option>
            {Object.entries(feedbackText.statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">{feedbackText.applyFilters}</Button>
      </form>
      {filterError ? (
        <p className="admin-feedback__filter-error" role="alert">
          {feedbackText.invalidDateRange}
        </p>
      ) : null}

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
          title={totalCount === 0 ? feedbackText.emptyTitle : feedbackText.noResultsTitle}
          description={
            totalCount === 0
              ? feedbackText.emptyDescription
              : feedbackText.noResultsDescription
          }
        />
      ) : (
        <>
          <p className="admin-feedback__count">
            {feedbackText.filteredCount(totalCount)}
          </p>
          <ul className="admin-feedback__list">
            {records.map((record) => (
              <li key={record.id}>
                <FeedbackCard record={record} />
              </li>
            ))}
          </ul>
          {pageCount > 1 ? (
            <nav className="admin-feedback__pagination" aria-label={feedbackText.pagination}>
              <Button
                type="button"
                variant="secondary"
                disabled={page === 0}
                onClick={() => {
                  setLoading(true)
                  setPage((current) => current - 1)
                }}
              >
                {feedbackText.previousPage}
              </Button>
              <span>{feedbackText.pageNumber(page + 1, pageCount)}</span>
              <Button
                type="button"
                variant="secondary"
                disabled={page + 1 >= pageCount}
                onClick={() => {
                  setLoading(true)
                  setPage((current) => current + 1)
                }}
              >
                {feedbackText.nextPage}
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </main>
  )
}
