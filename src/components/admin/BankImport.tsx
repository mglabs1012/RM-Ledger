import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowRight, Building2, Download, FileJson, FileSpreadsheet, GitBranch, RefreshCw, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLookups } from '../../lib/api'
import { cn } from '../../lib/format'
import type { Bank, Branch } from '../../lib/types'
import { Badge, Button, Collapse, DropZone, errMsg, Modal, Select, Switch, Tabs, toOpts } from '../ui'

/* ───────── target fields ───────── */
const FIELDS = {
  bank_name: 'Bank / NBFC name', short_code: 'Bank short code', bank_type: 'Bank type', default_fee: 'Default fee',
  branch_name: 'Branch name', city: 'City', ifsc: 'IFSC', officer_name: 'Officer name', officer_phone: 'Officer phone',
  officer_email: 'Officer e-mail', address: 'Branch address', active: 'Active (yes/no)',
} as const
type Target = keyof typeof FIELDS
const BANK_TYPES = ['Bank', 'NBFC', 'HFC', 'SFB', 'Other']
const FIELD_OPTS = [
  ...(['bank_name', 'short_code', 'bank_type', 'default_fee'] as Target[]).map((k) => ({ value: k, label: FIELDS[k], group: 'Bank' })),
  ...(['branch_name', 'city', 'ifsc', 'officer_name', 'officer_phone', 'officer_email', 'address', 'active'] as Target[]).map((k) => ({ value: k, label: FIELDS[k], group: 'Branch' })),
]

type Raw = Record<string, unknown>
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const str = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()

/* ───────── reading any file ───────── */
async function parseFile(file: File): Promise<{ headers: string[]; rows: Raw[] }> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.json')) return fromJson(JSON.parse(await file.text()))
  if (name.endsWith('.txt') || name.endsWith('.tsv') || name.endsWith('.list')) return fromText(await file.text())
  const { readSheet } = await import('../../lib/excel')
  const s = await readSheet(file)
  return { headers: s.headers, rows: s.rows.filter((r) => Object.values(r).some((v) => str(v))) }
}

function fromText(text: string) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  if (!lines.length) return { headers: [], rows: [] }
  const delim = ['\t', '|', ';', ','].find((d) => lines.slice(0, 5).every((l) => l.includes(d)))
  if (!delim) return { headers: ['Name'], rows: lines.map((l) => ({ Name: l })) }
  const cells = lines.map((l) => l.split(delim).map((c) => c.trim().replace(/^"(.*)"$/, '$1')))
  const first = cells[0]
  const looksLikeHeader = first.some((c) => guess(c)) && !first.some((c) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(c))
  const headers = looksLikeHeader ? first.map((c, i) => c || `Column ${i + 1}`) : first.map((_, i) => `Column ${i + 1}`)
  const body = looksLikeHeader ? cells.slice(1) : cells
  return { headers, rows: body.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))) }
}

function fromJson(data: unknown) {
  const pick = (o: Record<string, unknown>) => (Array.isArray(o.banks) ? o.banks : Array.isArray(o.branches) ? o.branches : Array.isArray(o.data) ? o.data : [o])
  const list: unknown[] = Array.isArray(data) ? data : data && typeof data === 'object' ? pick(data as Record<string, unknown>) : []
  const rows: Raw[] = []
  for (const item of list) {
    if (typeof item === 'string') { rows.push({ Name: item }); continue }
    if (!item || typeof item !== 'object') continue
    const { branches, ...bank } = item as Record<string, unknown>
    if (Array.isArray(branches)) {
      const bankCols = Object.fromEntries(Object.entries(bank).map(([k, v]) => [/bank/i.test(k) ? k : `Bank ${k}`, v]))
      if (!branches.length) rows.push(bankCols)
      for (const br of branches) {
        if (typeof br === 'string') rows.push({ ...bankCols, 'Branch name': br })
        else if (br && typeof br === 'object') rows.push({ ...bankCols, ...Object.fromEntries(Object.entries(br).map(([k, v]) => [k === 'name' ? 'Branch name' : k, v])) })
      }
    } else rows.push(bank)
  }
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return { headers, rows }
}

