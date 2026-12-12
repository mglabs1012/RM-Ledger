import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertTriangle, ArrowLeft, Check, ChevronsDownUp, ChevronsUpDown, FileCheck2, FileText, FileUp, Home, IndianRupee, Landmark,
  ListChecks, Lock, Mail, MapPin, MoreVertical, Plus, Puzzle, Save, Trash2, UserCheck, Users, X,
  Receipt,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { addEvent, useExecution, useLookups, useSaveExecution } from '../lib/api'
import { supabase } from '../lib/supabase'
import { cn, fmtDate, fmtDateTime, fmtMoney } from '../lib/format'
import { DEFAULT_CHECKLIST, feeTotal, POST_EXECUTION, statusMeta, type ChecklistItem, type Execution, type Owner, type Status, type Witness } from '../lib/types'
import {
  ask, Avatar, Badge, Button, Chip, Collapse, DatePicker, errMsg, Field, Menu, Portal, Section, Segmented, Select, Spinner,
  StatusBadge, todayIso, toOpts, type Opt,
} from '../components/ui'
import Timeline from '../components/record/Timeline'
import DeedVersions from '../components/record/DeedVersions'
import FeeReceipt from '../components/record/FeeReceipt'
import BillingBox from '../components/record/BillingBox'
import { AutofillBanner, DOC_ACCEPT, DropOverlay, readDocuments, ReadingCard, UploadStart, usePageDrop, type Conflict, type NewItem } from '../components/record/autofill'
import { bankTypeOf, makeShortCode } from '../lib/bankNames'
import { useQueryClient } from '@tanstack/react-query'

const EMPTY: Partial<Execution> = { status: 'scheduled', priority: 'normal', owners: [{ name: '' }], witness_1: {}, witness_2: {}, checklist: [], issue_ids: [], issue_open: false, custom: {}, fees: {} }
const FLOW: Status[] = ['scheduled', 'in_progress', 'executed', 'completed', 'delivered']
type Key = 'bank' | 'people' | 'property' | 'sro' | 'witness' | 'check' | 'issue' | 'extra' | 'deed' | 'fees' | 'billing'
type Result = { filled: number; conflicts: Conflict[]; newItems: NewItem[]; notes?: string | null; files: number }

const checklistFor = (items: string[] | undefined) => (items?.length ? items : DEFAULT_CHECKLIST).map((item) => ({ item, done: false }))

