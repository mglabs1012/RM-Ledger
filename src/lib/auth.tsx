import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
  // "View as" was removed; clear any value left over from older versions.
  useEffect(() => { try { sessionStorage.removeItem(VIEW_AS_KEY) } catch { /* ignore */ } }, [])
  const loadedFor = useRef<string | null>(null)

  async function loadProfile(uid: string | undefined, force = false) {
    if (!uid) { loadedFor.current = null; setProfile(null); return }
    // sign-in and token refresh both fire auth events: fetch the profile once per user, not on every event
    if (!force && loadedFor.current === uid) return
    loadedFor.current = uid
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
  const setViewAs = () => {}

  const value = useMemo<AuthState>(() => {
    return {
      session,
      profile,
      loading,
      isRealAdmin: Boolean(isRealAdmin),
      viewAs: null,
      setViewAs,
      role: profile?.role ?? 'rm',
      scopeUserId: profile?.role === 'admin' ? null : (profile?.id ?? null),
      signOut: async () => { await supabase.auth.signOut() },
      reloadProfile: () => loadProfile(session?.user.id, true),
    }
  }, [session, profile, loading, isRealAdmin])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
