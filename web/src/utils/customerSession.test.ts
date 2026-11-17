import { beforeEach, describe, expect, it } from 'vitest'
import {
  CUSTOMER_NAME_MAX_LENGTH,
  getCustomerSession,
  saveCustomerSession,
} from './customerSession'

describe('customer session storage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('stores the trimmed name and selected table for refreshes', () => {
    saveCustomerSession({
      name: '  Rani  ',
      tableId: 'table-5',
      tableLabel: 'Meja 5',
    })

    expect(getCustomerSession()).toEqual({
      name: 'Rani',
      tableId: 'table-5',
      tableLabel: 'Meja 5',
    })
  })

  it('discards incomplete or malformed stored sessions', () => {
    window.localStorage.setItem(
      'makankuy.customer-session.v1',
      JSON.stringify({ name: 'Rani', tableId: 'table-5' }),
    )
    expect(getCustomerSession()).toBeNull()

    window.localStorage.setItem('makankuy.customer-session.v1', '{malformed')
    expect(getCustomerSession()).toBeNull()
  })

  it('limits names by Unicode character count', () => {
    expect(CUSTOMER_NAME_MAX_LENGTH).toBe(40)
    expect(() =>
      saveCustomerSession({
        name: 'a'.repeat(41),
        tableId: 'table-5',
        tableLabel: 'Meja 5',
      }),
    ).toThrow('Sesi pelanggan tidak lengkap atau tidak valid.')
  })
})
