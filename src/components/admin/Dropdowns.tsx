import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLookups } from '../../lib/api'
import { MASTER_KINDS, type Master, type MasterKind } from '../../lib/types'
import { Button, errMsg } from '../ui'

export default function Dropdowns() {
  const L = useLookups()
  const qc = useQueryClient()
  const [kind, setKind] = useState<MasterKind>('issue')
  const [label, setLabel] = useState('')
  const [group, setGroup] = useState('')
  const items = L.kind(kind, true)
  const groups = [...new Set(items.map((i) => i.group).filter(Boolean))] as string[]
  const refresh = () => qc.invalidateQueries({ queryKey: ['masters'] })

  async function update(m: Master, patch: Partial<Master>) {
    const r = await supabase.from('masters').update(patch).eq('id', m.id)
    if (r.error) toast.error(errMsg(r.error)); else refresh()
  }
  async function add() {
    if (!label.trim()) return
    const r = await supabase.from('masters').insert({ kind, label: label.trim(), group: group.trim() || null, sort: (items.at(-1)?.sort ?? 0) + 1 })
    if (r.error) toast.error(errMsg(r.error)); else { setLabel(''); refresh() }
  }
  async function remove(m: Master) {
    if (!confirm(`Delete “${m.label}”?`)) return
    const r = await supabase.from('masters').delete().eq('id', m.id)
    if (r.error) toast.error('It is used by records — untick “Active” to hide it instead'); else refresh()
  }

  return (
    <div className="grid gap-4 md:grid-cols-[200px_1fr]">
      <div className="space-y-1">
        {MASTER_KINDS.map((k) => (
          <button key={k.key} onClick={() => setKind(k.key)}
            className={`block w-full rounded-md px-3 py-1.5 text-left text-sm ${kind === k.key ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}>
            {k.label} <span className="float-right text-xs opacity-60">{L.kind(k.key, true).length}</span>
          </button>
        ))}
      </div>
      <div className="space-y-2">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input className="input max-w-sm" placeholder="New option…" value={label} onChange={(e) => setLabel(e.target.value)} />
          {kind === 'issue' && (
            <>
              <input className="input max-w-48" list="issue-groups" placeholder="Group (e.g. OTP / e-KYC)" value={group} onChange={(e) => setGroup(e.target.value)} />
              <datalist id="issue-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            </>
          )}
          <Button type="submit" variant="primary"><Plus size={14} /> Add</Button>
        </form>
        <div className="card divide-y divide-slate-100">
          {items.map((m) => (
            <div key={m.id} className={`flex items-center gap-2 px-3 py-1.5 ${m.active ? '' : 'opacity-50'}`}>
              <input className="input border-transparent py-1 hover:border-slate-200" defaultValue={m.label} onBlur={(e) => e.target.value.trim() && e.target.value !== m.label && update(m, { label: e.target.value.trim() })} />
              {kind === 'issue' && <input className="input w-44 border-transparent py-1 text-xs text-slate-500 hover:border-slate-200" defaultValue={m.group ?? ''} placeholder="group" onBlur={(e) => e.target.value !== (m.group ?? '') && update(m, { group: e.target.value || null })} />}
              <input type="number" title="Order" className="input w-16 border-transparent py-1 text-xs hover:border-slate-200" defaultValue={m.sort} onBlur={(e) => Number(e.target.value) !== m.sort && update(m, { sort: Number(e.target.value) })} />
              <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={m.active} onChange={(e) => update(m, { active: e.target.checked })} /> Active</label>
              <button onClick={() => remove(m)} className="text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
