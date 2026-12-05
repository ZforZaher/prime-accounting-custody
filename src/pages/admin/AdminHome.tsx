import { Link } from 'react-router'
import { useAuth } from '../../lib/auth'

// Placeholder until Phase 5 (overview, review queue, top-ups, statements).
export function AdminHome() {
  const { profile } = useAuth()
  return (
    <main className="mx-auto max-w-5xl space-y-3 px-4 py-6">
      <h1 className="text-2xl font-bold text-navy">أهلاً {profile?.full_name}</h1>
      <p className="text-navy/70">لوحة الإدارة قيد الإنشاء.</p>
      <Link to="/admin/accounts" className="inline-block font-medium text-navy underline underline-offset-4">
        إدارة الحسابات
      </Link>
    </main>
  )
}
