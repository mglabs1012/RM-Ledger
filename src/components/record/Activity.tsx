import { useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  AlertTriangle, Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardList, FileUp, MessageSquare, Pause, Pencil, Play, Plus, Search, Send,
  Sparkles, Truck, UserCheck, X, Zap, type LucideIcon,
} from 'lucide-react'
import { useAddNote, useEvents, useHold, type Lookups } from '../../lib/api'
import { cn, dayLabel, fmtDateTime, labelOf, timeAgo } from '../../lib/format'
import { eventText, noteKind, noteMeta, openNotes, type NoteKind } from '../../lib/notes'
import type { ExecEvent, Execution } from '../../lib/types'
import { Avatar, Badge, Button, Collapse, errMsg, Field, Modal, Popover, Segmented, Skeleton, Tabs } from '../ui'

/** Everything said about a case, in one place: the hold, open queries and instructions, remarks, and the change history. */
export default function Activity({ e, L, onHold }: { e: Execution; L: Lookups; onHold: (row: Execution) => void }) {
  const { data: events = [], isLoading } = useEvents(e.id)
  const [tab, setTab] = useState<'notes' | 'history'>('notes')
  const open = useMemo(() => openNotes(events), [events])
  const history = useMemo(() => events.filter((ev) => !noteKind(ev)), [events])

  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <HoldBox e={e} L={L} waiting={open.length} onHold={onHold} />
      <div className="flex items-center border-b border-ink-100 px-3 py-2.5">
        <Tabs size="sm" value={tab} onChange={setTab} tabs={[{ key: 'notes', label: 'Notes', count: open.length || undefined }, { key: 'history', label: 'History' }]} />
      </div>
      {isLoading
        ? <div className="space-y-3 p-4"><Skeleton className="h-16" /><Skeleton className="w-2/3" /><Skeleton className="w-1/2" /></div>
        : tab === 'notes' ? <Notes e={e} L={L} events={events} open={open} /> : <History events={history} L={L} />}
    </div>
  )
}

