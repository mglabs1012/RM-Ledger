import { useMemo, useState } from 'react'
import { AlertTriangle, BarChart3, Clock3, Download, FileText, IndianRupee, Users } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBilling, useExecutions, useLookups } from '../lib/api'
import { cn, DEFAULT_MIS, fmtMoney, today } from '../lib/format'
import { downloadXlsx, toRows } from '../lib/excel'
import { misPdf, tablePdf } from '../lib/pdf'
import { POST_EXECUTION, STATUSES, type Execution } from '../lib/types'
import { Button, DatePicker, Empty, PageHeader, Select, Spinner, statusDot, Tabs, toOpts } from '../components/ui'

type Tab = 'mis' | 'tat' | 'employees' | 'billing' | 'issues'

export default function Reports() {
  const { role } = useAuth()
  const isAdmin = role === 'admin'
  const L = useLookups()
  const { data: rows = [], isLoading } = useExecutions()
  const billing = useBilling(isAdmin).data ?? {}
  const [tab, setTab] = useState<Tab>('mis')
  const [bank, setBank] = useState('')
  const [branch, setBranch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const list = useMemo(() => rows.filter((e) => {
    const d = e.execution_date ?? e.assigned_date ?? e.created_at.slice(0, 10)
    return (!bank || e.bank_id === bank) && (!branch || e.branch_id === branch) && (!from || d >= from) && (!to || d <= to)
  }), [rows, bank, branch, from, to])

  const tabs: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
    { key: 'mis', label: 'Bank MIS', icon: BarChart3 },
    { key: 'tat', label: 'Turnaround', icon: Clock3 },
    { key: 'employees', label: 'Employees', icon: Users },
    ...(isAdmin ? [{ key: 'billing' as Tab, label: 'Billing', icon: IndianRupee }] : []),
    { key: 'issues', label: 'Holds', icon: AlertTriangle },
  ]

  if (isLoading) return <Spinner />
  const period = [from, to].filter(Boolean).join(' to ') || 'All dates'

  return (
    <div className="space-y-5">
      <PageHeader title="Reports" subtitle={`${list.length} records · ${period}`} />
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><span className="label">Bank</span>
          <Select value={bank} onChange={(v) => { setBank(v); setBranch('') }} emptyLabel="All banks" options={toOpts(L.banks, (b) => b.id, (b) => b.name, (b) => b.short_code)} /></div>
        <div><span className="label">Branch</span>
          <Select value={branch} onChange={setBranch} disabled={!bank} emptyLabel="All branches" options={toOpts(L.branches.filter((b) => b.bank_id === bank), (b) => b.id, (b) => b.name, (b) => b.city ?? undefined)} /></div>
        <div><span className="label">From</span><DatePicker value={from} onChange={(v) => setFrom(v ?? '')} placeholder="Any" /></div>
        <div><span className="label">To</span><DatePicker value={to} onChange={(v) => setTo(v ?? '')} placeholder="Any" /></div>
      </div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div key={tab} className="animate-fade-up">
        {tab === 'mis' && Mis({ list, bank, period })}
        {tab === 'tat' && Tat({ list, period })}
        {tab === 'employees' && Employees({ list, period })}
        {tab === 'billing' && isAdmin && BillingReport({ list, billing, period })}
        {tab === 'issues' && Issues({ list, period })}
      </div>
    </div>
  )

  function Mis({ list, bank, period }: { list: Execution[]; bank: string; period: string }) {
    const b = L.bankById[bank]
    const cols = b?.mis_columns?.length ? b.mis_columns : DEFAULT_MIS.map((k) => ({ key: k, label: '' }))
    const keys = cols.map((c) => c.key)
    const labels = Object.fromEntries(cols.filter((c) => c.label).map((c) => [c.key, c.label]))
    const title = `MIS ${b?.short_code ?? 'All banks'} ${period}`
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
            {STATUSES.map((s, i) => (
              <div key={s.key} className="card p-3.5 animate-fade-up" style={{ animationDelay: `${i * 35}ms` }}>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-500"><span className={cn('size-2 rounded-full', statusDot(s.key))} />{s.label}</div>
                <div className="mt-1.5 text-2xl font-semibold tabular-nums text-ink-900">{list.filter((e) => e.status === s.key).length}</div>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => {
              const sheets = bank ? [{ name: b?.short_code ?? 'MIS', rows: toRows(list, keys, L, labels) }]
                : L.banks.filter((x) => list.some((e) => e.bank_id === x.id)).map((x) => {
                  const c = x.mis_columns?.length ? x.mis_columns : DEFAULT_MIS.map((k) => ({ key: k, label: '' }))
                  return { name: x.short_code, rows: toRows(list.filter((e) => e.bank_id === x.id), c.map((y) => y.key), L, Object.fromEntries(c.filter((y) => y.label).map((y) => [y.key, y.label]))) }
                })
              downloadXlsx(`${title.replace(/\s+/g, '-')}-${today()}.xlsx`, sheets)
            }}><Download size={15} /> Excel</Button>
            <Button onClick={() => misPdf(title, list, keys, L, labels)}><FileText size={15} /> PDF</Button>
          </div>
        </div>
        {!b?.mis_columns?.length && bank && <p className="text-xs text-ink-400">Using default columns. Set this bank's own MIS layout in Admin → Banks.</p>}
        <Preview rows={toRows(list.slice(0, 50), keys, L, labels)} total={list.length} />
      </div>
    )
  }

  function Tat({ list, period }: { list: Execution[]; period: string }) {
    const days = (a?: string | null, b?: string | null) => (a && b ? Math.round((+new Date(b) - +new Date(a)) / 864e5) : null)
    const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null && x >= 0); return v.length ? (v.reduce((s, x) => s + x, 0) / v.length).toFixed(1) : '—' }
    const group = (keyOf: (e: Execution) => string, name: (k: string) => string) => {
      const m = new Map<string, Execution[]>()
      list.forEach((e) => { const k = keyOf(e); m.set(k, [...(m.get(k) ?? []), e]) })
      return [...m.entries()].map(([k, es]) => {
        const d = es.map((e) => days(e.assigned_date, e.execution_date)).filter((x): x is number => x != null && x >= 0)
        const done = es.filter((e) => POST_EXECUTION.includes(e.status)).length
        return [name(k), es.length, done, es.length - done, avg(d), d.length ? Math.min(...d) : '—', d.length ? Math.max(...d) : '—']
      })
    }
    const head = ['', 'Records', 'Executed', 'Pending', 'Avg days: received → executed', 'Fastest', 'Slowest']
    const byBank = group((e) => e.bank_id ?? '', (k) => L.bankById[k]?.short_code ?? '—')
    const byEmp = group((e) => e.assigned_to ?? '', (k) => L.profileById[k]?.full_name ?? '—')
    return (
      <div className="space-y-4">
        <p className="text-xs text-ink-500">Days from work received to the deed being executed.</p>
        <Table title="By bank" head={['Bank', ...head.slice(1)]} rows={byBank} pdf={() => tablePdf(`TAT by bank ${period}`, ['Bank', ...head.slice(1)], byBank, L)} />
        <Table title="By employee" head={['Employee', ...head.slice(1)]} rows={byEmp} pdf={() => tablePdf(`TAT by employee ${period}`, ['Employee', ...head.slice(1)], byEmp, L)} />
      </div>
    )
  }

  function Employees({ list, period }: { list: Execution[]; period: string }) {
    const emps = L.profiles.filter((p) => list.some((e) => e.assigned_to === p.id))
    const rows = emps.map((p) => {
      const es = list.filter((e) => e.assigned_to === p.id)
      return [p.full_name, es.length, ...STATUSES.map((s) => es.filter((e) => e.status === s.key).length), es.filter((e) => e.issue_open).length]
    })
    const head = ['Employee', 'Total', ...STATUSES.map((s) => s.label), 'Open holds']
    return <Table title="Work per employee" head={head} rows={rows} pdf={() => tablePdf(`Employee report ${period}`, head, rows, L)} />
  }

  function BillingReport({ list, billing, period }: { list: Execution[]; billing: Record<string, import('../lib/types').Billing>; period: string }) {
    const done = list.filter((e) => ['executed', 'completed', 'delivered'].includes(e.status))
    const rows = L.banks.filter((b) => done.some((e) => e.bank_id === b.id)).map((b) => {
      const es = done.filter((e) => e.bank_id === b.id)
      const amt = (e: Execution) => { const x = billing[e.id]; return x ? Number(x.professional_fee || 0) + Object.values(x.expenses ?? {}).reduce((s, v) => s + Number(v || 0), 0) : 0 }
      const billed = es.filter((e) => billing[e.id]?.billed)
      const paid = billed.filter((e) => billing[e.id]?.payment_received)
      const billedAmt = billed.reduce((s, e) => s + amt(e), 0)
      // part payments count too, even before the bill is marked as fully paid
      const received = billed.reduce((s, e) => s + Number(billing[e.id]?.amount_received ?? (billing[e.id]?.payment_received ? amt(e) : 0)), 0)
      return [b.name, es.length, es.length - billed.length, billed.length, paid.length, fmtMoney(billedAmt), fmtMoney(received), fmtMoney(Math.max(0, billedAmt - received))]
    })
    const head = ['Bank', 'Executed', 'Not billed', 'Billed', 'Paid', 'Billed amount', 'Received', 'Outstanding']
    const unbilled = done.filter((e) => !billing[e.id]?.billed)
    return (
      <div className="space-y-4">
        <Table title="Outstanding by bank" head={head} rows={rows} pdf={() => tablePdf(`Billing ${period}`, head, rows, L)} />
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold">Not yet billed ({unbilled.length})</h3>
          <Button size="sm" onClick={() => downloadXlsx(`Not-billed-${today()}.xlsx`, [{ name: 'Not billed', rows: toRows(unbilled, ['ref_no', 'bank', 'branch', 'loan_account_no', 'borrower_name', 'execution_date', 'document_no', 'status'], L) }])}><Download size={13} /> Excel</Button>
        </div>
        <p className="text-[13px] text-ink-500">To bill them, choose “Not billed” in the Ledger and open each record's Billing section.</p>
      </div>
    )
  }

  function Issues({ list, period }: { list: Execution[]; period: string }) {
    const open = list.filter((e) => e.issue_open)
    const count = new Map<string, number>()
    const bySro = new Map<string, number>()
    open.forEach((e) => e.issue_ids.forEach((i) => {
      count.set(i, (count.get(i) ?? 0) + 1)
      const k = `${L.masterById[i]?.label} @ ${L.masterById[e.sro_id ?? '']?.label ?? 'no SRO'}`
      bySro.set(k, (bySro.get(k) ?? 0) + 1)
    }))
    const r1 = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([i, n]) => [L.masterById[i]?.label ?? '?', L.masterById[i]?.group ?? '', n])
    const r2 = [...bySro.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => [k, n])
    return (
      <div className="space-y-4">
        <Table title={`Hold reasons (${open.length} records on hold)`} head={['Reason', 'Group', 'Records']} rows={r1} pdf={() => tablePdf(`Hold reasons ${period}`, ['Reason', 'Group', 'Records'], r1, L, false)} />
        <Table title="Hold reasons by SRO office (top 30)" head={['Reason @ SRO', 'Records']} rows={r2} />
      </div>
    )
  }
}

