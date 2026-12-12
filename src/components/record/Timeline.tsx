import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, ChevronDown, FileUp, History, MessageSquare, Pencil, Plus, Send, Sparkles, Truck, UserCheck } from 'lucide-react'
import { addEvent, useEvents, patchExecutions, type Lookups } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { cn, fmtDateTime, labelOf } from '../../lib/format'
import type { ExecEvent } from '../../lib/types'
import { Collapse, errMsg } from '../ui'

const ICON: Record<string, typeof Pencil> = {
  created: Plus, imported: Plus, updated: Pencil, status_changed: CheckCircle2, assigned: UserCheck, remark: MessageSquare,
  deed_uploaded: FileUp, deed_deleted: FileUp, issue_raised: AlertTriangle, issue_resolved: CheckCircle2, autofill_used: Sparkles,
  delivered: Truck, billed: CheckCircle2, paid: CheckCircle2,
}

const ID_FIELDS: Record<string, 'master' | 'bank' | 'branch' | 'profile'> = {
  sro_id: 'master', deed_type_id: 'master', property_type_id: 'master', bank_id: 'bank', branch_id: 'branch', assigned_to: 'profile',
}

export default function Timeline({ executionId, L }: { executionId: string; L: Lookups }) {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const { data: events = [] } = useEvents(executionId)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [moreChips, setMoreChips] = useState(false)

  async function remark(msg: string) {
    const m = msg.trim()
    if (!m || !profile) return
    setBusy(true)
    try {
      // add the remark and update the record's "latest remark" together (one wait instead of two)
      const [, upd] = await Promise.all([
        addEvent(executionId, 'remark', m, profile.id, null),
        supabase.from('executions').update({ remarks: m, acting_as: null }).eq('id', executionId),
      ])
      if (upd.error) throw upd.error
      setText('')
      qc.invalidateQueries({ queryKey: ['events', executionId] })
      patchExecutions(qc, [{ id: executionId, remarks: m }])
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
  const first = remarks.slice(0, 5), rest = remarks.slice(5)
  const chip = (r: { id: string; label: string }) => (
    <button key={r.id} disabled={busy} onClick={() => remark(r.label)}
      className="rounded-lg border border-ink-300 bg-white px-2.5 py-1 text-xs text-ink-700 transition-colors duration-150 hover:bg-ink-50 active:bg-ink-100 disabled:opacity-50">
      {r.label}
    </button>
  )

  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-ink-100 px-4 py-3.5">
        <History size={18} className="text-ink-500" />
        <span className="text-[15px] font-medium text-ink-900">Timeline</span>
        <span className="ml-auto text-xs tabular-nums text-ink-500">{events.length}</span>
      </div>

      <div className="space-y-2.5 border-b border-ink-100 p-3.5">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); remark(text) }}>
          <input className="input h-11 rounded-full pl-4 pr-12" placeholder="Write a remark…" value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={busy || !text.trim()} title="Add remark"
            className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-brand-600 text-white transition-all hover:bg-brand-700 active:scale-90 disabled:bg-ink-200 disabled:text-ink-400">
            <Send size={14} />
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {first.map(chip)}
          {rest.length > 0 && (
            <button onClick={() => setMoreChips(!moreChips)} className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
              {moreChips ? 'Less' : `+${rest.length} more`}<ChevronDown size={12} className={cn('transition-transform duration-300', moreChips && 'rotate-180')} />
            </button>
          )}
        </div>
        {rest.length > 0 && <Collapse open={moreChips}><div className="flex flex-wrap gap-1.5 pt-0.5">{rest.map(chip)}</div></Collapse>}
      </div>

      <ol className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {events.map((ev, i) => <Item key={ev.id} ev={ev} L={L} show={show} last={i === events.length - 1} />)}
        {events.length === 0 && <li className="py-10 text-center text-sm text-ink-400">No activity yet</li>}
      </ol>
    </div>
  )
}

function Item({ ev, L, show, last }: { ev: ExecEvent; L: Lookups; show: (k: string, v: unknown) => string; last: boolean }) {
  const [open, setOpen] = useState(false)
  const Icon = ICON[ev.type] ?? Pencil
  const who = L.profileById[ev.actor ?? '']?.full_name ?? 'System'
  const as = ev.acting_as ? ` (as ${L.profileById[ev.acting_as]?.full_name ?? '?'})` : ''
  const tone = ev.type === 'issue_raised' ? 'bg-red-50 text-red-700 ring-red-100'
    : ev.type === 'remark' ? 'bg-brand-600 text-white ring-brand-600'
      : ['issue_resolved', 'delivered', 'paid', 'billed'].includes(ev.type) ? 'bg-emerald-50 text-emerald-700 ring-emerald-100'
        : 'bg-white text-ink-500 ring-ink-200'
  const diffKeys = Object.keys(ev.diff ?? {})
  return (
    <li className="relative flex gap-3 pb-5 animate-fade-up">
      {!last && <span className="absolute bottom-0 left-[13px] top-8 w-px bg-ink-200" />}
      <span className={cn('relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ring-1', tone)}><Icon size={13} /></span>
      <div className="min-w-0 flex-1 text-sm">
        <div className={cn(ev.type === 'remark' ? 'rounded-2xl rounded-tl-md bg-brand-50 px-3 py-2 text-ink-900' : 'text-ink-700')}>{ev.message}</div>
        <div className="mt-1 text-[11px] text-ink-400">{who}{as} · {fmtDateTime(ev.created_at)}{ev.admin_only && ' · admin only'}</div>
        {ev.type === 'updated' && diffKeys.length > 0 && (
          <>
            <button className="mt-1 inline-flex items-center gap-0.5 text-xs font-medium text-brand-700 hover:underline" onClick={() => setOpen(!open)}>
              {open ? 'Hide' : 'Show'} {diffKeys.length} change{diffKeys.length > 1 && 's'} <ChevronDown size={12} className={cn('transition-transform duration-300', open && 'rotate-180')} />
            </button>
            <Collapse open={open}>
              <div className="mt-2 space-y-1.5 rounded-xl border border-ink-200 bg-ink-50 p-2.5 text-xs">
                {diffKeys.map((k) => (
                  <div key={k}>
                    <div className="font-medium text-ink-500">{labelOf(k.replace(/_id$/, ''))}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-red-50 px-1.5 text-red-700 line-through">{show(k, ev.diff![k][0])}</span>
                      <span className="text-ink-300">→</span>
                      <span className="rounded bg-emerald-50 px-1.5 text-emerald-700">{show(k, ev.diff![k][1])}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Collapse>
          </>
        )}
      </div>
    </li>
  )
}