export default function ExecutionPage() {
  const { id } = useParams()
  const isNew = id === 'new'
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { profile, role, isRealAdmin } = useAuth()
  const isAdmin = role === 'admin'
  const qc = useQueryClient()
  const L = useLookups()
  const q = useExecution(id)
  const save = useSaveExecution()

  const [draft, setDraft] = useState<Partial<Execution>>(() => ({ ...EMPTY, bank_id: params.get('bank') || null }))
  const draftRef = useRef(draft)
  draftRef.current = draft
  const [dirty, setDirty] = useState(false)
  const [suggested, setSuggested] = useState<Set<string>>(new Set())
  const [stage, setStage] = useState<'upload' | 'form'>(isNew && !params.get('manual') ? 'upload' : 'form')
  const [reading, setReading] = useState<{ files: File[]; error?: string } | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [docCount, setDocCount] = useState(0)
  const [staleBy, setStaleBy] = useState<string | null>(null)
  // the server copy this draft started from: only fields changed since then are saved, so two people
  // (or the document reader and a person) editing different parts of one record never overwrite each other
  const baseRef = useRef<Partial<Execution> | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<Record<Key, boolean>>({
    bank: true, people: true, property: true, sro: true, witness: false, check: false, issue: false, extra: false, deed: true, fees: true, billing: false,
  })
  const toggle = (k: Key) => setOpen((o) => ({ ...o, [k]: !o[k] }))
  const caseKeys: Key[] = ['bank', 'people', 'property', 'sro', 'witness', 'check', 'issue', 'extra']
  const allOpen = caseKeys.every((k) => open[k])

  // load / live-refresh from server unless the user has unsaved edits
  useEffect(() => {
    if (!q.data) return
    if (!dirty) {
      setDraft(q.data)
      baseRef.current = q.data
      setOpen((o) => ({ ...o, issue: o.issue || q.data!.issue_open }))
    } else if (q.data.updated_at !== draft.updated_at && q.data.updated_by !== profile?.id) {
      setStaleBy(L.profileById[q.data.updated_by ?? '']?.full_name ?? 'someone')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data])

  // new record opened from a bank link: seed its checklist
  useEffect(() => {
    if (isNew && draft.bank_id && !draft.checklist?.length) applyBank(draft.bank_id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, L.banks.length])

  // Ctrl/Cmd + S saves
  const saveRef = useRef<() => void>(() => {})
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const unsuggest = (k: string) => setSuggested((s) => { if (!s.has(k)) return s; const n = new Set(s); n.delete(k); return n })
  const set = <K extends keyof Execution>(k: K, v: Execution[K] | null) => {
    setDraft((d) => ({ ...d, [k]: v }))
    setDirty(true)
    unsuggest(k)
  }

  function applyBank(bankId: string | null) {
    const bank = L.bankById[bankId ?? '']
    setDraft((d) => ({
      ...d, bank_id: bankId, branch_id: d.bank_id === bankId ? d.branch_id : null,
      checklist: d.checklist?.length ? d.checklist : bankId ? checklistFor(bank?.checklist) : [],
    }))
    setDirty(true); unsuggest('bank_id')
  }

  function applyBranch(branchId: string | null) {
    const br = L.branchById[branchId ?? '']
    setDraft((d) => ({ ...d, branch_id: branchId, bank_officer: d.bank_officer || br?.officer_name || null }))
    setDirty(true); unsuggest('branch_id')
  }

  function setStatus(s: Status) {
    const next: Partial<Execution> = { status: s }
    const marks: string[] = []
    if (POST_EXECUTION.includes(s) && !draft.execution_date) { next.execution_date = todayIso(); marks.push('execution_date') }
    setDraft((d) => ({ ...d, ...next }))
    setDirty(true)
    if (marks.length) setSuggested((x) => new Set([...x, ...marks]))
    if (POST_EXECUTION.includes(s) && !POST_EXECUTION.includes(draft.status ?? 'scheduled')) {
      setOpen((o) => ({ ...o, deed: true, billing: true }))
      toast.success('Marked executed — the final deed and billing are now open below')
    }
  }

  /* ── automatic reading ── */
  function applyFill(fill: Partial<Execution>) {
    if (!Object.keys(fill).length) return
    setDraft((d) => {
      const next = { ...d, ...fill }
      if (fill.bank_id && !d.checklist?.length) next.checklist = checklistFor(L.bankById[fill.bank_id]?.checklist)
      if (fill.branch_id && !d.bank_officer) next.bank_officer = L.branchById[fill.branch_id]?.officer_name ?? null
      return next
    })
    setSuggested((s) => new Set([...s, ...Object.keys(fill)]))
    setDirty(true)
    const has = (...ks: (keyof Execution)[]) => ks.some((k) => k in fill)
    setOpen((o) => ({
      ...o, bank: true, people: true, property: true, sro: true,
      witness: o.witness || has('witness_1', 'witness_2'),
    }))
  }

  async function startRead(files: File[]) {
    const fs = files.filter((f) => f.type === 'application/pdf' || f.type.startsWith('image/'))
    if (!fs.length) return toast.error('Only PDF files or photos can be read')
    setReading({ files: fs }); setResult(null)
    try {
      const r = await readDocuments(fs, L, draftRef.current)
      applyFill(r.fill)
      setResult({ filled: Object.keys(r.fill).length, conflicts: r.conflicts, newItems: r.newItems, notes: r.notes, files: fs.length })
      setDocCount((n) => n + fs.length)
      setReading(null)
      setStage('form')
    } catch (e) {
      setReading({ files: fs, error: errMsg(e) })
    }
  }
  const dragging = usePageDrop(startRead, !reading)

  /** Values read from the uploaded final deed (fees, registration details): fill in, mark, open billing. */
  function fromDeed(v: Partial<Execution>) {
    setDraft((d) => ({ ...d, ...v, fees: { ...(d.fees ?? {}), ...(v.fees ?? {}) } }))
    setSuggested((x) => new Set([...x, ...Object.keys(v), ...Object.keys(v.fees ?? {}).map((k) => 'fees.' + k)]))
    setDirty(true)
    setOpen((o) => ({ ...o, fees: true }))
  }

  /** Add a bank / branch / list option the documents named, then fill the field with it. */
  async function addNew(n: NewItem, typed = false) {
    const name = n.value.trim()
    let id: string | undefined
    if (n.kind === 'bank') {
      const taken = new Set(L.banks.map((b) => b.short_code.toUpperCase()))
      const r = await supabase.from('banks').insert({ name, short_code: makeShortCode(name, taken), type: bankTypeOf('', name),
        default_fee: 0, checklist: [], mis_columns: [], active: true, sort: 0 }).select('id').single()
      if (r.error) return void toast.error(errMsg(r.error))
      id = r.data.id
      await qc.invalidateQueries({ queryKey: ['banks'] })
    } else if (n.kind === 'branch') {
      const bankId = draftRef.current.bank_id
      if (!bankId) return void toast.error('Choose the bank first')
      const r = await supabase.from('bank_branches').insert({ bank_id: bankId, name, city: draftRef.current.district ?? null, active: true }).select('id').single()
      if (r.error) return void toast.error(errMsg(r.error))
      id = r.data.id
      await qc.invalidateQueries({ queryKey: ['branches'] })
    } else {
      const hidden = L.kind(n.kind, true).find((m) => m.label.toLowerCase() === name.toLowerCase())
      const r = hidden
        ? await supabase.from('masters').update({ active: true }).eq('id', hidden.id).select('id').single()
        : await supabase.from('masters').insert({ kind: n.kind, label: name, sort: 0 }).select('id').single()
      if (r.error) return void toast.error(errMsg(r.error))
      id = r.data.id
      await qc.invalidateQueries({ queryKey: ['masters'] })
    }
    if (typed && n.kind === 'bank') applyBank(id!)
    else if (typed && n.kind === 'branch') applyBranch(id!)
    else applyFill({ [n.field]: id } as Partial<Execution>)
    setResult((x) => (x ? { ...x, newItems: x.newItems.filter((i) => i.kind !== n.kind) } : x))
    toast.success(`Added “${name}” and filled it in`)
  }

  function takeConflict(c: Conflict) {
    applyFill({ [c.key]: c.value } as Partial<Execution>)
    setResult((r) => (r ? { ...r, conflicts: r.conflicts.filter((x) => x.key !== c.key) } : r))
  }

  /* ── save ── */
  async function duplicateCheck(): Promise<boolean> {
    if (!draft.loan_account_no || !draft.bank_id) return true
    let qy = supabase.from('executions').select('ref_no').is('deleted_at', null).eq('bank_id', draft.bank_id).eq('loan_account_no', draft.loan_account_no)
    if (draft.id) qy = qy.neq('id', draft.id)
    const { data } = await qy.limit(3)
    if (!data?.length) return true
    return ask({ title: 'Possible duplicate', message: <>This bank and loan A/c already exist as <b>{data.map((d) => d.ref_no).join(', ')}</b>. Save anyway?</>, confirmLabel: 'Save anyway' })
  }

  async function onSave() {
    if (save.isPending) return
    if (!draft.bank_id) { setOpen((o) => ({ ...o, bank: true })); return toast.error('Choose the bank') }
    if (!draft.borrower_name && !draft.owners?.some((o) => o.name)) { setOpen((o) => ({ ...o, people: true })); return toast.error('Enter the borrower or owner name') }
    if (draft.issue_ids?.length && !draft.issue_open) draft.issue_open = true
    if (!(await duplicateCheck())) return
    try {
      const full = { ...draft, owners: (draft.owners ?? []).filter((o) => o.name?.trim()) }
      const base = baseRef.current
      const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
      const payload: Partial<Execution> = !draft.id || !base ? full
        : { id: draft.id, ...Object.fromEntries(Object.entries(full).filter(([k, v]) => !same(v, (base as Record<string, unknown>)[k]))) }
      if (draft.id && Object.keys(payload).length === 1) { setDirty(false); return toast('No changes to save') }
      const row = await save.mutateAsync(payload)
      baseRef.current = row
      if (docCount && profile) {
        await addEvent(row.id, 'autofill_used', `Details read from ${docCount} document(s) (files not stored)`, profile.id, null).catch(() => {})
        setDocCount(0)
      }
      setDirty(false); setSuggested(new Set()); setStaleBy(null); setResult(null)
      setDraft(row)
      toast.success(isNew ? `Created ${row.ref_no}` : 'Saved')
      if (isNew) nav(`/e/${row.id}`, { replace: true })
    } catch (e) { toast.error(errMsg(e)) }
  }
  saveRef.current = () => { if ((dirty || isNew) && stage === 'form') onSave() }

  async function softDelete() {
    if (!draft.id) return
    const ok = await ask({ title: `Delete ${draft.ref_no}?`, message: 'It moves to the Trash. The admin can restore it or delete it for good from Admin → Trash.', confirmLabel: 'Move to Trash', tone: 'danger' })
    if (!ok) return
    try { await save.mutateAsync({ id: draft.id, deleted_at: new Date().toISOString() }); toast.success('Moved to Trash'); nav('/') }
    catch (e) { toast.error(errMsg(e)) }
  }

  const branches = useMemo(() => L.branches.filter((b) => b.bank_id === draft.bank_id && b.active), [L.branches, draft.bank_id])
  const issues = L.kind('issue')
  const issueGroups = useMemo(() => [...new Set(issues.map((i) => i.group ?? 'Other'))].sort((a, b) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b))), [issues])

  if (!isNew && q.isLoading) return <Spinner />
  if (!isNew && (q.error || !q.data)) {
    return (
      <div className="card mx-auto mt-10 max-w-md p-8 text-center">
        <p className="font-medium text-ink-900">Record not found, or you don't have access.</p>
        <Button variant="soft" className="mt-4" onClick={() => nav('/')}><ArrowLeft size={15} /> Back to ledger</Button>
      </div>
    )
  }

  const e = draft
  const bank = L.bankById[e.bank_id ?? '']
  const executed = POST_EXECUTION.includes(e.status ?? 'scheduled')
  const inp = (k: keyof Execution, type = 'text', extra?: { placeholder?: string; inputMode?: 'numeric' | 'tel' | 'decimal' }) => (
    <input type={type} className={cn('input h-10', suggested.has(k) && 'suggested')} value={(e[k] as string | number | null) ?? ''} {...extra}
      onChange={(ev) => set(k, (type === 'number' ? (ev.target.value === '' ? null : Number(ev.target.value)) : ev.target.value || null) as never)} />
  )
  const date = (k: keyof Execution, quick?: boolean) => (
    <DatePicker value={(e[k] as string) ?? null} onChange={(v) => set(k, v as never)} suggested={suggested.has(k)} quick={quick} />
  )
  const sel = (k: keyof Execution, options: Opt[], placeholder = 'Choose…') => (
    <Select value={(e[k] as string) ?? ''} onChange={(v) => set(k, (v || null) as never)} options={options} placeholder={placeholder} clearable suggested={suggested.has(k)} />
  )
  const masterOpts = (kind: Parameters<typeof L.kind>[0]) => toOpts(L.kind(kind), (m) => m.id, (m) => m.label, undefined, (m) => m.group ?? undefined)
  const doneCount = e.checklist?.filter((c) => c.done).length ?? 0
  const ownersNamed = (e.owners ?? []).filter((o) => o.name)
  const join = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(' · ')
  const pickFiles = () => fileInput.current?.click()

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Button size="icon" variant="ghost" className="-ml-2" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))} title="Back"><ArrowLeft size={20} /></Button>
        <div className="min-w-0 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold leading-tight sm:text-2xl">{isNew ? 'New execution' : e.ref_no}</h1>
            {!isNew && e.status && <StatusBadge status={e.status} />}
            {(e.priority === 'high' || e.priority === 'urgent') && <Badge tone={e.priority === 'urgent' ? 'rose' : 'amber'} className="capitalize">{e.priority}</Badge>}
          </div>
          <p className="mt-0.5 truncate text-sm text-ink-500">
            {isNew ? (stage === 'upload' ? 'Upload the case documents to begin' : 'Check the details, then create the record')
              : join(bank?.name, L.branchById[e.branch_id ?? '']?.name, e.updated_at && `Updated ${fmtDateTime(e.updated_at)} by ${L.profileById[e.updated_by ?? '']?.full_name ?? '—'}`)}
          </p>
        </div>
      </div>
      {stage === 'form' && (
        <div className="flex items-center gap-2 pl-10 sm:pl-0">
          <Button variant="soft" onClick={pickFiles} disabled={!!reading}><FileUp size={16} /> Add documents</Button>
          {!isNew && (
            <Menu title="More" size="icon" variant="ghost" button={<MoreVertical size={19} />} items={[
              { label: 'Case summary PDF', icon: FileText, onClick: () => { import('../lib/pdf').then((m) => m.caseSummaryPdf(e as Execution, L)) } },
              { label: 'Covering letter to bank', icon: Mail, onClick: () => { import('../lib/pdf').then((m) => m.coveringLetterPdf(e as Execution, L)) } },
              ...(isAdmin ? ['divider' as const, { label: 'Delete record', icon: Trash2, danger: true, onClick: softDelete }] : []),
            ]} />
          )}
        </div>
      )}
      <input ref={fileInput} type="file" hidden multiple accept={DOC_ACCEPT} onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); ev.target.value = ''; if (fs.length) startRead(fs) }} />
    </div>
  )

  /* ── new record, step 1: documents first ── */
  if (isNew && stage === 'upload') {
    return (
      <div className="mx-auto max-w-5xl space-y-5">
        {header}
        {reading
          ? <ReadingCard files={reading.files} error={reading.error} onRetry={() => startRead(reading.files)} onCancel={() => { setReading(null); setStage('form') }} />
          : <UploadStart onFiles={startRead} onManual={() => setStage('form')} />}
        <DropOverlay show={dragging && !reading} />
      </div>
    )
  }

  return (
    <div className="space-y-5 pb-28">
      {header}

      <div className="card px-4 py-4 sm:px-6">
        <StatusFlow status={e.status ?? 'scheduled'} onPick={setStatus} isAdmin={isAdmin} />
      </div>

      {staleBy && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 animate-fade-up">
          <AlertTriangle size={16} /> <span><b>{staleBy}</b> just changed this record. Saving keeps their changes and adds yours on top.</span>
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { setDraft(q.data!); baseRef.current = q.data!; setDirty(false); setStaleBy(null) }}>Discard mine, load theirs</Button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-3">
          {reading && <ReadingCard compact files={reading.files} error={reading.error} onRetry={() => startRead(reading.files)} onCancel={() => setReading(null)} />}
          {result && !reading && (
            <AutofillBanner {...result} L={L} canAdd={(n) => isAdmin || n.kind === 'bank' || n.kind === 'branch'} onAdd={addNew} onUse={takeConflict} onUseAll={() => result.conflicts.forEach(takeConflict)} onDismiss={() => setResult(null)} onMore={pickFiles} />
          )}

          <div className="flex items-center justify-between px-1 pt-1">
            <span className="overline">Case details</span>
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => ({ ...o, ...Object.fromEntries(caseKeys.map((k) => [k, !allOpen])) }))}>
              {allOpen ? <><ChevronsDownUp size={15} /> Collapse all</> : <><ChevronsUpDown size={15} /> Expand all</>}
            </Button>
          </div>

          <Section title="Bank & case" icon={Landmark} open={open.bank} onToggle={() => toggle('bank')}
            summary={join(bank?.short_code, L.branchById[e.branch_id ?? '']?.name, e.loan_account_no && `LAN ${e.loan_account_no}`) || 'Not filled yet'}>
            <Grid>
              <Field label="Bank / NBFC" required>
                <Select value={e.bank_id ?? ''} onChange={(v) => applyBank(v || null)} suggested={suggested.has('bank_id')} placeholder="Choose bank…"
                  onCreate={(name) => addNew({ kind: 'bank', field: 'bank_id', value: name }, true)} createLabel="Add bank / NBFC"
                  options={toOpts(L.banks.filter((b) => b.active || b.id === e.bank_id), (b) => b.id, (b) => b.name, (b) => `${b.short_code} · ${b.type}`)} />
              </Field>
              <Field label="Branch" hint={e.bank_id && !branches.length ? 'No branches yet — type the name to add one.' : undefined}>
                <Select value={e.branch_id ?? ''} onChange={(v) => applyBranch(v || null)} suggested={suggested.has('branch_id')} clearable disabled={!e.bank_id}
                  onCreate={(name) => addNew({ kind: 'branch', field: 'branch_id', value: name }, true)} createLabel="Add branch"
                  placeholder={e.bank_id ? 'Choose branch…' : 'Choose the bank first'} options={toOpts(branches, (b) => b.id, (b) => b.name, (b) => [b.city, b.ifsc].filter(Boolean).join(' · ') || undefined)} />
              </Field>
              <Field label="Loan A/c no">{inp('loan_account_no')}</Field>
              <Field label="Bank case no">{inp('bank_case_no')}</Field>
              <Field label="Application no">{inp('application_no')}</Field>
              <Field label="Bank officer">{inp('bank_officer')}</Field>
              <Field label="Work received on">{date('assigned_date')}</Field>
              <Field label="Deed type">{sel('deed_type_id', masterOpts('deed_type'))}</Field>
              {isAdmin && (
                <Field label="Assigned to">
                  <Select value={e.assigned_to ?? ''} onChange={(v) => set('assigned_to', v || null)} emptyLabel="Whoever creates it"
                    options={toOpts(L.profiles.filter((p) => p.active || p.id === e.assigned_to), (p) => p.id, (p) => p.full_name, (p) => (p.role === 'admin' ? 'Admin' : 'Employee'))} />
                </Field>
              )}
              <Field label="Priority" className="sm:col-span-2">
                <Segmented value={e.priority ?? 'normal'} onChange={(v) => set('priority', v)}
                  tone={(v) => (v === 'urgent' ? 'bg-red-100 text-red-900' : v === 'high' ? 'bg-amber-100 text-amber-900' : undefined)}
                  options={(['low', 'normal', 'high', 'urgent'] as const).map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} />
              </Field>
            </Grid>
          </Section>

          <Section title="Borrower & owners" icon={Users} open={open.people} onToggle={() => toggle('people')}
            summary={join(e.borrower_name, ownersNamed.length ? `${ownersNamed.length} owner${ownersNamed.length > 1 ? 's' : ''}: ${ownersNamed.map((o) => o.name).join(', ')}` : '') || 'Not filled yet'}>
            <Grid>
              <Field label="Borrower name" className="sm:col-span-2">{inp('borrower_name')}</Field>
              <Field label="Loan amount (₹)">{inp('loan_amount', 'number', { inputMode: 'decimal' })}</Field>
            </Grid>
            <div className={cn('mt-5 space-y-3 rounded-2xl', suggested.has('owners') && 'ring-1 ring-amber-400 ring-offset-4')}>
              {(e.owners ?? []).map((o, i) => (
                <OwnerRow key={i} o={o} n={i + 1} onChange={(v) => set('owners', (e.owners ?? []).map((x, j) => (j === i ? v : x)))}
                  onRemove={() => set('owners', (e.owners ?? []).filter((_, j) => j !== i))} />
              ))}
              <Button size="sm" variant="ghost" className="text-brand-700" onClick={() => set('owners', [...(e.owners ?? []), { name: '' }])}><Plus size={15} /> Add owner / mortgagor</Button>
            </div>
          </Section>

          <Section title="Property" icon={Home} open={open.property} onToggle={() => toggle('property')}
            summary={join(e.plot_khasra_no && `Plot ${e.plot_khasra_no}`, e.area != null && `${e.area} ${e.area_unit ?? ''}`, e.village_ward, e.district) || 'Not filled yet'}>
            <Grid>
              <Field label="Property type">{sel('property_type_id', masterOpts('property_type'))}</Field>
              <Field label="Plot / Khasra no">{inp('plot_khasra_no')}</Field>
              <Field label="Area">
                <div className="flex gap-2">
                  {inp('area', 'number', { inputMode: 'decimal' })}
                  <div className="w-32 shrink-0">
                    <Select value={e.area_unit ?? ''} onChange={(v) => set('area_unit', v || null)} suggested={suggested.has('area_unit')} placeholder="Unit"
                      options={L.kind('area_unit').map((m) => ({ value: m.label, label: m.label }))} minWidth={140} />
                  </div>
                </div>
              </Field>
              <Field label="Address" className="sm:col-span-2 xl:col-span-3">{inp('property_address')}</Field>
              <Field label="Village / Ward">{inp('village_ward')}</Field>
              <Field label="Tehsil">{inp('tehsil')}</Field>
              <Field label="District">{inp('district')}</Field>
            </Grid>
          </Section>

          <Section title="Execution at SRO" icon={MapPin} open={open.sro} onToggle={() => toggle('sro')}
            summary={join(L.masterById[e.sro_id ?? '']?.label, fmtDate(e.execution_date)) || 'Not scheduled yet'}>
            <Grid>
              <Field label="SRO office">{sel('sro_id', masterOpts('sro'))}</Field>
              <Field label="Execution date">{date('execution_date', true)}</Field>
            </Grid>
          </Section>

          <Section title="Witnesses" icon={UserCheck} open={open.witness} onToggle={() => toggle('witness')}
            summary={join(e.witness_1?.name, e.witness_2?.name) || 'None added'}>
            <div className="grid gap-3 xl:grid-cols-2">
              {(['witness_1', 'witness_2'] as const).map((w, i) => (
                <div key={w} className={cn('rounded-xl border border-ink-200 p-4', suggested.has(w) && 'suggested')}>
                  <WitnessRow label={`Witness ${i + 1}`} w={e[w] ?? {}} onChange={(v) => set(w, v)} />
                </div>
              ))}
            </div>
          </Section>

          <Section title="Checklist" icon={ListChecks} open={open.check} onToggle={() => toggle('check')}
            summary={e.checklist?.length ? `${doneCount} of ${e.checklist.length} done` : 'No items'}
            badge={e.checklist?.length ? <Badge tone={doneCount === e.checklist.length ? 'emerald' : 'ink'}>{doneCount}/{e.checklist.length}</Badge> : undefined}>
            <Checklist items={e.checklist ?? []} onChange={(v) => set('checklist', v)} who={profile?.full_name ?? ''} onSeed={() => set('checklist', checklistFor(bank?.checklist))} />
          </Section>

          <Section title={e.issue_open ? 'Issue — on hold' : 'Issue'} icon={AlertTriangle} open={open.issue} onToggle={() => toggle('issue')} tone={e.issue_open ? 'red' : undefined}
            summary={e.issue_open ? (e.issue_ids ?? []).map((i) => L.masterById[i]?.label).join(', ') : 'No open issue'}
            badge={e.issue_ids?.length ? <Badge tone="rose">{e.issue_ids.length}</Badge> : undefined}>
            <div className="space-y-4">
              {issueGroups.map((g) => (
                <div key={g}>
                  <div className="overline mb-2">{g}</div>
                  <div className="flex flex-wrap gap-2">
                    {issues.filter((i) => (i.group ?? 'Other') === g).map((i) => {
                      const on = !!e.issue_ids?.includes(i.id)
                      return (
                        <Chip key={i.id} tone="red" active={on} onClick={() => {
                          const next = on ? e.issue_ids!.filter((x) => x !== i.id) : [...(e.issue_ids ?? []), i.id]
                          setDraft((d) => ({ ...d, issue_ids: next, issue_open: next.length > 0 ? true : d.issue_open }))
                          setDirty(true)
                        }}>{i.label}</Chip>
                      )
                    })}
                  </div>
                </div>
              ))}
              <Field label="Note (optional)"><input className="input h-10" value={e.issue_note ?? ''} onChange={(ev) => set('issue_note', ev.target.value || null)} placeholder="What exactly happened?" /></Field>
              {e.issue_open && (
                <Button variant="soft" onClick={() => { setDraft((d) => ({ ...d, issue_open: false, issue_ids: [], issue_note: null })); setDirty(true) }}>
                  <Check size={16} /> Mark issue resolved
                </Button>
              )}
            </div>
          </Section>

          <Section title="Extra details" icon={Puzzle} open={open.extra} onToggle={() => toggle('extra')}
            summary={Object.keys(e.custom ?? {}).length ? Object.keys(e.custom ?? {}).join(', ') : 'Anything else a bank asks for'}>
            <CustomFields value={e.custom ?? {}} onChange={(v) => set('custom', v)} />
          </Section>

          {/* ── fields that exist only after execution ── */}
          <div className="flex items-center gap-2 px-1 pt-4">
            <span className="overline">After execution</span>
            {executed && <Badge tone="emerald"><Check size={11} strokeWidth={3} /> Open</Badge>}
          </div>
          <Collapse open={!executed}>
            <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-ink-300 bg-white/60 p-5 sm:flex-row sm:items-center">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-500"><Lock size={18} /></span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="font-medium text-ink-900">Unlocks once the deed is executed</div>
                <div className="text-ink-500">Final deed upload, fee receipt{isRealAdmin ? ' and billing' : ''} appear here after you mark this record Executed.</div>
              </div>
              <Button variant="secondary" onClick={() => setStatus('executed')}><Check size={16} /> Mark executed</Button>
            </div>
          </Collapse>
          <Collapse open={executed} className="space-y-3">
            <Section title="Final deed" icon={FileCheck2} open={open.deed} onToggle={() => toggle('deed')}
              summary={isNew ? 'Save the record first' : 'Executed deed PDF, with versions'}>
              <DeedVersions executionId={isNew ? undefined : e.id} L={L} onRead={fromDeed} />
            </Section>
            <Section title="Fee receipt" icon={Receipt} open={open.fees} onToggle={() => toggle('fees')}
              summary={feeTotal(e.fees) ? `${fmtMoney(feeTotal(e.fees))} government fees` : 'Read automatically when the final deed is uploaded'}>
              <FeeReceipt value={e.fees ?? {}} onChange={(v) => set('fees', v)} marked={(k) => suggested.has(k)} />
            </Section>
            {isRealAdmin && (
              <Section title="Billing" icon={IndianRupee} open={open.billing} onToggle={() => toggle('billing')} summary="Fee, invoice and payment" badge={<Badge tone="brand">Admin</Badge>}>
                {isNew || !e.id ? <p className="text-sm text-ink-500">Save the record first.</p>
                  : <BillingBox executionId={e.id} defaultFee={Number(L.bankById[e.bank_id ?? '']?.default_fee ?? 0)} govFees={feeTotal(e.fees)} />}
              </Section>
            )}
          </Collapse>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-20 lg:h-[calc(100dvh-6.5rem)]">
          {isNew
            ? <div className="card flex h-full min-h-48 flex-col items-center justify-center p-6 text-center text-sm text-ink-500">
                <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-ink-100 text-ink-500"><FileText size={20} /></div>
                The timeline starts once the record is saved.
              </div>
            : <div className="h-[560px] lg:h-full"><Timeline executionId={e.id!} L={L} /></div>}
        </aside>
      </div>

      {/* floating save bar */}
      <Portal><div className={cn('fixed inset-x-3 bottom-4 z-30 mx-auto max-w-2xl transition-all duration-300 ease-fluid',
        dirty || isNew ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-8 opacity-0')}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="flex items-center gap-3 rounded-full border border-ink-200 bg-white py-2 pl-5 pr-2 shadow-lift">
          <span className="size-2 shrink-0 rounded-full bg-brand-600" />
          <span className="min-w-0 flex-1 truncate text-sm text-ink-700">
            {suggested.size ? <><b className="font-medium text-amber-700">{suggested.size} to check</b> · </> : null}
            {isNew ? 'New record' : 'Unsaved changes'}
            <span className="ml-2 hidden text-xs text-ink-400 md:inline">Ctrl + S</span>
          </span>
          {!isNew && <Button variant="ghost" onClick={() => { setDraft(q.data!); setDirty(false); setSuggested(new Set()); setResult(null) }}>Discard</Button>}
          <Button variant="primary" loading={save.isPending} onClick={onSave}><Save size={16} /> {isNew ? 'Create record' : 'Save'}</Button>
        </div>
      </div></Portal>

      <DropOverlay show={dragging} />
    </div>
  )
}

