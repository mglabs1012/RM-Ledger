import { useState, type FormEvent } from 'react'
import { ArrowRight, Building2, Eye, EyeOff, FileCheck2, Lock, RadioTower, UserRound } from 'lucide-react'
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
    <div className="flex min-h-dvh items-stretch p-3 sm:p-4">
      {/* brand panel */}
      <div className="relative hidden flex-1 overflow-hidden rounded-[32px] bg-brand-gradient p-10 text-white shadow-pop lg:flex lg:flex-col">
        <div className="absolute -left-24 -top-24 size-96 rounded-full bg-pink-300/40 blur-3xl" />
        <div className="absolute -bottom-32 right-0 size-[28rem] rounded-full bg-violet-900/40 blur-3xl" />
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(white 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        <div className="relative flex items-center gap-3">
          <img src="/icon.svg" className="size-11 rounded-2xl ring-1 ring-white/40" alt="" />
          <span className="text-lg font-extrabold tracking-tight">RM Ledger</span>
        </div>
        <div className="relative mt-auto max-w-lg">
          <h2 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-white xl:text-5xl">Every bank's executions, in one place.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/80">REM / RM mortgage deed executions, tracked from assignment to delivery, with live sync for the whole team.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {[
              { icon: Building2, t: 'Multi-bank', d: 'Banks, NBFCs, branches' },
              { icon: RadioTower, t: 'Live sync', d: 'Updates appear instantly' },
              { icon: FileCheck2, t: 'Deed versions', d: 'Full audit timeline' },
            ].map((f, i) => (
              <div key={f.t} className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur-md animate-fade-up" style={{ animationDelay: `${150 + i * 90}ms` }}>
                <f.icon size={18} />
                <div className="mt-2 text-sm font-bold">{f.t}</div>
                <div className="text-xs text-white/70">{f.d}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* form */}
      <div className="flex flex-1 items-center justify-center px-2 py-10 lg:max-w-xl">
        <form onSubmit={submit} className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/icon.svg" className="size-12 rounded-2xl shadow-glow" alt="" />
            <div>
              <div className="text-xl font-extrabold tracking-tight text-ink-900">RM Ledger</div>
              <div className="text-xs text-ink-500">REM / RM execution register</div>
            </div>
          </div>
          <h1 className="text-[28px] font-extrabold leading-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-ink-500">Sign in with the login your admin gave you.</p>

          <div className="mt-8 space-y-4">
            <label className="block">
              <span className="label">Username or email</span>
              <span className="relative block">
                <UserRound size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                <input className="input h-12 rounded-2xl pl-11 text-[15px]" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </span>
            </label>
            <label className="block">
              <span className="label">Password</span>
              <span className="relative block">
                <Lock size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                <input className="input h-12 rounded-2xl pl-11 pr-12 text-[15px]" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl p-2 text-ink-400 transition-colors hover:bg-ink-900/5 hover:text-ink-700">
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
          </div>

          {error && <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 animate-scale-in">{error}</p>}

          <Button type="submit" variant="primary" size="lg" className="mt-6 w-full justify-center" loading={busy}>
            {busy ? 'Signing in…' : <>Sign in <ArrowRight size={18} /></>}
          </Button>
          <p className="mt-6 text-center text-xs text-ink-400">Logins are issued by the admin. There is no public sign-up.</p>
        </form>
      </div>
    </div>
  )
}
