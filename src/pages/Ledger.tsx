import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  CalendarClock, CalendarDays, CircleHelp, Download, FileCheck2, FileClock, IndianRupee, MapPin, Pause, Plus, Search, SlidersHorizontal, Timer, Upload, X, type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useAllDeedFlags, useBilling, useBulkUpdate, useExecutions, useLookups, useOpenNotes, usePrefetchRecord, type Lookups } from '../lib/api'
import { isIdle } from '../lib/pending'
import { cn, daysSince, DEFAULT_MIS, fmtDate, fmtDateTime, ownerNames, timeAgo, today, tomorrow } from '../lib/format'
import { POST_EXECUTION, STATUSES, type Execution, type Status } from '../lib/types'
import {
  Avatar, Badge, Button, Collapse, DatePicker, Empty, errMsg, Kbd, PageHeader, Portal, Select, Skeleton, StatCard, StatusBadge, toOpts, useMedia,
} from '../components/ui'

type Quick = '' | 'today' | 'tomorrow' | 'hold' | 'idle' | 'deed' | 'not_billed'
const NO_FILTERS = { from: '', to: '', branch: '', sro: '', emp: '', issue: '', deed: '' }
const BATCH = 50
const START = { user: '', bank: '', status: '' as Status | '', quick: '' as Quick, q: '', f: NO_FILTERS, showFilters: false, shown: BATCH, scroll: 0 }
/** Filters and place in the list, kept while you open a record and come back. */
let kept = START

const held = (e: Execution) => e.issue_open || e.status === 'on_hold'
// searchable text of a row, worked out once and reused until the row changes
const HAY = new WeakMap<Execution, string>()
function hay(e: Execution) {
  let h = HAY.get(e)
  if (h == null) {
    h = [e.ref_no, e.bank_case_no, e.loan_account_no, e.application_no, e.borrower_name, ownerNames(e), ...(e.owners ?? []).map((o) => o.mobile), e.plot_khasra_no, e.village_ward, e.document_no]
      .filter(Boolean).join(' ').toLowerCase()
    HAY.set(e, h)
  }
  return h
}

