import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Profile, Role } from './auth'
import { supabase } from './supabase'

type Action =
  | { action: 'change_password'; password: string }
  | { action: 'create_user'; full_name: string; phone: string; role: Role; branch_id?: string | null; password: string }
  | { action: 'reset_password'; user_id: string; password: string }
  | { action: 'set_active'; user_id: string; active: boolean }

interface Result {
  ok?: boolean
  profile?: Profile
}

/** Call the admin-users Edge Function. Throws an Error with an Arabic message on failure. */
export async function adminUsers(payload: Action): Promise<Result> {
  const { data, error } = await supabase.functions.invoke<Result>('admin-users', { body: payload })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.error ?? 'حدث خطأ غير متوقع')
    }
    throw new Error('لا يوجد اتصال بالخادم. حاول مرة أخرى')
  }
  return data ?? {}
}

// No look-alike characters (0/O, 1/l/I), so it can be read out or copied by hand.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** A random temporary password; the user replaces it at first login. */
export function temporaryPassword(length = 10): string {
  const bytes = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}
