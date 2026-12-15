import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, Eye, EyeOff, KeyRound, ShieldCheck, Wand2 } from 'lucide-react'
import { callFunction, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { cn } from '../lib/format'
import type { Profile } from '../lib/types'
import { Button, errMsg, Field, Modal } from './ui'

export const MIN_PASSWORD = 8
const LETTERS = 'abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ23456789'
/** Easy to read out: no 0/O, 1/l/I. Bytes past the last full round are skipped, so every letter is equally likely. */
export function genPassword(length = 10) {
  const limit = 256 - (256 % LETTERS.length)
  let out = ''
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) if (b < limit && out.length < length) out += LETTERS[b % LETTERS.length]
  }
  return out
}

/** Password box with show/hide, and an optional button that makes one up. */
export function PasswordInput({ value, onChange, onGenerate, autoComplete, autoFocus, shown }: {
  value: string; onChange: (v: string) => void; onGenerate?: () => void; autoComplete: 'new-password' | 'current-password'; autoFocus?: boolean; shown?: boolean
}) {
  const [show, setShow] = useState(!!shown)
  const ib = 'flex size-8 items-center justify-center rounded-lg text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-800'
  return (
    <span className="relative block">
      <input className={cn('input h-10', onGenerate ? 'pr-20' : 'pr-11', show && 'font-mono text-[13px]')} type={show ? 'text' : 'password'} value={value}
        autoComplete={autoComplete} autoFocus={autoFocus} autoCapitalize="none" spellCheck={false} onChange={(e) => onChange(e.target.value)} />
      <span className="absolute right-1 top-1/2 flex -translate-y-1/2">
        {onGenerate && (
          <button type="button" className={ib} title="Make up a password" aria-label="Make up a password" onClick={() => { onGenerate(); setShow(true) }}><Wand2 size={15} /></button>
        )}
        <button type="button" className={ib} title={show ? 'Hide' : 'Show'} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </span>
  )
}

/** Login details to hand over. A password can't be read back later, only replaced. */
export function LoginDetails({ login, onClose }: { login: { username: string; password: string } | null; onClose: () => void }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(`RM Ledger\nUsername: ${login?.username}\nPassword: ${login?.password}\nLink: ${location.origin}`)
      toast.success('Login details copied')
    } catch { toast.error('Could not copy', { description: 'Select the text and copy it by hand.' }) }
  }
  return (
    <Modal open={!!login} onClose={onClose} title="Login details" icon={ShieldCheck} size="sm" description="Copy them now and share them with the employee. The password is not shown again."
      footer={<><Button onClick={copy}><Copy size={15} /> Copy</Button><Button variant="primary" onClick={onClose}>Done</Button></>}>
      <dl className="divide-y divide-ink-200 rounded-xl border border-ink-200 bg-ink-50 px-4 text-sm">
        {[['Username', login?.username], ['Password', login?.password]].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-3">
            <dt className="text-ink-500">{k}</dt><dd className="select-all break-all font-mono font-semibold text-ink-900">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  )
}

/** The admin types a new password, for an employee or for their own login. */
export function PasswordDialog({ person, onClose, onDone }: { person: Profile | null; onClose: () => void; onDone?: (p: Profile, password: string) => void }) {
  const { profile: me, session } = useAuth()
  const own = !!person && person.id === me?.id
  const [old, setOld] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setOld(''); setNext(''); setAgain('') }, [person?.id])

  const checks: [boolean, string][] = [[next.length >= MIN_PASSWORD, `At least ${MIN_PASSWORD} characters`]]
  if (own) checks.push([!!next && next === again, 'Both boxes match'])
  const ready = checks.every(([ok]) => ok) && (!own || !!old)

  async function save() {
    if (!person || !ready || busy) return
    setBusy(true)
    try {
      if (own) {
        // a computer left open must not be enough to take over the admin login
        const check = await supabase.auth.signInWithPassword({ email: session?.user.email ?? '', password: old })
        if (check.error) throw new Error(/invalid login/i.test(check.error.message) ? 'The current password is not right.' : check.error.message)
        const { error } = await supabase.auth.updateUser({ password: next })
        if (error) throw error
        toast.success('Your password is changed')
      } else {
        await callFunction('admin-users', { action: 'reset_password', id: person.id, password: next })
        onDone?.(person, next)
      }
      onClose()
    } catch (e) { toast.error('Password not changed', { description: errMsg(e) }) }
    setBusy(false)
  }

  return (
    <Modal open={!!person} onClose={onClose} size="sm" icon={KeyRound} title={own ? 'Change your password' : `Set password for ${person?.full_name ?? ''}`}
      description={own ? 'You stay signed in on this device.' : 'The old password stops working straight away.'}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!ready} onClick={save}>{own ? 'Change password' : 'Set password'}</Button>
      </>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save() }}>
        {own && <Field label="Current password"><PasswordInput value={old} onChange={setOld} autoComplete="current-password" autoFocus /></Field>}
        <Field label="New password">
          <PasswordInput key={person?.id} value={next} onChange={setNext} autoComplete="new-password" autoFocus={!own} shown={!own} onGenerate={own ? undefined : () => setNext(genPassword())} />
        </Field>
        {own && <Field label="New password again"><PasswordInput value={again} onChange={setAgain} autoComplete="new-password" /></Field>}
        <ul className="space-y-1 text-[13px]">
          {checks.map(([ok, text]) => (
            <li key={text} className={cn('flex items-center gap-2', ok ? 'text-emerald-700' : 'text-ink-500')}><Check size={14} strokeWidth={2.6} className={ok ? '' : 'opacity-30'} />{text}</li>
          ))}
        </ul>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
