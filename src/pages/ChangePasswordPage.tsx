import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Notice, TextField, Wordmark } from '../components/ui'
import { adminUsers } from '../lib/adminUsers'
import { useAuth } from '../lib/auth'

const MIN = 8

export function ChangePasswordPage() {
  const { profile, refreshProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const forced = profile?.must_change_password ?? false
  const tooShort = password.length > 0 && password.length < MIN
  const mismatch = confirm.length > 0 && confirm !== password

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < MIN || password !== confirm) return
    setError(null)
    setBusy(true)
    try {
      await adminUsers({ action: 'change_password', password })
      await refreshProfile()
      navigate('/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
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

          <TextField
            label="كلمة المرور الجديدة"
            name="new-password"
            type="password"
            autoComplete="new-password"
            dir="ltr"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={`${MIN} أحرف على الأقل`}
            error={tooShort ? `${MIN} أحرف على الأقل` : null}
          />
          <TextField
            label="أعد كتابة كلمة المرور"
            name="confirm-password"
            type="password"
            autoComplete="new-password"
            dir="ltr"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch ? 'كلمتا المرور غير متطابقتين' : null}
          />

          <Button
            type="submit"
            busy={busy}
            disabled={password.length < MIN || password !== confirm}
            className="w-full"
          >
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
