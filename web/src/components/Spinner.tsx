import { teks } from '../teks/id'

export function Spinner({ label = teks.ui.loading }: { label?: string }) {
  return (
    <span className="ui-spinner" role="status" aria-label={label}>
      <span className="ui-spinner__circle" aria-hidden="true" />
      <span className="ui-spinner__label">{label}</span>
    </span>
  )
}
