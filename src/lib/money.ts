// Money is handled as integer piasters (1 ج.م = 100 piasters). Never floats.
// Postgres stores numeric(12,2); PostgREST may return it as a number or string.

export type Piasters = number & { readonly __brand: 'piasters' }

/** Parse a numeric(12,2) value from the API (or user input) into integer piasters. */
export function toPiasters(value: string | number | null | undefined): Piasters {
  if (value === null || value === undefined || value === '') return 0 as Piasters
  const s = typeof value === 'number' ? value.toFixed(2) : value.trim().replace(/,/g, '')
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s)
  if (!match) throw new Error(`Invalid money value: ${value}`)
  const [, sign, whole, frac = ''] = match
  const p = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return (sign ? -p : p) as Piasters
}

/** Convert piasters to the string form Postgres numeric expects, e.g. "-50.47". */
export function toNumericString(p: Piasters): string {
  const sign = p < 0 ? '-' : ''
  const abs = Math.abs(p)
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Left-to-right isolate: in RTL text a leading minus would otherwise render
// after the digits ("50.47-"). LRI … PDI keeps "-50.47" intact.
const LRI = '⁦'
const PDI = '⁩'

/** Display with Western digits and the currency label, e.g. "1,234.50 ج.م". */
export function formatMoney(p: Piasters, withCurrency = true): string {
  const text = `${LRI}${fmt.format(Number(toNumericString(p)))}${PDI}`
  return withCurrency ? `${text} ج.م` : text
}