/* ───────────────────────── hold (pendency) ───────────────────────── */
function HoldBox({ e, L, waiting, onHold }: { e: Execution; L: Lookups; waiting: number; onHold: (row: Execution) => void }) {
  const hold = useHold()
  const [editing, setEditing] = useState(false)
  const held = e.issue_open || e.status === 'on_hold'

  async function clear() {
    try { const row = await hold.clear(e.id); onHold(row); toast.success('Hold cleared', { description: `${row.ref_no} is moving again.` }) }
    catch (x) { toast.error('Hold not cleared', { description: errMsg(x) }) }
  }

  return (
    <>
      {held ? (
        <div className="border-b border-red-100 bg-red-50/60 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-800"><Pause size={15} /> On hold</div>
          {e.issue_ids?.length > 0 && <ul className="mt-2 space-y-1 text-sm text-ink-900">{e.issue_ids.map((i) => <li key={i} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-red-500" />{L.masterById[i]?.label ?? 'Reason removed from the list'}</li>)}</ul>}
          {e.issue_note && <p className="mt-1.5 text-[13px] text-ink-600">{e.issue_note}</p>}
          <div className="mt-3 flex gap-2">
            <Button size="sm" loading={hold.busy} onClick={clear}><Play size={14} /> Clear hold</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit reason</Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 border-b border-ink-100 px-4 py-3 text-sm">
          {waiting
            ? <><CircleHelp size={16} className="text-violet-600" /><span className="text-ink-800">{waiting} waiting for a reply</span></>
            : <><CheckCircle2 size={16} className="text-emerald-600" /><span className="text-ink-600">Nothing pending</span></>}
          {e.status !== 'cancelled' && <Button size="sm" variant="ghost" className="-mr-1 ml-auto" onClick={() => setEditing(true)}><Pause size={14} /> Put on hold</Button>}
        </div>
      )}
      <HoldDialog open={editing} e={e} L={L} onClose={() => setEditing(false)} onHold={onHold} />
    </>
  )
}

function HoldDialog({ open, e, L, onClose, onHold }: { open: boolean; e: Execution; L: Lookups; onClose: () => void; onHold: (row: Execution) => void }) {
  return (
    <Modal open={open} onClose={onClose} title={e.issue_open ? 'Edit hold reason' : 'Put on hold'} description="Choose why this case is waiting. It shows in Pending until you clear it.">
      <HoldForm e={e} L={L} onClose={onClose} onHold={onHold} />
    </Modal>
  )
}

function HoldForm({ e, L, onClose, onHold }: { e: Execution; L: Lookups; onClose: () => void; onHold: (row: Execution) => void }) {
  const hold = useHold()
  const [ids, setIds] = useState<string[]>(e.issue_ids ?? [])
  const [note, setNote] = useState(e.issue_note ?? '')
  const [q, setQ] = useState('')
  const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]))
  const s = q.trim().toLowerCase()
  const groups = useMemo(() => {
    const m = new Map<string, { id: string; label: string }[]>()
    for (const i of L.kind('issue')) if (!s || `${i.label} ${i.group ?? ''}`.toLowerCase().includes(s)) m.set(i.group ?? 'Other', [...(m.get(i.group ?? 'Other') ?? []), i])
    return [...m].sort(([a], [b]) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)))
  }, [L, s])

  async function save() {
    try { const row = await hold.raise(e.id, ids, note.trim() || null); onHold(row); toast.success(e.issue_open ? 'Hold reason updated' : 'Case is on hold'); onClose() }
    catch (x) { toast.error('Not saved', { description: errMsg(x) }) }
  }

  return (
    <div className="space-y-4">
      {ids.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => (
            <button key={id} type="button" onClick={() => toggle(id)} className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 py-1 pl-2.5 pr-1.5 text-[13px] font-medium text-red-800 hover:bg-red-100">
              {L.masterById[id]?.label ?? 'Removed reason'} <X size={13} />
            </button>
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-ink-200">
        <div className="relative border-b border-ink-200">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
          <input className="h-10 w-full bg-white pl-10 pr-3 text-sm outline-none placeholder:text-ink-400" placeholder="Search reasons…" aria-label="Search reasons" value={q} onChange={(ev) => setQ(ev.target.value)} />
        </div>
        <div className="max-h-60 overflow-y-auto overscroll-contain pb-1.5">
          {groups.map(([g, items]) => (
            <div key={g}>
              <div className="px-3.5 pb-1 pt-3 text-xs font-medium text-ink-500">{g}</div>
              {items.map((i) => (
                <label key={i.id} className="flex cursor-pointer items-center gap-3 px-3.5 py-2 text-sm text-ink-800 hover:bg-ink-50">
                  <input type="checkbox" checked={ids.includes(i.id)} onChange={() => toggle(i.id)} />{i.label}
                </label>
              ))}
            </div>
          ))}
          {!groups.length && <div className="px-4 py-8 text-center text-sm text-ink-500">No reason matches. Write it in the note below.</div>}
        </div>
      </div>
      <Field label="Note (optional)"><textarea className="input" rows={2} value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="What exactly is missing, and from whom?" /></Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={hold.busy} disabled={!ids.length && !note.trim()} onClick={save}>{e.issue_open ? 'Save' : 'Put on hold'}</Button>
      </div>
    </div>
  )
}

/* ───────────────────────── notes ───────────────────────── */
const KINDS: { value: 'remark' | 'query' | 'instruction'; label: string; hint: string }[] = [
  { value: 'remark', label: 'Remark', hint: 'Write a remark…' },
  { value: 'query', label: 'Query', hint: 'Ask something. It stays open until answered.' },
  { value: 'instruction', label: 'Instruction', hint: 'Say what to do. It stays open until done.' },
]

function Notes({ e, L, events, open }: { e: Execution; L: Lookups; events: ExecEvent[]; open: ExecEvent[] }) {
  const openIds = new Set(open.map((x) => x.id))
  const byId = new Set(events.map((x) => x.id))
  // answers are shown under the note they belong to
  const replies = new Map<number, ExecEvent>()
  for (const ev of events) { const r = noteMeta(ev).ref; if (r != null) replies.set(r, ev) }
  const rest = events.filter((ev) => noteKind(ev) && !openIds.has(ev.id) && !(noteMeta(ev).ref != null && byId.has(noteMeta(ev).ref!)))

  return (
    <>
      <Composer e={e} L={L} />
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {open.length > 0 && (
          <div className="mb-5 space-y-2">
            <div className="text-xs font-medium text-ink-500">Waiting for a reply</div>
            {open.map((ev) => <OpenNote key={ev.id} ev={ev} L={L} />)}
          </div>
        )}
        <ul className="space-y-4">{rest.map((ev) => <Note key={ev.id} ev={ev} L={L} reply={replies.get(ev.id)} />)}</ul>
        {!rest.length && !open.length && (
          <div className="flex flex-col items-center py-10 text-center">
            <span className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-ink-100 text-ink-400"><MessageSquare size={19} /></span>
            <span className="text-sm font-medium text-ink-900">No notes yet</span>
            <span className="mt-0.5 max-w-56 text-[13px] text-ink-500">Remarks, queries and instructions for this case are kept here.</span>
          </div>
        )}
      </div>
    </>
  )
}

function Composer({ e, L }: { e: Execution; L: Lookups }) {
  const add = useAddNote()
  const [kind, setKind] = useState<'remark' | 'query' | 'instruction'>('remark')
  const [text, setText] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const quick = L.kind('remark')

  async function send() {
    const t = text.trim()
    if (!t || add.isPending) return
    try { await add.mutateAsync({ executionId: e.id, text: t, kind }); setText(''); setKind('remark') }
    catch (x) { toast.error('Not added', { description: errMsg(x) }) }
  }

  return (
    <form className="border-b border-ink-100 p-3" onSubmit={(ev) => { ev.preventDefault(); send() }}>
      <div className="rounded-xl border border-ink-300 bg-white transition-[border-color,box-shadow] focus-within:border-brand-500 focus-within:ring-[3px] focus-within:ring-brand-500/15">
        <textarea ref={box} rows={2} value={text} onChange={(ev) => setText(ev.target.value)} placeholder={KINDS.find((k) => k.value === kind)!.hint} aria-label="Note"
          onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) { ev.preventDefault(); send() } }}
          className="block max-h-40 min-h-16 w-full resize-none bg-transparent px-3 pt-2.5 text-sm text-ink-900 outline-none [field-sizing:content] placeholder:text-ink-400" />
        <div className="flex items-center gap-1 p-1.5">
          <Segmented className="h-8" value={kind} onChange={setKind} options={KINDS.map(({ value, label }) => ({ value, label }))} />
          {quick.length > 0 && kind === 'remark' && (
            <Popover width={270} maxH={320} trigger={({ ref, toggle, open }) => (
              <Button ref={ref} size="icon-sm" variant="ghost" type="button" onClick={toggle} title="Ready-made remarks" className={cn('text-ink-500', open && 'bg-ink-100')}><Zap size={15} /></Button>
            )}>
              {(close) => (
                <div className="overflow-y-auto overscroll-contain py-1.5">
                  {quick.map((r) => (
                    <button key={r.id} type="button" onClick={() => { close(); setText((t) => (t.trim() ? `${t.trim()} ${r.label}` : r.label)); box.current?.focus() }}
                      className="block w-full px-4 py-2 text-left text-sm text-ink-800 hover:bg-ink-50">{r.label}</button>
                  ))}
                </div>
              )}
            </Popover>
          )}
          <Button type="submit" size="icon-sm" variant="primary" className="ml-auto" loading={add.isPending} disabled={!text.trim()} title="Add note (Enter)" aria-label="Add note">{!add.isPending && <Send size={14} />}</Button>
        </div>
      </div>
    </form>
  )
}

