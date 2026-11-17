export function Spinner({ label = 'Memuat' }: { label?: string }) {
  return (
    <span className="ui-spinner" role="status" aria-label={label}>
      <span className="ui-spinner__circle" aria-hidden="true" />
      <span className="ui-spinner__label">{label}</span>
    </span>
  )
}
