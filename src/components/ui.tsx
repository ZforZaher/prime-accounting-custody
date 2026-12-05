import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'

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

/** Password input with a show/hide toggle. Typed left-to-right, like the password itself. */
export function PasswordField({
  label,
  hint,
  error,
  id,
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string; hint?: ReactNode; error?: string | null }) {
  const [visible, setVisible] = useState(false)
  const fieldId = id ?? props.name
  return (
    <div className={className}>
      <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium text-navy">
        {label}
      </label>
      <div className="relative">
        <input
          id={fieldId}
          {...props}
          type={visible ? 'text' : 'password'}
          dir="ltr"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          className={`block min-h-12 w-full rounded-xl border bg-white py-2 pr-3.5 pl-12 text-base text-navy-900 placeholder:text-navy/35 focus:outline-2 focus:outline-offset-0 focus:outline-navy ${error ? 'border-brand-red' : 'border-navy-100'}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
          aria-pressed={visible}
          className="absolute inset-y-0 left-0 grid w-12 place-items-center rounded-l-xl text-navy/50 hover:text-navy focus-visible:outline-2 focus-visible:outline-navy"
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {error ? (
        <p className="mt-1.5 text-sm text-brand-red">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-sm text-navy/60">{hint}</p>
      ) : null}
    </div>
  )
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M3 3l18 18" strokeLinecap="round" />
      <path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" strokeLinejoin="round" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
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