/* ───────── guessing what a column is ───────── */
function guess(header: string): Target | '' {
  const h = norm(header)
  if (!h) return ''
  const rules: [RegExp, Target | ''][] = [
    [/branchcode|branchid|^solid$|^sol$|pincode|^pin$|zip|^sno$|^srno$|serial|^no$/, ''],
    [/ifsc/, 'ifsc'], [/email|mail/, 'officer_email'], [/phone|mobile|contactno|tel|whatsapp/, 'officer_phone'],
    [/officer|manager|contactperson|contactname|^contact$|^rm$|^bm$|incharge/, 'officer_name'],
    [/address|addr/, 'address'], [/city|town|district|place|location/, 'city'], [/fee|charge|rate/, 'default_fee'],
    [/active|status|enabled/, 'active'], [/banktype|^type$|category|kind/, 'bank_type'],
    [/short|code|abbr|alias|acronym/, 'short_code'], [/branch|office/, 'branch_name'],
    [/bank|nbfc|lender|institution|company|financier|hfc/, 'bank_name'],
  ]
  return rules.find(([r]) => r.test(h))?.[1] ?? ''
}

function autoMap(headers: string[]): Record<string, Target | ''> {
  const m: Record<string, Target | ''> = Object.fromEntries(headers.map((h) => [h, guess(h)]))
  // a bare "Name" column: bank name, unless the file already has a bank column
  for (const h of headers) {
    if (m[h] || !/^(name|title|column1)$/.test(norm(h))) continue
    const has = (t: Target) => Object.values(m).includes(t)
    m[h] = has('bank_name') ? (has('branch_name') ? '' : 'branch_name') : 'bank_name'
  }
  // never map two columns to the same field
  const used = new Set<string>()
  for (const h of headers) { const t = m[h]; if (t && used.has(t)) m[h] = ''; else if (t) used.add(t) }
  return m
}

const bankTypeOf = (raw: string, name: string): string => {
  const s = `${raw} ${raw ? '' : name}`.toLowerCase()
  if (BANK_TYPES.some((t) => t.toLowerCase() === raw.toLowerCase())) return BANK_TYPES.find((t) => t.toLowerCase() === raw.toLowerCase())!
  if (/small finance|sfb/.test(s)) return 'SFB'
  if (/housing|hfc|home finance|home loans/.test(s)) return 'HFC'
  if (/nbfc|finance|fincorp|capital|credit|leasing|investment/.test(s)) return 'NBFC'
  if (/bank/.test(s)) return 'Bank'
  return raw ? 'Other' : 'Bank'
}

function makeShortCode(name: string, taken: Set<string>) {
  const stop = new Set(['of', 'and', 'the', 'ltd', 'limited', 'pvt', 'private', 'co', 'company', '&'])
  const words = name.replace(/[^A-Za-z0-9 &]/g, ' ').split(/\s+/).filter((w) => w && !stop.has(w.toLowerCase()))
  let base = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? 'BANK').slice(0, 5)
  base = base.toUpperCase().slice(0, 8) || 'BANK'
  let code = base
  for (let i = 2; taken.has(code); i++) code = `${base}${i}`
  taken.add(code)
  return code
}

type PlanRow = {
  n: number; bankKey: string; bankLabel: string; bankIsNew: boolean
  branch?: Partial<Branch>; branchState?: 'new' | 'exists' | 'dup'; problem?: string
}