/** Answer a query or finish an instruction. Used here and on the Pending page. */
export function ReplyBox({ ev, onDone, autoFocus = true }: { ev: ExecEvent; onDone?: () => void; autoFocus?: boolean }) {
  const add = useAddNote()
  const [text, setText] = useState('')
  const query = noteKind(ev) === 'query'
  const ready = !query || !!text.trim()
  async function send() {
    if (!ready || add.isPending) return
    const t = text.trim()
    try {
      await add.mutateAsync({ executionId: ev.execution_id, text: query ? t : t ? `Done: ${t}` : 'Done', kind: query ? 'answer' : 'done', ref: ev.id })
      toast.success(query ? 'Answer sent' : 'Marked as done')
      onDone?.()
    } catch (x) { toast.error('Not saved', { description: errMsg(x) }) }
  }
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send() }}>
      <input className="input h-9" autoFocus={autoFocus} value={text} onChange={(e) => setText(e.target.value)} placeholder={query ? 'Write the answer…' : 'Add a comment (optional)'} aria-label={query ? 'Answer' : 'Comment'} />
      <Button type="submit" size="sm" className="h-9" variant="primary" loading={add.isPending} disabled={!ready}>{query ? 'Answer' : 'Done'}</Button>
    </form>
  )
}

const NOTE_LOOK: Record<'query' | 'instruction', { icon: LucideIcon; label: string; box: string; tone: string }> = {
  query: { icon: CircleHelp, label: 'Query', box: 'border-violet-200 bg-violet-50/50', tone: 'text-violet-700' },
  instruction: { icon: ClipboardList, label: 'Instruction', box: 'border-brand-200 bg-brand-50/50', tone: 'text-brand-700' },
}