export default function Ledger() {
  const { role, profile } = useAuth()
  const isAdmin = role === 'admin'
  const nav = useNavigate()
  const L = useLookups()
  const { data: rows, isLoading, error, refetch } = useExecutions()
  const billing = useBilling(isAdmin).data
  const deedFlags = useAllDeedFlags().data
  const openNotes = useOpenNotes().data
  const bulk = useBulkUpdate()
  const prefetch = usePrefetchRecord()
  const table = useMedia('(min-width: 768px)')
  const searchRef = useRef<HTMLInputElement>(null)

  if (kept.user !== profile?.id) kept = { ...START, user: profile?.id ?? '' }
  const [bank, setBank] = useState(kept.bank)
  const [status, setStatus] = useState(kept.status)
  const [quick, setQuick] = useState(kept.quick)
  const [q, setQ] = useState(kept.q)
  const [showFilters, setShowFilters] = useState(kept.showFilters)
  const [f, setF] = useState(kept.f)
  const [shown, setShown] = useState(kept.shown)
  const [sel, setSel] = useState<Set<string>>(new Set())
  useEffect(() => { Object.assign(kept, { bank, status, quick, q, showFilters, f, shown }) }, [bank, status, quick, q, showFilters, f, shown])
  // come back to the same place in the list
  useLayoutEffect(() => {
    window.scrollTo(0, kept.scroll)
    const note = () => { kept.scroll = window.scrollY }
    window.addEventListener('scroll', note, { passive: true })
    return () => window.removeEventListener('scroll', note)
  }, [])
  // a new filter starts again from the top rows
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } setShown(BATCH) }, [bank, status, quick, q, f])

  // "/" jumps to search
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !['INPUT', 'TEXTAREA'].includes(t.tagName)) { e.preventDefault(); searchRef.current?.focus() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const idleDays = L.settings?.overdue_days ?? 3
  const all = rows ?? EMPTY
  const queries = useMemo(() => {
    const m = new Map<string, number>()
    openNotes?.forEach((n) => m.set(n.execution_id, (m.get(n.execution_id) ?? 0) + 1))
    return m
  }, [openNotes])

  const isQuick = useCallback((e: Execution, k: Quick) => {
    switch (k) {
      case 'today': return e.execution_date === today()
      case 'tomorrow': return e.execution_date === tomorrow()
      case 'hold': return held(e)
      case 'idle': return isIdle(e, idleDays)
      case 'deed': return !!deedFlags && POST_EXECUTION.includes(e.status) && !deedFlags.has(e.id)
      case 'not_billed': return !!billing && POST_EXECUTION.includes(e.status) && !billing[e.id]?.billed
      default: return true
    }
  }, [idleDays, deedFlags, billing])

  // typing stays smooth: the list follows a moment later when there are many records
  const search = useDeferredValue(q)
  const base = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return all.filter((e) => {
      if (!isQuick(e, quick)) return false
      const d = e.execution_date ?? e.assigned_date ?? ''
      if (f.from && d < f.from) return false
      if (f.to && (!d || d > f.to)) return false
      if (f.branch && e.branch_id !== f.branch) return false
      if (f.sro && e.sro_id !== f.sro) return false
      if (f.emp && e.assigned_to !== f.emp) return false
      if (f.issue && !(e.issue_open && e.issue_ids.includes(f.issue))) return false
      if (f.deed && e.deed_type_id !== f.deed) return false
      return words.every((w) => hay(e).includes(w))
    })
  }, [all, search, quick, f, isQuick])

  const { byBank, list, bankCounts, statusCounts } = useMemo(() => {
    const bankCounts = new Map<string, number>(), statusCounts = new Map<string, number>()
    for (const e of base) bankCounts.set(e.bank_id ?? '', (bankCounts.get(e.bank_id ?? '') ?? 0) + 1)
    const byBank = bank ? base.filter((e) => e.bank_id === bank) : base
    for (const e of byBank) statusCounts.set(e.status, (statusCounts.get(e.status) ?? 0) + 1)
    return { byBank, list: status ? byBank.filter((e) => e.status === status) : byBank, bankCounts, statusCounts }
  }, [base, bank, status])

  const quicks = useMemo(() => {
    const list: { k: Quick; label: string; icon: LucideIcon; tone: 'brand' | 'violet' | 'amber' | 'rose' | 'sky' | 'emerald' }[] = [
      { k: 'today', label: 'Today', icon: CalendarClock, tone: 'brand' },
      { k: 'tomorrow', label: 'Tomorrow', icon: CalendarDays, tone: 'violet' },
      { k: 'hold', label: 'On hold', icon: Pause, tone: 'rose' },
      { k: 'idle', label: `Idle ${idleDays}+ days`, icon: Timer, tone: 'amber' },
      { k: 'deed', label: 'Deed missing', icon: FileClock, tone: 'sky' },
    ]
    if (isAdmin) list.push({ k: 'not_billed', label: 'Not billed', icon: IndianRupee, tone: 'emerald' })
    return list.map((x) => ({ ...x, n: all.reduce((s, e) => s + (isQuick(e, x.k) ? 1 : 0), 0) }))
  }, [all, isQuick, idleDays, isAdmin])

  // only what you can see is ever changed or exported, even if more was ticked before a filter was set
  const picked = useMemo(() => (sel.size ? list.filter((e) => sel.has(e.id)) : EMPTY), [list, sel])
  const allSel = list.length > 0 && picked.length === list.length
  const activeFilters = Object.values(f).filter(Boolean).length
  const filtered = !!(q || quick || status || bank || activeFilters)
  const clearAll = () => { setQ(''); setQuick(''); setStatus(''); setBank(''); setF(NO_FILTERS) }

  const toggle = useCallback((id: string) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n }), [])
  const open = useCallback((id: string) => nav(`/e/${id}`), [nav])

  async function runBulk(patch: Partial<Execution>, label: string) {
    const ids = picked.map((e) => e.id)
    try {
      const done = await bulk.mutateAsync({ ids, patch })
      toast.success(`${label} for ${done.length} record${done.length === 1 ? '' : 's'}`)
      setSel(new Set())
    } catch (e) { toast.error('Nothing was changed', { description: errMsg(e) }) }
  }

  async function exportList(items: Execution[]) {
    try {
      const { downloadXlsx, toRows } = await import('../lib/excel')
      const cols = bank ? L.bankById[bank]?.mis_columns ?? [] : []
      const keys = cols.length ? cols.map((c) => c.key) : DEFAULT_MIS
      const name = bank ? L.bankById[bank]?.short_code ?? 'Ledger' : 'All-banks'
      downloadXlsx(`RM-Ledger-${name}-${today()}.xlsx`, [{ name, rows: toRows(items, keys, L, cols.length ? Object.fromEntries(cols.map((c) => [c.key, c.label])) : undefined) }])
    } catch (e) { toast.error('Could not export', { description: errMsg(e) }) }
  }

  const bankOpts = useMemo(() => L.banks.filter((b) => b.active || bankCounts.has(b.id)).map((b) => ({ value: b.id, label: b.name, hint: `${b.short_code} · ${bankCounts.get(b.id) ?? 0} record${bankCounts.get(b.id) === 1 ? '' : 's'}` })), [L.banks, bankCounts])
  const visible = list.slice(0, shown)
  const rowProps = (e: Execution) => ({
    e, L, admin: isAdmin, checked: sel.has(e.id), deed: !!deedFlags?.has(e.id), open: queries.get(e.id) ?? 0, idle: isIdle(e, idleDays) ? daysSince(e.updated_at) : null,
    onToggle: toggle, onOpen: open, onHover: prefetch,
  })

  return (
    <div className="space-y-5">
      <PageHeader title="Ledger" subtitle={isLoading ? 'Loading records…' : `${all.length} record${all.length === 1 ? '' : 's'}`}
        actions={<>
          {isAdmin && <Button onClick={() => nav('/admin?tab=import')}><Upload size={15} /> Import</Button>}
          <Button onClick={() => exportList(list)} disabled={!list.length}><Download size={15} /> Export</Button>
        </>} />

      {/* one swipeable row on phones, a grid on larger screens */}
      <div className={cn('no-scrollbar -mx-3 flex gap-2.5 overflow-x-auto px-3 pb-0.5 *:w-36 *:shrink-0 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 sm:*:w-auto', isAdmin ? 'xl:grid-cols-6' : 'xl:grid-cols-5')}>
        {quicks.map((x) => <StatCard key={x.k} label={x.label} value={isLoading ? '–' : x.n} icon={x.icon} tone={x.tone} active={quick === x.k} onClick={() => setQuick(quick === x.k ? '' : x.k)} />)}
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-2.5 p-3 sm:flex-row sm:p-4">
          <div className="relative sm:max-w-sm sm:flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input ref={searchRef} className="input h-10 pl-9 pr-10" placeholder="Search name, loan no, mobile…" aria-label="Search records" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
              {q ? <button type="button" aria-label="Clear search" onClick={() => { setQ(''); searchRef.current?.focus() }} className="flex rounded-md p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700"><X size={14} /></button> : <span className="hidden lg:inline"><Kbd>/</Kbd></span>}
            </span>
          </div>
          <div className="flex min-w-0 gap-2.5 sm:ml-auto">
            <Select className="min-w-0 flex-1 sm:w-56 sm:flex-none" value={bank} onChange={setBank} options={bankOpts} emptyLabel="All banks" minWidth={280} title="Bank" />
            <Button variant={showFilters || activeFilters ? 'soft' : 'secondary'} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
              <SlidersHorizontal size={15} /> Filters{activeFilters > 0 && <span className="rounded-md bg-brand-600 px-1.5 text-[11px] leading-[18px] text-white">{activeFilters}</span>}
            </Button>
          </div>
        </div>

        <Collapse open={showFilters}>
          <div className="border-t border-ink-100 bg-ink-50/60 p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div><span className="label">From</span><DatePicker value={f.from} onChange={(v) => setF({ ...f, from: v ?? '' })} placeholder="Any date" /></div>
              <div><span className="label">To</span><DatePicker value={f.to} onChange={(v) => setF({ ...f, to: v ?? '' })} placeholder="Any date" /></div>
              <FilterSel label="Branch" value={f.branch} onChange={(v) => setF({ ...f, branch: v })} options={toOpts(L.branches.filter((b) => !bank || b.bank_id === bank), (b) => b.id, (b) => b.name, (b) => L.bankById[b.bank_id]?.short_code)} />
              <FilterSel label="SRO office" value={f.sro} onChange={(v) => setF({ ...f, sro: v })} options={toOpts(L.kind('sro'), (m) => m.id, (m) => m.label)} />
              <FilterSel label="Deed type" value={f.deed} onChange={(v) => setF({ ...f, deed: v })} options={toOpts(L.kind('deed_type'), (m) => m.id, (m) => m.label)} />
              <FilterSel label="Hold reason" value={f.issue} onChange={(v) => setF({ ...f, issue: v })} options={toOpts(L.kind('issue'), (m) => m.id, (m) => m.label, undefined, (m) => m.group ?? 'Other')} />
              {isAdmin && <FilterSel label="Employee" value={f.emp} onChange={(v) => setF({ ...f, emp: v })} options={toOpts(L.profiles, (p) => p.id, (p) => p.full_name)} />}
              {activeFilters > 0 && <div className="flex items-end"><Button variant="ghost" onClick={() => setF(NO_FILTERS)}><X size={14} /> Clear filters</Button></div>}
            </div>
          </div>
        </Collapse>

        <div role="tablist" aria-label="Status" className="no-scrollbar flex gap-1 overflow-x-auto border-b border-ink-200 px-2 sm:px-3">
          {[{ key: '' as const, label: 'All' }, ...STATUSES].map((s) => {
            const on = status === s.key, n = s.key ? statusCounts.get(s.key) ?? 0 : byBank.length
            return (
              <button key={s.key} role="tab" aria-selected={on} onClick={() => setStatus(s.key)}
                className={cn('relative flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-sm outline-none transition-colors focus-visible:bg-ink-100', on ? 'font-medium text-ink-900' : 'text-ink-500 hover:text-ink-800')}>
                {s.label}<span className={cn('text-xs tabular-nums', on ? 'text-brand-700' : 'text-ink-400')}>{n}</span>
                {on && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600" />}
              </button>
            )
          })}
        </div>

        {table ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr>
                  <th className="th w-10 pr-0">
                    <input type="checkbox" aria-label="Select all" checked={allSel} ref={(el) => { if (el) el.indeterminate = picked.length > 0 && !allSel }} onChange={() => setSel(allSel ? new Set() : new Set(list.map((e) => e.id)))} />
                  </th>
                  <th className="th">Case</th><th className="th">Borrower</th><th className="th">Bank</th><th className="th">Execution</th><th className="th">Status</th>
                  {isAdmin && <th className="th">Employee</th>}
                  <th className="th">Updated</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && Array.from({ length: 8 }, (_, i) => <tr key={i}>{Array.from({ length: isAdmin ? 8 : 7 }, (_, j) => <td key={j} className="td"><Skeleton className={j === 0 ? 'w-4' : 'w-full max-w-32'} /></td>)}</tr>)}
                {visible.map((e) => <Row key={e.id} {...rowProps(e)} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="divide-y divide-ink-100">
            {isLoading && Array.from({ length: 5 }, (_, i) => <div key={i} className="space-y-2 p-4"><Skeleton className="w-1/3" /><Skeleton className="w-2/3" /></div>)}
            {visible.map((e) => <Card key={e.id} {...rowProps(e)} />)}
          </div>
        )}

        {error && !rows && <Empty title="The ledger could not be loaded" action={<Button onClick={() => refetch()}>Try again</Button>}>{errMsg(error)}</Empty>}
        {!isLoading && !error && list.length === 0 && (
          <Empty title={all.length === 0 ? 'No executions yet' : 'Nothing matches'}
            action={all.length === 0 ? <Button variant="primary" onClick={() => nav('/e/new')}><Plus size={16} /> New execution</Button> : <Button onClick={clearAll}>Clear search and filters</Button>}>
            {all.length === 0 ? 'Create the first record, or import a bank sheet.' : 'Try another search, or clear the filters.'}
          </Empty>
        )}
        {list.length > visible.length && <More key={shown} onMore={() => setShown((n) => n + BATCH)} />}
        {!isLoading && list.length > 0 && filtered && (
          <div className="flex items-center justify-between border-t border-ink-100 px-4 py-2.5 text-[13px] text-ink-500">
            <span>{list.length} of {all.length} records</span><button type="button" onClick={clearAll} className="font-medium text-brand-700 hover:underline">Show all</button>
          </div>
        )}
      </div>

      {/* actions for ticked rows */}
      <Portal><div data-bottom-bar={picked.length > 0} className={cn('fixed inset-x-3 bottom-24 z-30 mx-auto max-w-2xl transition-all duration-300 ease-fluid lg:bottom-6 lg:left-60', picked.length ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-8 opacity-0')} inert={!picked.length}>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-ink-900 p-2 pl-4 text-sm text-white shadow-lift">
          <span className="font-medium tabular-nums">{picked.length} selected</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {isAdmin && <Select size="sm" value="" placeholder="Assign to…" dark className="w-36" options={toOpts(L.profiles.filter((p) => p.active), (p) => p.id, (p) => p.full_name)} onChange={(v) => v && runBulk({ assigned_to: v }, 'Assigned')} />}
            {/* a hold needs a reason, so it is set on the case itself */}
            <Select size="sm" value="" placeholder="Set status…" dark className="w-36" options={STATUSES.filter((s) => s.key !== 'on_hold' && (isAdmin || s.key !== 'cancelled')).map((s) => ({ value: s.key, label: s.label }))} onChange={(v) => v && runBulk({ status: v as Status }, 'Status changed')} />
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => exportList(picked)}><Download size={14} /> Export</Button>
            <Button size="icon-sm" variant="ghost" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setSel(new Set())} title="Clear selection" aria-label="Clear selection"><X size={16} /></Button>
          </div>
        </div>
      </div></Portal>
    </div>
  )
}
const EMPTY: Execution[] = []

