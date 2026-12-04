// Dates: the office is in Cairo. Never derive "today" from toISOString() (UTC).

export const OFFICE_TZ = 'Africa/Cairo'

/** Today's date in Cairo as YYYY-MM-DD (the format of a Postgres `date`). */
export function cairoToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: OFFICE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

const dayFmt = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  timeZone: OFFICE_TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** Format a Postgres `date` (YYYY-MM-DD) in Arabic with Western digits. */
export function formatDate(isoDate: string): string {
  // Noon UTC keeps the calendar day stable in any timezone.
  return dayFmt.format(new Date(`${isoDate}T12:00:00Z`))
}
