import { useState } from 'react'
import { Check, FileText, Sparkles, X } from 'lucide-react'
import { callFunction } from '../../lib/supabase'
import type { Lookups } from '../../lib/api'
import type { Execution, Owner, Witness } from '../../lib/types'
import { Button, DropZone, errMsg, Modal } from '../ui'

type Extracted = Record<string, unknown> & { owners?: Owner[]; witness_1?: Witness; witness_2?: Witness; notes?: string | null }

/** Compress photos in the browser so uploads stay small; PDFs pass through. */
async function toPayload(file: File): Promise<{ name: string; media_type: string; data: string }> {
  if (file.type.startsWith('image/')) {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const data = c.toDataURL('image/jpeg', 0.82).split(',')[1]
    return { name: file.name, media_type: 'image/jpeg', data }
  }
  const buf = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { name: file.name, media_type: file.type || 'application/pdf', data: btoa(bin) }
}

const fuzzy = (list: { id: string; label: string }[], q: unknown) => {
  const s = String(q ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!s) return null
  return list.find((m) => { const l = m.label.toLowerCase().replace(/[^a-z0-9]/g, ''); return l.includes(s) || s.includes(l) })?.id ?? null
}

/** Map AI output (names) to record fields (ids). Only non-empty values become suggestions. */
export function mapExtracted(x: Extracted, L: Lookups, current: Partial<Execution>): Partial<Execution> {
  const out: Partial<Execution> = {}
  const put = <K extends keyof Execution>(k: K, v: Execution[K] | null | undefined) => { if (v != null && v !== '' && v !== current[k]) out[k] = v as Execution[K] }
  const s = (k: string) => (x[k] == null || x[k] === '' ? null : String(x[k]))
  const n = (k: string) => (x[k] == null || x[k] === '' || isNaN(Number(x[k])) ? null : Number(x[k]))

  const bankId = fuzzy(L.banks.map((b) => ({ id: b.id, label: b.name })), x.bank_name) ?? fuzzy(L.banks.map((b) => ({ id: b.id, label: b.short_code })), x.bank_name)
  if (!current.bank_id) put('bank_id', bankId)
  const bid = current.bank_id ?? bankId
  put('branch_id', fuzzy(L.branches.filter((b) => b.bank_id === bid).map((b) => ({ id: b.id, label: b.name })), x.branch_name))
  for (const k of ['bank_case_no', 'loan_account_no', 'application_no', 'borrower_name', 'property_address', 'plot_khasra_no', 'village_ward',
    'tehsil', 'district', 'token_no', 'document_no', 'book_no', 'volume_no', 'page_from', 'page_to', 'execution_date', 'registration_date'] as const) put(k, s(k))
  for (const k of ['loan_amount', 'area', 'stamp_duty', 'registration_fee'] as const) put(k, n(k))
  put('area_unit', L.kind('area_unit').find((m) => m.label.toLowerCase() === String(x.area_unit ?? '').toLowerCase())?.label ?? s('area_unit'))
  put('sro_id', fuzzy(L.kind('sro'), x.sro_name))
  put('deed_type_id', fuzzy(L.kind('deed_type'), x.deed_type))
  put('property_type_id', fuzzy(L.kind('property_type'), x.property_type))
  const owners = (x.owners ?? []).filter((o) => o?.name)
  if (owners.length && !(current.owners ?? []).some((o) => o.name)) out.owners = owners.map((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null))) as Owner[]
  for (const w of ['witness_1', 'witness_2'] as const) {
    const v = x[w]
    if (v?.name && !current[w]?.name) out[w] = Object.fromEntries(Object.entries(v).filter(([, val]) => val != null)) as Witness
  }
  return out
}