/** Loads the next rows just before you reach the end of the list. */
function More({ onMore }: { onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const io = new IntersectionObserver((x) => { if (x[0].isIntersecting) onMore() }, { rootMargin: '600px' })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <div ref={ref} className="p-4"><Skeleton className="w-1/2" /></div>
}

type RowProps = { e: Execution; L: Lookups; admin: boolean; checked: boolean; deed: boolean; open: number; idle: number | null; onToggle: (id: string) => void; onOpen: (id: string) => void; onHover: (id: string) => void }

/** One short line under the status: why it waits, or what is missing. */
function StateLine({ e, L, open, idle }: Pick<RowProps, 'e' | 'L' | 'open' | 'idle'>) {
  const why = held(e) ? e.issue_ids.map((i) => L.masterById[i]?.label).filter(Boolean).join(', ') || e.issue_note : null
  if (!why && !open && idle == null) return null
  return (
    <div className="mt-1 flex items-center gap-2 text-xs">
      {why && <span className="truncate text-red-700" title={why}>{why}</span>}
      {open > 0 && <span className="inline-flex shrink-0 items-center gap-1 text-violet-700"><CircleHelp size={12} />{open} open</span>}
      {!why && idle != null && <span className="shrink-0 text-amber-700">No update for {idle} days</span>}
    </div>
  )
}
const Priority = ({ e }: { e: Execution }) => (e.priority === 'urgent' || e.priority === 'high' ? <Badge tone={e.priority === 'urgent' ? 'rose' : 'amber'}>{e.priority === 'urgent' ? 'Urgent' : 'High'}</Badge> : null)

const Row = memo(function Row({ e, L, admin, checked, deed, open, idle, onToggle, onOpen, onHover }: RowProps) {
  const emp = L.profileById[e.assigned_to ?? '']
  const branch = L.branchById[e.branch_id ?? '']?.name
  const owners = ownerNames(e)
  const name = e.borrower_name || owners
  return (
    <tr onClick={() => onOpen(e.id)} onMouseEnter={() => onHover(e.id)} className={cn('row-hover group cursor-pointer', checked && 'bg-brand-50/60')}>
      <td className="td w-10 pr-0" onClick={(ev) => ev.stopPropagation()}><input type="checkbox" aria-label={`Select ${e.ref_no}`} checked={checked} onChange={() => onToggle(e.id)} /></td>
      <td className="td whitespace-nowrap">
        <span className="flex items-center gap-1.5"><Link to={`/e/${e.id}`} onClick={(ev) => { if (!ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); return } ev.stopPropagation() }} className="font-medium text-ink-900 group-hover:text-brand-700">{e.ref_no}</Link><Priority e={e} /></span>
        <div className="text-[13px] text-ink-500">{e.loan_account_no || e.bank_case_no}</div>
      </td>
      <td className="td max-w-60"><div className="truncate text-ink-900">{name}</div>{owners && owners !== name && <div className="truncate text-[13px] text-ink-500">{owners}</div>}</td>
      <td className="td max-w-44"><div className="truncate text-ink-900">{L.bankById[e.bank_id ?? '']?.short_code ?? '—'}</div><div className="truncate text-[13px] text-ink-500">{branch}</div></td>
      <td className="td max-w-44"><div className="whitespace-nowrap text-ink-900">{fmtDate(e.execution_date) || <span className="text-ink-400">Not set</span>}</div><div className="truncate text-[13px] text-ink-500">{L.masterById[e.sro_id ?? '']?.label}</div></td>
      <td className="td max-w-56">
        <span className="flex items-center gap-1.5"><StatusBadge status={e.status} />{deed && <span title="Final deed uploaded" className="text-emerald-600"><FileCheck2 size={15} /></span>}</span>
        <StateLine e={e} L={L} open={open} idle={idle} />
      </td>
      {admin && <td className="td">{emp && <span className="flex items-center gap-2 whitespace-nowrap text-[13px] text-ink-700"><Avatar name={emp.full_name} size={24} />{emp.full_name}</span>}</td>}
      <td className="td whitespace-nowrap text-[13px] text-ink-500" title={`${fmtDateTime(e.updated_at)} by ${L.profileById[e.updated_by ?? '']?.full_name ?? '—'}`}>{timeAgo(e.updated_at)}</td>
    </tr>
  )
})

