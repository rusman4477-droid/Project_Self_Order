import { afterEach, describe, expect, it, vi } from 'vitest'
import { validateTableCode } from './customerData'

describe('customer data RPC', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('validates a QR code with the public server RPC', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co/')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            is_valid: true,
            table_id: 'table-5',
            label: 'Meja 5',
          },
        ]),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(validateTableCode('abc234de')).resolves.toEqual({
      id: 'table-5',
      label: 'Meja 5',
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.example.supabase.co/rest/v1/rpc/validate_table_code',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ p_code: 'abc234de' }),
      }),
    )
  })

  it('treats a non-active QR code as invalid', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify([{ is_valid: false, table_id: null, label: null }]),
            { status: 200 },
          ),
        ),
    )

    await expect(validateTableCode('abc234de')).resolves.toBeNull()
  })
})
