import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile, Role } from './types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  /** Admin's real role is kept here; `role` below is what the UI should render. */
  isRealAdmin: boolean
  /** Employee the admin is currently "viewing as" (null = normal view). */
  viewAs: Profile | null
  setViewAs: (p: Profile | null) => void
  /** Role the UI renders with (rm while viewing as an employee). */
  role: Role
  /** User id whose records the UI shows (employee id while viewing as). */
  scopeUserId: string | null
  signOut: () => Promise<void>
  reloadProfile: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)
const VIEW_AS_KEY = 'rm.viewAs'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [viewAs, setViewAsState] = useState<Profile | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(VIEW_AS_KEY) || 'null') } catch { return null }
  })

  async function loadProfile(uid: string | undefined) {
    if (!uid) { setProfile(null); return }
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).single()
    setProfile((data as Profile) ?? null)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session?.user.id)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      loadProfile(s?.user.id)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const isRealAdmin = profile?.role === 'admin' && profile.active
  const setViewAs = (p: Profile | null) => {
    setViewAsState(p)
    try { p ? sessionStorage.setItem(VIEW_AS_KEY, JSON.stringify(p)) : sessionStorage.removeItem(VIEW_AS_KEY) } catch { /* ignore */ }
  }

  const value = useMemo<AuthState>(() => {
    const activeViewAs = isRealAdmin ? viewAs : null
    return {
      session,
      profile,
      loading,
      isRealAdmin: Boolean(isRealAdmin),
      viewAs: activeViewAs,
      setViewAs,
      role: activeViewAs ? 'rm' : (profile?.role ?? 'rm'),
      scopeUserId: activeViewAs ? activeViewAs.id : profile?.role === 'admin' ? null : (profile?.id ?? null),
      signOut: async () => { setViewAs(null); await supabase.auth.signOut() },
      reloadProfile: () => loadProfile(session?.user.id),
    }
  }, [session, profile, loading, viewAs, isRealAdmin])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