export default function BankImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useLookups()
  const qc = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [sheet, setSheet] = useState<{ headers: string[]; rows: Raw[] } | null>(null)
  const [map, setMap] = useState<Record<string, Target | ''>>({})
  const [mode, setMode] = useState<'banks' | 'branches'>('banks')
  const [targetBank, setTargetBank] = useState('')
  const [updateExisting, setUpdateExisting] = useState(false)
  const [showMap, setShowMap] = useState(true)
  const [busy, setBusy] = useState(false)

  function reset() { setFile(null); setSheet(null); setMap({}); setTargetBank(''); setBusy(false) }
  function close() { reset(); onClose() }

  async function load(f: File) {
    try {
      const s = await parseFile(f)
      if (!s.rows.length) return toast.error('No rows found in that file')
      const m = autoMap(s.headers)
      setFile(f); setSheet(s); setMap(m)
      const vals = Object.values(m)
      setMode(!vals.includes('bank_name') && !vals.includes('short_code') && vals.includes('branch_name') ? 'branches' : 'banks')
      setShowMap(true)
    } catch (e) { toast.error(`Couldn't read the file: ${errMsg(e)}`) }
  }

  const col = (t: Target) => Object.keys(map).find((h) => map[h] === t)

  /* ───── the import plan ───── */
  const plan = useMemo(() => {
    if (!sheet) return null
    const get = (r: Raw, t: Target) => { const h = col(t); return h ? str(r[h]) : '' }
    const taken = new Set(L.banks.map((b) => b.short_code.toUpperCase()))
    const newBanks = new Map<string, Partial<Bank>>()
    const existingUsed = new Set<string>()
    const branchSeen = new Set<string>()
    const rows: PlanRow[] = []

    const findBank = (name: string, code: string): Bank | undefined => {
      const n = norm(name), c = norm(code)
      return L.banks.find((b) => (n && (norm(b.name) === n || norm(b.short_code) === n)) || (c && norm(b.short_code) === c))
    }

    sheet.rows.forEach((r, i) => {
      const row: PlanRow = { n: i + 2, bankKey: '', bankLabel: '', bankIsNew: false }
      if (mode === 'branches') {
        const b = L.bankById[targetBank]
        if (!b) { row.problem = 'Choose the bank above'; rows.push(row); return }
        row.bankKey = b.id; row.bankLabel = b.short_code
      } else {
        const name = get(r, 'bank_name'), code = get(r, 'short_code').toUpperCase()
        if (!name && !code) { row.problem = 'No bank name'; rows.push(row); return }
        const ex = findBank(name, code)
        if (ex) { row.bankKey = ex.id; row.bankLabel = ex.short_code; existingUsed.add(ex.id) }
        else {
          const key = `new:${norm(name || code)}`
          if (!newBanks.has(key)) {
            const fee = Number(get(r, 'default_fee').replace(/[,₹\s]|rs\.?/gi, ''))
            const bankName = name || code
            newBanks.set(key, {
              name: bankName, short_code: code && !taken.has(code) ? (taken.add(code), code) : makeShortCode(bankName, taken),
              type: bankTypeOf(get(r, 'bank_type'), bankName), default_fee: isNaN(fee) ? 0 : fee,
              checklist: [], mis_columns: [], active: true, sort: 0,
            })
          }
          row.bankKey = key; row.bankLabel = newBanks.get(key)!.short_code!; row.bankIsNew = true
        }
      }
      const brName = get(r, 'branch_name')
      if (brName) {
        const act = get(r, 'active').toLowerCase()
        row.branch = {
          name: brName, city: get(r, 'city') || null, ifsc: get(r, 'ifsc').toUpperCase() || null,
          officer_name: get(r, 'officer_name') || null, officer_phone: get(r, 'officer_phone') || null,
          officer_email: get(r, 'officer_email').toLowerCase() || null, address: get(r, 'address') || null,
          active: !/^(no|n|false|0|inactive|closed)$/.test(act),
        }
        const k = `${row.bankKey}|${norm(brName)}`
        if (branchSeen.has(k)) row.branchState = 'dup'
        else {
          branchSeen.add(k)
          const ex = row.bankIsNew ? undefined : L.branches.find((b) => b.bank_id === row.bankKey && norm(b.name) === norm(brName))
          row.branchState = ex ? 'exists' : 'new'
          if (ex) row.branch.id = ex.id
        }
      }
      rows.push(row)
    })

    return {
      rows, newBanks,
      existingBanks: existingUsed.size,
      newBranches: rows.filter((r) => r.branchState === 'new').length,
      existingBranches: rows.filter((r) => r.branchState === 'exists').length,
      dupes: rows.filter((r) => r.branchState === 'dup').length,
      problems: rows.filter((r) => r.problem).length,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, map, mode, targetBank, L.banks, L.branches])

  const willDo = plan ? plan.newBanks.size + plan.newBranches + (updateExisting ? plan.existingBranches : 0) : 0

  async function run() {
    if (!plan) return
    setBusy(true)
    try {
      // 1. new banks
      const idOf = new Map<string, string>()
      const nb = [...plan.newBanks.entries()]
      if (nb.length) {
        const { data, error } = await supabase.from('banks').insert(nb.map(([, b]) => b)).select('id,short_code')
        if (error) throw error
        nb.forEach(([key, b]) => { const hit = data?.find((d) => d.short_code === b.short_code); if (hit) idOf.set(key, hit.id) })
      }
      const bankId = (key: string) => idOf.get(key) ?? key

      // 2. new branches (in chunks; duplicates are ignored by the database)
      const fresh = plan.rows.filter((r) => r.branchState === 'new' && r.branch).map((r) => ({ ...r.branch!, bank_id: bankId(r.bankKey) }))
      for (let i = 0; i < fresh.length; i += 500) {
        const { error } = await supabase.from('bank_branches').upsert(fresh.slice(i, i + 500), { onConflict: 'bank_id,name', ignoreDuplicates: true })
        if (error) throw error
      }

      // 3. optionally refresh details of branches that already exist (only the values the file has)
      let updated = 0
      if (updateExisting) {
        for (const r of plan.rows.filter((x) => x.branchState === 'exists' && x.branch?.id)) {
          const { id, name: _n, ...rest } = r.branch!
          const patch = Object.fromEntries(Object.entries(rest).filter(([k, v]) => v != null && v !== '' && k !== 'active'))
          if (!Object.keys(patch).length) continue
          const { error } = await supabase.from('bank_branches').update(patch).eq('id', id!)
          if (error) throw error
          updated++
        }
      }

      qc.invalidateQueries({ queryKey: ['banks'] }); qc.invalidateQueries({ queryKey: ['branches'] })
      toast.success(`Imported ${nb.length} bank${nb.length === 1 ? '' : 's'} and ${fresh.length} branch${fresh.length === 1 ? '' : 'es'}${updated ? `, updated ${updated}` : ''}`)
      close()
    } catch (e) { toast.error(errMsg(e)); setBusy(false) }
  }

  return (
    <Modal open={open} onClose={close} size="xl" icon={Upload} title="Import banks & branches"
      description="Excel, CSV, ODS, TXT or JSON. Columns are matched automatically and you can change any match."
      footer={sheet ? <>
        <Button onClick={close}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={!willDo} onClick={run}>
          Import {willDo} item{willDo === 1 ? '' : 's'} <ArrowRight size={15} />
        </Button>
      </> : undefined}>
      {!sheet ? (
        <div className="space-y-4">
          <DropZone accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,.json" onFiles={(f) => load(f[0])}
            title="Drop your bank / branch list here" hint="One bank per row, one branch per row, or banks with their branches. Any column order." />
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { icon: FileSpreadsheet, t: 'Excel / CSV / ODS', d: 'Header row with columns like Bank, Branch, City, IFSC, Officer, Phone.' },
              { icon: FileJson, t: 'JSON', d: 'A list of banks, each with an optional "branches" list.' },
              { icon: GitBranch, t: 'Plain text', d: 'One name per line, or columns split by tab, comma, ; or |.' },
            ].map((x) => (
              <div key={x.t} className="rounded-2xl border border-ink-100 bg-ink-50/60 p-4">
                <x.icon size={18} className="text-brand-500" />
                <div className="mt-2 text-sm font-bold text-ink-800">{x.t}</div>
                <div className="mt-0.5 text-xs leading-relaxed text-ink-500">{x.d}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={downloadTemplate}><Download size={14} /> Excel template</Button>
            <Button size="sm" onClick={downloadJsonSample}><FileJson size={14} /> JSON example</Button>
          </div>
        </div>
      ) : plan && (
        <div className="space-y-5">
          {/* file bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink-100 bg-ink-50/60 p-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow"><FileSpreadsheet size={18} /></span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-ink-900">{file?.name}</div>
              <div className="text-xs text-ink-500">{sheet.rows.length} rows · {sheet.headers.length} columns</div>
            </div>
            <Button size="sm" variant="ghost" onClick={reset}><RefreshCw size={14} /> Choose another file</Button>
          </div>

          {/* what is in the file */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div>
              <span className="label">This file contains</span>
              <Tabs size="sm" value={mode} onChange={setMode} tabs={[
                { key: 'banks', label: 'Banks (with or without branches)', icon: Building2 },
                { key: 'branches', label: 'Branches of one bank', icon: GitBranch },
              ]} />
            </div>
            {mode === 'branches' && (
              <div className="w-full lg:w-72 animate-fade-up">
                <span className="label">Add these branches to</span>
                <Select value={targetBank} onChange={setTargetBank} placeholder="Choose bank…" options={toOpts(L.banks, (b) => b.id, (b) => b.name, (b) => b.short_code)} />
              </div>
            )}
          </div>

          {/* column matching */}
          <div className="rounded-2xl border border-ink-100">
            <button onClick={() => setShowMap(!showMap)} className="flex w-full items-center justify-between px-4 py-3 text-left">
              <span className="text-sm font-bold text-ink-800">Column matching</span>
              <span className="text-xs font-semibold text-brand-600">{showMap ? 'Hide' : 'Show'}</span>
            </button>
            <Collapse open={showMap}>
              <div className="grid gap-3 border-t border-ink-100 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {sheet.headers.map((h) => (
                  <div key={h} className="min-w-0">
                    <div className="mb-1 flex items-baseline gap-2">
                      <span className="truncate text-xs font-bold text-ink-700" title={h}>{h}</span>
                      <span className="truncate text-[11px] text-ink-400">e.g. {str(sheet.rows.find((r) => str(r[h]))?.[h]).slice(0, 40) || '—'}</span>
                    </div>
                    <Select size="sm" value={map[h] ?? ''} emptyLabel="Ignore this column" options={FIELD_OPTS}
                      onChange={(v) => setMap((m) => Object.fromEntries(Object.entries({ ...m, [h]: v as Target }).map(([k, t]) => [k, k !== h && t === v ? '' : t])))} />
                  </div>
                ))}
              </div>
            </Collapse>
          </div>

          {/* summary */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <Tile n={plan.newBanks.size} label="New banks" tone="brand" />
            <Tile n={plan.existingBanks} label="Banks already here" tone="ink" />
            <Tile n={plan.newBranches} label="New branches" tone="brand" />
            <Tile n={plan.existingBranches} label="Branches already here" tone="ink" />
            <Tile n={plan.problems + plan.dupes} label="Skipped rows" tone={plan.problems + plan.dupes ? 'rose' : 'ink'} />
          </div>
          {plan.existingBranches > 0 && (
            <Switch checked={updateExisting} onChange={setUpdateExisting} label="Update branches that already exist"
              hint="Fills in city, IFSC, officer and address from the file. Names are never changed." />
          )}

          {/* preview */}
          <div className="overflow-hidden rounded-2xl border border-ink-100">
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-xs">
                <thead><tr>
                  <th className="th">Row</th><th className="th">Bank</th><th className="th">Branch</th><th className="th">City</th><th className="th">IFSC</th><th className="th">Officer</th><th className="th">Result</th>
                </tr></thead>
                <tbody>
                  {plan.rows.slice(0, 300).map((r) => (
                    <tr key={r.n} className={cn(r.problem && 'bg-rose-50/60', r.branchState === 'dup' && 'bg-amber-50/60')}>
                      <td className="td text-ink-400">{r.n}</td>
                      <td className="td whitespace-nowrap font-semibold">{r.bankLabel || '—'}{r.bankIsNew && <Badge tone="brand" className="ml-1.5">new</Badge>}</td>
                      <td className="td">{r.branch?.name ?? <span className="text-ink-300">—</span>}</td>
                      <td className="td">{r.branch?.city}</td>
                      <td className="td font-mono">{r.branch?.ifsc}</td>
                      <td className="td">{[r.branch?.officer_name, r.branch?.officer_phone].filter(Boolean).join(' · ')}</td>
                      <td className="td whitespace-nowrap">
                        {r.problem ? <Badge tone="rose">{r.problem}</Badge>
                          : r.branchState === 'dup' ? <Badge tone="amber">Repeated in file</Badge>
                            : r.branchState === 'exists' ? <Badge>{updateExisting ? 'Will update' : 'Already exists'}</Badge>
                              : r.branchState === 'new' ? <Badge tone="emerald">New branch</Badge>
                                : r.bankIsNew ? <Badge tone="emerald">New bank</Badge> : <Badge>Bank exists</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {plan.rows.length > 300 && <div className="border-t border-ink-100 px-4 py-2 text-xs text-ink-400">Showing 300 of {plan.rows.length} rows. All rows will be imported.</div>}
          </div>
          {plan.newBanks.size > 0 && (
            <p className="text-xs text-ink-400">
              New banks get a short code ({[...plan.newBanks.values()].slice(0, 4).map((b) => b.short_code).join(', ')}{plan.newBanks.size > 4 ? '…' : ''}) and a type you can change later in the bank's settings.
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}

function Tile({ n, label, tone }: { n: number; label: string; tone: 'brand' | 'ink' | 'rose' }) {
  return (
    <div className={cn('rounded-2xl border p-3', tone === 'brand' ? 'border-brand-200 bg-gradient-to-br from-pink-50 to-violet-50' : tone === 'rose' ? 'border-rose-200 bg-rose-50' : 'border-ink-100 bg-white')}>
      <div className={cn('text-2xl font-extrabold tabular-nums', tone === 'brand' ? 'text-brand-gradient' : tone === 'rose' ? 'text-rose-600' : 'text-ink-700')}>{n}</div>
      <div className="text-[11px] font-semibold text-ink-500">{label}</div>
    </div>
  )
}

async function downloadTemplate() {
  const { downloadXlsx } = await import('../../lib/excel')
  downloadXlsx('Banks-and-branches-template.xlsx', [{
    name: 'Banks & branches',
    rows: [
      { Bank: 'State Bank of India', 'Short code': 'SBI', Type: 'Bank', 'Default fee': 2500, Branch: 'Jaipur Main', City: 'Jaipur', IFSC: 'SBIN0000000', 'Officer name': 'R. Sharma', 'Officer phone': '9800000000', 'Officer email': 'officer@example.com', Address: 'MI Road, Jaipur' },
      { Bank: 'State Bank of India', 'Short code': 'SBI', Type: 'Bank', 'Default fee': 2500, Branch: 'Ajmer', City: 'Ajmer', IFSC: '', 'Officer name': '', 'Officer phone': '', 'Officer email': '', Address: '' },
      { Bank: 'Bajaj Housing Finance', 'Short code': 'BHFL', Type: 'HFC', 'Default fee': 3000, Branch: '', City: '', IFSC: '', 'Officer name': '', 'Officer phone': '', 'Officer email': '', Address: '' },
    ],
  }])
}

function downloadJsonSample() {
  const sample = [
    { name: 'State Bank of India', short_code: 'SBI', type: 'Bank', default_fee: 2500, branches: [{ name: 'Jaipur Main', city: 'Jaipur', ifsc: 'SBIN0000000', officer_name: 'R. Sharma', officer_phone: '9800000000' }, 'Ajmer'] },
    { name: 'Bajaj Housing Finance', short_code: 'BHFL', type: 'HFC' },
  ]
  const url = URL.createObjectURL(new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'banks-example.json' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
