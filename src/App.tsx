import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router'
import { AppShell } from './components/AppShell'
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt'
import { FullPageSpinner } from './components/ui'
import { useAuth } from './lib/auth'
import { AccountsPage } from './pages/admin/AccountsPage'
import { AdminHome } from './pages/admin/AdminHome'
import { ChangePasswordPage } from './pages/ChangePasswordPage'
import { EmployeeHome } from './pages/EmployeeHome'
import { LoginPage } from './pages/LoginPage'

/** Signed in with an active profile; a temporary password must be replaced first. */
function RequireAuth() {
  const { loading, session, profile } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (!session || !profile) return <Navigate to="/login" replace />
  if (profile.must_change_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }
  return <Outlet />
}

function RequireAdmin() {
  const { profile } = useAuth()
  return profile?.role === 'admin' ? <Outlet /> : <Navigate to="/" replace />
}

/** Admins land on the dashboard, employees on their custody screen. */
function Home() {
  const { profile } = useAuth()
  return profile?.role === 'admin' ? <Navigate to="/admin" replace /> : <EmployeeHome />
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route element={<AppShell />}>
            <Route index element={<Home />} />
            <Route path="admin" element={<RequireAdmin />}>
              <Route index element={<AdminHome />} />
              <Route path="accounts" element={<AccountsPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PwaUpdatePrompt />
    </>
  )
}
