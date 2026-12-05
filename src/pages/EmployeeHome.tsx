import { useAuth } from '../lib/auth'
import { cairoToday, formatDate } from '../lib/dates'

// Placeholder until Phase 3 (balance, ledger, add expense/task).
export function EmployeeHome() {
  const { profile } = useAuth()
  return (
    <main className="mx-auto max-w-md space-y-4 p-4">
      <p className="text-sm text-navy/70">{formatDate(cairoToday())}</p>
      <h1 className="text-xl font-bold text-navy">أهلاً {profile?.full_name}</h1>
      <p className="text-navy/70">شاشة العهدة قيد الإنشاء.</p>
    </main>
  )
}
