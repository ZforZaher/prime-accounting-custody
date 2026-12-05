import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Notice, TextField } from '../../components/ui'
import { adminUsers, temporaryPassword } from '../../lib/adminUsers'
import { useAuth, type Profile, type Role } from '../../lib/auth'
import { passwordProblem } from '../../lib/password'
import { normalizePhone, PHONE_RE, supabase } from '../../lib/supabase'

interface Branch {
  id: string
  name: string
}

/** Shown once after creating an account or resetting a password. */
interface Handover {
  name: string
  phone: string
  password: string
  isNew: boolean
}

export function AccountsPage() {
  const { profile: me } = useAuth()
  const [people, setPeople] = useState<Profile[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [handover, setHandover] = useState<Handover | null>(null)
  const [rowBusy, setRowBusy] = useState<string | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [p, b] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone, role, branch_id, active, must_change_password')
        .order('active', { ascending: false })
        .order('full_name'),
      supabase.from('branches').select('id, name').eq('active', true).order('name'),
    ])
    if (p.error) setLoadError('تعذّر تحميل الحسابات. حدّث الصفحة.')
    else setPeople(p.data as Profile[])
    if (!b.error) setBranches(b.data)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function resetPassword(person: Profile) {
    if (!window.confirm(`إعادة تعيين كلمة مرور ${person.full_name}؟ ستتوقف كلمة المرور الحالية فوراً.`)) return
    const password = temporaryPassword()
    setRowBusy(person.id)
    setRowError(null)
    try {
      await adminUsers({ action: 'reset_password', user_id: person.id, password })
      setHandover({ name: person.full_name, phone: person.phone, password, isNew: false })
      await load()
    } catch (err) {
      setRowError((err as Error).message)
    } finally {
      setRowBusy(null)
    }
  }

  async function toggleActive(person: Profile) {
    const next = !person.active
    const question = next
      ? `إعادة تفعيل حساب ${person.full_name}؟`
      : `إيقاف حساب ${person.full_name}؟ سيخرج من التطبيق ولن يستطيع الدخول. بياناته تبقى محفوظة.`
    if (!window.confirm(question)) return
    setRowBusy(person.id)
    setRowError(null)
    try {
      await adminUsers({ action: 'set_active', user_id: person.id, active: next })
      await load()
    } catch (err) {
      setRowError((err as Error).message)
    } finally {
      setRowBusy(null)
    }
  }

  const branchName = (id: string | null) => branches.find((b) => b.id === id)?.name

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">الحسابات</h1>
        <p className="mt-1 text-sm text-navy/60">
          الحسابات تُنشأ من هنا فقط. كل حساب يبدأ بكلمة مرور مؤقتة يغيّرها صاحبها عند أول دخول.
        </p>
      </div>

      {handover && <HandoverCard handover={handover} onClose={() => setHandover(null)} />}

      <CreateAccountForm
        branches={branches}
        onCreated={async (h) => {
          setHandover(h)
          await load()
        }}
      />

      <section aria-labelledby="people-heading" className="space-y-3">
        <h2 id="people-heading" className="text-lg font-bold text-navy">
          كل الحسابات <span className="font-normal text-navy/50">({people.length})</span>
        </h2>
        {loadError && <Notice>{loadError}</Notice>}
        {rowError && <Notice>{rowError}</Notice>}
        <ul className="divide-y divide-navy-100 overflow-hidden rounded-2xl border border-navy-100 bg-white">
          {people.map((person) => {
            const isMe = person.id === me?.id
            return (
              <li key={person.id} className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 ${person.active ? '' : 'bg-navy-50/50'}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-medium ${person.active ? 'text-navy-900' : 'text-navy/50'}`}>{person.full_name}</span>
                    <RoleBadge role={person.role} />
                    {!person.active && <span className="rounded-md bg-navy/10 px-2 py-0.5 text-xs text-navy/70">موقوف</span>}
                    {person.active && person.must_change_password && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800">لم يدخل بعد</span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-navy/60">
                    <span dir="ltr">{person.phone}</span>
                    {branchName(person.branch_id) && <span>{branchName(person.branch_id)}</span>}
                  </div>
                </div>
                {isMe ? (
                  <span className="text-sm text-navy/50">حسابك</span>
                ) : (
                  <div className="flex gap-2">
                    {person.active && (
                      <Button variant="secondary" busy={rowBusy === person.id} onClick={() => void resetPassword(person)}>
                        كلمة مرور جديدة
                      </Button>
                    )}
                    <Button
                      variant={person.active ? 'danger' : 'secondary'}
                      disabled={rowBusy === person.id}
                      onClick={() => void toggleActive(person)}
                    >
                      {person.active ? 'إيقاف' : 'تفعيل'}
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </main>
  )
}

function RoleBadge({ role }: { role: Role }) {
  return role === 'admin' ? (
    <span className="rounded-md bg-navy px-2 py-0.5 text-xs text-white">مسؤول</span>
  ) : (
    <span className="rounded-md bg-navy-50 px-2 py-0.5 text-xs text-navy">موظف</span>
  )
}

function CreateAccountForm({ branches, onCreated }: { branches: Branch[]; onCreated: (h: Handover) => Promise<void> }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<Role>('employee')
  const [branchId, setBranchId] = useState('')
  const [password, setPassword] = useState(() => temporaryPassword())
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const passwordError = password ? passwordProblem(password) : null

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const cleanPhone = normalizePhone(phone)
    if (!PHONE_RE.test(cleanPhone)) {
      setPhoneError('11 رقماً يبدأ بـ 01')
      return
    }
    setPhoneError(null)
    if (passwordProblem(password)) return
    setBusy(true)
    try {
      await adminUsers({
        action: 'create_user',
        full_name: name.trim(),
        phone: cleanPhone,
        role,
        branch_id: branchId || null,
        password,
      })
      await onCreated({ name: name.trim(), phone: cleanPhone, password, isNew: true })
      setName('')
      setPhone('')
      setRole('employee')
      setBranchId('')
      setPassword(temporaryPassword())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="create-heading" className="rounded-2xl border border-navy-100 bg-white p-5">
      <h2 id="create-heading" className="text-lg font-bold text-navy">
        حساب جديد
      </h2>
      <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-4 sm:grid-cols-2">
        {error && (
          <div className="sm:col-span-2">
            <Notice>{error}</Notice>
          </div>
        )}
        <TextField label="الاسم" name="full_name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <TextField
          label="رقم الموبايل"
          name="new_phone"
          type="tel"
          inputMode="numeric"
          dir="ltr"
          placeholder="01xxxxxxxxx"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={phoneError}
          hint="سيُستخدم لتسجيل الدخول"
          autoComplete="off"
        />
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium text-navy">الصلاحية</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['employee', 'admin'] as const).map((r) => (
              <label
                key={r}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-navy ${
                  role === r ? 'border-navy bg-navy text-white' : 'border-navy-100 text-navy hover:bg-navy-50'
                }`}
              >
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                {r === 'employee' ? 'موظف' : 'مسؤول'}
              </label>
            ))}
          </div>
        </fieldset>
        {branches.length > 0 && (
          <div>
            <label htmlFor="branch" className="mb-1.5 block text-sm font-medium text-navy">
              الفرع
            </label>
            <select
              id="branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="block min-h-12 w-full rounded-xl border border-navy-100 bg-white px-3 text-base text-navy-900 focus:outline-2 focus:outline-navy"
            >
              <option value="">بدون فرع</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="temp-password" className="mb-1.5 block text-sm font-medium text-navy">
            كلمة المرور المؤقتة
          </label>
          <div className="flex gap-2">
            <input
              id="temp-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              dir="ltr"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby="temp-password-note"
              className={`block min-h-12 w-full min-w-0 rounded-xl border bg-white px-3.5 font-mono text-base tracking-wider text-navy-900 focus:outline-2 focus:outline-offset-0 focus:outline-navy ${passwordError ? 'border-brand-red' : 'border-navy-100'}`}
            />
            <Button type="button" variant="secondary" className="shrink-0" onClick={() => setPassword(temporaryPassword())}>
              توليد
            </Button>
          </div>
          <p id="temp-password-note" className={`mt-1.5 text-sm ${passwordError ? 'text-brand-red' : 'text-navy/60'}`}>
            {passwordError ?? 'اكتبها أو اضغط توليد. سيغيّرها صاحب الحساب عند أول دخول'}
          </p>
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" busy={busy} disabled={!name.trim() || !phone || !!passwordProblem(password)}>
            إنشاء الحساب
          </Button>
        </div>
      </form>
    </section>
  )
}

