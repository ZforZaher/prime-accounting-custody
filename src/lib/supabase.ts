import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  console.warn('Supabase env vars are missing: copy .env.example to .env.local')
}

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true },
})

// Employees log in with a phone number + password. Supabase Auth uses an
// internal email derived from the phone; employees never see it.
export const LOGIN_EMAIL_DOMAIN = 'prime.local'

export function phoneToLoginEmail(phone: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^20/, '0') // +20 10… → 010…
  return `${digits}@${LOGIN_EMAIL_DOMAIN}`
}
