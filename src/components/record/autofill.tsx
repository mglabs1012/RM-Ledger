import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, CheckCircle2, FileText, FileUp, Plus, RotateCcw, ScanText, Sparkles, X } from 'lucide-react'
import { callFunction } from '../../lib/supabase'
import type { Lookups } from '../../lib/api'
import { cn } from '../../lib/format'
import { FEE_AMOUNTS, type Fees, type Execution, type Owner, type Witness } from '../../lib/types'
import { isPaper, MAX_FILE_MB, MAX_FILES, preparePapers } from '../../lib/paperPages'
import { Button, Collapse, DropZone, Portal, ProgressBar } from '../ui'

/* ───────────────────────── reading ───────────────────────── */
type Extracted = Record<string, unknown> & { owners?: Owner[]; witness_1?: Witness; witness_2?: Witness; notes?: string | null; check_fields?: string[] }
/** What one reading used, kept with the record's history so accuracy and cost can be measured. */
export type ReadStats = { pages: number; model?: string; effort?: string; looks?: number; usage?: { input: number; output: number; cache_write: number; cache_read: number } }
type Reply<T> = { fields?: T } & Omit<ReadStats, 'pages'>
/** Where a reading is: preparing page 3 of 12, or waiting for the reader. */
export type ReadState = { phase: 'prepare' | 'read'; done: number; total: number }
export type Conflict = { key: keyof Execution; value: unknown }
/** A bank, branch or list option named in the documents that isn't in your lists yet. */
export type NewItem = { kind: 'bank' | 'branch' | 'sro' | 'deed_type' | 'property_type'; value: string; field: keyof Execution }
export type ReadResult = { fill: Partial<Execution>; conflicts: Conflict[]; newItems: NewItem[]; notes?: string | null; unsure: string[] }

export const DOC_ACCEPT = 'application/pdf,image/*'

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
// Words that don't tell two offices / banks apart.
const NOISE = new Set(['the', 'of', 'ltd', 'limited', 'pvt', 'private', 'co', 'company', 'and', 'india', 'indian', 'branch', 'office',
  'sub', 'registrar', 'sro', 'sr', 'tehsil', 'tahsil', 'tehsildar', 'deed', 'type', 'no', 'number'])
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' }
const tokens = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ')
  .map((t) => ROMAN[t] ?? t).filter((t) => t && !NOISE.has(t))
/** Best match from a list: exact, then the same key words, then one name containing the other. */
const fuzzy = (list: { id: string; label: string }[], q: unknown) => {
  const s = norm(q)
  if (!s) return null
  const exact = list.find((m) => norm(m.label) === s)
  if (exact) return exact.id
  const qt = tokens(q)
  if (!qt.length) return null
  let best: { id: string; score: number } | null = null
  for (const m of list) {
    const mt = tokens(m.label)
    if (!mt.length) continue
    // every word of the shorter name must appear in the longer one; numbers (Jaipur 1 vs Jaipur 2) must agree
    const short = qt.length <= mt.length ? qt : mt, long = short === qt ? mt : qt
    if (!short.every((t) => long.includes(t))) continue
    const numsQ = qt.filter((t) => /^\d+$/.test(t)).join(), numsM = mt.filter((t) => /^\d+$/.test(t)).join()
    if (numsQ && numsM && numsQ !== numsM) continue
    const score = short.length / long.length
    if (!best || score > best.score) best = { id: m.id, score }
  }
  if (best) return best.id
  return list.find((m) => { const l = norm(m.label); return l.length > 3 && (l.includes(s) || s.includes(l)) })?.id ?? null
}
// Short names banks often go by in documents.
const BANK_ALIAS: Record<string, string> = { sbi: 'state bank of india', pnb: 'punjab national bank', bob: 'bank of baroda', boi: 'bank of india',
  ubi: 'union bank of india', cbi: 'central bank of india' }
/** A wrong date from a paper must never stop the record from saving. */
const realDate = (v: unknown) => {
  const t = String(v ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null
  const d = new Date(t + 'T00:00:00Z')
  return !isNaN(+d) && d.toISOString().startsWith(t) && d.getUTCFullYear() > 1950 && d.getUTCFullYear() < 2100 ? t : null
}
const mobile = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d || undefined }
const last4 = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 4 ? d.slice(-4) : undefined }
const blank = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0)
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as T

