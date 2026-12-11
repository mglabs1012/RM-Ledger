import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertTriangle, ArrowLeft, Check, ChevronsDownUp, ChevronsUpDown, FileCheck2, FileSignature, FileText, Home, IndianRupee, Landmark,
  ListChecks, Mail, MapPin, MoreHorizontal, Plus, Puzzle, Save, Sparkles, Trash2, Truck, UserCheck, Users, X,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { addEvent, useExecution, useLookups, useSaveExecution } from '../lib/api'
import { supabase } from '../lib/supabase'
import { cn, fmtDate, fmtDateTime } from '../lib/format'
import { STATUSES, statusMeta, type ChecklistItem, type Execution, type Owner, type Status, type Witness } from '../lib/types'
import { ask, Avatar, Badge, Button, errMsg, Field, Menu, Portal, Section, Select, Spinner, StatusBadge, Switch, toOpts, type Opt } from '../components/ui'
import Timeline from '../components/record/Timeline'
import DeedVersions from '../components/record/DeedVersions'
import BillingBox from '../components/record/BillingBox'
import AutofillDialog from '../components/record/AutofillDialog'

const EMPTY: Partial<Execution> = {
  status: 'scheduled', priority: 'normal', owners: [{ name: '' }], witness_1: {}, witness_2: {}, checklist: [],
  issue_ids: [], issue_open: false, certified_copy_status: 'not_applied', bank_ack_received: false, custom: {},
}
const FLOW: Status[] = ['scheduled', 'in_progress', 'executed', 'completed', 'delivered']
type Key = 'bank' | 'people' | 'property' | 'sro' | 'reg' | 'witness' | 'check' | 'issue' | 'deed' | 'delivery' | 'billing' | 'custom'

