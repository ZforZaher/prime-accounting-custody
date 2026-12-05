// Password rules shared by every screen that sets a password. The admin-users Edge
// Function enforces the same rules on the server.

export const MIN_PASSWORD = 8

const ARABIC_RE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/
// Printable ASCII without spaces: what every phone keyboard can type the same way.
const ALLOWED_RE = /^[\x21-\x7E]*$/

/** true when the text has Arabic letters: usually the keyboard was left in Arabic. */
export function hasArabic(text: string): boolean {
  return ARABIC_RE.test(text)
}

/** The problem with a new password, in Arabic, or null when it is acceptable. */
export function passwordProblem(password: string): string | null {
  if (hasArabic(password)) return 'كلمة المرور فيها حروف عربية. حوّل لوحة المفاتيح إلى الإنجليزية'
  if (/\s/.test(password)) return 'كلمة المرور لا تحتوي على مسافات'
  if (!ALLOWED_RE.test(password)) return 'استخدم حروفاً إنجليزية وأرقاماً ورموزاً فقط'
  if (password.length < MIN_PASSWORD) return `${MIN_PASSWORD} أحرف على الأقل`
  return null
}
