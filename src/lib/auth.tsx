import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { forget, recall, remember } from './deviceCache'
import type { Profile, Role } from './types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  /** Set when the profile could not be loaded (no connection). */
  problem: string | null
  role: Role
  isAdmin: boolean
  signOut: () => Promise<void>
  reloadProfile: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)
const CACHE = 'profile'

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)
  const user = useRef<string | null>(null)

  const loadProfile = useCallback(async (uid: string) => {
    for (let attempt = 0; ; attempt++) {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
      if (user.current !== uid) return
      if (!error) {
        setProblem(data ? null : 'This login has no profile. Ask your admin to create it again.')
        setProfile((data as Profile) ?? null)
        if (data) remember(CACHE, data); else forget(CACHE)
        return
      }
      if (attempt === 2) { setProblem('Could not load your account. Check the internet connection.'); return }
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
    }
  }, [])

  useEffect(() => {
    const onSession = (s: Session | null) => {
      setSession(s)
      const uid = s?.user.id ?? null
      // sign-in and token refresh both fire events: load the profile once per user
      if (uid === user.current) { setLoading(false); return }
      user.current = uid
      setProblem(null)
      if (!uid) { setProfile(null); setLoading(false); return }
      // The last known profile opens the app at once; the fresh one replaces it a moment later.
      // It only decides what is drawn: the database checks every request against the real account.
      const known = recall<Profile>(CACHE)
      const same = known?.id === uid ? known : null
      setProfile(same)
      if (same) setLoading(false)
      loadProfile(uid).finally(() => setLoading(false))
    }
    supabase.auth.getSession().then(({ data }) => onSession(data.session)).catch(() => setLoading(false))
    // supabase asks for no database calls inside this callback, so it runs just after
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => { if (event !== 'INITIAL_SESSION') setTimeout(() => onSession(s), 0) })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  const value = useMemo<AuthState>(() => ({
    session, profile, loading, problem,
    role: profile?.role ?? 'rm',
    isAdmin: profile?.role === 'admin' && profile.active,
    signOut: async () => {
      // nothing of this person's work may stay behind for the next one on the same computer
      const { error } = await supabase.auth.signOut()
      if (error) await supabase.auth.signOut({ scope: 'local' })
      forget()
      qc.clear()
    },
    reloadProfile: async () => { if (user.current) { setProblem(null); await loadProfile(user.current) } },
  }), [session, profile, loading, problem, loadProfile, qc])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
