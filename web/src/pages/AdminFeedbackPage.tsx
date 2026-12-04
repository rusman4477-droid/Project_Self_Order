import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CircleAlert } from 'lucide-react'
import { Button, EmptyState, ErrorState, Spinner } from '../components'
import {
  ADMIN_FEEDBACK_PAGE_SIZE,
  getAdminFeedbackList,
  getAdminFeedbackSummary,
  saveAdminFeedbackFollowup,
  type AdminFeedbackRecord,
  type AdminFeedbackFilters,
  type AdminFeedbackSummary,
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

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00Z`))
}

function summaryRangeLabel(from: string, to: string): string {
  if (from && to) {
    return feedbackText.summaryRangeBetween(dateLabel(from), dateLabel(to))
  }
  if (from) return feedbackText.summaryRangeFrom(dateLabel(from))
  if (to) return feedbackText.summaryRangeTo(dateLabel(to))
  return feedbackText.summaryRangeAll
}

function FeedbackCard({
  record,
  onSaved,
}: {
  record: AdminFeedbackRecord
  onSaved: () => void
}) {
  const [status, setStatus] = useState(record.followupStatus)
  const [note, setNote] = useState(record.internalNote ?? '')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [saved, setSaved] = useState(false)
  const needsFollowup = record.rating <= 3
  const noteLength = Array.from(note).length

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || noteLength > 500) return

    setSaving(true)
    setSaveError(false)
    setSaved(false)
    try {
      await saveAdminFeedbackFollowup({
        id: record.id,
        status,
        internalNote: note,
      })
      setSaved(true)
      onSaved()
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }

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
        {record.followupUpdatedAt ? (
          <time dateTime={record.followupUpdatedAt}>
            {feedbackText.followupUpdated(
              formatWita(record.followupUpdatedAt),
            )}
          </time>
        ) : null}
      </p>
      <form
        className="admin-feedback-card__form"
        aria-label={feedbackText.followupFormLabel(record.orderNumber)}
        onSubmit={(event) => void handleSave(event)}
      >
        <label htmlFor={`feedback-status-${record.id}`}>
          {feedbackText.statusFilter}
          <select
            id={`feedback-status-${record.id}`}
            value={status}
            onChange={(event) => {
              const value = event.target.value
              if (isFollowupStatus(value)) setStatus(value)
            }}
          >
            {Object.entries(feedbackText.statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`feedback-note-${record.id}`}>
          {feedbackText.internalNoteLabel}
          <textarea
            id={`feedback-note-${record.id}`}
            value={note}
            maxLength={1000}
            aria-describedby={`feedback-note-count-${record.id}`}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <p
          className="admin-feedback-card__note-count"
          id={`feedback-note-count-${record.id}`}
        >
          {feedbackText.internalNoteCount(noteLength)}
        </p>
        {noteLength > 500 ? (
          <p className="admin-feedback-card__error" role="alert">
            {feedbackText.internalNoteTooLong}
          </p>
        ) : null}
        {saveError ? (
          <p className="admin-feedback-card__error" role="alert">
            {feedbackText.saveError}
          </p>
        ) : null}
        {saved ? (
          <p className="admin-feedback-card__saved" role="status">
            {feedbackText.saved}
          </p>
        ) : null}
        <Button type="submit" loading={saving} disabled={noteLength > 500}>
          {feedbackText.saveFollowup}
        </Button>
      </form>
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
  const [summary, setSummary] = useState<AdminFeedbackSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [draftFilters, setDraftFilters] = useState(initialFilters)
  const [filters, setFilters] = useState(initialFilters)
  const [filterError, setFilterError] = useState(false)
  const [page, setPage] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([
      getAdminFeedbackList({ ...filters, page }),
      getAdminFeedbackSummary({ from: filters.from, to: filters.to }),
    ])
      .then(([result, nextSummary]) => {
        if (!active) return
        setRecords(result.records)
        setTotalCount(result.totalCount)
        setSummary(nextSummary)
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

      <form
        className="admin-feedback__filters"
        aria-label={feedbackText.filtersLabel}
        onSubmit={applyFilters}
      >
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
        <>
          {summary ? (
            <FeedbackSummary
              summary={summary}
              range={summaryRangeLabel(filters.from, filters.to)}
            />
          ) : null}
          <EmptyState
            title={
              summary?.ratingCount === 0
                ? feedbackText.emptyTitle
                : feedbackText.noResultsTitle
            }
            description={
              summary?.ratingCount === 0
                ? feedbackText.emptyDescription
                : feedbackText.noResultsDescription
            }
          />
        </>
      ) : (
        <>
          {summary ? (
            <FeedbackSummary
              summary={summary}
              range={summaryRangeLabel(filters.from, filters.to)}
            />
          ) : null}
          <p className="admin-feedback__count">
            {feedbackText.filteredCount(totalCount)}
          </p>
          <ul className="admin-feedback__list">
            {records.map((record) => (
              <li key={record.id}>
                <FeedbackCard
                  record={record}
                  onSaved={() => setReloadKey((key) => key + 1)}
                />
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

function FeedbackSummary({
  summary,
  range,
}: {
  summary: AdminFeedbackSummary
  range: string
}) {
  const average =
    summary.ratingAverage === null
      ? feedbackText.noAverage
      : new Intl.NumberFormat('id-ID', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(summary.ratingAverage)

  return (
    <section
      className="admin-feedback-summary"
      aria-label={feedbackText.summaryHeading}
    >
      <p className="admin-feedback-summary__range">{range}</p>
      <dl>
        <div>
          <dt>{feedbackText.summaryCount}</dt>
          <dd>{summary.ratingCount}</dd>
        </div>
        <div>
          <dt>{feedbackText.summaryAverage}</dt>
          <dd>{average}</dd>
        </div>
      </dl>
    </section>
  )
}
