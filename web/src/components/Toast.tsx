import type { ReactNode } from 'react'

type ToastProps = {
  message: ReactNode
  tone?: 'neutral' | 'success' | 'danger'
  visible?: boolean
}

export function Toast({
  message,
  tone = 'neutral',
  visible = true,
}: ToastProps) {
  if (!visible) return null

  return (
    <div
      className={`ui-toast ui-toast--${tone}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {message}
    </div>
  )
}