function HandoverCard({ handover, onClose }: { handover: Handover; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const text = `نظام العُهد\nرقم الموبايل: ${handover.phone}\nكلمة المرور المؤقتة: ${handover.password}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
      <h2 className="font-bold text-emerald-900">
        {handover.isNew ? `تم إنشاء حساب ${handover.name}` : `كلمة مرور جديدة لـ ${handover.name}`}
      </h2>
      <p className="mt-1 text-sm text-emerald-900/80">
        سلّم هذه البيانات لصاحب الحساب. ستظهر الآن فقط، وسيُطلب منه تغيير كلمة المرور عند أول دخول.
      </p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-white px-4 py-3">
          <dt className="text-xs text-navy/60">رقم الموبايل</dt>
          <dd className="mt-0.5 text-lg font-medium text-navy-900" dir="ltr">
            {handover.phone}
          </dd>
        </div>
        <div className="rounded-xl bg-white px-4 py-3">
          <dt className="text-xs text-navy/60">كلمة المرور المؤقتة</dt>
          <dd className="mt-0.5 font-mono text-lg font-medium tracking-wider text-navy-900" dir="ltr">
            {handover.password}
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          {copied ? 'تم النسخ' : 'نسخ البيانات'}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          تم
        </Button>
      </div>
    </section>
  )
}
