import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, type NavigateFunction } from 'react-router-dom'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, Bell, BellOff, CheckCheck, CheckCircle2, CircleHelp, ClipboardList, FileUp, MessageSquare, Plus, Truck, UserCheck, type LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { patchExecutions, useExecutions, useLookups, useRecentEvents, type Lookups } from '../lib/api'
import { refreshLists, setLiveChannel, type ListKey } from '../lib/live'
import { missingRajasthanSro, syncRajasthanSro } from '../lib/rajasthanSro'
import { eventText, noteKind } from '../lib/notes'
import { cn, dayLabel, timeAgo } from '../lib/format'
import type { ExecEvent, Execution, Profile } from '../lib/types'
import { Popover, Tabs } from './ui'

/* ───────── how each kind of event looks and reads ───────── */
type Look = { icon: LucideIcon; tone: string; verb: string; action?: boolean }
const look = (ev: ExecEvent): Look | null => {
  const k = noteKind(ev)
  if (k === 'query') return { icon: CircleHelp, tone: 'bg-violet-50 text-violet-700', verb: 'asked', action: true }
  if (k === 'instruction') return { icon: ClipboardList, tone: 'bg-brand-50 text-brand-700', verb: 'gave an instruction', action: true }
  if (k === 'answer') return { icon: MessageSquare, tone: 'bg-emerald-50 text-emerald-700', verb: 'answered' }
  if (k === 'done') return { icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700', verb: 'finished an instruction' }
  switch (ev.type) {
    case 'remark': return { icon: MessageSquare, tone: 'bg-ink-100 text-ink-600', verb: 'added a remark' }
    case 'issue_raised': return { icon: AlertTriangle, tone: 'bg-red-50 text-red-700', verb: 'put it on hold', action: true }
    case 'issue_resolved': return { icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700', verb: 'cleared the hold' }
    case 'assigned': return { icon: UserCheck, tone: 'bg-brand-50 text-brand-700', verb: 'assigned it' }
    case 'status_changed': return { icon: CheckCircle2, tone: 'bg-brand-50 text-brand-700', verb: 'changed the status' }
    case 'delivered': return { icon: Truck, tone: 'bg-emerald-50 text-emerald-700', verb: 'delivered it' }
    case 'deed_uploaded': return { icon: FileUp, tone: 'bg-emerald-50 text-emerald-700', verb: 'uploaded the final deed' }
    case 'created': case 'imported': return { icon: Plus, tone: 'bg-ink-100 text-ink-600', verb: ev.type === 'created' ? 'created it' : 'imported it' }
    default: return null // edits are in the record's own history
  }
}

/* ───────── live updates from everyone else ───────── */
type Notice = { title: string; description: string; tone: 'info' | 'warning'; id: string }

/** Keeps every screen current, and shows a toast only for things meant for you: new work, queries, instructions, holds. */
export function useRealtime() {
  const qc = useQueryClient()
  const nav = useNavigate()
  const { profile } = useAuth()
  const L = useLookups()
  const ctx = useRef({ L, nav })
  ctx.current = { L, nav }
  const uid = profile?.id, admin = profile?.role === 'admin'

  useEffect(() => {
    if (!uid) return
    const notices = noticeQueue(() => ctx.current.nav)
    const refOf = (id: string) => (qc.getQueryData<Execution[]>(['executions']) ?? []).find((e) => e.id === id)
    const title = (id: string) => { const e = refOf(id); return [e?.ref_no, e?.borrower_name].filter(Boolean).join(' · ') || 'A record' }
    let lost = false

    const ch = supabase
      .channel('rm-live', { config: { broadcast: { self: false } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'executions' }, (p) => {
        const row = (p.new ?? {}) as Partial<Execution>
        // patch the one changed row instead of downloading the whole ledger again
        if (p.eventType === 'DELETE') patchExecutions(qc, [], [(p.old as { id?: string })?.id ?? ''])
        else patchExecutions(qc, [row])
        if (row.id && row.updated_by !== uid) qc.invalidateQueries({ queryKey: ['execution', row.id] })
        // someone used a bank, branch or office this screen has not heard of yet
        const now = ctx.current.L
        const unknown: ListKey[] = []
        if (row.bank_id && !now.bankById[row.bank_id]) unknown.push('banks')
        if (row.branch_id && !now.branchById[row.branch_id]) unknown.push('branches')
        if ([row.sro_id, row.deed_type_id, row.property_type_id].some((x) => x && !now.masterById[x])) unknown.push('masters')
        unknown.forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
        if (p.eventType === 'INSERT' && row.assigned_to === uid && row.created_by !== uid && !row.import_id) {
          notices({ id: row.id!, tone: 'info', title: 'New work for you', description: [row.ref_no, row.borrower_name].filter(Boolean).join(' · ') })
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'execution_events' }, (p) => {
        const ev = p.new as ExecEvent
        qc.invalidateQueries({ queryKey: ['events', ev.execution_id] })
        qc.setQueryData<ExecEvent[]>(['recent-events'], (old) => (old && !old.some((x) => x.id === ev.id) ? [ev, ...old].slice(0, 80) : old))
        const k = noteKind(ev)
        if (k && k !== 'remark') qc.invalidateQueries({ queryKey: ['open-notes'] })
        if (ev.actor === uid) return
        const who = ctx.current.L.profileById[ev.actor ?? '']?.full_name ?? 'Someone'
        const say = (text: string, tone: Notice['tone'] = 'info') => notices({ id: ev.execution_id, tone, title: text, description: `${title(ev.execution_id)}\n${eventText(ev)}` })
        if (k === 'query') say(`${who} has a query`)
        else if (k === 'instruction') say(`Instruction from ${who}`)
        else if (k === 'answer') say(`${who} answered a query`)
        else if (ev.type === 'issue_raised') say(`${who} put a case on hold`, 'warning')
        else if (ev.type === 'assigned' && !admin && (ev.diff?.assigned_to?.[1] === uid)) notices({ id: ev.execution_id, tone: 'info', title: 'New work for you', description: title(ev.execution_id) })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deed_versions' }, (p) => {
        const d = (p.new && 'execution_id' in p.new ? p.new : p.old) as { execution_id?: string }
        if (d.execution_id) qc.invalidateQueries({ queryKey: ['deeds', d.execution_id] })
        qc.invalidateQueries({ queryKey: ['deed-flags'] })
      })
      .on('broadcast', { event: 'lists' }, ({ payload }) => {
        const keys = (payload as { keys?: ListKey[] })?.keys ?? []
        keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setLiveChannel(ch)
          // after a dropped connection (sleep, weak network) catch up on everything that was missed
          if (lost) { lost = false; reloadAll(qc) }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') lost = true
      })
    // a laptop that slept keeps a dead connection for a while: check when it is opened again
    let hiddenAt = 0
    const vis = () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 5 * 60_000) reloadAll(qc) }
    document.addEventListener('visibilitychange', vis)
    return () => { document.removeEventListener('visibilitychange', vis); setLiveChannel(null); supabase.removeChannel(ch) }
  }, [uid, admin, qc])
}

const reloadAll = (qc: QueryClient) =>
  ['executions', 'execution', 'events', 'recent-events', 'open-notes', 'deeds', 'deed-flags', 'banks', 'branches', 'masters'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))

/** Collect notices for a moment: a bulk change by the admin becomes one toast, not fifty. */
function noticeQueue(nav: () => NavigateFunction) {
  let waiting: Notice[] = []
  let timer: ReturnType<typeof setTimeout> | null = null
  const flush = () => {
    const now = waiting
    waiting = []; timer = null
    if (now.length > 3) return void toast.info(`${now.length} new updates`, { description: 'Open the bell to see them all.' })
    for (const n of now) {
      const show = n.tone === 'warning' ? toast.warning : toast.info
      show(n.title, { id: n.id + n.title, description: n.description, duration: 8000, action: { label: 'Open', onClick: () => nav()(`/e/${n.id}`) } })
    }
  }
  return (n: Notice) => { waiting.push(n); timer ??= setTimeout(flush, 900) }
}

/* ───────── the bell ───────── */
const seenKey = (p: Profile | null) => `rm.bellSeen.${p?.id ?? ''}`

export function NotificationBell({ wide }: { wide?: boolean }) {
  const { profile } = useAuth()
  const { data = [] } = useRecentEvents()
  const rows = useExecutions().data
  const L = useLookups()
  const nav = useNavigate()
  const [only, setOnly] = useState(false)
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(seenKey(profile)) ?? '' } catch { return '' } })
  const byId = useMemo(() => new Map((rows ?? []).map((e) => [e.id, e])), [rows])
  const all = useMemo(() => {
    // a hold also changes the status; both are written at the same moment, so show only the hold
    const at = (e: ExecEvent) => e.execution_id + e.created_at
    const holds = new Set(data.filter((e) => e.type === 'issue_raised' || e.type === 'issue_resolved').map(at))
    return data.filter((e) => e.actor !== profile?.id && look(e) && !(e.type === 'status_changed' && holds.has(at(e))))
  }, [data, profile?.id])
  const unread = all.filter((e) => e.created_at > seen).length
  const items = only ? all.filter((e) => look(e)!.action) : all

  function markSeen() {
    if (!all[0]) return
    setSeen(all[0].created_at)
    try { localStorage.setItem(seenKey(profile), all[0].created_at) } catch { /* ignore */ }
  }

  let lastDay = ''
  return (
    <Popover width={392} maxH={560} align={wide ? 'start' : 'end'} trigger={({ ref, toggle, open }) => (
      <button ref={ref} onClick={toggle} aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} title="Notifications"
        className={cn('relative flex size-10 shrink-0 items-center justify-center rounded-full text-ink-600 outline-none transition-colors hover:bg-ink-900/[0.06] hover:text-ink-900 focus-visible:ring-2 focus-visible:ring-brand-600', open && 'bg-ink-900/[0.06] text-ink-900')}>
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-[18px] text-white ring-2 ring-canvas">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    )}>
      {(close) => (
        <>
          <div className="flex items-center gap-2 px-4 pb-2 pt-3.5">
            <span className="text-base font-semibold text-ink-900">Notifications</span>
            {unread > 0 && (
              <button onClick={markSeen} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-brand-700 hover:bg-brand-50"><CheckCheck size={15} /> Mark all read</button>
            )}
          </div>
          <div className="border-b border-ink-100 px-4 pb-3">
            <Tabs size="sm" value={only ? 'action' : 'all'} onChange={(v) => setOnly(v === 'action')} tabs={[{ key: 'all', label: 'All' }, { key: 'action', label: 'Needs action' }]} />
          </div>
          <div className="overflow-y-auto overscroll-contain pb-2">
            {items.length === 0 && (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-ink-100 text-ink-400"><BellOff size={20} /></span>
                <span className="text-sm font-medium text-ink-900">{only ? 'Nothing needs action' : 'No notifications yet'}</span>
                <span className="mt-0.5 text-[13px] text-ink-500">{only ? 'New queries, instructions and holds show here.' : 'Work done by others on your records shows here.'}</span>
              </div>
            )}
            {items.map((ev) => {
              const day = dayLabel(ev.created_at)
              const header = day !== lastDay ? day : null
              lastDay = day
              return (
                <div key={ev.id}>
                  {header && <div className="sticky top-0 z-10 bg-white/95 px-4 pb-1 pt-3 text-xs font-medium text-ink-500">{header}</div>}
                  <BellRow ev={ev} e={byId.get(ev.execution_id)} L={L} fresh={ev.created_at > seen} onOpen={() => { close(); nav(`/e/${ev.execution_id}`) }} />
                </div>
              )
            })}
          </div>
        </>
      )}
    </Popover>
  )
}