export default function ExecutionPage() {
  const { id } = useParams()
  const isNew = id === 'new'
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { profile, role, isRealAdmin, viewAs } = useAuth()
  const isAdmin = role === 'admin'
  const L = useLookups()
  const q = useExecution(id)
  const save = useSaveExecution()

  const [draft, setDraft] = useState<Partial<Execution>>(() => ({ ...EMPTY, bank_id: params.get('bank') || null }))
  const [dirty, setDirty] = useState(false)
  const [suggested, setSuggested] = useState<Set<string>>(new Set())
  const [autofillOpen, setAutofillOpen] = useState(false)
  const [autofillFiles, setAutofillFiles] = useState<File[] | undefined>()
  const [pendingAutofill, setPendingAutofill] = useState(0)
  const [staleBy, setStaleBy] = useState<string | null>(null)
  const [open, setOpen] = useState<Record<Key, boolean>>({
    bank: true, people: true, property: true, sro: true, reg: false, witness: false, check: false,
    issue: false, deed: !isNew, delivery: false, billing: false, custom: false,
  })
  const toggle = (k: Key) => setOpen((o) => ({ ...o, [k]: !o[k] }))
  const allOpen = Object.values(open).every(Boolean)

  // load / live-refresh from server unless the user has unsaved edits
  useEffect(() => {
    if (!q.data) return
    if (!dirty) {
      setDraft(q.data)
      setOpen((o) => ({ ...o, reg: o.reg || ['executed', 'completed', 'delivered'].includes(q.data!.status), issue: o.issue || q.data!.issue_open }))
    } else if (q.data.updated_at !== draft.updated_at && q.data.updated_by !== profile?.id) {
      setStaleBy(L.profileById[q.data.updated_by ?? '']?.full_name ?? 'someone')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data])

  // new record: seed bank checklist
  useEffect(() => {
    if (isNew && draft.bank_id && !draft.checklist?.length) applyBank(draft.bank_id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, L.banks.length])

  // Ctrl/Cmd + S saves
  const saveRef = useRef<() => void>(() => {})
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const set = <K extends keyof Execution>(k: K, v: Execution[K] | null) => {
    setDraft((d) => ({ ...d, [k]: v }))
    setDirty(true)
    setSuggested((s) => { if (!s.has(k)) return s; const n = new Set(s); n.delete(k); return n })
  }

  function applyBank(bankId: string | null) {
    const bank = L.bankById[bankId ?? '']
    setDraft((d) => ({
      ...d, bank_id: bankId, branch_id: d.bank_id === bankId ? d.branch_id : null,
      checklist: d.checklist?.length ? d.checklist : (bank?.checklist ?? []).map((item) => ({ item, done: false })),
    }))
    setDirty(true)
    setSuggested((s) => { const n = new Set(s); n.delete('bank_id'); return n })
  }

  function applyBranch(branchId: string | null) {
    const br = L.branchById[branchId ?? '']
    setDraft((d) => ({ ...d, branch_id: branchId, bank_officer: d.bank_officer || br?.officer_name || null }))
    setDirty(true)
    setSuggested((s) => { const n = new Set(s); n.delete('branch_id'); return n })
  }

  async function duplicateCheck(): Promise<boolean> {
    const ors: string[] = []
    if (draft.loan_account_no && draft.bank_id) ors.push(`and(bank_id.eq.${draft.bank_id},loan_account_no.eq.${draft.loan_account_no})`)
    if (draft.document_no && draft.sro_id) ors.push(`and(sro_id.eq.${draft.sro_id},document_no.eq.${draft.document_no})`)
    if (!ors.length) return true
    let qy = supabase.from('executions').select('ref_no').is('deleted_at', null).or(ors.join(','))
    if (draft.id) qy = qy.neq('id', draft.id)
    const { data } = await qy.limit(3)
    if (!data?.length) return true
    return ask({
      title: 'Possible duplicate',
      message: <>This looks like <b>{data.map((d) => d.ref_no).join(', ')}</b>: same loan A/c, or same document no and SRO. Save anyway?</>,
      confirmLabel: 'Save anyway',
    })
  }

  async function onSave() {
    if (save.isPending) return
    if (!draft.bank_id) { setOpen((o) => ({ ...o, bank: true })); return toast.error('Choose the bank') }
    if (!draft.borrower_name && !draft.owners?.some((o) => o.name)) { setOpen((o) => ({ ...o, people: true })); return toast.error('Enter the borrower or owner name') }
    if (draft.issue_ids?.length && !draft.issue_open) draft.issue_open = true
    if (!(await duplicateCheck())) return
    try {
      const payload = { ...draft, owners: (draft.owners ?? []).filter((o) => o.name?.trim()) }
      const row = await save.mutateAsync(payload)
      if (pendingAutofill && profile) {
        await addEvent(row.id, 'autofill_used', `Auto-fill used on ${pendingAutofill} document(s) (not stored)`, profile.id, viewAs?.id ?? null).catch(() => {})
        setPendingAutofill(0)
      }
      setDirty(false); setSuggested(new Set()); setStaleBy(null)
      setDraft(row)
      toast.success(isNew ? `Created ${row.ref_no}` : 'Saved')
      if (isNew) nav(`/e/${row.id}`, { replace: true })
    } catch (e) { toast.error(errMsg(e)) }
  }
  saveRef.current = () => { if (dirty || isNew) onSave() }

  async function softDelete() {
    if (!draft.id) return
    const ok = await ask({ title: `Delete ${draft.ref_no}?`, message: 'It will be hidden from the ledger. The admin can bring it back from a backup or the database.', confirmLabel: 'Delete', tone: 'danger' })
    if (!ok) return
    try { await save.mutateAsync({ id: draft.id, deleted_at: new Date().toISOString() }); toast.success('Deleted'); nav('/') }
    catch (e) { toast.error(errMsg(e)) }
  }

  function onAutofill(patch: Partial<Execution>, n: number) {
    setDraft((d) => ({ ...d, ...patch }))
    setSuggested(new Set(Object.keys(patch)))
    setDirty(true)
    setPendingAutofill((p) => p + n)
    setOpen((o) => Object.fromEntries(Object.keys(o).map((k) => [k, true])) as Record<Key, boolean>)
    toast.info('Suggested values are highlighted in yellow. Check them, then save.')
  }

  const branches = useMemo(() => L.branches.filter((b) => b.bank_id === draft.bank_id && b.active), [L.branches, draft.bank_id])
  const issues = L.kind('issue')
  const issueGroups = useMemo(() => [...new Set(issues.map((i) => i.group ?? 'Other'))], [issues])

  if (!isNew && q.isLoading) return <Spinner />
  if (!isNew && (q.error || !q.data)) {
    return (
      <div className="card mx-auto mt-10 max-w-md p-8 text-center">
        <p className="font-semibold text-ink-800">Record not found, or you don't have access.</p>
        <Button variant="soft" className="mt-4" onClick={() => nav('/')}><ArrowLeft size={15} /> Back to ledger</Button>
      </div>
    )
  }

  const e = draft
  const bank = L.bankById[e.bank_id ?? '']
  const inp = (k: keyof Execution, type = 'text', extra?: { placeholder?: string; inputMode?: 'numeric' | 'tel' | 'decimal' }) => (
    <input type={type} className={cn('input h-10', suggested.has(k) && 'suggested')} value={(e[k] as string | number | null) ?? ''} {...extra}
      onChange={(ev) => set(k, (type === 'number' ? (ev.target.value === '' ? null : Number(ev.target.value)) : ev.target.value || null) as never)} />
  )
  const sel = (k: keyof Execution, options: Opt[], placeholder = 'Choose…') => (
    <Select value={(e[k] as string) ?? ''} onChange={(v) => set(k, (v || null) as never)} options={options} placeholder={placeholder} clearable suggested={suggested.has(k)} />
  )
  const masterOpts = (kind: Parameters<typeof L.kind>[0]) => toOpts(L.kind(kind), (m) => m.id, (m) => m.label, undefined, (m) => m.group ?? undefined)
  const doneCount = e.checklist?.filter((c) => c.done).length ?? 0
  const ownersNamed = (e.owners ?? []).filter((o) => o.name)
  const join = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(' · ')

  return (
    <div className="space-y-4 pb-28">
      {/* ── header ── */}
      <div className="card relative overflow-hidden p-4 sm:p-5">
        <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-gradient-to-br from-pink-300/25 to-violet-400/25 blur-3xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Button size="icon" variant="secondary" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))} title="Back"><ArrowLeft size={18} /></Button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold sm:text-2xl">{isNew ? 'New execution' : e.ref_no}</h1>
                {!isNew && e.status && <StatusBadge status={e.status} />}
                {(e.priority === 'high' || e.priority === 'urgent') && <Badge tone="rose" className="uppercase">{e.priority}</Badge>}
              </div>
              <p className="mt-0.5 truncate text-sm text-ink-500">
                {isNew ? 'Fill in what you know now. Everything can be edited later.'
                  : join(bank?.name, L.branchById[e.branch_id ?? '']?.name, e.updated_at && `Updated ${fmtDateTime(e.updated_at)} by ${L.profileById[e.updated_by ?? '']?.full_name ?? '—'}`)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-[52px] lg:pl-0">
            {L.settings?.autofill_enabled && (
              <Button variant="soft" onClick={() => { setAutofillFiles(undefined); setAutofillOpen(true) }}><Sparkles size={15} /> Auto-fill<span className="hidden sm:inline"> from documents</span></Button>
            )}
            {!isNew && (
              <Menu title="More" button={<><FileText size={15} /> PDFs <MoreHorizontal size={15} className="-mr-1 text-ink-400" /></>} items={[
                { label: 'Case summary PDF', icon: FileText, onClick: () => { import('../lib/pdf').then((m) => m.caseSummaryPdf(e as Execution, L)) } },
                { label: 'Covering letter to bank', icon: Mail, onClick: () => { import('../lib/pdf').then((m) => m.coveringLetterPdf(e as Execution, L)) } },
                ...(isAdmin ? ['divider' as const, { label: 'Delete record', icon: Trash2, danger: true, onClick: softDelete }] : []),
              ]} />
            )}
          </div>
        </div>
        <div className="relative mt-5 border-t border-ink-100 pt-4">
          <StatusFlow status={e.status ?? 'scheduled'} onPick={(s) => set('status', s)} isAdmin={isAdmin} />
        </div>
      </div>

      {staleBy && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 animate-scale-in">
          <AlertTriangle size={16} /> <span><b>{staleBy}</b> just changed this record while you were editing.</span>
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { setDraft(q.data!); setDirty(false); setStaleBy(null) }}>Load their version (discard mine)</Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold uppercase tracking-[0.08em] text-ink-400">Record details</span>
            <Button size="sm" variant="ghost" onClick={() => setOpen((o) => Object.fromEntries(Object.keys(o).map((k) => [k, !allOpen])) as Record<Key, boolean>)}>
              {allOpen ? <><ChevronsDownUp size={14} /> Collapse all</> : <><ChevronsUpDown size={14} /> Expand all</>}
            </Button>
          </div>

          <Section title="Bank & case" icon={Landmark} open={open.bank} onToggle={() => toggle('bank')}
            summary={join(bank?.short_code, L.branchById[e.branch_id ?? '']?.name, e.loan_account_no && `LAN ${e.loan_account_no}`) || 'Not filled yet'}>
            <Grid>
              <Field label="Bank / NBFC" required>
                <Select value={e.bank_id ?? ''} onChange={(v) => applyBank(v || null)} suggested={suggested.has('bank_id')} placeholder="Choose bank…"
                  options={toOpts(L.banks.filter((b) => b.active || b.id === e.bank_id), (b) => b.id, (b) => b.name, (b) => `${b.short_code} · ${b.type}`)} />
              </Field>
              <Field label="Branch" hint={e.bank_id && !branches.length ? 'No branches yet. Add them in Admin → Banks.' : undefined}>
                <Select value={e.branch_id ?? ''} onChange={(v) => applyBranch(v || null)} suggested={suggested.has('branch_id')} clearable disabled={!e.bank_id}
                  placeholder={e.bank_id ? 'Choose branch…' : 'Choose the bank first'} options={toOpts(branches, (b) => b.id, (b) => b.name, (b) => [b.city, b.ifsc].filter(Boolean).join(' · ') || undefined)} />
              </Field>
              <Field label="Loan A/c no">{inp('loan_account_no')}</Field>
              <Field label="Bank case no">{inp('bank_case_no')}</Field>
              <Field label="Application no">{inp('application_no')}</Field>
              <Field label="Bank officer">{inp('bank_officer')}</Field>
              <Field label="Work received on">{inp('assigned_date', 'date')}</Field>
              <Field label="Deed type">{sel('deed_type_id', masterOpts('deed_type'))}</Field>
              <Field label="Status">
                <Select value={e.status ?? 'scheduled'} onChange={(v) => set('status', v as Status)}
                  options={STATUSES.filter((s) => isAdmin || s.key !== 'cancelled' || e.status === 'cancelled').map((s) => ({ value: s.key, label: s.label }))} />
              </Field>
              <Field label="Priority">
                <Select value={e.priority ?? 'normal'} onChange={(v) => set('priority', v as Execution['priority'])}
                  options={['low', 'normal', 'high', 'urgent'].map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} />
              </Field>
              {isAdmin && (
                <Field label="Assigned employee">
                  <Select value={e.assigned_to ?? ''} onChange={(v) => set('assigned_to', v || null)} emptyLabel="(whoever creates it)"
                    options={toOpts(L.profiles.filter((p) => p.active || p.id === e.assigned_to), (p) => p.id, (p) => p.full_name, (p) => (p.role === 'admin' ? 'Admin' : 'Employee'))} />
                </Field>
              )}
            </Grid>
          </Section>

          <Section title="Borrower & owners" icon={Users} open={open.people} onToggle={() => toggle('people')}
            summary={join(e.borrower_name, ownersNamed.length ? `${ownersNamed.length} owner${ownersNamed.length > 1 ? 's' : ''}: ${ownersNamed.map((o) => o.name).join(', ')}` : '') || 'Not filled yet'}>
            <Grid>
              <Field label="Borrower name" className="sm:col-span-2">{inp('borrower_name')}</Field>
              <Field label="Loan amount (₹)">{inp('loan_amount', 'number', { inputMode: 'decimal' })}</Field>
            </Grid>
            <div className={cn('mt-5 space-y-3', suggested.has('owners') && 'suggested rounded-2xl p-2')}>
              {(e.owners ?? []).map((o, i) => (
                <OwnerRow key={i} o={o} n={i + 1} onChange={(v) => set('owners', (e.owners ?? []).map((x, j) => (j === i ? v : x)))}
                  onRemove={() => set('owners', (e.owners ?? []).filter((_, j) => j !== i))} />
              ))}
              <Button size="sm" variant="soft" onClick={() => set('owners', [...(e.owners ?? []), { name: '' }])}><Plus size={14} /> Add owner / mortgagor</Button>
            </div>
          </Section>

          <Section title="Property" icon={Home} open={open.property} onToggle={() => toggle('property')}
            summary={join(e.plot_khasra_no && `Plot ${e.plot_khasra_no}`, e.area != null && `${e.area} ${e.area_unit ?? ''}`, e.village_ward, e.district) || 'Not filled yet'}>
            <Grid>
              <Field label="Property type">{sel('property_type_id', masterOpts('property_type'))}</Field>
              <Field label="Plot / Khasra no">{inp('plot_khasra_no')}</Field>
              <Field label="Area">{inp('area', 'number', { inputMode: 'decimal' })}</Field>
              <Field label="Unit">
                <Select value={e.area_unit ?? ''} onChange={(v) => set('area_unit', v || null)} suggested={suggested.has('area_unit')} clearable
                  options={L.kind('area_unit').map((m) => ({ value: m.label, label: m.label }))} />
              </Field>
              <Field label="Address" className="sm:col-span-2 2xl:col-span-4">{inp('property_address')}</Field>
              <Field label="Village / Ward">{inp('village_ward')}</Field>
              <Field label="Tehsil">{inp('tehsil')}</Field>
              <Field label="District">{inp('district')}</Field>
            </Grid>
          </Section>

          <Section title="Execution at SRO" icon={MapPin} open={open.sro} onToggle={() => toggle('sro')}
            summary={join(L.masterById[e.sro_id ?? '']?.label, fmtDate(e.execution_date), e.appointment_time, e.token_no && `Token ${e.token_no}`) || 'Not scheduled yet'}>
            <Grid>
              <Field label="SRO office" className="sm:col-span-2 xl:col-span-1 2xl:col-span-2">{sel('sro_id', masterOpts('sro'))}</Field>
              <Field label="Execution date">{inp('execution_date', 'date')}</Field>
              <Field label="Appointment time">{inp('appointment_time', 'time')}</Field>
              <Field label="Token no">{inp('token_no')}</Field>
            </Grid>
          </Section>

          <Section title="Registration details" icon={FileSignature} open={open.reg} onToggle={() => toggle('reg')}
            summary={join(e.document_no && `Doc ${e.document_no}`, e.book_no && `Book ${e.book_no}`, fmtDate(e.registration_date)) || 'After execution at the SRO'}>
            <Grid>
              <Field label="Document no">{inp('document_no')}</Field>
              <Field label="Book no">{inp('book_no')}</Field>
              <Field label="Volume no">{inp('volume_no')}</Field>
              <Field label="Registration date">{inp('registration_date', 'date')}</Field>
              <Field label="Page from">{inp('page_from')}</Field>
              <Field label="Page to">{inp('page_to')}</Field>
              <Field label="Stamp duty (₹)">{inp('stamp_duty', 'number', { inputMode: 'decimal' })}</Field>
              <Field label="Registration fee (₹)">{inp('registration_fee', 'number', { inputMode: 'decimal' })}</Field>
            </Grid>
          </Section>

          <Section title="Witnesses" icon={UserCheck} open={open.witness} onToggle={() => toggle('witness')}
            summary={join(e.witness_1?.name, e.witness_2?.name) || 'None added'}>
            <div className="grid gap-3 xl:grid-cols-2">
              {(['witness_1', 'witness_2'] as const).map((w, i) => (
                <div key={w} className={cn('rounded-2xl border border-ink-100 bg-ink-50/50 p-4', suggested.has(w) && 'suggested')}>
                  <WitnessRow label={`Witness ${i + 1}`} w={e[w] ?? {}} onChange={(v) => set(w, v)} />
                </div>
              ))}
            </div>
          </Section>

          <Section title="Checklist" icon={ListChecks} open={open.check} onToggle={() => toggle('check')}
            summary={e.checklist?.length ? `${doneCount} of ${e.checklist.length} done` : 'No items'}
            badge={e.checklist?.length ? <Badge tone={doneCount === e.checklist.length ? 'emerald' : 'brand'}>{doneCount}/{e.checklist.length}</Badge> : undefined}>
            <Checklist items={e.checklist ?? []} onChange={(v) => set('checklist', v)} who={profile?.full_name ?? ''} />
          </Section>

          <Section title={e.issue_open ? 'Issue: on hold' : 'Issue'} icon={AlertTriangle} open={open.issue} onToggle={() => toggle('issue')} tone={e.issue_open ? 'red' : undefined}
            summary={e.issue_open ? (e.issue_ids ?? []).map((i) => L.masterById[i]?.label).join(', ') : 'No open issue'}
            badge={e.issue_ids?.length ? <Badge tone="rose">{e.issue_ids.length}</Badge> : undefined}>
            <div className="space-y-4">
              {issueGroups.map((g) => (
                <div key={g}>
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-400">{g}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {issues.filter((i) => (i.group ?? 'Other') === g).map((i) => {
                      const on = e.issue_ids?.includes(i.id)
                      return (
                        <button key={i.id} type="button" onClick={() => {
                          const next = on ? e.issue_ids!.filter((x) => x !== i.id) : [...(e.issue_ids ?? []), i.id]
                          setDraft((d) => ({ ...d, issue_ids: next, issue_open: next.length > 0 ? true : d.issue_open }))
                          setDirty(true)
                        }}
                          className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-200 ease-fluid active:scale-95',
                            on ? 'border-transparent bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_6px_16px_-6px_rgb(225_29_72/0.6)]'
                              : 'border-ink-200 bg-white text-ink-600 hover:border-rose-300 hover:text-rose-700')}>
                          {on && <Check size={12} strokeWidth={3} className="animate-pop" />}{i.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
              <Field label="Note (optional)"><input className="input h-10" value={e.issue_note ?? ''} onChange={(ev) => set('issue_note', ev.target.value || null)} placeholder="What exactly happened?" /></Field>
              {e.issue_open && (
                <Button variant="soft" onClick={() => { setDraft((d) => ({ ...d, issue_open: false, issue_ids: [], issue_note: null })); setDirty(true) }}>
                  <Check size={15} /> Mark issue resolved
                </Button>
              )}
            </div>
          </Section>

          <Section title="Final deed (RM / REM / Mortgage deed)" icon={FileCheck2} open={open.deed} onToggle={() => toggle('deed')}
            summary={isNew ? 'Save the record first' : 'PDF versions'}>
            <DeedVersions executionId={isNew ? undefined : e.id} L={L} onAutofill={(f) => { setAutofillFiles([f]); setAutofillOpen(true) }} />
          </Section>

          <Section title="Delivery to bank" icon={Truck} open={open.delivery} onToggle={() => toggle('delivery')}
            summary={join(e.delivered_to_bank_date && `Delivered ${fmtDate(e.delivered_to_bank_date)}`, e.delivery_mode, e.bank_ack_received && 'Acknowledged') || 'Not delivered yet'}>
            <Grid>
              <Field label="Certified copy">
                <Select value={e.certified_copy_status ?? 'not_applied'} onChange={(v) => set('certified_copy_status', v as Execution['certified_copy_status'])}
                  options={[{ value: 'not_applied', label: 'Not applied' }, { value: 'applied', label: 'Applied' }, { value: 'received', label: 'Received' }]} />
              </Field>
              <Field label="Delivered on">{inp('delivered_to_bank_date', 'date')}</Field>
              <Field label="Mode">
                <Select value={e.delivery_mode ?? ''} onChange={(v) => set('delivery_mode', (v || null) as Execution['delivery_mode'])} clearable
                  options={[{ value: 'hand', label: 'By hand' }, { value: 'courier', label: 'Courier' }, { value: 'email', label: 'E-mail' }]} />
              </Field>
              <Field label="Courier / ref">{inp('courier_ref')}</Field>
              <div className="flex items-end pb-1 sm:col-span-2">
                <Switch checked={e.bank_ack_received ?? false} onChange={(v) => set('bank_ack_received', v)} label="Bank acknowledgement received" />
              </div>
            </Grid>
          </Section>

          {isRealAdmin && !viewAs && !isNew && e.id && (
            <Section title="Billing" icon={IndianRupee} open={open.billing} onToggle={() => toggle('billing')} summary="Visible to the admin only"
              badge={<Badge tone="brand">Admin</Badge>}>
              <BillingBox executionId={e.id} defaultFee={Number(L.bankById[e.bank_id ?? '']?.default_fee ?? 0)} />
            </Section>
          )}

          <Section title="Custom fields" icon={Puzzle} open={open.custom} onToggle={() => toggle('custom')}
            summary={Object.keys(e.custom ?? {}).length ? Object.keys(e.custom ?? {}).join(', ') : 'Add any extra detail a bank asks for'}>
            <CustomFields value={e.custom ?? {}} onChange={(v) => set('custom', v)} />
          </Section>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-24 lg:h-[calc(100dvh-7.5rem)]">
          {isNew
            ? <div className="card flex h-full min-h-48 flex-col items-center justify-center p-6 text-center text-sm text-ink-400">
                <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-50 to-violet-100 text-brand-500"><Sparkles size={20} /></div>
                The timeline starts once the record is saved.
              </div>
            : <div className="h-[560px] lg:h-full"><Timeline executionId={e.id!} L={L} /></div>}
        </aside>
      </div>

      {/* floating save bar */}
      <Portal><div className={cn('fixed inset-x-3 bottom-4 z-30 mx-auto max-w-2xl transition-all duration-500 ease-fluid',
        dirty || isNew ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-10 opacity-0')}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="glass flex items-center gap-3 rounded-2xl py-2 pl-4 pr-2 shadow-pop">
          <span className="relative flex size-2.5 shrink-0"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-400 opacity-70" /><span className="relative inline-flex size-2.5 rounded-full bg-brand-500" /></span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-700">
            {suggested.size ? <><b className="text-amber-700">{suggested.size}</b> auto-filled to check · </> : null}
            {isNew ? 'New record' : 'Unsaved changes'}
            <span className="ml-2 hidden text-xs text-ink-400 md:inline">Ctrl + S</span>
          </span>
          {!isNew && <Button variant="ghost" onClick={() => { setDraft(q.data!); setDirty(false); setSuggested(new Set()) }}>Discard</Button>}
          <Button variant="primary" loading={save.isPending} onClick={onSave}><Save size={16} /> {isNew ? 'Create record' : 'Save'}</Button>
        </div>
      </div></Portal>

      {autofillOpen && (
        <AutofillDialog key={autofillFiles?.[0]?.name ?? 'new'} open onClose={() => setAutofillOpen(false)} L={L} current={draft} initialFiles={autofillFiles} onApply={onAutofill} />
      )}
    </div>
  )
}

/* ───────── status pipeline ───────── */
function StatusFlow({ status, onPick, isAdmin }: { status: Status; onPick: (s: Status) => void; isAdmin: boolean }) {
  const idx = FLOW.indexOf(status)
  const special = status === 'on_hold' || status === 'cancelled'
  const pct = idx <= 0 ? 0 : (idx / (FLOW.length - 1)) * 100
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <div className={cn('relative flex-1 transition-opacity', special && 'opacity-60')}>
        <div className="absolute left-[10%] right-[10%] top-4 h-[3px] -translate-y-1/2 rounded-full bg-ink-100">
          <div className="h-full rounded-full bg-brand-gradient transition-[width] duration-700 ease-fluid" style={{ width: `${pct}%` }} />
        </div>
        <div className="relative flex">
          {FLOW.map((s, i) => {
            const done = idx >= i
            const cur = idx === i
            return (
              <button key={s} type="button" onClick={() => onPick(s)} title={`Set status: ${statusMeta(s).label}`}
                className="group flex flex-1 flex-col items-center gap-1.5 outline-none">
                <span className={cn('flex size-8 items-center justify-center rounded-full border-2 text-xs font-bold transition-all duration-500 ease-spring',
                  done ? 'border-transparent bg-brand-gradient text-white shadow-glow' : 'border-ink-200 bg-white text-ink-400 group-hover:border-brand-300 group-hover:text-brand-500',
                  cur && 'scale-110 ring-4 ring-brand-500/15', 'group-focus-visible:ring-4 group-focus-visible:ring-brand-500/25')}>
                  {done && !cur ? <Check size={14} strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn('text-center text-[10px] font-semibold leading-tight sm:text-[11px]', cur ? 'text-ink-900' : done ? 'text-ink-600' : 'text-ink-400')}>{statusMeta(s).label}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex shrink-0 justify-center gap-2">
        <button type="button" onClick={() => onPick(status === 'on_hold' ? 'in_progress' : 'on_hold')}
          className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
            status === 'on_hold' ? 'border-transparent bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_6px_16px_-6px_rgb(225_29_72/0.6)]' : 'border-ink-200 bg-white text-ink-500 hover:border-rose-300 hover:text-rose-600')}>
          {status === 'on_hold' ? 'On hold' : 'Put on hold'}
        </button>
        {isAdmin && (
          <button type="button" onClick={() => onPick(status === 'cancelled' ? 'scheduled' : 'cancelled')}
            className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
              status === 'cancelled' ? 'border-transparent bg-ink-700 text-white' : 'border-ink-200 bg-white text-ink-500 hover:border-ink-400 hover:text-ink-700')}>
            {status === 'cancelled' ? 'Cancelled' : 'Cancel'}
          </button>
        )}
      </div>
    </div>
  )
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{children}</div>

function OwnerRow({ o, n, onChange, onRemove }: { o: Owner; n: number; onChange: (o: Owner) => void; onRemove: () => void }) {
  const f = (k: keyof Owner, l: string, cls = '', mode?: 'tel') => (
    <Field label={l} className={cls}><input className="input h-10" inputMode={mode} value={o[k] ?? ''} onChange={(e) => onChange({ ...o, [k]: e.target.value })} /></Field>
  )
  return (
    <div className="group relative rounded-2xl border border-ink-100 bg-ink-50/50 p-4 transition-colors hover:border-brand-200 animate-fade-up">
      <div className="mb-3 flex items-center gap-2.5">
        <Avatar name={o.name || `${n}`} size={28} />
        <span className="text-sm font-bold text-ink-800">{o.name || `Owner / mortgagor ${n}`}</span>
        <button className="ml-auto rounded-lg p-1.5 text-ink-300 transition-colors hover:bg-rose-50 hover:text-rose-500" onClick={onRemove} title="Remove owner"><X size={15} /></button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {f('name', 'Name')}{f('father_or_husband', 'S/o, W/o, D/o')}{f('mobile', 'Mobile', '', 'tel')}
        <Field label="Aadhaar (last 4 only)"><input className="input h-10" inputMode="numeric" maxLength={4} value={o.aadhaar_last4 ?? ''} onChange={(e) => onChange({ ...o, aadhaar_last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field>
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
      <div className="mb-3 flex items-center gap-2.5"><Avatar name={w.name || label} size={28} /><span className="text-sm font-bold text-ink-800">{w.name || label}</span></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{f('name', 'Name')}{f('father_name', 'Father name')}{f('mobile', 'Mobile', 'tel')}{f('address', 'Address')}</div>
    </div>
  )
}

function Checklist({ items, onChange, who }: { items: ChecklistItem[]; onChange: (v: ChecklistItem[]) => void; who: string }) {
  const [add, setAdd] = useState('')
  const done = items.filter((c) => c.done).length
  return (
    <div className="space-y-3">
      {items.length > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-ink-100">
          <div className="h-full rounded-full bg-brand-gradient transition-[width] duration-700 ease-fluid" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      <div className="space-y-1">
        {items.map((c, i) => (
          <label key={i} className={cn('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-brand-50/60', c.done && 'bg-ink-50/70')}>
            <input type="checkbox" checked={c.done} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, done: e.target.checked, by: who, at: new Date().toISOString() } : x)))} />
            <span className={cn('flex-1 text-sm transition-colors', c.done ? 'text-ink-400 line-through' : 'text-ink-800')}>{c.item}</span>
            {c.done && c.by && <span className="text-[11px] text-ink-400">{c.by}</span>}
          </label>
        ))}
      </div>
      {items.length === 0 && <p className="text-sm text-ink-400">No checklist for this bank. The admin can set one in Admin → Banks.</p>}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (add.trim()) { onChange([...items, { item: add.trim(), done: false }]); setAdd('') } }}>
        <input className="input h-9 max-w-sm" placeholder="Add an item…" value={add} onChange={(e) => setAdd(e.target.value)} />
        <Button type="submit" size="sm" variant="soft" className="h-9"><Plus size={14} /> Add</Button>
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
          <span className="text-sm font-semibold text-ink-600 sm:w-44 sm:shrink-0">{key}</span>
          <div className="flex flex-1 gap-2">
            <input className="input h-10" value={v} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
            <Button size="icon" variant="ghost" className="text-ink-300 hover:text-rose-500" onClick={() => { const n = { ...value }; delete n[key]; onChange(n) }} title="Remove field"><X size={15} /></Button>
          </div>
        </div>
      ))}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (k.trim() && !(k.trim() in value)) { onChange({ ...value, [k.trim()]: '' }); setK('') } }}>
        <input className="input h-9 max-w-sm" placeholder="New field name…" value={k} onChange={(e) => setK(e.target.value)} />
        <Button type="submit" size="sm" variant="soft" className="h-9"><Plus size={14} /> Add field</Button>
      </form>
    </div>
  )
}