function OpenNote({ ev, L }: { ev: ExecEvent; L: Lookups }) {
  const k = noteKind(ev) as 'query' | 'instruction'
  const l = NOTE_LOOK[k]
  const [replying, setReplying] = useState(false)
  return (
    <div className={cn('rounded-xl border p-3', l.box)}>
      <div className="flex items-center gap-1.5 text-xs">
        <l.icon size={14} className={l.tone} /><span className={cn('font-semibold', l.tone)}>{l.label}</span>
        <span className="truncate text-ink-500">{L.profileById[ev.actor ?? '']?.full_name ?? 'System'} · <span title={fmtDateTime(ev.created_at)}>{timeAgo(ev.created_at)}</span></span>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-ink-900">{ev.message}</p>
      <div className="mt-2.5">
        {replying ? <ReplyBox ev={ev} /> : <Button size="sm" onClick={() => setReplying(true)}>{k === 'query' ? <><MessageSquare size={14} /> Answer</> : <><Check size={14} /> Mark done</>}</Button>}
      </div>
    </div>
  )
}

function Note({ ev, L, reply }: { ev: ExecEvent; L: Lookups; reply?: ExecEvent }) {
  const k = noteKind(ev) as NoteKind
  const who = L.profileById[ev.actor ?? '']?.full_name ?? 'System'
  const as = ev.acting_as ? ` (as ${L.profileById[ev.acting_as]?.full_name ?? '?'})` : ''
  return (
    <li className="flex gap-2.5">
      <Avatar name={who} size={28} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-xs text-ink-500">
          <b className="truncate text-[13px] font-medium text-ink-900">{who}{as}</b>
          <span className="shrink-0" title={fmtDateTime(ev.created_at)}>{timeAgo(ev.created_at)}</span>
          {(k === 'query' || k === 'instruction') && <Badge className="ml-auto">{NOTE_LOOK[k].label}</Badge>}
        </div>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink-800">{ev.message}</p>
        {reply && (
          <div className="mt-2 border-l-2 border-emerald-300 pl-3">
            <p className="whitespace-pre-wrap break-words text-sm text-ink-800">{reply.message}</p>
            <div className="mt-0.5 text-xs text-ink-500">{L.profileById[reply.actor ?? '']?.full_name ?? 'System'} · <span title={fmtDateTime(reply.created_at)}>{timeAgo(reply.created_at)}</span></div>
          </div>
        )}
      </div>
    </li>
  )
}

/* ───────────────────────── change history ───────────────────────── */
const ICON: Record<string, LucideIcon> = {
  created: Plus, imported: Plus, updated: Pencil, status_changed: CheckCircle2, assigned: UserCheck, deed_uploaded: FileUp, deed_deleted: FileUp,
  issue_raised: AlertTriangle, issue_resolved: CheckCircle2, autofill_used: Sparkles, delivered: Truck, billed: CheckCircle2, paid: CheckCircle2,
}
const ID_FIELDS: Record<string, 'master' | 'bank' | 'branch' | 'profile'> = {
  sro_id: 'master', deed_type_id: 'master', property_type_id: 'master', issue_ids: 'master', bank_id: 'bank', branch_id: 'branch', assigned_to: 'profile',
}

