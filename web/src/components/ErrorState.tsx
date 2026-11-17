import { Button } from './Button'
import { teks } from '../teks/id'

type ErrorStateProps = {
  title: string
  description: string
  onRetry: () => void
  retryLabel?: string
}

export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = teks.ui.retry,
}: ErrorStateProps) {
  return (
    <section className="ui-state ui-state--error" role="alert">
      <h2>{title}</h2>
      <p>{description}</p>
      <Button variant="secondary" onClick={onRetry}>
        {retryLabel}
      </Button>
    </section>
  )
}
