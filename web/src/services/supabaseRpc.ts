type RpcBody = Record<string, unknown>

export async function callSupabaseRpc(
  functionName: string,
  body: RpcBody = {},
): Promise<unknown> {
  const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

  if (!projectUrl || !anonKey) {
    throw new Error('Supabase belum dikonfigurasi untuk aplikasi web.')
  }

  const response = await fetch(
    `${projectUrl}/rest/v1/rpc/${encodeURIComponent(functionName)}`,
    {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
  )

  if (!response.ok) {
    throw new Error(`Permintaan ke server gagal (${response.status}).`)
  }

  return response.json()
}