export default function AutofillDialog({ open, onClose, onApply, L, current, initialFiles }: {
  open: boolean; onClose: () => void; L: Lookups; current: Partial<Execution>; initialFiles?: File[]
  onApply: (patch: Partial<Execution>, fileCount: number) => void
}) {
  const [files, setFiles] = useState<File[]>(initialFiles ?? [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState<{ patch: Partial<Execution>; notes?: string | null } | null>(null)
  const [pick, setPick] = useState<Set<string>>(new Set())

  async function run() {
    setBusy(true); setErr(''); setResult(null)
    try {
      const payload = await Promise.all(files.map(toPayload))
      const res = await callFunction<{ fields: Extracted }>('extract', { files: payload })
      const patch = mapExtracted(res.fields, L, current)
      setResult({ patch, notes: res.fields.notes })
      setPick(new Set(Object.keys(patch)))
    } catch (e) { setErr(errMsg(e)) }
    setBusy(false)
  }

  function apply() {
    if (!result) return
    const chosen = Object.fromEntries(Object.entries(result.patch).filter(([k]) => pick.has(k))) as Partial<Execution>
    onApply(chosen, files.length)
    setFiles([]); setResult(null); onClose()
  }

  const show = (k: string, v: unknown) => {
    if (k.endsWith('_id')) return L.masterById[v as string]?.label ?? L.bankById[v as string]?.name ?? L.branchById[v as string]?.name ?? String(v)
    if (k === 'owners') return (v as Owner[]).map((o) => o.name).join(', ')
    if (k.startsWith('witness')) return (v as Witness).name
    return String(v)
  }

  return (
    <Modal open={open} onClose={onClose} title="Auto-fill from documents" icon={Sparkles} size="lg"
      description="Files are read once by AI and are not stored. You review every value before it goes into the form."
      footer={result ? <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!pick.size} onClick={apply}><Check size={15} /> Put {pick.size} value{pick.size === 1 ? '' : 's'} in the form</Button>
      </> : undefined}>
      <div className="space-y-4 text-sm">
        <DropZone multiple accept="application/pdf,image/*" onFiles={(fs) => { setFiles((cur) => [...cur, ...fs.filter((f) => !cur.some((c) => c.name === f.name && c.size === f.size))]); setResult(null) }}
          title="Drop documents here or click to choose" hint="Sanction letter, title deed, ID, draft or registered deed, SRO receipt. PDF or photos." />
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {files.map((f) => (
              <li key={f.name + f.size} className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white py-1.5 pl-2.5 pr-1.5 text-xs font-medium text-ink-700 shadow-xs animate-scale-in">
                <FileText size={14} className="text-brand-500" /><span className="max-w-48 truncate">{f.name}</span>
                <button onClick={() => { setFiles(files.filter((x) => x !== f)); setResult(null) }} className="rounded-md p-0.5 text-ink-300 hover:bg-ink-100 hover:text-ink-600"><X size={13} /></button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="primary" disabled={!files.length} loading={busy} onClick={run}><Sparkles size={15} /> {busy ? 'Reading documents…' : `Read ${files.length || ''} document${files.length === 1 ? '' : 's'}`}</Button>
        {busy && <div className="space-y-2"><div className="skeleton h-9" /><div className="skeleton h-9 w-4/5" /><div className="skeleton h-9 w-3/5" /></div>}
        {err && <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700">{err}</p>}
        {result && (
          <div className="space-y-3 animate-fade-up">
            {result.notes && <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">Note: {result.notes}</p>}
            {Object.keys(result.patch).length === 0 ? <p className="text-ink-500">Nothing new found. The form already has these details.</p> : (
              <div className="overflow-hidden rounded-2xl border border-ink-100">
                <table className="w-full text-sm">
                  <thead><tr>
                    <th className="th w-10"><input type="checkbox" checked={pick.size === Object.keys(result.patch).length}
                      onChange={(e) => setPick(e.target.checked ? new Set(Object.keys(result.patch)) : new Set())} /></th>
                    <th className="th">Field</th><th className="th">Suggested</th><th className="th hidden sm:table-cell">Current</th>
                  </tr></thead>
                  <tbody>
                    {Object.entries(result.patch).map(([k, v]) => (
                      <tr key={k} className="row-hover cursor-pointer" onClick={() => setPick((p) => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n })}>
                        <td className="td"><input type="checkbox" checked={pick.has(k)} readOnly /></td>
                        <td className="td capitalize text-ink-500">{k.replace(/_id$/, '').replace(/_/g, ' ')}</td>
                        <td className="td font-semibold text-ink-900">{show(k, v)}</td>
                        <td className="td hidden text-ink-400 sm:table-cell">{current[k as keyof Execution] ? show(k, current[k as keyof Execution]) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