function Table({ title, head, rows, pdf }: { title: string; head: string[]; rows: (string | number)[][]; pdf?: () => void }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => downloadXlsx(`${title.replace(/\W+/g, '-')}-${today()}.xlsx`, [{ name: title, rows: rows.map((r) => Object.fromEntries(head.map((h, i) => [h || 'Name', r[i]]))) }])}><Download size={13} /> Excel</Button>
          {pdf && <Button size="sm" onClick={pdf}><FileText size={13} /> PDF</Button>}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr>{head.map((h, i) => <th key={i} className={cn('th', i > 0 && 'text-right')}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="row-hover">{r.map((c, j) => <td key={j} className={cn('td', j === 0 ? 'font-semibold text-ink-800' : 'text-right tabular-nums')}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {rows.length === 0 && <Empty title="No data">Nothing for this selection.</Empty>}
    </div>
  )
}

function Preview({ rows, total }: { rows: Record<string, string>[]; total: number }) {
  const head = Object.keys(rows[0] ?? {})
  return (
    <div className="card overflow-hidden">
      <div className="max-h-[60vh] overflow-auto">
        <table className="w-full text-xs">
          <thead><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="row-hover">{head.map((h) => <td key={h} className="td whitespace-nowrap">{r[h]}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {rows.length === 0 ? <Empty title="No records" /> : total > rows.length && <p className="border-t border-ink-100 px-4 py-2.5 text-xs text-ink-400">Showing the first {rows.length} of {total}. Export for the full list.</p>}
    </div>
  )
}
