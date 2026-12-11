import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { GripVertical, Plus, Search, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLookups } from '../../lib/api'
import { cn } from '../../lib/format'
import { MASTER_KINDS, type Master, type MasterKind } from '../../lib/types'
import { ask, Button, Empty, errMsg, Switch, Tabs } from '../ui'

export default function Dropdowns() {
  const L = useLookups()
  const qc = useQueryClient()
  const [kind, setKind] = useState<MasterKind>('issue')
  const [label, setLabel] = useState('')
  const [group, setGroup] = useState('')
  const [q, setQ] = useState('')
  const items = L.kind(kind, true)
  const groups = [...new Set(items.map((i) => i.group).filter(Boolean))] as string[]
  const s = q.trim().toLowerCase()
  const shown = s ? items.filter((m) => `${m.label} ${m.group ?? ''}`.toLowerCase().includes(s)) : items
  const refresh = () => qc.invalidateQueries({ queryKey: ['masters'] })

  async function update(m: Master, patch: Partial<Master>) {
    const r = await supabase.from('masters').update(patch).eq('id', m.id)
    if (r.error) toast.error(errMsg(r.error)); else refresh()
  }
  async function add() {
    if (!label.trim()) return
    const r = await supabase.from('masters').insert({ kind, label: label.trim(), group: group.trim() || null, sort: (items.at(-1)?.sort ?? 0) + 1 })
    if (r.error) toast.error(errMsg(r.error)); else { setLabel(''); refresh(); toast.success('Option added') }
  }
  async function remove(m: Master) {
    const ok = await ask({ title: `Delete “${m.label}”?`, message: 'If records use it, switch it off instead to hide it from new records.', confirmLabel: 'Delete', tone: 'danger' })
    if (!ok) return
    const r = await supabase.from('masters').delete().eq('id', m.id)
    if (r.error) toast.error('It is used by records. Switch it off to hide it instead.'); else refresh()
  }

  let lastGroup: string | null | undefined = undefined
  return (
    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <div className="md:hidden">
        <Tabs size="sm" value={kind} onChange={setKind} tabs={MASTER_KINDS.map((k) => ({ key: k.key, label: k.label, count: L.kind(k.key, true).length }))} />
      </div>
      <div className="card hidden h-fit flex-col gap-0.5 p-1.5 md:flex">
        {MASTER_KINDS.map((k) => (
          <button key={k.key} onClick={() => setKind(k.key)}
            className={cn('flex items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold transition-all duration-200',
              kind === k.key ? 'bg-brand-gradient text-white shadow-glow' : 'text-ink-600 hover:bg-ink-900/[0.04]')}>
            {k.label}
            <span className={cn('rounded-full px-1.5 text-[10px] leading-[18px]', kind === k.key ? 'bg-white/25' : 'bg-ink-100 text-ink-500')}>{L.kind(k.key, true).length}</span>
          </button>
        ))}
      </div>

      <div className="min-w-0 space-y-3">
        <form className="card flex flex-col gap-2 p-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input className="input h-10 flex-1" placeholder="New option…" value={label} onChange={(e) => setLabel(e.target.value)} />
          {kind === 'issue' && (
            <>
              <input className="input h-10 sm:w-52" list="issue-groups" placeholder="Group (e.g. OTP / e-KYC)" value={group} onChange={(e) => setGroup(e.target.value)} />
              <datalist id="issue-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            </>
          )}
          <Button type="submit" variant="primary" disabled={!label.trim()}><Plus size={16} /> Add</Button>
        </form>

        <div className="card overflow-hidden">
          <div className="relative border-b border-ink-100 p-2">
            <Search size={15} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-400" />
            <input className="h-9 w-full rounded-xl bg-transparent pl-9 pr-3 text-sm outline-none placeholder:text-ink-400" placeholder={`Search ${items.length} options…`} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="divide-y divide-ink-100">
            {shown.map((m) => {
              const header = kind === 'issue' && m.group !== lastGroup ? (m.group ?? 'Other') : null
              lastGroup = m.group
              return (
                <div key={m.id}>
                  {header && <div className="bg-ink-50/80 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-400">{header}</div>}
                  <div className={cn('group flex flex-wrap items-center gap-2 px-2 py-1.5 transition-colors hover:bg-brand-50/40 sm:flex-nowrap', !m.active && 'opacity-50')}>
                    <GripVertical size={14} className="hidden shrink-0 text-ink-200 sm:block" />
                    <input className="input h-9 min-w-40 flex-1 border-transparent bg-transparent shadow-none hover:border-ink-200 focus:bg-white" defaultValue={m.label}
                      onBlur={(e) => e.target.value.trim() && e.target.value !== m.label && update(m, { label: e.target.value.trim() })} />
                    {kind === 'issue' && (
                      <input className="input h-9 w-40 border-transparent bg-transparent text-xs text-ink-500 shadow-none hover:border-ink-200 focus:bg-white" defaultValue={m.group ?? ''} placeholder="group"
                        onBlur={(e) => e.target.value !== (m.group ?? '') && update(m, { group: e.target.value || null })} />
                    )}
                    <input type="number" title="Order" className="input h-9 w-16 border-transparent bg-transparent text-xs shadow-none hover:border-ink-200 focus:bg-white" defaultValue={m.sort}
                      onBlur={(e) => Number(e.target.value) !== m.sort && update(m, { sort: Number(e.target.value) })} />
                    <Switch checked={m.active} onChange={(v) => update(m, { active: v })} />
                    <Button size="icon-sm" variant="ghost" className="text-ink-300 hover:bg-rose-50 hover:text-rose-600" onClick={() => remove(m)} title="Delete"><Trash2 size={14} /></Button>
                  </div>
                </div>
              )
            })}
          </div>
          {shown.length === 0 && <Empty title={s ? 'No matches' : 'No options yet'}>{s ? 'Try another word.' : 'Add the first one above.'}</Empty>}
        </div>
      </div>
    </div>
  )
}
