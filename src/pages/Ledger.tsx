import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertTriangle, CalendarClock, CalendarDays, Download, FileCheck2, FileClock, IndianRupee, MapPin, Plus,
  Search, SlidersHorizontal, Timer, Upload, X,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useAllDeedFlags, useBilling, useBulkUpdate, useExecutions, useLookups } from '../lib/api'
import { cn, daysSince, DEFAULT_MIS, fmtDate, fmtDateTime, ownerNames, today } from '../lib/format'
import { STATUSES, type Execution, type Status } from '../lib/types'
import {
  Avatar, Badge, Button, Chip, Collapse, Empty, errMsg, Kbd, PageHeader, Portal, Select, Skeleton, StatCard, StatusBadge, Tabs, toOpts,
} from '../components/ui'

type Quick = '' | 'today' | 'tomorrow' | 'overdue' | 'issues' | 'cc_pending' | 'not_billed'
const NO_FILTERS = { from: '', to: '', branch: '', sro: '', emp: '', issue: '', deed: '' }

export default function Ledger() {
  const { role } = useAuth()
  const isAdmin = role === 'admin'
  const nav = useNavigate()
  const L = useLookups()
  const { data: rows, isLoading } = useExecutions()
  const billing = useBilling(isAdmin).data
  const deedFlags = useAllDeedFlags().data
  const bulk = useBulkUpdate()
  const searchRef = useRef<HTMLInputElement>(null)

  const [bank, setBank] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [quick, setQuick] = useState<Quick>('')
  const [q, setQ] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [f, setF] = useState(NO_FILTERS)
  const [sel, setSel] = useState<Set<string>>(new Set())

  // "/" jumps to search
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(t.tagName)) { e.preventDefault(); searchRef.current?.focus() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const overdueDays = L.settings?.overdue_days ?? 3
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
  const all = rows ?? []

  const matchesQuick = (e: Execution, k: Quick) => {
    switch (k) {
      case 'today': return e.execution_date === today()
      case 'tomorrow': return e.execution_date === tomorrow
      case 'overdue': return !['completed', 'delivered', 'cancelled'].includes(e.status) && (daysSince(e.updated_at) ?? 0) > overdueDays
      case 'issues': return e.issue_open
      case 'cc_pending': return ['completed', 'executed'].includes(e.status) && e.certified_copy_status !== 'received'
      case 'not_billed': return ['completed', 'delivered', 'executed'].includes(e.status) && !billing?.[e.id]?.billed
      default: return true
    }
  }

  // filters except bank/status → used for the tab & chip counts
  const base = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter((e) => {
      if (!matchesQuick(e, quick)) return false
      if (f.from && (e.execution_date ?? e.assigned_date ?? '') < f.from) return false
      if (f.to && (e.execution_date ?? e.assigned_date ?? '') > f.to) return false
      if (f.branch && e.branch_id !== f.branch) return false
      if (f.sro && e.sro_id !== f.sro) return false
      if (f.emp && e.assigned_to !== f.emp) return false
      if (f.issue && !(e.issue_open && e.issue_ids.includes(f.issue))) return false
      if (f.deed && e.deed_type_id !== f.deed) return false
      if (s) {
        const hay = [e.ref_no, e.bank_case_no, e.loan_account_no, e.application_no, e.borrower_name, ownerNames(e), e.document_no,
          ...(e.owners ?? []).map((o) => o.mobile), e.plot_khasra_no, e.token_no].join(' ').toLowerCase()
        if (!hay.includes(s)) return false
      }
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, q, quick, f, billing, overdueDays])

  const byBank = base.filter((e) => !bank || e.bank_id === bank)
  const list = byBank.filter((e) => !status || e.status === status)
  const count = (fn: (e: Execution) => boolean, arr = all) => arr.filter(fn).length
  const activeFilters = Object.values(f).filter(Boolean).length

  const banksWithWork = L.banks.filter((b) => b.active || all.some((e) => e.bank_id === b.id))
  const quicks: { k: Quick; label: string; icon: typeof Timer; tone: 'brand' | 'violet' | 'amber' | 'rose' | 'sky' | 'emerald'; admin?: boolean }[] = [
    { k: 'today', label: 'Today', icon: CalendarClock, tone: 'brand' },
    { k: 'tomorrow', label: 'Tomorrow', icon: CalendarDays, tone: 'violet' },
    { k: 'overdue', label: `Idle > ${overdueDays} days`, icon: Timer, tone: 'amber' },
    { k: 'issues', label: 'Open issues', icon: AlertTriangle, tone: 'rose' },
    { k: 'cc_pending', label: 'Certified copy due', icon: FileClock, tone: 'sky' },
    { k: 'not_billed', label: 'Not billed', icon: IndianRupee, tone: 'emerald', admin: true },
  ]
  const shownQuicks = quicks.filter((x) => !x.admin || isAdmin)

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allSel = list.length > 0 && list.every((e) => sel.has(e.id))
  const someSel = !allSel && list.some((e) => sel.has(e.id))

  async function runBulk(patch: Partial<Execution>, label: string) {
    try {
      await bulk.mutateAsync({ ids: [...sel], patch })
      toast.success(`${label}: ${sel.size} record(s)`)
      setSel(new Set())
    } catch (e) { toast.error(errMsg(e)) }
  }

  async function exportList(items: Execution[]) {
    const { downloadXlsx, toRows } = await import('../lib/excel')
    const keys = bank && L.bankById[bank]?.mis_columns?.length ? L.bankById[bank].mis_columns.map((c) => c.key) : DEFAULT_MIS
    const labels = bank ? Object.fromEntries((L.bankById[bank]?.mis_columns ?? []).map((c) => [c.key, c.label])) : undefined
    const name = bank ? L.bankById[bank]?.short_code : 'All-banks'
    downloadXlsx(`RM-Ledger-${name}-${today()}.xlsx`, [{ name: name ?? 'Ledger', rows: toRows(items, keys, L, labels) }])
  }

  const branchOpts = toOpts(L.branches.filter((b) => !bank || b.bank_id === bank), (b) => b.id, (b) => b.name, (b) => L.bankById[b.bank_id]?.short_code)
  const issueOpts = toOpts(L.kind('issue'), (m) => m.id, (m) => m.label, undefined, (m) => m.group ?? 'Other')

  return (
    <div className="space-y-5">
      <PageHeader
        title={<>Ledger <span className="text-brand-gradient">·</span> <span className="font-semibold text-ink-400">{all.length}</span></>}
        subtitle={<span className="inline-flex items-center gap-2"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>Live across {banksWithWork.length} banks and NBFCs</span>}
        actions={<>
          {isAdmin && <Button onClick={() => nav('/admin?tab=import')}><Upload size={15} /> Import</Button>}
          <Button onClick={() => exportList(list)}><Download size={15} /> Export</Button>
        </>}
      />

      {/* quick-filter tiles */}
      <div className={cn('grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3', shownQuicks.length === 6 ? 'xl:grid-cols-6' : 'xl:grid-cols-5')}>
        {shownQuicks.map((x, i) => (
          <div key={x.k} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
            <StatCard label={x.label} value={isLoading ? '–' : count((e) => matchesQuick(e, x.k))} icon={x.icon} tone={x.tone}
              active={quick === x.k} onClick={() => setQuick(quick === x.k ? '' : x.k)} />
          </div>
        ))}
      </div>

      <div className="card overflow-hidden">
        {/* bank tabs */}
        <div className="border-b border-ink-100 px-3 pt-3 sm:px-4">
          <Tabs value={bank} onChange={(b) => { setBank(b); setSel(new Set()) }} className="pb-3"
            tabs={[{ id: '', short_code: 'All banks' }, ...banksWithWork].map((b) => ({ key: b.id, label: b.short_code, count: b.id ? count((e) => e.bank_id === b.id, base) : base.length }))} />
        </div>

        {/* toolbar */}
        <div className="space-y-3 px-3 py-3 sm:px-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative lg:w-96">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input ref={searchRef} className="input h-10 pl-10 pr-16" placeholder="Search ref, LAN, owner, doc no, mobile…" value={q} onChange={(e) => setQ(e.target.value)} />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2">{q ? <button onClick={() => setQ('')} className="rounded-md p-1 text-ink-400 hover:bg-ink-100"><X size={14} /></button> : <Kbd>/</Kbd>}</span>
            </div>
            <div className="no-scrollbar -mx-3 flex items-center gap-1.5 overflow-x-auto px-3 lg:mx-0 lg:flex-1 lg:px-0">
              <Chip active={!status} onClick={() => setStatus('')} count={byBank.length}>All</Chip>
              {STATUSES.map((s) => (
                <Chip key={s.key} active={status === s.key} tone={s.key === 'on_hold' ? 'red' : 'brand'} onClick={() => setStatus(status === s.key ? '' : s.key)}
                  count={count((e) => e.status === s.key, byBank)}>{s.label}</Chip>
              ))}
            </div>
            <Button variant={showFilters || activeFilters ? 'soft' : 'secondary'} onClick={() => setShowFilters(!showFilters)} className="self-start lg:self-auto">
              <SlidersHorizontal size={15} /> Filters
              {activeFilters > 0 && <span className="rounded-full bg-brand-gradient px-1.5 text-[10px] leading-4 text-white">{activeFilters}</span>}
            </Button>
          </div>

          <Collapse open={showFilters}>
            <div className="rounded-2xl border border-ink-100 bg-ink-50/60 p-3 sm:p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                <label><span className="label">From</span><input type="date" className="input h-10" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
                <label><span className="label">To</span><input type="date" className="input h-10" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
                <FilterSel label="Branch" value={f.branch} onChange={(v) => setF({ ...f, branch: v })} options={branchOpts} />
                <FilterSel label="SRO" value={f.sro} onChange={(v) => setF({ ...f, sro: v })} options={toOpts(L.kind('sro'), (m) => m.id, (m) => m.label)} />
                {isAdmin && <FilterSel label="Employee" value={f.emp} onChange={(v) => setF({ ...f, emp: v })} options={toOpts(L.profiles, (p) => p.id, (p) => p.full_name)} />}
                <FilterSel label="Issue" value={f.issue} onChange={(v) => setF({ ...f, issue: v })} options={issueOpts} />
                <FilterSel label="Deed type" value={f.deed} onChange={(v) => setF({ ...f, deed: v })} options={toOpts(L.kind('deed_type'), (m) => m.id, (m) => m.label)} />
              </div>
              {activeFilters > 0 && (
                <div className="mt-3 flex justify-end">
                  <Button size="sm" variant="ghost" onClick={() => setF(NO_FILTERS)}><X size={13} /> Clear {activeFilters} filter{activeFilters > 1 && 's'}</Button>
                </div>
              )}
            </div>
          </Collapse>
        </div>

        {/* desktop table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr>
                <th className="th w-10 pl-4 pr-0">
                  <input type="checkbox" aria-label="Select all" checked={allSel} ref={(el) => { if (el) el.indeterminate = someSel }}
                    onChange={() => setSel(allSel ? new Set() : new Set(list.map((e) => e.id)))} />
                </th>
                <th className="th">Ref</th>
                <th className="th">Bank / Branch</th>
                <th className="th">Borrower / Owner</th>
                <th className="th">SRO</th>
                <th className="th">Execution</th>
                <th className="th">Status</th>
                {isAdmin && <th className="th">Employee</th>}
                <th className="th">Updated</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && Array.from({ length: 6 }, (_, i) => (
                <tr key={i}>{Array.from({ length: isAdmin ? 9 : 8 }, (_, j) => <td key={j} className="td"><Skeleton className={j === 0 ? 'w-4' : 'w-full max-w-32'} /></td>)}</tr>
              ))}
              {list.map((e) => renderRow(e))}
            </tbody>
          </table>
        </div>

        {/* mobile cards */}
        <div className="space-y-2.5 px-3 pb-3 md:hidden">
          {isLoading && Array.from({ length: 4 }, (_, i) => <div key={i} className="card-flat space-y-2 p-4"><Skeleton className="w-1/3" /><Skeleton className="w-2/3" /><Skeleton className="w-1/2" /></div>)}
          {list.map((e) => renderCard(e))}
        </div>

        {!isLoading && list.length === 0 && (
          <Empty title={all.length === 0 ? 'No executions yet' : 'Nothing matches'}
            action={all.length === 0 ? <Button variant="primary" onClick={() => nav('/e/new')}><Plus size={16} /> New execution</Button>
              : <Button variant="soft" onClick={() => { setQ(''); setQuick(''); setStatus(''); setF(NO_FILTERS) }}>Clear search and filters</Button>}>
            {all.length === 0 ? 'Create the first record, or import a bank sheet.' : 'Try another search, or clear the filters.'}
          </Empty>
        )}
        <div className="border-t border-ink-100 px-4 py-2.5 text-xs text-ink-400">Showing {list.length} of {all.length} records · updates appear live</div>
      </div>

      {/* floating bulk bar */}
      <Portal><div className={cn('fixed inset-x-3 bottom-24 z-30 mx-auto max-w-3xl transition-all duration-500 ease-fluid md:bottom-6',
        sel.size ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-8 opacity-0')}>
        <div className="glass-dark flex flex-wrap items-center gap-2 rounded-2xl p-2 pl-4 text-sm text-white shadow-pop">
          <span className="flex items-center gap-2 font-semibold"><span className="flex size-6 items-center justify-center rounded-lg bg-brand-gradient text-xs">{sel.size}</span> selected</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {isAdmin && (
              <Select size="sm" value="" placeholder="Assign to…" dark className="w-40"
                options={toOpts(L.profiles.filter((p) => p.active), (p) => p.id, (p) => p.full_name)} onChange={(v) => v && runBulk({ assigned_to: v }, 'Assigned')} />
            )}
            <Select size="sm" value="" placeholder="Set status…" dark className="w-36"
              options={STATUSES.filter((s) => isAdmin || s.key !== 'cancelled').map((s) => ({ value: s.key, label: s.label }))}
              onChange={(v) => v && runBulk({ status: v as Status }, 'Status changed')} />
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" onClick={() => exportList(list.filter((e) => sel.has(e.id)))}><Download size={14} /> Export</Button>
            <Button size="icon-sm" variant="ghost" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setSel(new Set())} title="Clear selection"><X size={16} /></Button>
          </div>
        </div>
      </div></Portal>
    </div>
  )

  function rowMeta(e: Execution) {
    return {
      checked: sel.has(e.id),
      hasDeed: deedFlags?.has(e.id),
      overdue: matchesQuick(e, 'overdue'),
      b: L.bankById[e.bank_id ?? ''],
      recent: Date.now() - new Date(e.updated_at).getTime() < 15000,
      urgent: e.priority === 'urgent' || e.priority === 'high',
    }
  }

  function renderRow(e: Execution) {
    const m = rowMeta(e)
    const emp = L.profileById[e.assigned_to ?? '']
    return (
      <tr key={e.id + e.updated_at} onClick={() => nav(`/e/${e.id}`)}
        className={cn('row-hover group cursor-pointer', m.recent && 'flash', m.checked && 'bg-brand-50/60')}>
        <td className="td w-10 pl-4 pr-0" onClick={(ev) => ev.stopPropagation()}><input type="checkbox" aria-label={`Select ${e.ref_no}`} checked={m.checked} onChange={() => toggle(e.id)} /></td>
        <td className="td whitespace-nowrap">
          <Link to={`/e/${e.id}`} className="font-bold text-ink-900 transition-colors group-hover:text-brand-600">{e.ref_no}</Link>
          {m.urgent && <Badge tone="rose" className="ml-1.5 uppercase">{e.priority}</Badge>}
          <div className="text-xs text-ink-400">{e.loan_account_no || e.bank_case_no}</div>
        </td>
        <td className="td">
          <div className="flex items-center gap-2.5">
            <BankMark code={m.b?.short_code} />
            <div className="min-w-0"><div className="font-semibold text-ink-800">{m.b?.short_code ?? '—'}</div><div className="truncate text-xs text-ink-400">{L.branchById[e.branch_id ?? '']?.name}</div></div>
          </div>
        </td>
        <td className="td max-w-56"><div className="truncate font-medium text-ink-800">{e.borrower_name}</div><div className="truncate text-xs text-ink-400">{ownerNames(e)}</div></td>
        <td className="td max-w-40 text-xs text-ink-600"><span className="line-clamp-2">{L.masterById[e.sro_id ?? '']?.label}</span></td>
        <td className="td whitespace-nowrap"><span className="font-medium text-ink-700">{fmtDate(e.execution_date)}</span>{e.document_no && <div className="text-xs text-ink-400">Doc {e.document_no}</div>}</td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={e.status} />
            {m.hasDeed && <Badge tone="emerald"><FileCheck2 size={11} /> PDF</Badge>}
            {m.overdue && <Badge tone="amber">{daysSince(e.updated_at)}d idle</Badge>}
          </div>
          {e.issue_open && <div className="mt-1.5 flex flex-wrap gap-1">{e.issue_ids.map((i) => <Badge key={i} tone="rose">{L.masterById[i]?.label}</Badge>)}</div>}
        </td>
        {isAdmin && <td className="td">{emp && <span className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-ink-600"><Avatar name={emp.full_name} size={24} />{emp.full_name}</span>}</td>}
        <td className="td whitespace-nowrap text-xs text-ink-400">{fmtDateTime(e.updated_at)}<div className="text-ink-500">{L.profileById[e.updated_by ?? '']?.full_name}</div></td>
      </tr>
    )
  }

  function renderCard(e: Execution) {
    const m = rowMeta(e)
    return (
      <div key={e.id + e.updated_at} onClick={() => nav(`/e/${e.id}`)}
        className={cn('card-flat press relative cursor-pointer p-3.5 shadow-soft', m.recent && 'flash', m.checked && 'border-brand-300 bg-brand-50/50')}>
        <div className="flex items-start gap-3">
          <span onClick={(ev) => ev.stopPropagation()} className="pt-0.5"><input type="checkbox" aria-label={`Select ${e.ref_no}`} checked={m.checked} onChange={() => toggle(e.id)} /></span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5"><span className="font-bold text-ink-900">{e.ref_no}</span>{m.urgent && <Badge tone="rose" className="uppercase">{e.priority}</Badge>}</div>
                <div className="truncate text-[13px] font-medium text-ink-700">{e.borrower_name || ownerNames(e)}</div>
              </div>
              <StatusBadge status={e.status} size="sm" />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
              <span className="font-semibold text-ink-700">{m.b?.short_code}</span>
              {L.branchById[e.branch_id ?? ''] && <span>{L.branchById[e.branch_id ?? ''].name}</span>}
              {e.execution_date && <span className="inline-flex items-center gap-1"><CalendarDays size={12} />{fmtDate(e.execution_date)}</span>}
              {e.sro_id && <span className="inline-flex items-center gap-1"><MapPin size={12} />{L.masterById[e.sro_id]?.label}</span>}
            </div>
            {(m.hasDeed || m.overdue || e.issue_open) && (
              <div className="mt-2 flex flex-wrap gap-1">
                {m.hasDeed && <Badge tone="emerald"><FileCheck2 size={11} /> PDF</Badge>}
                {m.overdue && <Badge tone="amber">{daysSince(e.updated_at)}d idle</Badge>}
                {e.issue_open && e.issue_ids.map((i) => <Badge key={i} tone="rose">{L.masterById[i]?.label}</Badge>)}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }
}

function BankMark({ code }: { code?: string }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-pink-50 to-violet-100 text-[10px] font-extrabold tracking-tight text-brand-700 ring-1 ring-inset ring-brand-200/60">
      {(code ?? '?').slice(0, 4)}
    </span>
  )
}

function FilterSel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; hint?: string; group?: string }[] }) {
  return (
    <div className="min-w-0">
      <span className="label">{label}</span>
      <Select value={value} onChange={onChange} options={options} emptyLabel="All" clearable />
    </div>
  )
}