function BellRow({ ev, e, L, fresh, onOpen }: { ev: ExecEvent; e?: Execution; L: Lookups; fresh: boolean; onOpen: () => void }) {
  const l = look(ev)!
  const quiet = ['created', 'imported', 'deed_uploaded', 'issue_resolved'].includes(ev.type)
  return (
    <button onClick={onOpen} className={cn('relative flex w-full gap-3 px-4 py-2.5 text-left transition-colors hover:bg-ink-50', fresh && 'bg-brand-50/50')}>
      <span className={cn('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full', l.tone)}><l.icon size={16} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] leading-snug text-ink-700"><b className="font-semibold text-ink-900">{L.profileById[ev.actor ?? '']?.full_name ?? 'System'}</b> {l.verb}</span>
        {!quiet && ev.message && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-ink-600">{eventText(ev)}</span>}
        <span className="mt-0.5 block truncate text-xs text-ink-400">{[e?.ref_no, e?.borrower_name, timeAgo(ev.created_at)].filter(Boolean).join(' · ')}</span>
      </span>
      {fresh && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" />}
    </button>
  )
}

/** Keep the official Rajasthan SRO offices in the list without anyone having to click anything. */
export function useAutoSro(enabled: boolean) {
  const qc = useQueryClient()
  const q = useLookups().masters
  const done = useRef(false)
  useEffect(() => {
    // only after the list has come from the server, not from this device's copy
    const fresh = (qc.getQueryState(['masters'])?.dataUpdatedAt ?? 0) > 0
    if (!enabled || done.current || !fresh || !q.length || !missingRajasthanSro(q).length) return
    done.current = true
    syncRajasthanSro(q)
      .then((r) => { if (r.added) { refreshLists(qc, 'masters'); toast.success(`Added ${r.added} Rajasthan SRO offices to your list`) } })
      .catch(() => { done.current = false })
  }, [enabled, q, qc])
}
