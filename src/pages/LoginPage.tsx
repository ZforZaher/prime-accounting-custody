import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Button, Notice, PasswordField, TextField, Wordmark } from '../components/ui'
import { useAuth } from '../lib/auth'
import { hasArabic } from '../lib/password'
import { normalizePhone, PHONE_RE } from '../lib/supabase'

export function LoginPage() {
  const { session, profile, signIn } = useAuth()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (session && profile) return <Navigate to="/" replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!PHONE_RE.test(normalizePhone(phone))) {
      setPhoneError('اكتب رقم الموبايل كاملاً: 11 رقماً يبدأ بـ 01')
      return
    }
    setPhoneError(null)
    setBusy(true)
    const message = await signIn(phone, password)
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <div className="flex min-h-dvh flex-col bg-navy-50/60">
      <header className="bg-navy px-6 pt-10 pb-16">
        <div className="mx-auto max-w-sm">
          <Wordmark inverted />
        </div>
      </header>

      <main className="-mt-10 flex-1 px-4 pb-10">
        <form
          onSubmit={onSubmit}
          noValidate
          className="mx-auto max-w-sm space-y-5 rounded-2xl bg-white p-6 shadow-[0_8px_30px_rgb(31_42_92/0.08)]"
        >
          <div>
            <h1 className="text-xl font-bold text-navy">تسجيل الدخول</h1>
            <p className="mt-1 text-sm text-navy/60">نظام العُهد</p>
          </div>

          {error && <Notice>{error}</Notice>}

          <TextField
            label="رقم الموبايل"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="username"
            dir="ltr"
            placeholder="01xxxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={phoneError}
            required
          />
          <PasswordField
            label="كلمة المرور"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={
              hasArabic(password) ? (
                <span className="text-amber-700">لوحة المفاتيح على العربي. كلمات المرور تُكتب بالإنجليزية عادةً</span>
              ) : null
            }
            required
          />

          <Button type="submit" busy={busy} disabled={!phone || !password} className="w-full">
            دخول
          </Button>

          <p className="text-center text-sm text-navy/60">نسيت كلمة المرور؟ اطلب من الإدارة إعادة تعيينها.</p>
        </form>
      </main>
    </div>
  )
}
