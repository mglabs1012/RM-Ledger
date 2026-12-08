import { useMemo, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useBilling, useExecutions, useLookups } from '../lib/api'
import { DEFAULT_MIS, fmtMoney, today } from '../lib/format'
import { downloadXlsx, toRows } from '../lib/excel'
import { misPdf, tablePdf } from '../lib/pdf'
import { STATUSES, type Execution } from '../lib/types'
import { Button, Empty, Spinner, Tabs } from '../components/ui'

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

  const tabs: { key: Tab; label: string }[] = [
    { key: 'mis', label: 'Bank MIS' },
    { key: 'tat', label: 'Turnaround (TAT)' },
    { key: 'employees', label: 'Employees' },
    ...(isAdmin ? [{ key: 'billing' as Tab, label: 'Billing' }] : []),
    { key: 'issues', label: 'Issues' },
  ]

  if (isLoading) return <Spinner />
  const period = [from, to].filter(Boolean).join(' to ') || 'All dates'

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <label><span className="label">Bank</span>
          <select className="input" value={bank} onChange={(e) => { setBank(e.target.value); setBranch('') }}>
            <option value="">All banks</option>{L.banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
        <label><span className="label">Branch</span>
          <select className="input" value={branch} onChange={(e) => setBranch(e.target.value)} disabled={!bank}>
            <option value="">All branches</option>{L.branches.filter((b) => b.bank_id === bank).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
        <label><span className="label">From</span><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label><span className="label">To</span><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <span className="pb-2 text-xs text-slate-400">{list.length} records</span>
      </div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'mis' && <Mis list={list} bank={bank} period={period} />}
      {tab === 'tat' && <Tat list={list} period={period} />}
      {tab === 'employees' && <Employees list={list} period={period} />}
      {tab === 'billing' && isAdmin && <BillingReport list={list} billing={billing} period={period} />}
      {tab === 'issues' && <Issues list={list} period={period} />}
    </div>
  )

  function Mis({ list, bank, period }: { list: Execution[]; bank: string; period: string }) {
    const b = L.bankById[bank]
    const cols = b?.mis_columns?.length ? b.mis_columns : DEFAULT_MIS.map((k) => ({ key: k, label: '' }))
    const keys = cols.map((c) => c.key)
    const labels = Object.fromEntries(cols.filter((c) => c.label).map((c) => [c.key, c.label]))
    const summary = STATUSES.map((s) => [s.label, list.filter((e) => e.status === s.key).length] as const)
    const title = `MIS ${b?.short_code ?? 'All banks'} ${period}`
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {summary.map(([l, n]) => <div key={l} className="card px-3 py-2 text-sm"><div className="text-xs text-slate-500">{l}</div><div className="text-lg font-semibold">{n}</div></div>)}
          <div className="ml-auto flex items-end gap-2">
            <Button onClick={() => {
              const sheets = bank ? [{ name: b?.short_code ?? 'MIS', rows: toRows(list, keys, L, labels) }]
                : L.banks.filter((x) => list.some((e) => e.bank_id === x.id)).map((x) => {
                  const c = x.mis_columns?.length ? x.mis_columns : DEFAULT_MIS.map((k) => ({ key: k, label: '' }))
                  return { name: x.short_code, rows: toRows(list.filter((e) => e.bank_id === x.id), c.map((y) => y.key), L, Object.fromEntries(c.filter((y) => y.label).map((y) => [y.key, y.label]))) }
                })
              downloadXlsx(`${title.replace(/\s+/g, '-')}-${today()}.xlsx`, sheets)
            }}><Download size={14} /> Excel</Button>
            <Button onClick={() => misPdf(title, list, keys, L, labels)}><FileText size={14} /> PDF</Button>
          </div>
        </div>
        {!b?.mis_columns?.length && bank && <p className="text-xs text-slate-400">Using default columns. Set this bank's own MIS layout in Admin → Banks.</p>}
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
      return [...m.entries()].map(([k, es]) => [name(k), es.length,
        avg(es.map((e) => days(e.assigned_date, e.execution_date))),
        avg(es.map((e) => days(e.execution_date, e.registration_date))),
        avg(es.map((e) => days(e.registration_date ?? e.execution_date, e.delivered_to_bank_date))),
        avg(es.map((e) => days(e.assigned_date, e.delivered_to_bank_date)))])
    }
    const head = ['', 'Records', 'Received → Executed', 'Executed → Registered', 'Registered → Delivered', 'Total (Received → Delivered)']
    const byBank = group((e) => e.bank_id ?? '', (k) => L.bankById[k]?.short_code ?? '—')
    const byEmp = group((e) => e.assigned_to ?? '', (k) => L.profileById[k]?.full_name ?? '—')
    return (
      <div className="space-y-4">
        <p className="text-xs text-slate-500">Average days per stage.</p>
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
    const head = ['Employee', 'Total', ...STATUSES.map((s) => s.label), 'Open issues']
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
      const received = paid.reduce((s, e) => s + Number(billing[e.id]?.amount_received ?? amt(e)), 0)
      return [b.name, es.length, es.length - billed.length, billed.length, paid.length, fmtMoney(billedAmt), fmtMoney(received), fmtMoney(billedAmt - received)]
    })
    const head = ['Bank', 'Executed', 'Not billed', 'Billed', 'Paid', 'Billed amount', 'Received', 'Outstanding']
    const unbilled = done.filter((e) => !billing[e.id]?.billed)
    return (
      <div className="space-y-4">
        <Table title="Outstanding by bank" head={head} rows={rows} pdf={() => tablePdf(`Billing ${period}`, head, rows, L)} />
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Not yet billed ({unbilled.length})</h3>
          <Button size="sm" onClick={() => downloadXlsx(`Not-billed-${today()}.xlsx`, [{ name: 'Not billed', rows: toRows(unbilled, ['ref_no', 'bank', 'branch', 'loan_account_no', 'borrower_name', 'execution_date', 'document_no', 'status'], L) }])}><Download size={13} /> Excel</Button>
        </div>
        <p className="text-xs text-slate-400">Tip: in the Ledger use the “Not billed” quick filter, then open each record's Billing section.</p>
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
        <Table title={`Open issues (${open.length} records on hold)`} head={['Issue', 'Group', 'Records']} rows={r1} pdf={() => tablePdf(`Open issues ${period}`, ['Issue', 'Group', 'Records'], r1, L, false)} />
        <Table title="Issue × SRO (top 30)" head={['Issue @ SRO', 'Records']} rows={r2} />
      </div>
    )
  }
}

