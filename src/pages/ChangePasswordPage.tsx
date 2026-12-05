import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Notice, PasswordField, Wordmark } from '../components/ui'
import { adminUsers } from '../lib/adminUsers'
import { useAuth } from '../lib/auth'
import { MIN_PASSWORD, passwordProblem } from '../lib/password'

export function ChangePasswordPage() {
  const { profile, signIn, signOut } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const forced = profile?.must_change_password ?? false
  const problem = password ? passwordProblem(password) : null
  const mismatch = confirm.length > 0 && confirm !== password
  const ready = !!password && !passwordProblem(password) && password === confirm

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!ready || !profile) return
    setError(null)
    setBusy(true)
    try {
      await adminUsers({ action: 'change_password', password })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
      return
    }
    // Changing the password ends every session on the server, this one included.
    // Sign in again with the new password: it keeps the user in the app and proves
    // the new password works.
    const message = await signIn(profile.phone, password)
    setBusy(false)
    if (message) {
      setError(`تم حفظ كلمة المرور، لكن تعذّر الدخول بها: ${message}`)
      return
    }
    navigate('/', { replace: true })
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
            <h1 className="text-xl font-bold text-navy">{forced ? 'اختر كلمة مرور جديدة' : 'تغيير كلمة المرور'}</h1>
            {forced && (
              <p className="mt-1 text-sm text-navy/60">
                أهلاً {profile?.full_name}. كلمة المرور الحالية مؤقتة، اختر كلمة مرور خاصة بك للمتابعة.
              </p>
            )}
          </div>

          {error && <Notice>{error}</Notice>}

          <PasswordField
            label="كلمة المرور الجديدة"
            name="new-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={`${MIN_PASSWORD} أحرف على الأقل، بالإنجليزية: حروف وأرقام ورموز`}
            error={problem}
          />
          <PasswordField
            label="أعد كتابة كلمة المرور"
            name="confirm-password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch ? 'كلمتا المرور غير متطابقتين' : null}
          />

          <Button type="submit" busy={busy} disabled={!ready} className="w-full">
            حفظ كلمة المرور
          </Button>
          {forced ? (
            <Button type="button" variant="ghost" className="w-full" onClick={() => void signOut()}>
              خروج
            </Button>
          ) : (
            <Button type="button" variant="ghost" className="w-full" onClick={() => navigate(-1)}>
              إلغاء
            </Button>
          )}
        </form>
      </main>
    </div>
  )
}
