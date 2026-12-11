import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, ChevronDown, FileUp, History, MessageSquare, Pencil, Plus, Send, Sparkles, Truck, UserCheck } from 'lucide-react'
import { addEvent, useEvents, type Lookups } from '../../lib/api'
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
  const { profile, viewAs } = useAuth()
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
  const first = remarks.slice(0, 5), rest = remarks.slice(5)
  const chip = (r: { id: string; label: string }) => (
    <button key={r.id} disabled={busy} onClick={() => remark(r.label)}
      className="rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-600 transition-all duration-200 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:scale-95 disabled:opacity-50">
      {r.label}
    </button>
  )

  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-ink-100 px-4 py-3.5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand-gradient text-white shadow-glow"><History size={15} /></span>
        <span className="text-[15px] font-bold text-ink-900">Timeline</span>
        <span className="ml-auto rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-500">{events.length}</span>
      </div>

      <div className="space-y-2.5 border-b border-ink-100 bg-gradient-to-b from-brand-50/40 to-transparent p-3.5">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); remark(text) }}>
          <input className="input h-11 rounded-2xl pr-12" placeholder="Write a remark…" value={text} onChange={(e) => setText(e.target.value)} />
          <button disabled={busy || !text.trim()} title="Add remark"
            className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow transition-all active:scale-90 disabled:opacity-30 disabled:shadow-none">
            <Send size={14} />
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {first.map(chip)}
          {rest.length > 0 && (
            <button onClick={() => setMoreChips(!moreChips)} className="inline-flex items-center gap-0.5 rounded-full px-2 py-1 text-[11px] font-semibold text-brand-600 hover:bg-brand-50">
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
  const tone = ev.type === 'issue_raised' ? 'bg-rose-100 text-rose-600 ring-rose-200'
    : ev.type === 'remark' ? 'bg-brand-gradient text-white ring-brand-200 shadow-glow'
      : ['issue_resolved', 'delivered', 'paid', 'billed'].includes(ev.type) ? 'bg-emerald-50 text-emerald-600 ring-emerald-200'
        : 'bg-white text-ink-500 ring-ink-200'
  const diffKeys = Object.keys(ev.diff ?? {})
  return (
    <li className="relative flex gap-3 pb-5 animate-fade-up">
      {!last && <span className="absolute bottom-0 left-[13px] top-8 w-px bg-gradient-to-b from-ink-200 to-ink-100" />}
      <span className={cn('relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ring-1', tone)}><Icon size={13} /></span>
      <div className="min-w-0 flex-1 text-sm">
        <div className={cn(ev.type === 'remark' ? 'rounded-2xl rounded-tl-md bg-brand-50/80 px-3 py-2 font-medium text-ink-900 ring-1 ring-inset ring-brand-100' : 'text-ink-700')}>{ev.message}</div>
        <div className="mt-1 text-[11px] text-ink-400">{who}{as} · {fmtDateTime(ev.created_at)}{ev.admin_only && ' · admin only'}</div>
        {ev.type === 'updated' && diffKeys.length > 0 && (
          <>
            <button className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand-600 hover:text-brand-700" onClick={() => setOpen(!open)}>
              {open ? 'Hide' : 'Show'} {diffKeys.length} change{diffKeys.length > 1 && 's'} <ChevronDown size={12} className={cn('transition-transform duration-300', open && 'rotate-180')} />
            </button>
            <Collapse open={open}>
              <div className="mt-2 space-y-1.5 rounded-xl border border-ink-100 bg-ink-50/60 p-2.5 text-xs">
                {diffKeys.map((k) => (
                  <div key={k}>
                    <div className="font-semibold text-ink-500">{labelOf(k.replace(/_id$/, ''))}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-rose-50 px-1.5 text-rose-600 line-through">{show(k, ev.diff![k][0])}</span>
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
