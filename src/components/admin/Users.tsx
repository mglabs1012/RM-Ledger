import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Copy, KeyRound, MoreHorizontal, Plus, Power, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react'
import { callFunction } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useLookups } from '../../lib/api'
import type { Profile } from '../../lib/types'
import { ask, Avatar, Badge, Button, errMsg, Field, Menu, Modal, Select } from '../ui'

const genPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => 'abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 55]).join('')
const ROLE_OPTS = [{ value: 'rm', label: 'Employee', hint: 'Sees and edits own records' }, { value: 'admin', label: 'Admin', hint: 'Full access' }]

export default function Users() {
  const L = useLookups()
  const { profile: me } = useAuth()
  const qc = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ full_name: '', username: '', phone: '', role: 'rm', password: genPassword() })
  const [shown, setShown] = useState<{ username: string; password: string } | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['profiles'] })

  async function create() {
    setBusy(true)
    try {
      await callFunction('admin-users', { action: 'create', ...form })
      setShown({ username: form.username.toLowerCase(), password: form.password })
      setCreating(false)
      setForm({ full_name: '', username: '', phone: '', role: 'rm', password: genPassword() })
      refresh()
    } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }

  async function act(body: Record<string, unknown>, ok: string) {
    try { await callFunction('admin-users', body); toast.success(ok); refresh() } catch (e) { toast.error(errMsg(e)) }
  }

  async function reset(p: Profile) {
    const ok = await ask({ title: `New password for ${p.full_name}?`, message: 'Their current password stops working straight away.', confirmLabel: 'Set new password' })
    if (!ok) return
    const pw = genPassword()
    try { await callFunction('admin-users', { action: 'reset_password', id: p.id, password: pw }); setShown({ username: p.username, password: pw }) }
    catch (e) { toast.error(errMsg(e)) }
  }

  async function toggleActive(p: Profile) {
    const ok = await ask({
      title: `${p.active ? 'Deactivate' : 'Re-activate'} ${p.full_name}?`,
      message: p.active ? 'They will be signed out and cannot log in. Their records stay.' : 'They will be able to log in again.',
      confirmLabel: p.active ? 'Deactivate' : 'Activate', tone: p.active ? 'danger' : 'brand',
    })
    if (ok) act({ action: 'set_active', id: p.id, active: !p.active }, p.active ? 'Deactivated' : 'Activated')
  }

  const active = L.profiles.filter((p) => p.active).length
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-500">Only you create logins. {active} active of {L.profiles.length}.</p>
        <Button variant="primary" onClick={() => setCreating(true)}><UserPlus size={16} /> New login</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {L.profiles.map((p, i) => (
          <div key={p.id} className={`card flex flex-col gap-4 p-4 transition-all duration-300 hover:shadow-pop animate-fade-up ${p.active ? '' : 'opacity-60'}`} style={{ animationDelay: `${i * 30}ms` }}>
            <div className="flex items-start gap-3">
              <Avatar name={p.full_name} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate font-bold text-ink-900">{p.full_name}{p.id === me?.id && <Badge tone="brand">You</Badge>}</div>
                <div className="truncate text-xs text-ink-500">@{p.username}{p.phone ? ` · ${p.phone}` : ''}</div>
              </div>
              <Menu size="icon-sm" variant="ghost" title="Actions" button={<MoreHorizontal size={16} />} items={[
                { label: 'Reset password', icon: KeyRound, onClick: () => reset(p) },
                ...(p.id !== me?.id ? [{ label: p.active ? 'Deactivate' : 'Activate', icon: Power, danger: p.active, onClick: () => toggleActive(p) }] : []),
              ]} />
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <Select size="sm" value={p.role} disabled={p.id === me?.id} options={ROLE_OPTS}
                  onChange={(v) => v !== p.role && act({ action: 'update_profile', id: p.id, role: v }, 'Role changed')} />
              </div>
              {p.active
                ? <Badge tone="emerald"><span className="size-1.5 rounded-full bg-emerald-500" /> Active</Badge>
                : <Badge>Deactivated</Badge>}
            </div>
          </div>
        ))}
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="New login" icon={UserPlus} description="Share the username and password with the employee."
        footer={<>
          <Button onClick={() => setCreating(false)}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!form.full_name || form.username.length < 3} onClick={create}><Plus size={15} /> Create login</Button>
        </>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" className="sm:col-span-2" required><input className="input h-10" autoFocus value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
          <Field label="Username" required hint="At least 3 letters, no spaces"><input className="input h-10" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })} /></Field>
          <Field label="Phone"><input className="input h-10" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Role"><Select value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={ROLE_OPTS} /></Field>
          <Field label="Password">
            <div className="relative">
              <input className="input h-10 pr-10 font-mono" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <button type="button" title="Generate another" onClick={() => setForm({ ...form, password: genPassword() })}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-400 transition-all hover:rotate-180 hover:bg-ink-100 hover:text-brand-600"><RefreshCw size={14} /></button>
            </div>
          </Field>
        </div>
      </Modal>

      <Modal open={!!shown} onClose={() => setShown(null)} title="Login details" icon={ShieldCheck} size="sm" description="Shown only once. Copy them now and share with the employee."
        footer={<>
          <Button onClick={() => { navigator.clipboard.writeText(`RM Ledger\nUsername: ${shown?.username}\nPassword: ${shown?.password}\nLink: ${location.origin}`); toast.success('Copied') }}><Copy size={15} /> Copy</Button>
          <Button variant="primary" onClick={() => setShown(null)}>Done</Button>
        </>}>
        <div className="space-y-2 rounded-2xl bg-gradient-to-br from-pink-50 to-violet-50 p-4 font-mono text-sm ring-1 ring-inset ring-brand-100">
          <div className="flex justify-between gap-3"><span className="text-ink-500">Username</span><b className="text-ink-900">{shown?.username}</b></div>
          <div className="flex justify-between gap-3"><span className="text-ink-500">Password</span><b className="text-ink-900">{shown?.password}</b></div>
        </div>
      </Modal>
    </div>
  )
}
