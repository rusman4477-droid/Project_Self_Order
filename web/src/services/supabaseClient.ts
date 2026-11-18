import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

export class SupabaseConfigurationError extends Error {
  constructor() {
    super('Supabase belum dikonfigurasi untuk aplikasi web.')
    this.name = 'SupabaseConfigurationError'
  }
}

export function getSupabaseClient(): SupabaseClient {
  if (client) return client

  const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '')
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

  if (!projectUrl || !anonKey) {
    throw new SupabaseConfigurationError()
  }

  client = createClient(projectUrl, anonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storage: window.sessionStorage,
    },
  })

  return client
}
