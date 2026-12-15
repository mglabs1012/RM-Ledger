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
    if (!error) return
    setError(/invalid login/i.test(error.message) ? 'Wrong username or password'
      : /banned/i.test(error.message) ? 'This account is deactivated. Contact the admin.'
        : /fetch|network/i.test(error.message) ? 'No connection to the server. Check the internet and try again.' : error.message)
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="w-full max-w-[400px] rounded-[20px] border border-ink-200 bg-white px-6 py-8 shadow-card animate-fade-up sm:px-9 sm:py-9">
        <img src="/icon.svg" className="size-11 rounded-xl" alt="" />
        <h1 className="mt-5 text-2xl font-semibold leading-tight">Sign in to RM Ledger</h1>
        <p className="mt-1.5 text-sm text-ink-500">Use the login your admin gave you.</p>

        <div className="mt-7 space-y-4">
          <label className="block">
            <span className="label">Username</span>
            <span className="relative block">
              <UserRound size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className="input h-11 pl-11 text-[15px]" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
            </span>
          </label>
          <label className="block">
            <span className="label">Password</span>
            <span className="relative block">
              <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className="input h-11 pl-11 pr-12 text-[15px]" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-ink-900/[0.06] hover:text-ink-800">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
        </div>

        {error && <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 animate-scale-in">{error}</p>}

        <Button type="submit" variant="primary" className="mt-6 h-11 w-full justify-center text-[15px]" loading={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="mt-6 text-xs text-ink-500">REM / RM mortgage deed execution register</p>
    </div>
  )
}
