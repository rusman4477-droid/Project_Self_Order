import { afterEach, describe, expect, it } from 'vitest'
import { readFeedbackPromptMarker, saveFeedbackPromptMarker } from './feedbackPrompt'

const token = '123e4567-e89b-42d3-a456-426614174000'

describe('feedback prompt marker', () => {
  afterEach(() => {
    window.sessionStorage.clear()
  })

  it('stores dismissal state in sessionStorage per order', () => {
    saveFeedbackPromptMarker(token, 'dismissed')

    expect(readFeedbackPromptMarker(token)).toBe('dismissed')
    expect(readFeedbackPromptMarker('123e4567-e89b-42d3-a456-426614174001')).toBeNull()
    expect(window.localStorage.length).toBe(0)
  })

  it('ignores unknown marker values', () => {
    window.sessionStorage.setItem(`makankuy:feedback-prompt:${token}`, 'unknown')

    expect(readFeedbackPromptMarker(token)).toBeNull()
  })
})
