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
export const PHONE_RE = /^01[0-9]{9}$/

/** Accept Arabic-Indic digits, spaces and a +20 prefix: "+20 10 1234 5678" → "01012345678". */
export function normalizePhone(input: string): string {
  const western = input.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  return western.replace(/\D/g, '').replace(/^20(?=1)/, '0')
}

export function phoneToLoginEmail(phone: string): string {
  return `${normalizePhone(phone)}@${LOGIN_EMAIL_DOMAIN}`
}
