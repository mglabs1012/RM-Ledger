import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Landmark, Plus, Search, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLookups } from '../../lib/api'
import { cn } from '../../lib/format'
import { MASTER_KINDS, type Master, type MasterKind } from '../../lib/types'
import { ask, Button, Empty, errMsg, Tabs } from '../ui'
import { OLD_STARTER_SRO, RAJASTHAN_SRO, sroKey } from '../../lib/rajasthanSro'

const HINT: Record<MasterKind, string> = {
  issue: 'Reasons a case gets stuck. Group them so they are quick to find.',
  remark: 'One-tap remarks shown under the timeline.',
  sro: 'Sub-Registrar offices, grouped by DIG circle.',
  deed_type: 'Kinds of deeds you execute.',
  property_type: 'Plot, flat, shop and so on.',
  area_unit: 'Units for the property area.',
  version_reason: 'Why a new version of the final deed was uploaded.',
}

export default function Dropdowns() {
  const L = useLookups()
  const qc = useQueryClient()
  const [kind, setKind] = useState<MasterKind>('issue')
  const [label, setLabel] = useState('')
  const [group, setGroup] = useState('')
  const [q, setQ] = useState('')
  const items = L.kind(kind)
  const grouped = kind === 'issue' || kind === 'sro'
  const [loading, setLoading] = useState(false)
  const all = L.kind('sro', true)
  const missingSro = RAJASTHAN_SRO.filter((o) => !all.some((m) => m.active && sroKey(m.label) === sroKey(o.label)))
  const groups = [...new Set(items.map((i) => i.group).filter(Boolean))] as string[]
  const s = q.trim().toLowerCase()
  const shown = (s ? items.filter((m) => `${m.label} ${m.group ?? ''}`.toLowerCase().includes(s)) : items)
    .slice().sort((a, b) => (grouped ? (a.group ?? '~').localeCompare(b.group ?? '~') : 0) || a.label.localeCompare(b.label, undefined, { numeric: true }))
  const refresh = () => qc.invalidateQueries({ queryKey: ['masters'] })

  async function update(m: Master, patch: Partial<Master>) {
    const r = await supabase.from('masters').update(patch).eq('id', m.id)
    if (r.error) toast.error(errMsg(r.error)); else refresh()
  }
  async function add() {
    const v = label.trim()
    if (!v) return
    if (items.some((m) => m.label.toLowerCase() === v.toLowerCase())) return toast.error('That option already exists')
    const hidden = L.kind(kind, true).find((m) => !m.active && m.label.toLowerCase() === v.toLowerCase())
    const r = hidden
      ? await supabase.from('masters').update({ active: true, group: group.trim() || hidden.group }).eq('id', hidden.id)
      : await supabase.from('masters').insert({ kind, label: v, group: group.trim() || null, sort: 0 })
    if (r.error) toast.error(errMsg(r.error)); else { setLabel(''); refresh(); toast.success('Option added') }
  }
  /** Load the official Rajasthan list: add missing offices, tidy matching old names, hide generic starter names. */
  async function loadSro() {
    setLoading(true)
    try {
      const inserts: { kind: MasterKind; label: string; group: string; sort: number }[] = []
      for (const o of RAJASTHAN_SRO) {
        const same = all.find((m) => sroKey(m.label) === sroKey(o.label))
        if (!same) { inserts.push({ kind: 'sro', label: o.label, group: o.group, sort: 0 }); continue }
        const patch: Partial<Master> = {}
        if (!same.active) patch.active = true
        if (!same.group) patch.group = o.group
        if (OLD_STARTER_SRO.includes(same.label)) patch.label = o.label
        if (Object.keys(patch).length) { const u = await supabase.from('masters').update(patch).eq('id', same.id); if (u.error) throw u.error }
      }
      if (inserts.length) { const i = await supabase.from('masters').insert(inserts); if (i.error) throw i.error }
      const official = new Set(RAJASTHAN_SRO.map((o) => sroKey(o.label)))
      const generic = all.filter((m) => m.active && OLD_STARTER_SRO.includes(m.label) && !official.has(sroKey(m.label))).map((m) => m.id)
      if (generic.length) { const h = await supabase.from('masters').update({ active: false }).in('id', generic); if (h.error) throw h.error }
      refresh()
      toast.success(`Loaded Rajasthan SRO offices: ${inserts.length} added${generic.length ? `, ${generic.length} old generic names hidden` : ''}`)
    } catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
  }

  async function remove(m: Master) {
    const ok = await ask({ title: `Remove “${m.label}”?`, message: 'It disappears from the list. Records that already use it keep it.', confirmLabel: 'Remove', tone: 'danger' })
    if (!ok) return
    const r = await supabase.from('masters').delete().eq('id', m.id)
    if (r.error) {
      // used by records: hide it instead of failing
      const h = await supabase.from('masters').update({ active: false }).eq('id', m.id)
      if (h.error) return toast.error(errMsg(h.error))
    }
    refresh(); toast.success('Removed')
  }

  let lastGroup: string | null | undefined = undefined
  return (
    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <div className="md:hidden">
        <Tabs size="sm" value={kind} onChange={setKind} tabs={MASTER_KINDS.map((k) => ({ key: k.key, label: k.label, count: L.kind(k.key).length }))} />
      </div>
      <nav className="hidden h-fit flex-col md:flex">
        {MASTER_KINDS.map((k) => (
          <button key={k.key} onClick={() => setKind(k.key)}
            className={cn('flex h-10 items-center justify-between rounded-full px-4 text-left text-sm transition-colors duration-150',
              kind === k.key ? 'bg-brand-100 font-medium text-brand-900' : 'text-ink-700 hover:bg-ink-900/[0.05]')}>
            {k.label}
            <span className="text-xs tabular-nums opacity-70">{L.kind(k.key).length}</span>
          </button>
        ))}
      </nav>

      <div className="min-w-0 space-y-3">
        <p className="px-1 text-sm text-ink-500">{HINT[kind]} Lists are sorted A–Z automatically.</p>
        {kind === 'sro' && missingSro.length > 0 && (
          <div className="card flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Landmark size={17} /></span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-medium text-ink-900">Official Rajasthan SRO offices</div>
              <div className="text-ink-500">{RAJASTHAN_SRO.length} full-time Sub-Registrar offices from the Registration &amp; Stamps Department · {missingSro.length} not in your list</div>
            </div>
            <Button variant="primary" loading={loading} onClick={loadSro}>Load {missingSro.length} offices</Button>
          </div>
        )}
        <form className="card flex flex-col gap-2 p-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); add() }}>
          <input className="input h-10 flex-1" placeholder="New option…" value={label} onChange={(e) => setLabel(e.target.value)} />
          {kind === 'issue' && (
            <>
              <input className="input h-10 sm:w-52" list="issue-groups" placeholder="Group (optional)" value={group} onChange={(e) => setGroup(e.target.value)} />
              <datalist id="issue-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            </>
          )}
          <Button type="submit" variant="primary" disabled={!label.trim()}><Plus size={16} /> Add</Button>
        </form>

        <div className="card overflow-hidden">
          {items.length > 8 && (
            <div className="relative border-b border-ink-100 p-2">
              <Search size={15} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className="h-9 w-full rounded-full bg-ink-100 pl-9 pr-3 text-sm outline-none placeholder:text-ink-400" placeholder={`Search ${items.length} options…`} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}
          <div>
            {shown.map((m) => {
              const header = grouped && m.group !== lastGroup ? (m.group ?? 'Other') : null
              lastGroup = m.group
              return (
                <div key={m.id}>
                  {header && <div className="overline border-t border-ink-100 bg-ink-50 px-4 py-2 first:border-t-0">{header}</div>}
                  <div className="group flex items-center gap-2 border-t border-ink-100 px-2 py-1 first:border-t-0">
                    <input className="input h-9 min-w-0 flex-1 border-transparent bg-transparent hover:border-ink-300 focus:bg-white" defaultValue={m.label}
                      onBlur={(e) => e.target.value.trim() && e.target.value !== m.label && update(m, { label: e.target.value.trim() })} />
                    {kind === 'issue' && (
                      <input className="input hidden h-9 w-40 border-transparent bg-transparent text-[13px] text-ink-500 hover:border-ink-300 focus:bg-white sm:block" list="issue-groups" defaultValue={m.group ?? ''} placeholder="Group"
                        onBlur={(e) => e.target.value !== (m.group ?? '') && update(m, { group: e.target.value || null })} />
                    )}
                    <Button size="icon-sm" variant="ghost" className="text-ink-400 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100" onClick={() => remove(m)} title="Remove"><Trash2 size={15} /></Button>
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