/* ───────── status pipeline ───────── */
function StatusFlow({ status, onPick, isAdmin }: { status: Status; onPick: (s: Status) => void; isAdmin: boolean }) {
  const idx = FLOW.indexOf(status)
  const special = status === 'on_hold' || status === 'cancelled'
  const pct = idx <= 0 ? 0 : (idx / (FLOW.length - 1)) * 100
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-center">
      <div className={cn('relative flex-1 transition-opacity', special && 'opacity-50')}>
        <div className="absolute left-[10%] right-[10%] top-[15px] h-0.5 rounded-full bg-ink-200">
          <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500 ease-fluid" style={{ width: `${pct}%` }} />
        </div>
        <div className="relative flex">
          {FLOW.map((s, i) => {
            const done = idx >= i
            const cur = idx === i
            return (
              <button key={s} type="button" onClick={() => onPick(s)} title={`Set status: ${statusMeta(s).label}`}
                className="group flex flex-1 flex-col items-center gap-1.5 outline-none">
                <span className={cn('flex size-8 items-center justify-center rounded-full text-xs font-semibold transition-all duration-300 ease-fluid',
                  done ? 'bg-brand-600 text-white' : 'border-2 border-ink-300 bg-white text-ink-500 group-hover:border-brand-500 group-hover:text-brand-700',
                  cur && 'ring-4 ring-brand-100', 'group-focus-visible:ring-4 group-focus-visible:ring-brand-200')}>
                  {done && !cur ? <Check size={15} strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn('text-center text-[11px] leading-tight sm:text-xs', cur ? 'font-semibold text-ink-900' : done ? 'text-ink-700' : 'text-ink-500')}>{statusMeta(s).label}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex shrink-0 justify-center gap-2 border-ink-100 md:border-l md:pl-4">
        <Chip tone="red" active={status === 'on_hold'} onClick={() => onPick(status === 'on_hold' ? 'in_progress' : 'on_hold')}>On hold</Chip>
        {isAdmin && <Chip tone="slate" active={status === 'cancelled'} onClick={() => onPick(status === 'cancelled' ? 'scheduled' : 'cancelled')}>Cancelled</Chip>}
      </div>
    </div>
  )
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>

function OwnerRow({ o, n, onChange, onRemove }: { o: Owner; n: number; onChange: (o: Owner) => void; onRemove: () => void }) {
  const f = (k: keyof Owner, l: string, cls = '', mode?: 'tel') => (
    <Field label={l} className={cls}><input className="input h-10" inputMode={mode} value={o[k] ?? ''} onChange={(e) => onChange({ ...o, [k]: e.target.value })} /></Field>
  )
  return (
    <div className="rounded-xl border border-ink-200 p-4 animate-fade-up">
      <div className="mb-3 flex items-center gap-2.5">
        <Avatar name={o.name || `${n}`} size={28} />
        <span className="text-sm font-medium text-ink-900">{o.name || `Owner / mortgagor ${n}`}</span>
        <Button size="icon-sm" variant="ghost" className="ml-auto text-ink-400 hover:text-red-600" onClick={onRemove} title="Remove owner"><X size={16} /></Button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {f('name', 'Name')}{f('father_or_husband', 'S/o, W/o, D/o')}{f('mobile', 'Mobile', '', 'tel')}
        <Field label="Aadhaar (last 4)"><input className="input h-10" inputMode="numeric" maxLength={4} value={o.aadhaar_last4 ?? ''} onChange={(e) => onChange({ ...o, aadhaar_last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field>
        {f('address', 'Address', 'sm:col-span-2 xl:col-span-4')}
      </div>
    </div>
  )
}

function WitnessRow({ w, onChange, label }: { w: Witness; onChange: (w: Witness) => void; label: string }) {
  const f = (k: keyof Witness, l: string, mode?: 'tel') => (
    <Field label={l}><input className="input h-10" inputMode={mode} value={w[k] ?? ''} onChange={(e) => onChange({ ...w, [k]: e.target.value })} /></Field>
  )
  return (
    <div>
      <div className="mb-3 flex items-center gap-2.5"><Avatar name={w.name || label} size={28} /><span className="text-sm font-medium text-ink-900">{w.name || label}</span></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{f('name', 'Name')}{f('father_name', 'Father name')}{f('mobile', 'Mobile', 'tel')}{f('address', 'Address')}</div>
    </div>
  )
}

function Checklist({ items, onChange, who, onSeed }: { items: ChecklistItem[]; onChange: (v: ChecklistItem[]) => void; who: string; onSeed: () => void }) {
  const [add, setAdd] = useState('')
  const done = items.filter((c) => c.done).length
  return (
    <div className="space-y-3">
      {items.length > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
          <div className="h-full rounded-full bg-emerald-600 transition-[width] duration-500 ease-fluid" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      <div>
        {items.map((c, i) => (
          <label key={i} className="group flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-ink-50">
            <input type="checkbox" checked={c.done} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, done: e.target.checked, by: who, at: new Date().toISOString() } : x)))} />
            <span className={cn('flex-1 text-sm transition-colors', c.done ? 'text-ink-400 line-through' : 'text-ink-900')}>{c.item}</span>
            {c.done && c.by && <span className="text-xs text-ink-400">{c.by}</span>}
            <button type="button" onClick={(e) => { e.preventDefault(); onChange(items.filter((_, j) => j !== i)) }}
              className="rounded-full p-1 text-ink-300 opacity-0 transition-opacity hover:bg-ink-100 hover:text-ink-600 group-hover:opacity-100" title="Remove"><X size={14} /></button>
          </label>
        ))}
      </div>
      {items.length === 0 && (
        <div className="flex items-center gap-3 text-sm text-ink-500">No checklist yet. <Button size="sm" variant="soft" onClick={onSeed}>Use the standard checklist</Button></div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (add.trim()) { onChange([...items, { item: add.trim(), done: false }]); setAdd('') } }}>
        <input className="input h-9 max-w-sm" placeholder="Add an item…" value={add} onChange={(e) => setAdd(e.target.value)} />
        <Button type="submit" size="sm" variant="ghost" className="h-9 text-brand-700"><Plus size={15} /> Add</Button>
      </form>
    </div>
  )
}

function CustomFields({ value, onChange }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const [k, setK] = useState('')
  return (
    <div className="space-y-2.5">
      {Object.entries(value).map(([key, v]) => (
        <div key={key} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="text-sm font-medium text-ink-700 sm:w-44 sm:shrink-0">{key}</span>
          <div className="flex flex-1 gap-2">
            <input className="input h-10" value={v} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
            <Button size="icon" variant="ghost" className="text-ink-400 hover:text-red-600" onClick={() => { const n = { ...value }; delete n[key]; onChange(n) }} title="Remove field"><X size={16} /></Button>
          </div>
        </div>
      ))}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (k.trim() && !(k.trim() in value)) { onChange({ ...value, [k.trim()]: '' }); setK('') } }}>
        <input className="input h-9 max-w-sm" placeholder="Field name, e.g. Valuation no" value={k} onChange={(e) => setK(e.target.value)} />
        <Button type="submit" size="sm" variant="ghost" className="h-9 text-brand-700"><Plus size={15} /> Add field</Button>
      </form>
    </div>
  )
}
