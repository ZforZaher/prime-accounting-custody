import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

export function Wordmark({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="leading-tight">
      <div className={`text-lg font-bold ${inverted ? 'text-white' : 'text-navy'}`}>
        <span dir="ltr">
          PRIME ACC <span className={inverted ? 'text-red-300' : 'text-brand-red'}>Accountant</span>
        </span>
      </div>
      <div className={`text-xs ${inverted ? 'text-navy-100' : 'text-navy/70'}`}>سامح عبد الراضي وشركاه</div>
    </div>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const buttonStyles: Record<ButtonVariant, string> = {
  primary: 'bg-navy text-white hover:bg-navy-700 disabled:bg-navy/50',
  secondary: 'border border-navy-100 bg-white text-navy hover:bg-navy-50 disabled:text-navy/40',
  ghost: 'text-navy hover:bg-navy-50 disabled:text-navy/40',
  danger: 'border border-brand-red/30 bg-white text-brand-red hover:bg-brand-red-50 disabled:text-brand-red/40',
}

export function Button({
  variant = 'primary',
  className = '',
  busy = false,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; busy?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-not-allowed ${buttonStyles[variant]} ${className}`}
    >
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  )
}

export function TextField({
  label,
  hint,
  error,
  id,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  const fieldId = id ?? props.name
  return (
    <div className={className}>
      <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium text-navy">
        {label}
      </label>
      <input
        id={fieldId}
        {...props}
        aria-invalid={error ? true : undefined}
        className={`block min-h-12 w-full rounded-xl border bg-white px-3.5 text-base text-navy-900 placeholder:text-navy/35 focus:outline-2 focus:outline-offset-0 focus:outline-navy ${error ? 'border-brand-red' : 'border-navy-100'}`}
      />
      {error ? (
        <p className="mt-1.5 text-sm text-brand-red">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-sm text-navy/60">{hint}</p>
      ) : null}
    </div>
  )
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-brand-red/25 bg-brand-red-50 text-brand-red-700',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    info: 'border-navy-100 bg-navy-50 text-navy',
  }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  )
}

export function FullPageSpinner() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="جارٍ التحميل">
      <span className="size-8 animate-spin rounded-full border-[3px] border-navy border-t-transparent" />
    </div>
  )
}
