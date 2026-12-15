import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { KeyRound, MoreHorizontal, Plus, Power, UserPlus } from 'lucide-react'
import { refreshLists } from '../../lib/live'
import { callFunction } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useLookups } from '../../lib/api'
import type { Profile } from '../../lib/types'
import { genPassword, LoginDetails, MIN_PASSWORD, PasswordDialog, PasswordInput } from '../Password'
import { ask, Avatar, Badge, Button, errMsg, Field, Menu, Modal, Select } from '../ui'

const ROLE_OPTS = [{ value: 'rm', label: 'Employee', hint: 'Sees and edits own records' }, { value: 'admin', label: 'Admin', hint: 'Full access' }]

export default function Users() {
  const L = useLookups()
  const { profile: me } = useAuth()
  const qc = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ full_name: '', username: '', phone: '', role: 'rm', password: genPassword() })
  const [shown, setShown] = useState<{ username: string; password: string } | null>(null)
  const [pwFor, setPwFor] = useState<Profile | null>(null)
  const refresh = () => { refreshLists(qc, 'profiles') }

  async function create() {
    setBusy(true)
    try {
      await callFunction('admin-users', { action: 'create', ...form })
      setShown({ username: form.username.toLowerCase(), password: form.password })
      setCreating(false)
      setForm({ full_name: '', username: '', phone: '', role: 'rm', password: genPassword() })
      refresh()
    } catch (e) { toast.error('Login not created', { description: errMsg(e) }) }
    setBusy(false)
  }

  async function act(body: Record<string, unknown>, ok: string) {
    try { await callFunction('admin-users', body); toast.success(ok); refresh() } catch (e) { toast.error('Not changed', { description: errMsg(e) }) }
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
        {L.profiles.map((p) => (
          <div key={p.id} className={`card flex flex-col gap-4 p-4 ${p.active ? '' : 'opacity-60'}`}>
            <div className="flex items-start gap-3">
              <Avatar name={p.full_name} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate font-semibold text-ink-900">{p.full_name}{p.id === me?.id && <Badge tone="brand">You</Badge>}</div>
                <div className="truncate text-xs text-ink-500">@{p.username}{p.phone ? ` · ${p.phone}` : ''}</div>
              </div>
              <Menu size="icon-sm" variant="ghost" title="Actions" button={<MoreHorizontal size={16} />} items={[
                { label: p.id === me?.id ? 'Change password' : 'Set password', icon: KeyRound, onClick: () => setPwFor(p) },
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
          <Button variant="primary" loading={busy} disabled={!form.full_name.trim() || form.username.length < 3 || form.password.length < MIN_PASSWORD} onClick={create}><Plus size={15} /> Create login</Button>
        </>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" className="sm:col-span-2" required><input className="input h-10" autoFocus value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
          <Field label="Username" required hint="At least 3 letters, no spaces"><input className="input h-10" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })} /></Field>
          <Field label="Phone"><input className="input h-10" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Role"><Select value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={ROLE_OPTS} /></Field>
          <Field label="Password" hint={`Type your own, at least ${MIN_PASSWORD} characters`}>
            <PasswordInput shown value={form.password} onChange={(password) => setForm((f) => ({ ...f, password }))} autoComplete="new-password" onGenerate={() => setForm((f) => ({ ...f, password: genPassword() }))} />
          </Field>
        </div>
      </Modal>

      <PasswordDialog person={pwFor} onClose={() => setPwFor(null)} onDone={(p, password) => setShown({ username: p.username, password })} />
      <LoginDetails login={shown} onClose={() => setShown(null)} />
    </div>
  )
}