const Card = memo(function Card({ e, L, checked, deed, open, idle, onToggle, onOpen, onHover }: RowProps) {
  return (
    <div onClick={() => onOpen(e.id)} onTouchStart={() => onHover(e.id)} className={cn('flex cursor-pointer items-start gap-3 px-4 py-3.5 active:bg-ink-50', checked && 'bg-brand-50/60')}>
      <span onClick={(ev) => ev.stopPropagation()} className="-m-2 p-2"><input type="checkbox" aria-label={`Select ${e.ref_no}`} checked={checked} onChange={() => onToggle(e.id)} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 truncate font-medium text-ink-900">{e.borrower_name || ownerNames(e) || e.ref_no}</span>
          <StatusBadge status={e.status} size="sm" />
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-ink-500">{[e.ref_no, L.bankById[e.bank_id ?? '']?.short_code, L.branchById[e.branch_id ?? '']?.name].filter(Boolean).join(' · ')}<Priority e={e} />{deed && <FileCheck2 size={14} className="shrink-0 text-emerald-600" />}</div>
        {(e.execution_date || e.sro_id) && <div className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-ink-600"><MapPin size={13} className="shrink-0 text-ink-400" />{[fmtDate(e.execution_date), L.masterById[e.sro_id ?? '']?.label].filter(Boolean).join(' · ')}</div>}
        <StateLine e={e} L={L} open={open} idle={idle} />
      </div>
    </div>
  )
})

function FilterSel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; hint?: string; group?: string }[] }) {
  return <div className="min-w-0"><span className="label">{label}</span><Select value={value} onChange={onChange} options={options} emptyLabel="Any" clearable /></div>
}
