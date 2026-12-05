import { NavLink, Outlet } from 'react-router'
import { useAuth } from '../lib/auth'
import { Wordmark } from './ui'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-navy-50 text-navy' : 'text-navy/70 hover:text-navy'
  }`

export function AppShell() {
  const { profile, signOut } = useAuth()
  const isAdmin = profile?.role === 'admin'

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-navy-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <Wordmark />
          <div className="flex items-center gap-1">
            {isAdmin && (
              <nav className="flex items-center gap-1" aria-label="القائمة">
                <NavLink to="/admin" end className={linkClass}>
                  الرئيسية
                </NavLink>
                <NavLink to="/admin/accounts" className={linkClass}>
                  الحسابات
                </NavLink>
              </nav>
            )}
            <details className="relative">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-sm font-medium text-navy hover:bg-navy-50">
                <span className="grid size-7 place-items-center rounded-full bg-navy text-xs text-white">
                  {profile?.full_name.trim().charAt(0)}
                </span>
                <span className="hidden sm:inline">{profile?.full_name}</span>
              </summary>
              <div className="absolute end-0 mt-1 w-48 rounded-xl border border-navy-100 bg-white p-1 shadow-lg">
                <NavLink to="/change-password" className="block rounded-lg px-3 py-2 text-sm text-navy hover:bg-navy-50">
                  تغيير كلمة المرور
                </NavLink>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="block w-full rounded-lg px-3 py-2 text-start text-sm text-brand-red hover:bg-brand-red-50"
                >
                  تسجيل الخروج
                </button>
              </div>
            </details>
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  )
}