/** Turn the AI's output into record values: empty fields are filled, differing filled fields become conflicts. */
export function mapExtracted(x: Extracted, L: Lookups, current: Partial<Execution>): ReadResult {
  const fill: Partial<Execution> = {}
  const conflicts: Conflict[] = []
  const newItems: NewItem[] = []
  const put = <K extends keyof Execution>(k: K, v: unknown) => {
    if (blank(v)) return
    const cur = current[k]
    if (blank(cur)) fill[k] = v as Execution[K]
    else if (norm(cur) !== norm(v)) conflicts.push({ key: k, value: v })
  }
  const s = (k: string) => (blank(x[k]) ? null : String(x[k]).trim())
  const n = (k: string) => (blank(x[k]) || isNaN(Number(x[k])) ? null : Number(x[k]))

  const bankName = s('bank_name')
  const bankQ = bankName ? (BANK_ALIAS[norm(bankName)] ?? bankName) : null
  const bankId = fuzzy(L.banks.map((b) => ({ id: b.id, label: b.name })), bankQ) ?? fuzzy(L.banks.map((b) => ({ id: b.id, label: b.short_code })), bankName)
  if (!current.bank_id && bankId) fill.bank_id = bankId
  if (!current.bank_id && !bankId && bankName) newItems.push({ kind: 'bank', value: bankName, field: 'bank_id' })
  const bid = current.bank_id ?? bankId
  const branchName = s('branch_name')
  const branchId = bid ? fuzzy(L.branches.filter((b) => b.bank_id === bid).map((b) => ({ id: b.id, label: b.name })), branchName) : null
  put('branch_id', branchId)
  if (!current.branch_id && !branchId && branchName) newItems.push({ kind: 'branch', value: branchName, field: 'branch_id' })
  for (const k of ['bank_case_no', 'loan_account_no', 'application_no', 'borrower_name', 'property_address', 'plot_khasra_no',
    'village_ward', 'tehsil', 'district'] as const) put(k, s(k))
  put('execution_date', realDate(x.execution_date))
  for (const k of ['loan_amount', 'area'] as const) put(k, n(k))
  put('area_unit', L.kind('area_unit').find((m) => norm(m.label) === norm(x.area_unit))?.label ?? s('area_unit'))
  const list = (kind: 'sro' | 'deed_type' | 'property_type', src: string, field: keyof Execution) => {
    const v = s(src)
    const id = fuzzy(L.kind(kind), v)
    put(field, id)
    if (v && !id && blank(current[field])) {
      // save new offices in the list's own style: "Sub-Registrar Office, Chomu" → "SRO Chomu"
      const name = kind === 'sro' ? `SRO ${v.replace(/\b(sub[\s-]*registrar|office|sro|s\.r\.o\.?|sr)\b[\s,:-]*/gi, '').trim()}` : v
      newItems.push({ kind, value: name.trim() === 'SRO' ? v : name, field })
    }
  }
  list('sro', 'sro_name', 'sro_id')
  list('deed_type', 'deed_type', 'deed_type_id')
  list('property_type', 'property_type', 'property_type_id')
  put('bank_officer', s('bank_officer'))

  const owners = (x.owners ?? []).filter((o) => o?.name).map((o) => clean({ ...o, mobile: mobile(o.mobile), aadhaar_last4: last4(o.aadhaar_last4) }))
  if (owners.length && !(current.owners ?? []).some((o) => o.name)) fill.owners = owners as Owner[]
  for (const w of ['witness_1', 'witness_2'] as const) {
    // the reader calls it father_or_husband (same as owners); the record stores father_name
    const v = x[w] as (Witness & { father_or_husband?: string | null }) | undefined
    if (!v?.name || current[w]?.name) continue
    const father = v.father_or_husband ?? v.father_name
    fill[w] = clean({ name: v.name, father_name: father && father !== v.address ? father : null, address: v.address, mobile: mobile(v.mobile) }) as Witness
  }
  // the reader's names for fields → the record's names
  const unsure = [...new Set((x.check_fields ?? []).map((k) => READER_TO_FIELD[k] ?? k))].filter((k) => k in fill)
  return { fill, conflicts, newItems, notes: x.notes, unsure }
}
const READER_TO_FIELD: Record<string, string> = { bank_name: 'bank_id', branch_name: 'branch_id', sro_name: 'sro_id', deed_type: 'deed_type_id', property_type: 'property_type_id' }

