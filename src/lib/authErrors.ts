/** Translate Supabase Auth errors into what the user should do next. */
export function loginErrorMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'رقم الموبايل أو كلمة المرور غير صحيحة'
  if (/banned/i.test(message)) return 'هذا الحساب موقوف. تواصل مع الإدارة'
  if (/fetch|network/i.test(message)) return 'لا يوجد اتصال بالإنترنت. حاول مرة أخرى'
  if (/rate limit|too many/i.test(message)) return 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى'
  return 'تعذّر تسجيل الدخول. حاول مرة أخرى'
}
