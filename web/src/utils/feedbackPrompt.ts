export type FeedbackPromptMarker =
  'shown' | 'dismissal-pending' | 'dismissed' | 'reopened' | 'submitted'

function storageKey(token: string): string {
  return `makankuy:feedback-prompt:${token}`
}

export function readFeedbackPromptMarker(token: string): FeedbackPromptMarker | null {
  const value = window.sessionStorage.getItem(storageKey(token))
  if (
    value === 'shown' ||
    value === 'dismissal-pending' ||
    value === 'dismissed' ||
    value === 'reopened' ||
    value === 'submitted'
  ) {
    return value
  }
  return null
}

export function saveFeedbackPromptMarker(
  token: string,
  marker: FeedbackPromptMarker,
): void {
  window.sessionStorage.setItem(storageKey(token), marker)
}
