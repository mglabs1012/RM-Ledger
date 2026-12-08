import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useExecutions, useLookups } from '../../lib/api'
import { labelOf } from '../../lib/format'
import { parseDateCell, readSheet, templateFor } from '../../lib/excel'
import { IMPORT_FIELDS, type Execution } from '../../lib/types'
import { Button, errMsg, Field } from '../ui'

type Row = { n: number; data: Partial<Execution>; errors: string[]; warnings: string[]; dup: boolean }
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

function guessField(header: string): string {
  const h = norm(header)
  const rules: [RegExp, string][] = [
    [/loan.*(ac|acc|no)|lan$|^lan|accountno/, 'loan_account_no'], [/case/, 'bank_case_no'], [/appl/, 'application_no'],
    [/branch/, 'branch'], [/officer|rm$|manager/, 'bank_officer'], [/borrower|applicant|customer/, 'borrower_name'],
    [/owner|mortgagor/, 'owners'], [/mobile|phone|contact/, 'owner_mobile'], [/loanamount|amount|sanction/, 'loan_amount'],
    [/khasra|plot/, 'plot_khasra_no'], [/address|property/, 'property_address'], [/area$/, 'area'], [/unit/, 'area_unit'],
    [/village|ward/, 'village_ward'], [/tehsil/, 'tehsil'], [/district/, 'district'], [/sro|subregistrar/, 'sro'],
    [/execution|regdate|date.*exec/, 'execution_date'], [/assign|received|allot/, 'assigned_date'], [/deed|doctype/, 'deed_type'],
    [/propertytype/, 'property_type'], [/remark/, 'remarks'],
  ]
  return IMPORT_FIELDS.find((f) => norm(labelOf(f)) === h) ?? rules.find(([r]) => r.test(h))?.[1] ?? ''
}