/** The model answers within seconds, but big scans need time to be drawn and sent first. */
async function callReader<T>(files: File[], extra: Record<string, unknown>, onState?: (s: ReadState) => void, signal?: AbortSignal) {
  const papers = await preparePapers(files, (done, total) => onState?.({ phase: 'prepare', done, total }), signal)
  onState?.({ phase: 'read', done: papers.pages.length, total: papers.pages.length })
  const res = await callFunction<Reply<T>>('extract', { files: papers.pages, ...extra }, signal)
  const stats: ReadStats = { pages: papers.pages.length, model: res?.model, effort: res?.effort, looks: res?.looks, usage: res?.usage }
  return { fields: res?.fields, stats, papers }
}

export async function readDocuments(files: File[], L: Lookups, current: () => Partial<Execution>, onState?: (s: ReadState) => void, signal?: AbortSignal): Promise<ReadResult & { stats: ReadStats }> {
  // Tell the reader what's already in the lists, so it answers with the exact names you use.
  const known = {
    banks: L.banks.filter((b) => b.active).map((b) => `${b.name} (${b.short_code})`),
    branches: L.branches.filter((b) => b.active).map((b) => `${L.bankById[b.bank_id]?.short_code ?? ''}: ${b.name}`),
    sro_offices: L.kind('sro').map((m) => m.label),
    deed_types: L.kind('deed_type').map((m) => m.label),
    property_types: L.kind('property_type').map((m) => m.label),
    area_units: L.kind('area_unit').map((m) => m.label),
  }
  const { fields, stats, papers } = await callReader<Extracted>(files, { known }, onState, signal)
  if (!fields) throw new Error('The document reader gave no answer. Try again, or fill in manually.')
  // compared with the form as it is now, so anything typed while reading is kept
  const r = mapExtracted(fields, L, current())
  if (papers.skipped) r.notes = [`${papers.skipped} middle pages of ${papers.pageCount} were not read (too many pages).`, r.notes].filter(Boolean).join(' ')
  return { ...r, stats }
}

/** Read the executed deed: fees for billing plus registration details. Only non-empty values come back. */
export async function readDeed(file: File, L: Lookups, onState?: (s: ReadState) => void): Promise<Partial<Execution>> {
  const { fields: f } = await callReader<Record<string, unknown>>([file], { mode: 'deed' }, onState)
  if (!f) throw new Error('The deed could not be read')
  const out: Partial<Execution> = {}
  const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null)
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const put = <K extends keyof Execution>(k: K, v: unknown) => { if (v != null) out[k] = v as Execution[K] }
  const fees: Fees = {}
  for (const [k] of FEE_AMOUNTS) { const v = num(f[k]); if (v != null) fees[k] = v }
  if (num(f.total)) fees.total = num(f.total)
  for (const k of ['receipt_no', 'grn_no'] as const) { const v = str(f[k]); if (v) fees[k] = v }
  const receiptDate = realDate(f.receipt_date)
  if (receiptDate) fees.receipt_date = receiptDate
  if (Object.keys(fees).length) out.fees = fees
  // keep the summary columns used by reports in step
  put('stamp_duty', num((Number(fees.stamp_duty) || 0) + (Number(fees.surcharge) || 0)))
  put('registration_fee', num(fees.registration_fee))
  for (const k of ['document_no', 'book_no', 'volume_no', 'page_from', 'page_to'] as const) put(k, str(f[k]))
  put('registration_date', realDate(f.registration_date))
  const sro = fuzzy(L.kind('sro'), f.sro_name)
  if (sro) put('sro_id', sro)
  return out
}

