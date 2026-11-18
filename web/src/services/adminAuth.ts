import type { Session } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabaseClient'

export type AdminRole = 'admin' | 'staf'

export async function signInAdmin(email: string, password: string): Promise<Session> {
  const { data, error } = await getSupabaseClient().auth.signInWithPassword({
    email: email.trim(),
    password,
  })

  if (error) throw error
  if (!data.session) {
    throw new Error('Supabase tidak mengembalikan sesi setelah login.')
  }

  return data.session
}

export async function signOutAdmin(): Promise<void> {
  const { error } = await getSupabaseClient().auth.signOut()
  if (error) throw error
}

export async function getAdminRole(): Promise<AdminRole | null> {
  const client = getSupabaseClient()
  const { data: isAdmin, error: adminError } = await client.rpc('is_admin')

  if (adminError) throw adminError
  if (typeof isAdmin !== 'boolean') {
    throw new Error('Respons peran admin tidak valid.')
  }
  if (isAdmin) return 'admin'

  const { data: isStaff, error: staffError } = await client.rpc('is_staf')
  if (staffError) throw staffError
  if (typeof isStaff !== 'boolean') {
    throw new Error('Respons peran staf tidak valid.')
  }

  return isStaff ? 'staf' : null
}
