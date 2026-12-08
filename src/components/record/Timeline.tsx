import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, FileUp, MessageSquare, Pencil, Plus, Sparkles, Truck, UserCheck } from 'lucide-react'
import { addEvent, useEvents, type Lookups } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDateTime, labelOf } from '../../lib/format'
import type { ExecEvent } from '../../lib/types'
import { errMsg } from '../ui'

const ICON: Record<string, typeof Pencil> = {
  created: Plus, imported: Plus, updated: Pencil, status_changed: CheckCircle2, assigned: UserCheck, remark: MessageSquare,
  deed_uploaded: FileUp, deed_deleted: FileUp, issue_raised: AlertTriangle, issue_resolved: CheckCircle2, autofill_used: Sparkles,
  delivered: Truck, billed: CheckCircle2, paid: CheckCircle2,
}

const ID_FIELDS: Record<string, 'master' | 'bank' | 'branch' | 'profile'> = {
  sro_id: 'master', deed_type_id: 'master', property_type_id: 'master', bank_id: 'bank', branch_id: 'branch', assigned_to: 'profile',
}

export default function Timeline({ executionId, L }: { executionId: string; L: Lookups }) {
  const { profile, viewAs } = useAuth()
  const qc = useQueryClient()
  const { data: events = [] } = useEvents(executionId)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  async function remark(msg: string) {
    const m = msg.trim()
    if (!m || !profile) return
    setBusy(true)
    try {
      await addEvent(executionId, 'remark', m, profile.id, viewAs?.id ?? null)
      // keep the record's "latest remark" in step (shown in the ledger and MIS)
      await supabase.from('executions').update({ remarks: m, acting_as: viewAs?.id ?? null }).eq('id', executionId)
      setText('')
      qc.invalidateQueries({ queryKey: ['events', executionId] })
      qc.invalidateQueries({ queryKey: ['executions'] })
    } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }

  const show = (k: string, v: unknown): string => {
    if (v == null || v === '') return '—'
    const t = ID_FIELDS[k]
    if (t === 'master') return L.masterById[v as string]?.label ?? '?'
    if (t === 'bank') return L.bankById[v as string]?.short_code ?? '?'
    if (t === 'branch') return L.branchById[v as string]?.name ?? '?'
    if (t === 'profile') return L.profileById[v as string]?.full_name ?? '?'
    if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? (x as { name?: string; item?: string }).name ?? (x as { item?: string }).item ?? '' : String(x))).filter(Boolean).join(', ') || '—'
    if (typeof v === 'object') return (v as { name?: string }).name ?? JSON.stringify(v)
    return String(v)
  }

  const remarks = L.kind('remark')

  return (
    <div className="card flex h-full flex-col">
      <div className="border-b border-slate-100 px-4 py-3 text-sm font-semibold">Timeline</div>
      <div className="space-y-2 border-b border-slate-100 p-3">
        <div className="flex flex-wrap gap-1">
          {remarks.map((r) => (
            <button key={r.id} disabled={busy} onClick={() => remark(r.label)}
              className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:border-slate-500 hover:bg-slate-50">{r.label}</button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); remark(text) }}>
          <input className="input" placeholder="Add a remark…" value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={busy || !text.trim()} className="rounded-md bg-slate-900 px-3 text-sm text-white disabled:opacity-40">Add</button>
        </form>
      </div>
      <ol className="flex-1 space-y-0 overflow-y-auto p-3">
        {events.map((ev) => <Item key={ev.id} ev={ev} L={L} show={show} />)}
        {events.length === 0 && <li className="py-6 text-center text-sm text-slate-400">No activity yet</li>}
      </ol>
    </div>
  )
}

function Item({ ev, L, show }: { ev: ExecEvent; L: Lookups; show: (k: string, v: unknown) => string }) {
  const [open, setOpen] = useState(false)
  const Icon = ICON[ev.type] ?? Pencil
  const who = L.profileById[ev.actor ?? '']?.full_name ?? 'System'
  const as = ev.acting_as ? ` (as ${L.profileById[ev.acting_as]?.full_name ?? '?'})` : ''
  const tone = ev.type === 'issue_raised' ? 'text-red-600 bg-red-50' : ev.type === 'remark' ? 'text-blue-600 bg-blue-50' : 'text-slate-500 bg-slate-100'
  const diffKeys = Object.keys(ev.diff ?? {})
  return (
    <li className="relative flex gap-3 pb-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${tone}`}><Icon size={13} /></span>
      <div className="min-w-0 flex-1 text-sm">
        <div className={ev.type === 'remark' ? 'font-medium text-slate-900' : 'text-slate-700'}>{ev.message}</div>
        <div className="text-xs text-slate-400">{who}{as} · {fmtDateTime(ev.created_at)}{ev.admin_only && ' · admin only'}</div>
        {ev.type === 'updated' && diffKeys.length > 0 && (
          <>
            <button className="text-xs text-slate-500 underline" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} changes</button>
            {open && (
              <table className="mt-1 w-full text-xs">
                <tbody>
                  {diffKeys.map((k) => (
                    <tr key={k} className="border-t border-slate-100">
                      <td className="py-1 pr-2 text-slate-500">{labelOf(k.replace(/_id$/, ''))}</td>
                      <td className="py-1 pr-2 text-red-600 line-through">{show(k, ev.diff![k][0])}</td>
                      <td className="py-1 text-emerald-700">{show(k, ev.diff![k][1])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </li>
  )
}