function Table({ title, head, rows, pdf }: { title: string; head: string[]; rows: (string | number)[][]; pdf?: () => void }) {
  return (
    <div className="card overflow-x-auto">
      <div className="flex items-center justify-between px-3 py-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => downloadXlsx(`${title.replace(/\W+/g, '-')}-${today()}.xlsx`, [{ name: title, rows: rows.map((r) => Object.fromEntries(head.map((h, i) => [h || 'Name', r[i]]))) }])}><Download size={13} /> Excel</Button>
          {pdf && <Button size="sm" onClick={pdf}><FileText size={13} /> PDF</Button>}
        </div>
      </div>
      <table className="w-full text-sm">
        <thead><tr>{head.map((h, i) => <th key={i} className="th">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="td">{c}</td>)}</tr>)}</tbody>
      </table>
      {rows.length === 0 && <Empty>No data for this selection</Empty>}
    </div>
  )
}

function Preview({ rows, total }: { rows: Record<string, string>[]; total: number }) {
  const head = Object.keys(rows[0] ?? {})
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{head.map((h) => <td key={h} className="td">{r[h]}</td>)}</tr>)}</tbody>
      </table>
      {rows.length === 0 ? <Empty>No records</Empty> : total > rows.length && <p className="px-3 py-2 text-xs text-slate-400">Showing first {rows.length} of {total}. Export for the full list.</p>}
    </div>
  )
}
