import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { loginErrorMessage } from './authErrors'
import { phoneToLoginEmail, supabase } from './supabase'

export type Role = 'admin' | 'employee'

export interface Profile {
  id: string
  full_name: string
  phone: string
  role: Role
  branch_id: string | null
  active: boolean
  must_change_password: boolean
}

interface AuthState {
  /** true until the stored session (if any) and its profile have been loaded */
  loading: boolean
  session: Session | null
  profile: Profile | null
  signIn: (phone: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

const PROFILE_COLUMNS = 'id, full_name, phone, role, branch_id, active, must_change_password'

async function loadProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle()
  return (data as Profile | null) ?? null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)

  const applySession = useCallback(async (next: Session | null) => {
    setSession(next)
    if (!next) {
      setProfile(null)
      return
    }
    const p = await loadProfile(next.user.id)
    if (!p || !p.active) {
      // Signed in to Auth but no active profile: not a usable account.
      await supabase.auth.signOut()
      setSession(null)
      setProfile(null)
      return
    }
    setProfile(p)
  }, [])

  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(async ({ data }) => {
      await applySession(data.session)
      if (!cancelled) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // Token refreshes keep the same user: no need to reload the profile.
      if (event === 'TOKEN_REFRESHED') {
        setSession(next)
        return
      }
      // Defer: calling Supabase inside this callback can deadlock the auth client.
      setTimeout(() => void applySession(next), 0)
    })
    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [applySession])

  const signIn = useCallback(async (phone: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: phoneToLoginEmail(phone), password })
    if (error) return loginErrorMessage(error.message)
    const p = await loadProfile(data.user.id)
    if (!p || !p.active) {
      await supabase.auth.signOut()
      return 'هذا الحساب غير مفعّل. تواصل مع الإدارة'
    }
    setSession(data.session)
    setProfile(p)
    return null
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    if (session) setProfile(await loadProfile(session.user.id))
  }, [session])

  return (
    <AuthContext.Provider value={{ loading, session, profile, signIn, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