function showValue(k: string, v: unknown, L: Lookups): string {
  if (v == null || v === '') return '—'
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === 'object' ? (x as { name?: string; item?: string }).name ?? (x as { item?: string }).item ?? '' : showValue(k, x, L))).filter(Boolean).join(', ') || '—'
  const t = ID_FIELDS[k]
  if (t === 'master') return L.masterById[v as string]?.label ?? '?'
  if (t === 'bank') return L.bankById[v as string]?.short_code ?? '?'
  if (t === 'branch') return L.branchById[v as string]?.name ?? '?'
  if (t === 'profile') return L.profileById[v as string]?.full_name ?? '?'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'object') return Object.entries(v).filter(([, x]) => x != null && x !== '').map(([a, x]) => `${labelOf(a)}: ${x}`).join(', ') || '—'
  return String(v)
}

function History({ events, L }: { events: ExecEvent[]; L: Lookups }) {
  let last = ''
  const out: ReactNode[] = []
  for (const ev of events) {
    const day = dayLabel(ev.created_at)
    if (day !== last) out.push(<li key={'d' + ev.id} className="pb-2 pt-1 text-xs font-medium text-ink-500">{day}</li>)
    last = day
    out.push(<HistoryItem key={ev.id} ev={ev} L={L} />)
  }
  return <ul className="flex-1 overflow-y-auto overscroll-contain px-4 py-3">{out.length ? out : <li className="py-10 text-center text-sm text-ink-500">No changes yet</li>}</ul>
}

function HistoryItem({ ev, L }: { ev: ExecEvent; L: Lookups }) {
  const [open, setOpen] = useState(false)
  const Icon = ICON[ev.type] ?? Pencil
  const who = L.profileById[ev.actor ?? '']?.full_name ?? 'System'
  const keys = ev.type === 'updated' ? Object.keys(ev.diff ?? {}) : []
  const names = keys.map((k) => labelOf(k.replace(/_ids?$/, '')))
  const tone = ev.type === 'issue_raised' ? 'bg-red-50 text-red-700' : ['issue_resolved', 'delivered', 'paid', 'billed', 'deed_uploaded'].includes(ev.type) ? 'bg-emerald-50 text-emerald-700' : 'bg-ink-100 text-ink-500'
  const body = keys.length ? `Changed ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : (ev.type === 'issue_raised' ? 'On hold: ' : '') + eventText(ev)
  return (
    <li className="flex gap-2.5 pb-4">
      <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-lg', tone)}><Icon size={13} /></span>
      <div className="min-w-0 flex-1 text-sm">
        {keys.length > 0 ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start gap-1 text-left text-ink-800 hover:text-ink-900">
            <span className="min-w-0 flex-1">{body}</span><ChevronDown size={15} className={cn('mt-0.5 shrink-0 text-ink-400 transition-transform duration-200', open && 'rotate-180')} />
          </button>
        ) : <div className="break-words text-ink-800">{body}</div>}
        <div className="mt-0.5 text-xs text-ink-500">{who}{ev.acting_as ? ` (as ${L.profileById[ev.acting_as]?.full_name ?? '?'})` : ''} · {fmtDateTime(ev.created_at).split(', ')[1]}</div>
        {keys.length > 0 && (
          <Collapse open={open}>
            <dl className="mt-2 space-y-2 rounded-xl bg-ink-50 p-3 text-[13px]">
              {keys.map((k, i) => (
                <div key={k}>
                  <dt className="text-xs text-ink-500">{names[i]}</dt>
                  <dd className="break-words"><span className="text-ink-400 line-through">{showValue(k, ev.diff![k][0], L)}</span> <span className="text-ink-900">{showValue(k, ev.diff![k][1], L)}</span></dd>
                </div>
              ))}
            </dl>
          </Collapse>
        )}
      </div>
    </li>
  )
}
