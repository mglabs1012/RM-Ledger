import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, Lock, UserRound } from 'lucide-react'
import { supabase, usernameToEmail } from '../lib/supabase'
import { Button } from '../components/ui'

export default function Login({ blocked }: { blocked?: boolean }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState(blocked ? 'This account is deactivated. Contact the admin.' : '')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const email = username.includes('@') ? username.trim() : usernameToEmail(username)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setError(error.message === 'Invalid login credentials' ? 'Wrong username or password' : error.message)
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-[440px] rounded-[28px] border border-ink-200 bg-white px-6 py-9 shadow-card animate-fade-up sm:px-10 sm:py-11">
        <img src="/icon.svg" className="size-12 rounded-xl" alt="" />
        <h1 className="mt-6 text-[28px] font-semibold leading-tight">Sign in</h1>
        <p className="mt-1.5 text-[15px] text-ink-600">to continue to RM Ledger</p>

        <div className="mt-8 space-y-4">
          <label className="block">
            <span className="label">Username</span>
            <span className="relative block">
              <UserRound size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className="input h-12 pl-11 text-[15px]" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
            </span>
          </label>
          <label className="block">
            <span className="label">Password</span>
            <span className="relative block">
              <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className="input h-12 pl-11 pr-12 text-[15px]" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-ink-900/[0.06] hover:text-ink-800">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
        </div>

        {error && <p className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 animate-scale-in">{error}</p>}

        <div className="mt-8 flex items-center justify-between gap-4">
          <p className="text-xs leading-relaxed text-ink-500">Logins are issued by your admin.</p>
          <Button type="submit" variant="primary" size="lg" className="px-8" loading={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        </div>
      </form>
      <p className="mt-6 text-xs text-ink-500">REM / RM mortgage deed execution register</p>
    </div>
  )
}