/* ───────────────────────── labels ───────────────────────── */
const LABELS: Partial<Record<keyof Execution, string>> = {
  bank_id: 'Bank', branch_id: 'Branch', bank_case_no: 'Bank case no', loan_account_no: 'Loan A/c no', application_no: 'Application no',
  borrower_name: 'Borrower', loan_amount: 'Loan amount', deed_type_id: 'Deed type', owners: 'Owners', property_type_id: 'Property type',
  property_address: 'Property address', plot_khasra_no: 'Plot / Khasra no', area: 'Area', area_unit: 'Area unit', village_ward: 'Village / Ward',
  tehsil: 'Tehsil', district: 'District', sro_id: 'SRO office', execution_date: 'Execution date', bank_officer: 'Bank officer', witness_1: 'Witness 1', witness_2: 'Witness 2',
}
export const fieldLabel = (k: string) => LABELS[k as keyof Execution] ?? k.replace(/_id$/, '').replace(/_/g, ' ')
export function showValue(k: string, v: unknown, L: Lookups) {
  if (v == null || v === '') return '—'
  if (k === 'bank_id') return L.bankById[v as string]?.name ?? String(v)
  if (k === 'branch_id') return L.branchById[v as string]?.name ?? String(v)
  if (k.endsWith('_id')) return L.masterById[v as string]?.label ?? String(v)
  if (k === 'owners') return (v as Owner[]).map((o) => o.name).join(', ')
  if (k.startsWith('witness')) return (v as Witness).name ?? '—'
  return String(v)
}

/* ───────────────────────── UI: reading progress ───────────────────────── */
export function ReadingCard({ files, state, error, onRetry, onCancel, compact }: { files: File[]; state?: ReadState; error?: string; onRetry?: () => void; onCancel?: () => void; compact?: boolean }) {
  const reading = state?.phase === 'read'
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    if (error || !reading) return setSecs(0)
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [reading, error])
  const step = reading ? 1 : 0
  const pages = state?.total ? `${state.total} page${state.total === 1 ? '' : 's'}` : 'the pages'
  const STEPS = [
    reading ? `Prepared ${pages}` : state?.total ? `Preparing page ${Math.min(state.done + 1, state.total)} of ${state.total}` : 'Opening the files',
    `Reading ${pages}${secs > 2 ? ` · ${secs}s` : ''}`,
    'Filling in the record',
  ]
  // preparing is the first third of the bar; reading creeps towards the end, because its length isn't known
  const pct = reading ? 33 + 60 * (1 - Math.exp(-secs / 25)) : state?.total ? (state.done / state.total) * 33 : 2

  return (
    <div className={cn('card overflow-hidden animate-fade-up', compact ? '' : 'shadow-card')}>
      {!error && <ProgressBar className="rounded-none" value={pct} />}
      <div className={cn(compact ? 'p-4' : 'p-6 sm:p-8')}>
        <div className="flex items-start gap-4">
          <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full', error ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700')}>
            {error ? <AlertCircle size={21} /> : <ScanText size={21} className="animate-pulse" />}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[17px] font-medium text-ink-900">{error ? 'Could not read the documents' : `Reading ${files.length} document${files.length === 1 ? '' : 's'}…`}</h3>
            <p className="mt-0.5 text-sm text-ink-500">{error ?? (compact ? STEPS[step] : 'Large scans can take about a minute. Keep this page open.')}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {files.map((f) => (
            <span key={f.name + f.size} className="inline-flex max-w-60 items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1 text-xs text-ink-700">
              <FileText size={13} className="shrink-0 text-ink-500" /><span className="truncate">{f.name}</span>
            </span>
          ))}
        </div>

        {!error && !compact && (
          <ol className="mt-6 space-y-3">
            {STEPS.map((s, i) => (
              <li key={i} className={cn('flex items-center gap-3 text-sm transition-colors duration-300', i <= step ? 'text-ink-900' : 'text-ink-400')}>
                <span className={cn('flex size-6 items-center justify-center rounded-full border transition-all duration-300',
                  i < step ? 'border-brand-600 bg-brand-600 text-white' : i === step ? 'border-brand-600 text-brand-600' : 'border-ink-300')}>
                  {i < step ? <Check size={13} strokeWidth={3} className="animate-pop" /> : i === step ? <span className="size-2 animate-pulse rounded-full bg-brand-600" /> : null}
                </span>
                {s}
              </li>
            ))}
          </ol>
        )}

        {(error || onCancel) && (
          <div className="mt-5 flex flex-wrap gap-2">
            {error && onRetry && <Button variant="primary" onClick={onRetry}><RotateCcw size={15} /> Try again</Button>}
            {onCancel && <Button variant={error ? 'secondary' : 'ghost'} onClick={onCancel}>{error ? 'Fill in manually' : 'Cancel'}</Button>}
          </div>
        )}
      </div>
    </div>
  )
}

