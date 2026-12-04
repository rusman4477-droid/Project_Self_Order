import { getSupabaseClient } from './supabaseClient'

export type AdminStaffAccount = {
  userId: string
  email: string
  isActive: boolean
}

export type StaffManagementErrorCode =
  | 'ACCOUNT_ALREADY_EXISTS'
  | 'FORBIDDEN'
  | 'INTERNAL_ERROR'
  | 'INVALID_REQUEST'
  | 'STAFF_ALREADY_INACTIVE'
  | 'STAFF_INACTIVE'
  | 'STAFF_NOT_FOUND'
  | 'UNAUTHORIZED'

export class StaffManagementError extends Error {
  readonly code: StaffManagementErrorCode

  constructor(code: StaffManagementErrorCode) {
    super(code)
    this.name = 'StaffManagementError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isStaffManagementErrorCode(value: unknown): value is StaffManagementErrorCode {
  return (
    value === 'ACCOUNT_ALREADY_EXISTS' ||
    value === 'FORBIDDEN' ||
    value === 'INTERNAL_ERROR' ||
    value === 'INVALID_REQUEST' ||
    value === 'STAFF_ALREADY_INACTIVE' ||
    value === 'STAFF_INACTIVE' ||
    value === 'STAFF_NOT_FOUND' ||
    value === 'UNAUTHORIZED'
  )
}

async function invokeStaffFunction(body: Record<string, string>): Promise<unknown> {
  const { data, error } = await getSupabaseClient().functions.invoke('manage-staff', {
    body,
  })
  if (error) {
    let code: unknown = null
    if ('context' in error && error.context instanceof Response) {
      try {
        const errorBody: unknown = await error.context.clone().json()
        if (isRecord(errorBody) && isRecord(errorBody.error)) {
          code = errorBody.error.code
        }
      } catch {
        code = null
      }
    }
    throw new StaffManagementError(
      isStaffManagementErrorCode(code) ? code : 'INTERNAL_ERROR',
    )
  }
  return data
}

function mapStaff(value: unknown): AdminStaffAccount {
  if (
    !isRecord(value) ||
    typeof value.user_id !== 'string' ||
    typeof value.email !== 'string' ||
    typeof value.is_active !== 'boolean'
  ) {
    throw new Error('Daftar akun staf dari server tidak valid.')
  }
  return {
    userId: value.user_id,
    email: value.email,
    isActive: value.is_active,
  }
}

export async function getAdminStaffAccounts(): Promise<AdminStaffAccount[]> {
  const result = await invokeStaffFunction({ action: 'list' })
  if (!isRecord(result) || !Array.isArray(result.staff)) {
    throw new Error('Daftar akun staf dari server tidak lengkap.')
  }
  return result.staff.map(mapStaff)
}

export async function createAdminStaffAccount(input: {
  email: string
  password: string
}): Promise<AdminStaffAccount> {
  const result = await invokeStaffFunction({
    action: 'create',
    email: input.email,
    password: input.password,
  })
  if (!isRecord(result)) {
    throw new Error('Akun staf dari server tidak lengkap.')
  }
  return mapStaff(result.staff)
}

export async function deactivateAdminStaffAccount(userId: string): Promise<void> {
  await invokeStaffFunction({ action: 'deactivate', user_id: userId })
}

export async function resetAdminStaffPassword(input: {
  userId: string
  password: string
}): Promise<void> {
  await invokeStaffFunction({
    action: 'reset_password',
    user_id: input.userId,
    password: input.password,
  })
}