export default function ImportWizard() {
  const L = useLookups()
  const qc = useQueryClient()
  const existing = useExecutions().data ?? []
  const [bankId, setBankId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [sheet, setSheet] = useState<{ headers: string[]; rows: Record<string, unknown>[] } | null>(null)
  const [map, setMap] = useState<Record<string, string>>({})
  const [assignee, setAssignee] = useState('')
  const [skipDup, setSkipDup] = useState(true)
  const [busy, setBusy] = useState(false)
  const bank = L.bankById[bankId]

  async function load(f: File | undefined) {
    if (!f) return
    try {
      const s = await readSheet(f)
      setFile(f); setSheet(s)
      const saved = bank?.import_mapping ?? {}
      setMap(Object.fromEntries(s.headers.map((h) => [h, saved[h] ?? guessField(h)])))
    } catch (e) { toast.error(errMsg(e)) }
  }

  const rows: Row[] = useMemo(() => {
    if (!sheet || !bankId) return []
    const seen = new Set<string>()
    const existingLan = new Set(existing.filter((e) => e.bank_id === bankId && e.loan_account_no).map((e) => norm(e.loan_account_no)))
    const find = (list: { id: string; label: string }[], v: unknown) => {
      const s = norm(v); if (!s) return null
      return list.find((m) => norm(m.label) === s)?.id ?? list.find((m) => norm(m.label).includes(s) || s.includes(norm(m.label)))?.id ?? null
    }
    return sheet.rows.map((r, i) => {
      const d: Partial<Execution> = { bank_id: bankId, owners: [] }
      const errors: string[] = [], warnings: string[] = []
      for (const [h, f] of Object.entries(map)) {
        if (!f) continue
        const v = r[h]; const s = String(v ?? '').trim()
        if (!s) continue
        switch (f) {
          case 'branch': { const id = find(L.branches.filter((b) => b.bank_id === bankId).map((b) => ({ id: b.id, label: b.name })), s); if (id) d.branch_id = id; else warnings.push(`Branch “${s}” not found`); break }
          case 'sro': { const id = find(L.kind('sro'), s); if (id) d.sro_id = id; else warnings.push(`SRO “${s}” not found`); break }
          case 'deed_type': { const id = find(L.kind('deed_type'), s); if (id) d.deed_type_id = id; else warnings.push(`Deed type “${s}” not found`); break }
          case 'property_type': { const id = find(L.kind('property_type'), s); if (id) d.property_type_id = id; break }
          case 'owners': d.owners = s.split(/\s*(?:,|&|\band\b|\/)\s*/i).filter(Boolean).map((name) => ({ name })); break
          case 'owner_mobile': d.owners = d.owners?.length ? d.owners.map((o, j) => (j === 0 ? { ...o, mobile: s } : o)) : [{ name: '', mobile: s }]; break
          case 'execution_date': case 'assigned_date': { const x = parseDateCell(v); if (x) d[f] = x; else warnings.push(`Bad date “${s}”`); break }
          case 'loan_amount': case 'area': { const x = Number(s.replace(/[,₹\s]|rs\.?/gi, '')); if (!isNaN(x)) d[f] = x; else warnings.push(`Not a number “${s}”`); break }
          default: (d as Record<string, unknown>)[f] = s
        }
      }
      d.owners = (d.owners ?? []).filter((o) => o.name || o.mobile)
      if (!d.borrower_name && !d.owners.some((o) => o.name)) errors.push('No borrower or owner name')
      const lan = norm(d.loan_account_no)
      const dup = Boolean(lan && (existingLan.has(lan) || seen.has(lan)))
      if (lan) seen.add(lan)
      return { n: i + 2, data: d, errors, warnings, dup }
    })
  }, [sheet, map, bankId, L.branches, L.masters, existing])

  const importable = rows.filter((r) => !r.errors.length && !(skipDup && r.dup))

  async function run() {
    if (!file || !bank) return
    setBusy(true)
    try {
      await supabase.from('banks').update({ import_mapping: map }).eq('id', bank.id)
      const { data: imp, error } = await supabase.from('imports').insert({ file_name: file.name, bank_id: bank.id, rows_total: rows.length }).select().single()
      if (error) throw error
      const checklist = (bank.checklist ?? []).map((item) => ({ item, done: false }))
      let created = 0
      for (let i = 0; i < importable.length; i += 200) {
        const chunk = importable.slice(i, i + 200).map((r) => ({ ...r.data, import_id: imp.id, status: 'scheduled', checklist, assigned_to: assignee || null }))
        const res = await supabase.from('executions').insert(chunk)
        if (res.error) throw res.error
        created += chunk.length
      }
      const skipped = rows.length - created
      await supabase.from('imports').update({ rows_created: created, rows_skipped: skipped, errors: rows.filter((r) => r.errors.length || (skipDup && r.dup)).map((r) => ({ row: r.n, errors: r.errors, duplicate: r.dup })) }).eq('id', imp.id)
      toast.success(`Imported ${created} record(s)${skipped ? `, skipped ${skipped}` : ''}`)
      qc.invalidateQueries({ queryKey: ['executions'] }); qc.invalidateQueries({ queryKey: ['banks'] })
      setSheet(null); setFile(null)
    } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <Field label="1. Bank">
          <select className="input" value={bankId} onChange={(e) => { setBankId(e.target.value); setSheet(null) }}>
            <option value="">Choose…</option>{L.banks.filter((b) => b.active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="2. Excel / CSV file">
          <input type="file" accept=".xlsx,.xls,.csv" className="input" disabled={!bankId} onChange={(e) => load(e.target.files?.[0])} />
        </Field>
        <Button disabled={!bankId} onClick={() => templateFor(bank?.short_code ?? 'bank')}><Download size={14} /> Template</Button>
        <p className="w-full text-xs text-slate-400">Upload the bank's own sheet as it is — match its columns once below; the mapping is remembered for this bank.</p>
      </div>

      {sheet && (
        <>
          <div className="card p-3">
            <h3 className="mb-2 text-sm font-semibold">3. Match columns ({sheet.rows.length} rows)</h3>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              {sheet.headers.map((h) => (
                <label key={h} className="flex items-center gap-2 text-sm">
                  <span className="w-40 shrink-0 truncate text-slate-600" title={h}>{h}</span>
                  <select className="input py-1" value={map[h] ?? ''} onChange={(e) => setMap({ ...map, [h]: e.target.value })}>
                    <option value="">— ignore —</option>
                    {IMPORT_FIELDS.map((f) => <option key={f} value={f}>{labelOf(f)}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="card overflow-x-auto">
            <div className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <h3 className="font-semibold">4. Preview</h3>
              <span className="text-emerald-700">{importable.length} ready</span>
              <span className="text-red-600">{rows.filter((r) => r.errors.length).length} errors</span>
              <span className="text-amber-600">{rows.filter((r) => r.dup).length} duplicates</span>
              <label className="flex items-center gap-1"><input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} /> Skip duplicates</label>
              <select className="input ml-auto w-auto py-1" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">Assign to: me</option>{L.profiles.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>Assign to: {p.full_name}</option>)}
              </select>
              <Button variant="primary" disabled={busy || !importable.length} onClick={run}><Upload size={14} /> {busy ? 'Importing…' : `Import ${importable.length}`}</Button>
            </div>
            <table className="w-full text-xs">
              <thead><tr><th className="th">Row</th><th className="th">Loan A/c</th><th className="th">Borrower / Owner</th><th className="th">Branch</th><th className="th">SRO</th><th className="th">Check</th></tr></thead>
              <tbody>
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.n} className={r.errors.length ? 'bg-red-50' : r.dup ? 'bg-amber-50' : ''}>
                    <td className="td">{r.n}</td><td className="td">{r.data.loan_account_no}</td>
                    <td className="td">{r.data.borrower_name} <span className="text-slate-400">{r.data.owners?.map((o) => o.name).join(', ')}</span></td>
                    <td className="td">{L.branchById[r.data.branch_id ?? '']?.name}</td><td className="td">{L.masterById[r.data.sro_id ?? '']?.label}</td>
                    <td className="td">{[...r.errors, ...(r.dup ? ['Duplicate loan A/c'] : []), ...r.warnings].join(' · ') || <span className="text-emerald-600">OK</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <ImportHistory />
    </div>
  )
}

function ImportHistory() {
  const L = useLookups()
  const [list, setList] = useState<{ id: string; file_name: string; bank_id: string; rows_total: number; rows_created: number; rows_skipped: number; created_at: string }[]>([])
  const existingCount = useExecutions().data?.length
  useEffect(() => {
    supabase.from('imports').select('*').order('created_at', { ascending: false }).limit(15).then(({ data }) => setList(data ?? []))
  }, [existingCount])
  if (!list.length) return null
  return (
    <div className="card overflow-x-auto">
      <div className="px-3 py-2 text-sm font-semibold">Recent imports</div>
      <table className="w-full text-xs"><tbody>
        {list.map((i) => <tr key={i.id}><td className="td">{new Date(i.created_at).toLocaleString()}</td><td className="td">{L.bankById[i.bank_id]?.short_code}</td><td className="td">{i.file_name}</td><td className="td">{i.rows_created} created · {i.rows_skipped} skipped of {i.rows_total}</td></tr>)}
      </tbody></table>
    </div>
  )
}
