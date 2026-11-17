import { describe, expect, it } from 'vitest'
import { formatRupiah, formatWita } from './format'

describe('formatRupiah', () => {
  it('formats integer rupiah with Indonesian separators', () => {
    expect(formatRupiah(25000)).toBe('Rp 25.000')
  })

  it('rounds non-integer rupiah and rejects invalid values', () => {
    expect(formatRupiah(25000.6)).toBe('Rp 25.001')
    expect(() => formatRupiah(Number.NaN)).toThrow(TypeError)
  })
})

describe('formatWita', () => {
  it('converts UTC to Asia/Makassar and includes WITA', () => {
    expect(formatWita('2026-11-17T23:30:00Z')).toBe(
      '18 November 2026, 07:30 WITA',
    )
  })

  it('rejects invalid dates', () => {
    expect(() => formatWita('bukan-tanggal')).toThrow(TypeError)
  })
})
