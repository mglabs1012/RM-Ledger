import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Check, CheckCircle2, CircleHelp, ClipboardList, FileClock, MessageSquare, Pause, Play, Timer, type LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useHold, useLookups, type Lookups } from '../lib/api'
import { usePending, type PendingItem, type PendingKind } from '../lib/pending'
import { cn, fmtDateTime, ownerNames, timeAgo } from '../lib/format'
import { Avatar, Button, Empty, errMsg, PageHeader, Select, Skeleton, Tabs, toOpts } from '../components/ui'
import { ReplyBox } from '../components/record/Activity'

type Tab = 'action' | PendingKind
const LOOK: Record<PendingKind, { icon: LucideIcon; tone: string; label: string }> = {
  hold: { icon: Pause, tone: 'bg-red-50 text-red-700', label: 'On hold' },
  query: { icon: CircleHelp, tone: 'bg-violet-50 text-violet-700', label: 'Query' },
  instruction: { icon: ClipboardList, tone: 'bg-brand-50 text-brand-700', label: 'Instruction' },
  deed: { icon: FileClock, tone: 'bg-sky-50 text-sky-700', label: 'Final deed' },
  idle: { icon: Timer, tone: 'bg-amber-50 text-amber-700', label: 'Idle' },
}
const EMPTY: Record<Tab, [string, string]> = {
  action: ['All clear', 'No holds, queries or instructions are waiting.'],
  hold: ['No case is on hold', 'Put a case on hold from its page when something is missing.'],
  query: ['No open queries', 'Questions asked on a case show here until someone answers.'],
  instruction: ['No open instructions', 'Instructions given on a case show here until they are done.'],
  deed: ['Every executed case has its deed', 'Cases marked executed without a final PDF show here.'],
  idle: ['Nothing is idle', 'Cases with no update for a few days show here.'],
}
const PAGE = 50

/** One list of everything that waits for someone, across all cases. */
export default function Pending() {
  const { role } = useAuth()
  const L = useLookups()
  const { items, counts, urgent, isLoading } = usePending()
  const [tab, setTab] = useState<Tab>('action')
  const [emp, setEmp] = useState('')
  const [shown, setShown] = useState(PAGE)

  const list = items
    .filter((x) => (tab === 'action' ? ['hold', 'query', 'instruction'].includes(x.kind) : x.kind === tab) && (!emp || x.e.assigned_to === emp))
    .sort((a, b) => (a.since < b.since ? -1 : 1))

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Pending" subtitle="Longest waiting first"
        actions={role === 'admin' && <Select className="w-52" value={emp} onChange={(v) => { setEmp(v); setShown(PAGE) }} emptyLabel="All employees" options={toOpts(L.profiles.filter((p) => p.active), (p) => p.id, (p) => p.full_name)} />} />
      <Tabs value={tab} onChange={(t) => { setTab(t); setShown(PAGE) }} tabs={[
        { key: 'action', label: 'Needs action', count: urgent },
        { key: 'hold', label: 'On hold', count: counts.hold },
        { key: 'query', label: 'Queries', count: counts.query },
        { key: 'instruction', label: 'Instructions', count: counts.instruction },
        { key: 'deed', label: 'Deed missing', count: counts.deed },
        { key: 'idle', label: 'Idle', count: counts.idle },
      ]} />
      <div className="card overflow-hidden">
        {isLoading && Array.from({ length: 4 }, (_, i) => <div key={i} className="space-y-2 border-b border-ink-100 p-4"><Skeleton className="w-1/2" /><Skeleton className="w-1/3" /></div>)}
        {!isLoading && list.length === 0 && <Empty icon={CheckCircle2} title={EMPTY[tab][0]}>{EMPTY[tab][1]}</Empty>}
        <ul className="divide-y divide-ink-100">{list.slice(0, shown).map((x) => <Row key={x.id} x={x} L={L} admin={role === 'admin'} />)}</ul>
        {list.length > shown && <div className="border-t border-ink-100 p-3 text-center"><Button size="sm" variant="ghost" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</Button></div>}
      </div>
    </div>
  )
}

function Row({ x, L, admin }: { x: PendingItem; L: Lookups; admin: boolean }) {
  const { e, kind, ev } = x
  const l = LOOK[kind]
  const hold = useHold()
  const [replying, setReplying] = useState(false)
  const emp = L.profileById[e.assigned_to ?? '']
  const who = ev && L.profileById[ev.actor ?? '']?.full_name

  async function clear() {
    try { await hold.clear(e.id); toast.success('Hold cleared', { description: `${e.ref_no} is moving again.` }) }
    catch (err) { toast.error('Hold not cleared', { description: errMsg(err) }) }
  }

  return (
    <li className="px-4 py-3.5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5 sm:flex-nowrap">
        <span title={l.label} className={cn('flex size-9 shrink-0 items-center justify-center rounded-[10px]', l.tone)}><l.icon size={17} /></span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium text-ink-900">{x.text}</p>
          {x.note && <p className="mt-0.5 break-words text-[13px] text-ink-600">{x.note}</p>}
          <p className="mt-1 text-[13px] text-ink-500">
            <Link to={`/e/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.ref_no}</Link>
            {[e.borrower_name || ownerNames(e), L.bankById[e.bank_id ?? '']?.short_code].filter(Boolean).map((t) => ` · ${t}`)}
            {who && ` · from ${who}`} · <span title={fmtDateTime(x.since)}>{timeAgo(x.since)}</span>
          </p>
        </div>
        <div className="flex w-full shrink-0 items-center gap-3 pl-12 sm:w-auto sm:pl-0">
          {admin && emp && <span title={`Assigned to ${emp.full_name}`}><Avatar name={emp.full_name} size={26} /></span>}
          {kind === 'hold' && <Button size="sm" loading={hold.busy} onClick={clear}><Play size={14} /> Clear hold</Button>}
          {ev && !replying && <Button size="sm" onClick={() => setReplying(true)}>{kind === 'query' ? <><MessageSquare size={14} /> Answer</> : <><Check size={14} /> Mark done</>}</Button>}
          {(kind === 'deed' || kind === 'idle') && <Link to={`/e/${e.id}`} className="inline-flex h-8 items-center rounded-lg border border-ink-300 bg-white px-3 text-[13px] font-medium text-ink-800 shadow-xs hover:bg-ink-50">Open</Link>}
        </div>
      </div>
      {ev && replying && <div className="mt-3 sm:ml-12"><ReplyBox ev={ev} onDone={() => setReplying(false)} /></div>}
    </li>
  )
}
