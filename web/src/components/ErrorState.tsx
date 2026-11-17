import { Button } from './Button'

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
  retryLabel = 'Coba lagi',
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
