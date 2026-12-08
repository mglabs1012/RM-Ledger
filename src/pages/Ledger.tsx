import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Download, Filter, Plus, Search, Upload } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useAllDeedFlags, useBilling, useBulkUpdate, useExecutions, useLookups } from '../lib/api'
import { cn, daysSince, DEFAULT_MIS, fmtDate, fmtDateTime, ownerNames, today } from '../lib/format'
import { STATUSES, type Execution, type Status } from '../lib/types'
import { Button, Chip, Empty, errMsg, Spinner, StatusBadge } from '../components/ui'

type Quick = '' | 'today' | 'tomorrow' | 'overdue' | 'issues' | 'cc_pending' | 'not_billed'

export default function Ledger() {
  const { role } = useAuth()
  const isAdmin = role === 'admin'
  const nav = useNavigate()
  const L = useLookups()
  const { data: rows, isLoading } = useExecutions()
  const billing = useBilling(isAdmin).data
  const deedFlags = useAllDeedFlags().data
  const bulk = useBulkUpdate()

  const [bank, setBank] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [quick, setQuick] = useState<Quick>('')
  const [q, setQ] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [f, setF] = useState({ from: '', to: '', branch: '', sro: '', emp: '', issue: '', deed: '' })
  const [sel, setSel] = useState<Set<string>>(new Set())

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

  const banksWithWork = L.banks.filter((b) => b.active || all.some((e) => e.bank_id === b.id))
  const quicks: { k: Quick; label: string; tone?: 'red' | 'amber'; admin?: boolean }[] = [
    { k: 'today', label: 'Today' },
    { k: 'tomorrow', label: 'Tomorrow' },
    { k: 'overdue', label: `Overdue >${overdueDays}d`, tone: 'amber' },
    { k: 'issues', label: 'Open issues', tone: 'red' },
    { k: 'cc_pending', label: 'Certified copy pending' },
    { k: 'not_billed', label: 'Not billed', admin: true },
  ]

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allSel = list.length > 0 && list.every((e) => sel.has(e.id))

  async function runBulk(patch: Partial<Execution>, label: string) {
    try {
      await bulk.mutateAsync({ ids: [...sel], patch })
      toast.success(`${label} — ${sel.size} record(s)`)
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

  if (isLoading) return <Spinner />

  return (
    <div className="space-y-3">
      {/* Bank tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {[{ id: '', short_code: 'All banks' }, ...banksWithWork].map((b) => {
          const c = b.id ? count((e) => e.bank_id === b.id, base) : base.length
          return (
            <button key={b.id} onClick={() => { setBank(b.id); setSel(new Set()) }}
              className={cn('-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium',
                bank === b.id ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}>
              {b.short_code}<span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-500">{c}</span>
            </button>
          )
        })}
      </div>

      {/* Status chips + actions */}
      <div className="flex flex-wrap items-center gap-2">
        <Chip active={!status} onClick={() => setStatus('')} count={byBank.length}>All</Chip>
        {STATUSES.map((s) => (
          <Chip key={s.key} active={status === s.key} tone={s.key === 'on_hold' ? 'red' : 'slate'} onClick={() => setStatus(status === s.key ? '' : s.key)}
            count={count((e) => e.status === s.key, byBank)}>{s.label}</Chip>
        ))}
        <div className="ml-auto flex gap-2">
          {isAdmin && <Button onClick={() => nav('/admin?tab=import')}><Upload size={14} /> Import</Button>}
          <Button onClick={() => exportList(list)}><Download size={14} /> Export</Button>
          <Button variant="primary" onClick={() => nav('/e/new' + (bank ? `?bank=${bank}` : ''))}><Plus size={14} /> New execution</Button>
        </div>
      </div>

      {/* Search + quick filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
          <input className="input pl-8" placeholder="Search ref, LAN, case no, owner, doc no, mobile…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {quicks.filter((x) => !x.admin || isAdmin).map((x) => (
          <Chip key={x.k} active={quick === x.k} tone={x.tone} onClick={() => setQuick(quick === x.k ? '' : x.k)} count={count((e) => matchesQuick(e, x.k))}>{x.label}</Chip>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setShowFilters(!showFilters)}><Filter size={13} /> More filters</Button>
      </div>

      {showFilters && (
        <div className="card grid grid-cols-2 gap-3 p-3 md:grid-cols-4 lg:grid-cols-7">
          <label><span className="label">From</span><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label><span className="label">To</span><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
          <Sel label="Branch" value={f.branch} onChange={(v) => setF({ ...f, branch: v })}
            options={L.branches.filter((b) => !bank || b.bank_id === bank).map((b) => [b.id, `${L.bankById[b.bank_id]?.short_code ?? ''} · ${b.name}`])} />
          <Sel label="SRO" value={f.sro} onChange={(v) => setF({ ...f, sro: v })} options={L.kind('sro').map((m) => [m.id, m.label])} />
          {isAdmin && <Sel label="Employee" value={f.emp} onChange={(v) => setF({ ...f, emp: v })} options={L.profiles.map((p) => [p.id, p.full_name])} />}
          <Sel label="Issue" value={f.issue} onChange={(v) => setF({ ...f, issue: v })} options={L.kind('issue').map((m) => [m.id, m.label])} />
          <Sel label="Deed type" value={f.deed} onChange={(v) => setF({ ...f, deed: v })} options={L.kind('deed_type').map((m) => [m.id, m.label])} />
        </div>
      )}

      {/* Bulk bar */}
      {sel.size > 0 && (
        <div className="card flex flex-wrap items-center gap-2 border-slate-900 bg-slate-900 px-3 py-2 text-sm text-white">
          <span className="font-medium">{sel.size} selected</span>
          {isAdmin && (
            <select className="input w-auto py-1 text-slate-800" value="" onChange={(e) => e.target.value && runBulk({ assigned_to: e.target.value }, 'Assigned')}>
              <option value="">Assign to…</option>
              {L.profiles.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          )}
          <select className="input w-auto py-1 text-slate-800" value="" onChange={(e) => e.target.value && runBulk({ status: e.target.value as Status }, 'Status changed')}>
            <option value="">Change status…</option>
            {STATUSES.filter((s) => isAdmin || s.key !== 'cancelled').map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <Button size="sm" onClick={() => exportList(list.filter((e) => sel.has(e.id)))}><Download size={13} /> Export selected</Button>
          <button className="ml-auto text-xs underline" onClick={() => setSel(new Set())}>Clear</button>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr>
              <th className="th w-8"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(list.map((e) => e.id)))} /></th>
              <th className="th">Ref</th>
              <th className="th">Bank / Branch</th>
              <th className="th">Borrower / Owner</th>
              <th className="th">SRO</th>
              <th className="th">Execution</th>
              <th className="th">Status</th>
              {role === 'admin' && <th className="th">Employee</th>}
              <th className="th">Updated</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => renderRow(e))}
          </tbody>
        </table>
        {list.length === 0 && <Empty>No executions match. {all.length === 0 && 'Create the first one with “New execution”.'}</Empty>}
      </div>
      <p className="text-xs text-slate-400">{list.length} of {all.length} records · updates appear live</p>
    </div>
  )

  function renderRow(e: Execution) {
    const checked = sel.has(e.id)
    const showEmp = isAdmin
    const hasDeed = deedFlags?.has(e.id)
    const overdue = matchesQuick(e, 'overdue')
    const b = L.bankById[e.bank_id ?? '']
    const recent = Date.now() - new Date(e.updated_at).getTime() < 15000
    return (
      <tr key={e.id + e.updated_at} className={cn('cursor-pointer hover:bg-slate-50', recent && 'flash', checked && 'bg-slate-50')} onClick={() => nav(`/e/${e.id}`)}>
        <td className="td" onClick={(ev) => ev.stopPropagation()}><input type="checkbox" checked={checked} onChange={() => toggle(e.id)} /></td>
        <td className="td whitespace-nowrap">
          <Link to={`/e/${e.id}`} className="font-medium text-slate-900">{e.ref_no}</Link>
          {e.priority === 'urgent' || e.priority === 'high' ? <span className="ml-1 text-[10px] font-bold uppercase text-red-600">{e.priority}</span> : null}
          <div className="text-xs text-slate-400">{e.loan_account_no || e.bank_case_no}</div>
        </td>
        <td className="td"><div className="font-medium">{b?.short_code ?? '—'}</div><div className="text-xs text-slate-500">{L.branchById[e.branch_id ?? '']?.name}</div></td>
        <td className="td"><div>{e.borrower_name}</div><div className="text-xs text-slate-500">{ownerNames(e)}</div></td>
        <td className="td text-xs">{L.masterById[e.sro_id ?? '']?.label}</td>
        <td className="td whitespace-nowrap">{fmtDate(e.execution_date)}{e.document_no && <div className="text-xs text-slate-500">Doc {e.document_no}</div>}</td>
        <td className="td">
          <div className="flex flex-wrap items-center gap-1">
            <StatusBadge status={e.status} />
            {hasDeed && <span title="Final deed uploaded" className="text-xs text-emerald-600">● PDF</span>}
            {overdue && <span className="rounded bg-amber-100 px-1.5 text-[10px] font-medium text-amber-800">{daysSince(e.updated_at)}d idle</span>}
          </div>
          {e.issue_open && <div className="mt-1 flex flex-wrap gap-1">{e.issue_ids.map((i) => <span key={i} className="rounded bg-red-50 px-1.5 text-[11px] text-red-700">{L.masterById[i]?.label}</span>)}</div>}
        </td>
        {showEmp && <td className="td text-xs">{L.profileById[e.assigned_to ?? '']?.full_name}</td>}
        <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDateTime(e.updated_at)}<div>{L.profileById[e.updated_by ?? '']?.full_name}</div></td>
      </tr>
    )
  }
}

function Sel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label>
      <span className="label">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}
