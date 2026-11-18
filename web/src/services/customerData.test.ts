import { afterEach, describe, expect, it, vi } from 'vitest'
import { getPublicCafeInfo, getPublicMenu, validateTableCode } from './customerData'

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

  it('loads categories and active menu fields through the public RPC', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            category_id: 'category-coffee',
            category_name: 'Kopi',
            category_sort_order: 1,
            product_id: 'product-coffee',
            product_name: 'Kopi Tarakan',
            description: 'Kopi susu.',
            price_rupiah: 22000,
            image_path: null,
            is_available: true,
            is_top: true,
            is_recommended: false,
            product_sort_order: 2,
            has_option_groups: true,
          },
        ]),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getPublicMenu()).resolves.toEqual({
      categories: [{ id: 'category-coffee', name: 'Kopi', sortOrder: 1 }],
      products: [
        {
          id: 'product-coffee',
          categoryId: 'category-coffee',
          categoryName: 'Kopi',
          name: 'Kopi Tarakan',
          description: 'Kopi susu.',
          priceRupiah: 22000,
          imagePath: null,
          isAvailable: true,
          isTop: true,
          isRecommended: false,
          sortOrder: 2,
          hasOptionGroups: true,
        },
      ],
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.example.supabase.co/rest/v1/rpc/get_public_menu',
      expect.objectContaining({ method: 'POST', body: '{}' }),
    )
  })

  it('reads the optional maps review URL from public cafe settings', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            {
              display_name: 'Makan Kuy',
              logo_url: null,
              google_maps_url: 'https://maps.google.com/?q=Makan+Kuy',
              tax_basis_points: 0,
              service_fee_basis_points: 0,
              qris_enabled: true,
              cash_enabled: true,
            },
          ]),
          { status: 200 },
        ),
      ),
    )

    await expect(getPublicCafeInfo()).resolves.toEqual({
      displayName: 'Makan Kuy',
      logoUrl: null,
      googleMapsUrl: 'https://maps.google.com/?q=Makan+Kuy',
      taxBasisPoints: 0,
      serviceFeeBasisPoints: 0,
      qrisEnabled: true,
      cashEnabled: true,
    })
  })

  it('rejects unsafe maps URLs returned by cafe settings', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify([
            {
              display_name: 'Makan Kuy',
              logo_url: null,
              google_maps_url: 'javascript:alert(1)',
              tax_basis_points: 0,
              service_fee_basis_points: 0,
              qris_enabled: true,
              cash_enabled: true,
            },
          ]),
          { status: 200 },
        ),
      ),
    )

    await expect(getPublicCafeInfo()).rejects.toThrow(
      'URL ulasan kafe dari server tidak valid.',
    )
  })
})