/* ───────────────────────── UI: first screen of a new record ───────────────────────── */
export function UploadStart({ onFiles, onManual }: { onFiles: (f: File[]) => void; onManual: () => void }) {
  return (
    <div className="card overflow-hidden shadow-card animate-fade-up">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="p-6 sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700"><Sparkles size={13} /> Automatic</span>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-[28px]">Start with the documents</h2>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-ink-500">
            Drop the case papers. Bank, borrower, owners, property, SRO and dates are read and filled in for you. You only check and save.
          </p>
          <DropZone multiple accept={DOC_ACCEPT} onFiles={onFiles} className="mt-6 py-14" icon={FileUp}
            title="Drop documents here, or click to choose" hint={`PDF or photos · Hindi or English · up to ${MAX_FILES} files, ${MAX_FILE_MB} MB each`} />
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <button type="button" onClick={onManual} className="font-medium text-brand-700 underline-offset-4 hover:underline">Enter details manually instead</button>
            <span className="text-ink-400">Files are read once and are not stored.</span>
          </div>
        </div>
        <div className="border-t border-ink-100 bg-ink-50/70 p-6 lg:border-l lg:border-t-0 sm:p-8">
          <div className="eyebrow">Works best with</div>
          <ul className="mt-3 space-y-2.5 text-sm text-ink-700">
            {['Sanction letter', 'Title / sale deed', 'Draft mortgage deed', 'Owner ID cards', 'SRO appointment slip'].map((x) => (
              <li key={x} className="flex items-center gap-2.5"><CheckCircle2 size={16} className="text-emerald-600" /> {x}</li>
            ))}
          </ul>
          <p className="mt-5 text-xs leading-relaxed text-ink-500">More documents give better results. Anything that can't be found is left empty for you to fill.</p>
        </div>
      </div>
    </div>
  )
}

/* ───────────────────────── UI: result banner with conflicts ───────────────────────── */
const NEW_LABEL: Record<NewItem['kind'], string> = { bank: 'Bank', branch: 'Branch', sro: 'SRO office', deed_type: 'Deed type', property_type: 'Property type' }

