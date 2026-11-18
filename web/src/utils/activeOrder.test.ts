import { beforeEach, describe, expect, it } from 'vitest'
import {
  getActiveOrderToken,
  getActiveOrderTokens,
  removeActiveOrderToken,
  saveActiveOrderToken,
} from './activeOrder'

const firstToken = '123e4567-e89b-42d3-a456-426614174000'
const secondToken = '123e4567-e89b-42d3-a456-426614174001'

describe('active order token storage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('stores a deduplicated list and returns its latest token', () => {
    saveActiveOrderToken(firstToken)
    saveActiveOrderToken(secondToken)
    saveActiveOrderToken(firstToken)

    expect(getActiveOrderTokens()).toEqual([secondToken, firstToken])
    expect(getActiveOrderToken()).toBe(firstToken)
  })

  it('continues reading the previous single-token storage format', () => {
    window.localStorage.setItem('makankuy.active-order-token.v1', firstToken)

    expect(getActiveOrderToken()).toBe(firstToken)
  })

  it('removes completed tokens and points to the newest remaining order', () => {
    saveActiveOrderToken(firstToken)
    saveActiveOrderToken(secondToken)

    removeActiveOrderToken(secondToken)

    expect(getActiveOrderTokens()).toEqual([firstToken])
    expect(getActiveOrderToken()).toBe(firstToken)
  })

  it('rejects invalid tokens before saving them', () => {
    expect(() => saveActiveOrderToken('not-a-token')).toThrow(
      'Token pesanan dari server tidak valid.',
    )
    expect(getActiveOrderTokens()).toEqual([])
  })
})
