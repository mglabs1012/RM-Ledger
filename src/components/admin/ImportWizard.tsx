import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { refreshLists } from '../../lib/live'
import { Download, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useExecutions, useLookups } from '../../lib/api'
import { labelOf } from '../../lib/format'
import { parseDateCell, readSheet, templateFor } from '../../lib/excel'
import { IMPORT_FIELDS, type Execution } from '../../lib/types'
import { Badge, Button, DropZone, errMsg, Select, Switch, toOpts } from '../ui'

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
    let created = 0
    try {
      await supabase.from('banks').update({ import_mapping: map }).eq('id', bank.id)
      const { data: imp, error } = await supabase.from('imports').insert({ file_name: file.name, bank_id: bank.id, rows_total: rows.length }).select().single()
      if (error) throw error
      const checklist = (bank.checklist ?? []).map((item) => ({ item, done: false }))
      for (let i = 0; i < importable.length; i += 200) {
        const chunk = importable.slice(i, i + 200).map((r) => ({ ...r.data, import_id: imp.id, status: 'scheduled', checklist, assigned_to: assignee || null }))
        const res = await supabase.from('executions').insert(chunk)
        if (res.error) throw res.error
        created += chunk.length
      }
      const skipped = rows.length - created
      await supabase.from('imports').update({ rows_created: created, rows_skipped: skipped, errors: rows.filter((r) => r.errors.length || (skipDup && r.dup)).map((r) => ({ row: r.n, errors: r.errors, duplicate: r.dup })) }).eq('id', imp.id)
      toast.success(`Imported ${created} record(s)${skipped ? `, skipped ${skipped}` : ''}`)
      qc.invalidateQueries({ queryKey: ['executions'] }); refreshLists(qc, 'banks')
      setSheet(null); setFile(null)
    } catch (e) {
      toast.error('The import stopped', { description: `${errMsg(e)}${created ? `. ${created} records were already added; “skip duplicates” leaves them out when you try again.` : ''}` })
      if (created) qc.invalidateQueries({ queryKey: ['executions'] })
    }
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-4 p-4 sm:p-5">
        <Step n={1} title="Choose the bank" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="sm:w-80">
            <Select value={bankId} onChange={(v) => { setBankId(v); setSheet(null) }} placeholder="Choose bank…"
              options={toOpts(L.banks.filter((b) => b.active), (b) => b.id, (b) => b.name, (b) => b.short_code)} />
          </div>
          <Button disabled={!bankId} onClick={() => templateFor(bank?.short_code ?? 'bank')}><Download size={15} /> Template</Button>
        </div>
        <Step n={2} title="Drop the bank's sheet" />
        <DropZone accept=".xlsx,.xls,.ods,.csv" disabled={!bankId} onFiles={(f) => load(f[0])} compact={!!sheet}
          title={file ? `${file.name} · drop another to replace` : 'Drop the Excel / CSV file here'}
          hint="Upload the bank's own sheet as it is. Match its columns once below; the matching is remembered for this bank." />
      </div>

      {sheet && (
        <>
          <div className="card p-4 sm:p-5 animate-fade-up">
            <Step n={3} title={`Match columns (${sheet.rows.length} rows)`} />
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {sheet.headers.map((h) => (
                <div key={h} className="min-w-0">
                  <span className="mb-1 block truncate text-xs font-semibold text-ink-700" title={h}>{h}</span>
                  <Select size="sm" value={map[h] ?? ''} onChange={(v) => setMap({ ...map, [h]: v })} emptyLabel="Ignore this column"
                    options={IMPORT_FIELDS.map((f) => ({ value: f, label: labelOf(f) }))} />
                </div>
              ))}
            </div>
          </div>

          <div className="card overflow-hidden animate-fade-up">
            <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center">
              <Step n={4} title="Check and import" />
              <div className="flex flex-wrap items-center gap-1.5 lg:ml-3">
                <Badge tone="emerald">{importable.length} ready</Badge>
                <Badge tone="rose">{rows.filter((r) => r.errors.length).length} errors</Badge>
                <Badge tone="amber">{rows.filter((r) => r.dup).length} duplicates</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-3 lg:ml-auto">
                <Switch checked={skipDup} onChange={setSkipDup} label="Skip duplicates" />
                <div className="w-48"><Select size="sm" value={assignee} onChange={setAssignee} emptyLabel="Assign to: me" options={toOpts(L.profiles.filter((p) => p.active), (p) => p.id, (p) => `Assign to: ${p.full_name}`)} /></div>
                <Button variant="primary" loading={busy} disabled={!importable.length} onClick={run}><Upload size={15} /> Import {importable.length}</Button>
              </div>
            </div>
            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full text-xs">
                <thead><tr><th className="th">Row</th><th className="th">Loan A/c</th><th className="th">Borrower / Owner</th><th className="th">Branch</th><th className="th">SRO</th><th className="th">Check</th></tr></thead>
                <tbody>
                  {rows.slice(0, 300).map((r) => (
                    <tr key={r.n} className={r.errors.length ? 'bg-red-50/60' : r.dup ? 'bg-amber-50/60' : ''}>
                      <td className="td text-ink-400">{r.n}</td><td className="td font-semibold">{r.data.loan_account_no}</td>
                      <td className="td">{r.data.borrower_name} <span className="text-ink-400">{r.data.owners?.map((o) => o.name).join(', ')}</span></td>
                      <td className="td">{L.branchById[r.data.branch_id ?? '']?.name}</td><td className="td">{L.masterById[r.data.sro_id ?? '']?.label}</td>
                      <td className="td">{[...r.errors, ...(r.dup ? ['Duplicate loan A/c'] : []), ...r.warnings].join(' · ') || <Badge tone="emerald">OK</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      <ImportHistory />
    </div>
  )
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-7 items-center justify-center rounded-lg bg-brand-gradient text-xs font-semibold text-white ">{n}</span>
      <span className="text-[15px] font-semibold text-ink-900">{title}</span>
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
    <div className="card overflow-hidden">
      <div className="border-b border-ink-100 px-4 py-3 text-[15px] font-semibold">Recent imports</div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs"><tbody>
          {list.map((i) => (
            <tr key={i.id} className="row-hover">
              <td className="td whitespace-nowrap text-ink-500">{new Date(i.created_at).toLocaleString()}</td>
              <td className="td font-semibold">{L.bankById[i.bank_id]?.short_code}</td>
              <td className="td">{i.file_name}</td>
              <td className="td whitespace-nowrap"><Badge tone="emerald">{i.rows_created} created</Badge> <Badge>{i.rows_skipped} skipped</Badge> <span className="text-ink-400">of {i.rows_total}</span></td>
            </tr>
          ))}
        </tbody></table>
      </div>
    </div>
  )
}
