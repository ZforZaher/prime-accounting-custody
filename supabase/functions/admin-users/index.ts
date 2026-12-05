// admin-users: account management. Accounts are never self-created (CLAUDE.md §5).
//
// Actions (POST JSON { action, ... }), caller identified by their access token:
//   change_password { password }                          any active user, for themselves
//   create_user     { full_name, phone, role, branch_id?, password }   admin
//   reset_password  { user_id, password }                 admin, not for themselves
//   set_active      { user_id, active }                   admin, not for themselves
//
// Login emails are internal: <phone>@prime.local. Profile writes go through a client
// that carries the admin's own token, so RLS applies and the audit log records the admin.
import { createClient } from 'npm:@supabase/supabase-js@2'

const LOGIN_EMAIL_DOMAIN = 'prime.local'
const PHONE_RE = /^01[0-9]{9}$/
const MIN_PASSWORD = 8
const BANNED_FOREVER = '876000h' // ~100 years

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
const fail = (message: string, status = 400) => json({ error: message }, status)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('Method not allowed', 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.replace(/^Bearer\s+/i, '')

  const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const asCaller = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authHeader } },
  })

  const { data: userData } = await service.auth.getUser(token)
  const caller = userData?.user
  if (!caller) return fail('يجب تسجيل الدخول', 401)

  const { data: me } = await service
    .from('profiles')
    .select('id, role, active')
    .eq('id', caller.id)
    .maybeSingle()
  if (!me || !me.active) return fail('الحساب غير مفعّل', 403)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail('طلب غير صالح')
  }
  const action = body.action

  // ---- any user: choose own password ---------------------------------------
  if (action === 'change_password') {
    const password = String(body.password ?? '')
    const bad = passwordProblem(password)
    if (bad) return fail(bad)
    const { error } = await service.auth.admin.updateUserById(caller.id, { password })
    if (error) return fail(translateAuthError(error.message))
    const { error: pErr } = await service.from('profiles').update({ must_change_password: false }).eq('id', caller.id)
    if (pErr) return fail(pErr.message, 500)
    return json({ ok: true })
  }

  // ---- admin only ------------------------------------------------------------
  if (me.role !== 'admin') return fail('للمسؤولين فقط', 403)

  if (action === 'create_user') {
    const full_name = String(body.full_name ?? '').trim()
    const phone = normalizePhone(String(body.phone ?? ''))
    const role = body.role === 'admin' ? 'admin' : 'employee'
    const branch_id = body.branch_id ? String(body.branch_id) : null
    const password = String(body.password ?? '')
    if (!full_name) return fail('الاسم مطلوب')
    if (!PHONE_RE.test(phone)) return fail('رقم الموبايل يجب أن يكون 11 رقماً ويبدأ بـ 01')
    const bad = passwordProblem(password)
    if (bad) return fail(bad)

    const { data: created, error } = await service.auth.admin.createUser({
      email: `${phone}@${LOGIN_EMAIL_DOMAIN}`,
      password,
      email_confirm: true,
      user_metadata: { full_name },
    })
    if (error || !created.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? '')
      return fail(exists ? 'يوجد حساب بهذا الرقم بالفعل' : translateAuthError(error?.message ?? ''))
    }

    const { data: profile, error: pErr } = await asCaller
      .from('profiles')
      .insert({ id: created.user.id, full_name, phone, role, branch_id, must_change_password: true })
      .select()
      .single()
    if (pErr) {
      // No profile was written, so nothing references this auth user: remove it.
      await service.auth.admin.deleteUser(created.user.id)
      return fail(pErr.code === '23505' ? 'يوجد حساب بهذا الرقم بالفعل' : pErr.message)
    }
    return json({ ok: true, profile })
  }

  const targetId = String(body.user_id ?? '')
  if (!targetId) return fail('المستخدم مطلوب')
  if (targetId === caller.id) return fail('لا يمكنك تنفيذ هذا الإجراء على حسابك')

  if (action === 'reset_password') {
    const password = String(body.password ?? '')
    const bad = passwordProblem(password)
    if (bad) return fail(bad)
    const { data: rows, error: pErr } = await asCaller
      .from('profiles')
      .update({ must_change_password: true })
      .eq('id', targetId)
      .select('id')
    if (pErr) return fail(pErr.message, 500)
    if (!rows?.length) return fail('المستخدم غير موجود', 404)
    const { error } = await service.auth.admin.updateUserById(targetId, { password })
    if (error) return fail(translateAuthError(error.message))
    return json({ ok: true })
  }

  if (action === 'set_active') {
    const active = body.active === true
    const { data: rows, error: pErr } = await asCaller
      .from('profiles')
      .update({ active })
      .eq('id', targetId)
      .select('id')
    if (pErr) return fail(pErr.message)
    if (!rows?.length) return fail('المستخدم غير موجود', 404)
    // Banning also stops existing refresh tokens from working.
    const { error } = await service.auth.admin.updateUserById(targetId, {
      ban_duration: active ? 'none' : BANNED_FOREVER,
    })
    if (error) return fail(translateAuthError(error.message), 500)
    return json({ ok: true })
  }

  return fail('إجراء غير معروف')
})

// Accept Arabic-Indic digits, spaces and a +20 prefix: "+20 10 1234 5678" → "01012345678".
function normalizePhone(input: string): string {
  const western = input.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  return western.replace(/\D/g, '').replace(/^20(?=1)/, '0')
}

// Same rules as src/lib/password.ts: printable ASCII, no spaces, at least MIN_PASSWORD.
function passwordProblem(password: string): string | null {
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(password))
    return 'كلمة المرور فيها حروف عربية. حوّل لوحة المفاتيح إلى الإنجليزية'
  if (/\s/.test(password)) return 'كلمة المرور لا تحتوي على مسافات'
  if (!/^[\x21-\x7E]*$/.test(password)) return 'استخدم حروفاً إنجليزية وأرقاماً ورموزاً فقط'
  if (password.length < MIN_PASSWORD) return `كلمة المرور يجب ألا تقل عن ${MIN_PASSWORD} أحرف`
  return null
}

function translateAuthError(message: string): string {
  if (/password/i.test(message) && /(weak|short|least)/i.test(message)) return 'كلمة المرور ضعيفة؛ اختر كلمة أطول'
  return message || 'حدث خطأ غير متوقع'
}