export function AutofillBanner({ filled, conflicts, newItems = [], notes, unsure = [], files, L, canAdd, onUse, onUseAll, onAdd, onDismiss, onMore }: {
  filled: number; conflicts: Conflict[]; newItems?: NewItem[]; notes?: string | null; unsure?: string[]; files: number; L: Lookups; canAdd: (n: NewItem) => boolean
  onUse: (c: Conflict) => void; onUseAll: () => void; onAdd: (n: NewItem) => Promise<void>; onDismiss: () => void; onMore: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const add = async (n: NewItem) => { setBusy(n.kind); try { await onAdd(n) } finally { setBusy(null) } }
  // a branch can only be added once its bank exists
  const waitsForBank = (n: NewItem) => n.kind === 'branch' && newItems.some((x) => x.kind === 'bank')
  const [open, setOpen] = useState(conflicts.length > 0)
  return (
    <div className="card overflow-hidden border-brand-200 animate-fade-up">
      <div className="flex flex-wrap items-center gap-3 bg-brand-50/60 px-4 py-3 sm:flex-nowrap">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white"><Sparkles size={17} /></span>
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-medium text-ink-900">
            {filled ? `Filled ${filled} field${filled === 1 ? '' : 's'} from ${files} document${files === 1 ? '' : 's'}` : `Nothing new found in ${files} document${files === 1 ? '' : 's'}`}
          </div>
          <div className="text-ink-600">
            {filled ? 'Fields with a yellow edge came from the documents. Check them, then save.' : 'The record already has these details.'}
            {conflicts.length > 0 && <> · <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setOpen(!open)}>{conflicts.length} differ from what's entered</button></>}
          </div>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={onMore}><FileUp size={15} /> Add more</Button>
          <Button size="icon-sm" variant="ghost" onClick={onDismiss} title="Dismiss"><X size={16} /></Button>
        </div>
      </div>
      {newItems.length > 0 && (
        <div className="border-t border-amber-200 bg-amber-50/60">
          <div className="px-4 pt-2.5 text-[13px] font-medium text-amber-900">
            Found in the documents but not in your lists yet{newItems.some(canAdd) ? ' — add them in one click' : ' — ask your admin to add them'}
          </div>
          {newItems.map((n) => (
            <div key={n.kind} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm sm:flex-nowrap">
              <span className="w-36 shrink-0 text-ink-500">{NEW_LABEL[n.kind]}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-ink-900">{n.value}</span>
              {canAdd(n) ? (
                <Button size="sm" variant="soft" loading={busy === n.kind} disabled={waitsForBank(n) || !!busy} onClick={() => add(n)}
                  title={waitsForBank(n) ? 'Add the bank first' : undefined}>
                  <Plus size={14} /> Add {NEW_LABEL[n.kind].toLowerCase()}
                </Button>
              ) : <span className="text-xs text-ink-500">Admin adds this</span>}
            </div>
          ))}
          <div className="pb-1.5" />
        </div>
      )}
      {unsure.length > 0 && (
        <div className="border-t border-brand-100 px-4 py-2.5 text-[13px] text-ink-700">
          <b className="font-medium text-amber-800">Check first:</b> {unsure.map(fieldLabel).join(', ')}. These were hard to read or the papers disagree.
        </div>
      )}
      {notes && <div className="border-t border-brand-100 px-4 py-2.5 text-[13px] text-amber-900"><b>Note:</b> {notes}</div>}
      <Collapse open={open && conflicts.length > 0}>
        <div className="border-t border-ink-100">
          {conflicts.map((c) => (
            <div key={String(c.key)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm sm:flex-nowrap [&+&]:border-t [&+&]:border-ink-100">
              <span className="w-36 shrink-0 text-ink-500">{fieldLabel(String(c.key))}</span>
              <span className="min-w-0 flex-1 truncate"><span className="font-medium text-ink-900">{showValue(String(c.key), c.value, L)}</span> <span className="text-ink-400">in document</span></span>
              <Button size="sm" variant="soft" onClick={() => onUse(c)}>Use this</Button>
            </div>
          ))}
          {conflicts.length > 1 && <div className="flex justify-end border-t border-ink-100 px-4 py-2"><Button size="sm" variant="ghost" onClick={onUseAll}>Use all document values</Button></div>}
        </div>
      </Collapse>
    </div>
  )
}

/* ───────────────────────── page-wide drop target ───────────────────────── */
export function usePageDrop(onFiles: (f: File[]) => void, enabled = true) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const cb = useRef(onFiles)
  cb.current = onFiles
  useEffect(() => {
    if (!enabled) return
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setOver(true) }
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false) }
    const overFn = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault(); depth.current = 0; setOver(false)
      const fs = Array.from(e.dataTransfer?.files ?? []).filter(isPaper)
      if (fs.length) cb.current(fs)
    }
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', overFn); window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', overFn); window.removeEventListener('drop', drop)
    }
  }, [enabled])
  return over
}

export function DropOverlay({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <Portal>
      <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-brand-900/20 p-6 animate-fade-in">
        <div className="flex flex-col items-center gap-3 rounded-[28px] border-2 border-dashed border-brand-600 bg-white px-12 py-10 text-center shadow-lift animate-scale-in">
          <span className="flex size-14 items-center justify-center rounded-full bg-brand-600 text-white"><FileUp size={26} /></span>
          <div className="text-lg font-medium text-ink-900">Drop to read these documents</div>
          <div className="text-sm text-ink-500">Empty fields are filled in automatically</div>
        </div>
      </div>
    </Portal>
  )
}
