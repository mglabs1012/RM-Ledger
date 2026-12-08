import { useState, type FormEvent } from 'react'
import { supabase, usernameToEmail } from '../lib/supabase'
import { Button } from '../components/ui'

export default function Login({ blocked }: { blocked?: boolean }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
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
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <img src="/icon.svg" className="h-8 w-8" alt="" />
          <div>
            <h1 className="text-lg font-semibold leading-tight">RM Ledger</h1>
            <p className="text-xs text-slate-500">REM / RM execution register</p>
          </div>
        </div>
        <label className="block">
          <span className="label">Username</span>
          <input className="input" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </label>
        <label className="block">
          <span className="label">Password</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        <p className="text-center text-xs text-slate-400">Logins are issued by the admin.</p>
      </form>
    </div>
  )
}
