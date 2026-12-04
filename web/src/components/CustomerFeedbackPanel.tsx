import { useRef, useState, type FormEvent } from 'react'
import { OrderRequestError } from '../services/orderData'
import { teks } from '../teks/id'
import './CustomerFeedbackPanel.css'

type CustomerFeedbackPanelProps = {
  mapsUrl: string | null
  mapsLoading: boolean
  mapsError: boolean
  onRetryMaps: () => void
  onClose: () => void
  onSubmit: (rating: number, comment: string) => Promise<void>
  onSubmitted: () => void
}

const ratingValues = [1, 2, 3, 4, 5]

export function CustomerFeedbackPanel({
  mapsUrl,
  mapsLoading,
  mapsError,
  onRetryMaps,
  onClose,
  onSubmit,
  onSubmitted,
}: CustomerFeedbackPanelProps) {
  const [rating, setRating] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [alreadySubmitted, setAlreadySubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const requestInFlight = useRef(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (rating === null || requestInFlight.current) return

    requestInFlight.current = true
    setSubmitting(true)
    setSubmitError(null)
    try {
      await onSubmit(rating, comment)
      onSubmitted()
      setSubmitted(true)
    } catch (error) {
      if (
        error instanceof OrderRequestError &&
        error.code === 'FEEDBACK_ALREADY_SUBMITTED'
      ) {
        onSubmitted()
        setAlreadySubmitted(true)
        setSubmitted(true)
      } else {
        setSubmitError(teks.pages.status.feedbackSubmitError)
      }
    } finally {
      requestInFlight.current = false
      setSubmitting(false)
    }
  }

  function updateComment(value: string) {
    const characters = Array.from(value)
    setComment(characters.length > 500 ? characters.slice(0, 500).join('') : value)
    setSubmitError(null)
  }

  return (
    <section className="status-feedback" aria-labelledby="status-feedback-title">
      <header className="status-feedback__header">
        <div>
          <h2 id="status-feedback-title">{teks.pages.status.feedbackTitle}</h2>
          <p>{teks.pages.status.feedbackDescription}</p>
        </div>
        <button
          className="status-feedback__close"
          type="button"
          aria-label={teks.pages.status.feedbackClose}
          onClick={onClose}
        >
          {teks.ui.close}
        </button>
      </header>

      {mapsUrl ? (
        <a
          className="ui-button ui-button--secondary status-feedback__maps"
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {teks.pages.menu.mapsReview}
        </a>
      ) : mapsLoading ? (
        <p className="status-feedback__maps-loading" role="status">
          {teks.pages.status.feedbackMapsLoading}
        </p>
      ) : mapsError ? (
        <div className="status-feedback__maps-error" role="status">
          <p>{teks.pages.status.feedbackMapsLoadError}</p>
          <button
            className="ui-button ui-button--secondary"
            type="button"
            onClick={onRetryMaps}
          >
            {teks.pages.status.feedbackMapsRetry}
          </button>
        </div>
      ) : null}

      {submitted ? (
        <p className="status-feedback__result" role="status" aria-live="polite">
          {alreadySubmitted
            ? teks.pages.status.feedbackAlreadySent
            : teks.pages.status.feedbackSuccess}
        </p>
      ) : (
        <form className="status-feedback__form" onSubmit={handleSubmit}>
          <fieldset
            className="status-feedback__ratings"
            aria-required="true"
            disabled={submitting}
          >
            <legend>{teks.pages.status.feedbackRatingLegend}</legend>
            <div className="status-feedback__rating-options">
              {ratingValues.map((value) => (
                <label className="status-feedback__rating-option" key={value}>
                  <input
                    type="radio"
                    name="feedback-rating"
                    value={value}
                    checked={rating === value}
                    onChange={() => {
                      setRating(value)
                      setSubmitError(null)
                    }}
                  />
                  <span aria-hidden="true">
                    {rating !== null && value <= rating ? '★' : '☆'}
                  </span>
                  <span>{teks.pages.status.feedbackRatingOption(value)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label
            className="status-feedback__comment-label"
            htmlFor="status-feedback-comment"
          >
            {teks.pages.status.feedbackCommentLabel}
          </label>
          <textarea
            id="status-feedback-comment"
            name="comment"
            rows={4}
            value={comment}
            maxLength={1000}
            placeholder={teks.pages.status.feedbackCommentPlaceholder}
            aria-describedby="status-feedback-comment-count"
            disabled={submitting}
            onChange={(event) => updateComment(event.target.value)}
          />
          <span className="status-feedback__count" id="status-feedback-comment-count">
            {teks.pages.status.feedbackCommentCount(Array.from(comment).length)}
          </span>

          {submitError ? (
            <p className="status-feedback__error" role="alert">
              {submitError}
            </p>
          ) : null}

          <button
            className="ui-button ui-button--primary"
            type="submit"
            disabled={submitting || rating === null}
            aria-busy={submitting}
          >
            {submitting
              ? teks.pages.status.feedbackSubmitting
              : teks.pages.status.feedbackSubmit}
          </button>
        </form>
      )}
    </section>
  )
}
