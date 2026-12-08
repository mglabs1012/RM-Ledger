import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { KeyRound, Plus } from 'lucide-react'
import { callFunction } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useLookups } from '../../lib/api'
import type { Profile } from '../../lib/types'
import { Button, errMsg, Field, Modal } from '../ui'

const genPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => 'abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 55]).join('')

export default function Users() {
  const L = useLookups()
  const { profile: me } = useAuth()
  const qc = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ full_name: '', username: '', phone: '', role: 'rm', password: genPassword() })
  const [shown, setShown] = useState<{ username: string; password: string } | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['profiles'] })

  async function create() {
    try {
      await callFunction('admin-users', { action: 'create', ...form })
      setShown({ username: form.username.toLowerCase(), password: form.password })
      setCreating(false)
      setForm({ full_name: '', username: '', phone: '', role: 'rm', password: genPassword() })
      refresh()
    } catch (e) { toast.error(errMsg(e)) }
  }

  async function act(body: Record<string, unknown>, ok: string) {
    try { await callFunction('admin-users', body); toast.success(ok); refresh() } catch (e) { toast.error(errMsg(e)) }
  }

  async function reset(p: Profile) {
    const pw = genPassword()
    if (!confirm(`Set a new password for ${p.full_name}? Their current password stops working.`)) return
    try { await callFunction('admin-users', { action: 'reset_password', id: p.id, password: pw }); setShown({ username: p.username, password: pw }) }
    catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-between">
        <p className="text-sm text-slate-500">Only you create logins. Give each employee their username and password.</p>
        <Button variant="primary" onClick={() => setCreating(true)}><Plus size={14} /> New login</Button>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className="th">Name</th><th className="th">Username</th><th className="th">Phone</th><th className="th">Role</th><th className="th">Status</th><th className="th" /></tr></thead>
          <tbody>
            {L.profiles.map((p) => (
              <tr key={p.id} className={p.active ? '' : 'text-slate-400'}>
                <td className="td font-medium">{p.full_name}</td>
                <td className="td">{p.username}</td>
                <td className="td">{p.phone}</td>
                <td className="td">
                  <select className="input w-auto py-1" value={p.role} disabled={p.id === me?.id}
                    onChange={(e) => act({ action: 'update_profile', id: p.id, role: e.target.value }, 'Role changed')}>
                    <option value="rm">Employee</option><option value="admin">Admin</option>
                  </select>
                </td>
                <td className="td">{p.active ? <span className="text-emerald-600">Active</span> : 'Deactivated'}</td>
                <td className="td whitespace-nowrap text-right">
                  <Button size="sm" onClick={() => reset(p)}><KeyRound size={13} /> Reset password</Button>{' '}
                  {p.id !== me?.id && (
                    <Button size="sm" variant={p.active ? 'danger' : 'secondary'}
                      onClick={() => confirm(`${p.active ? 'Deactivate' : 'Re-activate'} ${p.full_name}?`) && act({ action: 'set_active', id: p.id, active: !p.active }, p.active ? 'Deactivated' : 'Activated')}>
                      {p.active ? 'Deactivate' : 'Activate'}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="New login">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full name" className="col-span-2"><input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
          <Field label="Username"><input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s/g, '') })} /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Role"><select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="rm">Employee</option><option value="admin">Admin</option></select></Field>
          <Field label="Password"><input className="input font-mono" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end gap-2"><Button onClick={() => setCreating(false)}>Cancel</Button><Button variant="primary" disabled={!form.full_name || form.username.length < 3} onClick={create}>Create</Button></div>
      </Modal>

      <Modal open={!!shown} onClose={() => setShown(null)} title="Login details — share with the employee">
        <div className="space-y-2 rounded-lg bg-slate-50 p-4 font-mono text-sm">
          <div>Username: <b>{shown?.username}</b></div>
          <div>Password: <b>{shown?.password}</b></div>
        </div>
        <p className="mt-2 text-xs text-slate-500">This password is shown only once. Copy it now.</p>
        <div className="mt-3 flex justify-end gap-2">
          <Button onClick={() => { navigator.clipboard.writeText(`RM Ledger\nUsername: ${shown?.username}\nPassword: ${shown?.password}\nLink: ${location.origin}`); toast.success('Copied') }}>Copy</Button>
          <Button variant="primary" onClick={() => setShown(null)}>Done</Button>
        </div>
      </Modal>
    </div>
  )
}
