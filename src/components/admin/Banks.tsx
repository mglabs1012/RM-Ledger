import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, Building2, ChevronDown, Download, GitBranch, Mail, MapPin, Pencil, Phone, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLookups } from '../../lib/api'
import { cn, DEFAULT_MIS, labelOf } from '../../lib/format'
import { DEFAULT_CHECKLIST, FIELD_LABELS, type Bank, type Branch, type MisColumn } from '../../lib/types'
import { ask, Badge, Button, Collapse, Empty, errMsg, Field, Modal, Select, Switch } from '../ui'
import BankImport, { bankTypeOf, makeShortCode } from './BankImport'

const blankBank: Partial<Bank> = { name: '', short_code: '', type: 'Bank', default_fee: 0, checklist: [], mis_columns: [], active: true, sort: 0 }
const blankBranch: Partial<Branch> = { name: '', city: '', ifsc: '', officer_name: '', officer_phone: '', officer_email: '', address: '', active: true }
const TYPES = ['Bank', 'NBFC', 'HFC', 'SFB', 'Other'].map((t) => ({ value: t, label: t }))

export default function Banks() {
  const L = useLookups()
  const qc = useQueryClient()
  const [bank, setBank] = useState<Partial<Bank> | null>(null)
  const [branch, setBranch] = useState<Partial<Branch> | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [importing, setImporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [codeTouched, setCodeTouched] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const autoCode = (name: string) => makeShortCode(name, new Set(L.banks.filter((b) => b.id !== bank?.id).map((b) => b.short_code)))
  const editBank = (b: Partial<Bank>) => { setCodeTouched(!!b.id); setAdvanced(false); setBank(b) }
  const refresh = () => { qc.invalidateQueries({ queryKey: ['banks'] }); qc.invalidateQueries({ queryKey: ['branches'] }) }
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  const s = q.trim().toLowerCase()
  const list = useMemo(() => L.banks.map((b) => {
    const brs = L.branches.filter((x) => x.bank_id === b.id)
    const hitBank = !s || `${b.name} ${b.short_code} ${b.type}`.toLowerCase().includes(s)
    const hits = s ? brs.filter((x) => `${x.name} ${x.city} ${x.ifsc} ${x.officer_name}`.toLowerCase().includes(s)) : brs
    return { b, brs: hitBank ? brs : hits, show: hitBank || hits.length > 0, total: brs.length }
  }).filter((x) => x.show), [L.banks, L.branches, s])

  async function saveBank() {
    if (!bank?.name?.trim()) return toast.error('Enter the bank name')
    if (!bank.short_code) bank.short_code = autoCode(bank.name)
    setBusy(true)
    const { id, ...rest } = bank
    const r = id ? await supabase.from('banks').update(rest).eq('id', id) : await supabase.from('banks').insert(rest)
    setBusy(false)
    if (r.error) return toast.error(errMsg(r.error))
    toast.success('Bank saved'); setBank(null); refresh()
  }
  async function saveBranch() {
    if (!branch?.name || !branch.bank_id) return toast.error('Branch name is required')
    setBusy(true)
    const { id, ...rest } = branch
    const r = id ? await supabase.from('bank_branches').update(rest).eq('id', id) : await supabase.from('bank_branches').insert(rest)
    setBusy(false)
    if (r.error) return toast.error(errMsg(r.error))
    toast.success('Branch saved'); setBranch(null); refresh()
  }
  async function delBranch(b: Branch) {
    const ok = await ask({ title: `Delete branch ${b.name}?`, message: 'If records use this branch it cannot be deleted. Switch it off instead.', confirmLabel: 'Delete', tone: 'danger' })
    if (!ok) return
    const r = await supabase.from('bank_branches').delete().eq('id', b.id)
    if (r.error) toast.error('This branch is used by records. Switch it off instead.'); else { toast.success('Branch deleted'); refresh() }
  }

  async function exportAll() {
    const { downloadXlsx } = await import('../../lib/excel')
    const rows = L.banks.flatMap((b) => {
      const brs = L.branches.filter((x) => x.bank_id === b.id)
      const bankCols = { Bank: b.name, 'Short code': b.short_code, Type: b.type, 'Default fee': b.default_fee ?? '' }
      return brs.length
        ? brs.map((x) => ({ ...bankCols, Branch: x.name, City: x.city ?? '', IFSC: x.ifsc ?? '', 'Officer name': x.officer_name ?? '', 'Officer phone': x.officer_phone ?? '', 'Officer email': x.officer_email ?? '', Address: x.address ?? '', Active: x.active ? 'Yes' : 'No' }))
        : [{ ...bankCols, Branch: '', City: '', IFSC: '', 'Officer name': '', 'Officer phone': '', 'Officer email': '', Address: '', Active: b.active ? 'Yes' : 'No' }]
    })
    downloadXlsx('Banks-and-branches.xlsx', [{ name: 'Banks & branches', rows }])
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1 lg:max-w-sm">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
          <input className="input h-10 pl-10" placeholder="Search banks, branches, IFSC, officers…" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button onClick={() => setQ('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-400 hover:bg-ink-100"><X size={14} /></button>}
        </div>
        <div className="flex flex-wrap gap-2 lg:ml-auto">
          <Button onClick={exportAll}><Download size={15} /> Export</Button>
          <Button variant="soft" onClick={() => setImporting(true)}><Upload size={15} /> Import from file</Button>
          <Button variant="primary" onClick={() => editBank({ ...blankBank })}><Plus size={16} /> Add bank</Button>
        </div>
      </div>
      <p className="text-sm text-ink-500">{L.banks.length} banks and NBFCs · {L.branches.length} branches. Import a list from Excel, CSV or JSON to add many at once.</p>

      <div className="space-y-2.5">
        {list.map(({ b, brs, total }, i) => {
          const isOpen = open.has(b.id) || (!!s && brs.length > 0)
          return (
            <div key={b.id} className={cn('card overflow-hidden transition-shadow duration-300 animate-fade-up', isOpen && 'shadow-card', !b.active && 'opacity-70')} style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
              <div className="flex items-center gap-3 p-3 sm:p-4">
                <button onClick={() => toggle(b.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[11px] font-semibold text-brand-700">
                    {b.short_code.slice(0, 5)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink-900">{b.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
                      <Badge>{b.type}</Badge>
                      <span className="inline-flex items-center gap-1"><GitBranch size={12} />{total} branch{total === 1 ? '' : 'es'}</span>
                      {!!b.default_fee && <span>· ₹{Number(b.default_fee).toLocaleString('en-IN')} fee</span>}
                      {!b.active && <Badge tone="amber">Inactive</Badge>}
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" className="hidden sm:inline-flex" onClick={() => { setOpen((x) => new Set(x).add(b.id)); setBranch({ ...blankBranch, bank_id: b.id }) }}><Plus size={14} /> Branch</Button>
                  <Button size="icon-sm" variant="ghost" title="Edit bank" onClick={() => editBank({ ...b })}><Pencil size={15} /></Button>
                  <Button size="icon-sm" variant="ghost" title={isOpen ? 'Collapse' : 'Expand'} onClick={() => toggle(b.id)}>
                    <ChevronDown size={17} className={cn('transition-transform duration-300 ease-fluid', isOpen && 'rotate-180')} />
                  </Button>
                </div>
              </div>
              <Collapse open={isOpen}>
                <div className="border-t border-ink-100 bg-ink-50/60 p-3 sm:p-4">
                  {brs.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 py-6 text-center text-sm text-ink-400">
                      No branches yet
                      <div className="flex gap-2">
                        <Button size="sm" variant="soft" onClick={() => setBranch({ ...blankBranch, bank_id: b.id })}><Plus size={14} /> Add branch</Button>
                        <Button size="sm" onClick={() => setImporting(true)}><Upload size={14} /> Import</Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
                      {brs.map((x) => (
                        <div key={x.id} className={cn('group rounded-xl border border-ink-200 bg-white p-3 transition-all duration-200 hover:shadow-card', !x.active && 'opacity-55')}>
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 truncate text-sm font-medium text-ink-900">{x.name}{!x.active && <Badge>off</Badge>}</div>
                              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-500">
                                {x.city && <span className="inline-flex items-center gap-1"><MapPin size={11} />{x.city}</span>}
                                {x.ifsc && <span className="font-mono">{x.ifsc}</span>}
                              </div>
                            </div>
                            <div className="flex gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
                              <Button size="icon-sm" variant="ghost" title="Edit branch" onClick={() => setBranch({ ...x })}><Pencil size={14} /></Button>
                              <Button size="icon-sm" variant="ghost" className="hover:bg-red-50 hover:text-red-600" title="Delete branch" onClick={() => delBranch(x)}><Trash2 size={14} /></Button>
                            </div>
                          </div>
                          {(x.officer_name || x.officer_phone || x.officer_email) && (
                            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-ink-100 pt-2 text-[11px] text-ink-600">
                              {x.officer_name && <span className="font-medium">{x.officer_name}</span>}
                              {x.officer_phone && <a href={`tel:${x.officer_phone}`} className="inline-flex items-center gap-1 hover:text-brand-600"><Phone size={11} />{x.officer_phone}</a>}
                              {x.officer_email && <a href={`mailto:${x.officer_email}`} className="inline-flex items-center gap-1 truncate hover:text-brand-600"><Mail size={11} />{x.officer_email}</a>}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Collapse>
            </div>
          )
        })}
        {list.length === 0 && (
          <div className="card"><Empty icon={Building2} title={q ? 'No matches' : 'No banks yet'}
            action={!q && <Button variant="soft" onClick={() => setImporting(true)}><Upload size={15} /> Import a list</Button>}>
            {q ? 'Try another name, city or IFSC.' : 'Add banks one by one, or import a list from a file.'}
          </Empty></div>
        )}
      </div>

      <BankImport open={importing} onClose={() => setImporting(false)} />

      <Modal open={!!bank} onClose={() => setBank(null)} size="lg" icon={Building2} title={bank?.id ? `Edit ${bank.name}` : 'Add bank'}
        footer={<><Button variant="ghost" onClick={() => setBank(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={saveBank}>Save bank</Button></>}>
        {bank && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Bank / NBFC name" className="sm:col-span-2" required>
                <input className="input h-10" autoFocus value={bank.name ?? ''} placeholder="e.g. State Bank of India"
                  onChange={(e) => { const name = e.target.value; setBank({ ...bank, name, ...(bank.id ? {} : { type: bankTypeOf('', name), short_code: codeTouched ? bank.short_code : autoCode(name) }) }) }} />
              </Field>
              <Field label="Short code" hint="Shown on tabs and in the ledger"><input className="input h-10 uppercase" value={bank.short_code ?? ''} onChange={(e) => { setCodeTouched(true); setBank({ ...bank, short_code: e.target.value.toUpperCase() }) }} /></Field>
              <Field label="Type"><Select value={bank.type ?? 'Bank'} onChange={(v) => setBank({ ...bank, type: v })} options={TYPES} /></Field>
              <Field label="Default fee (₹)" hint="Filled into billing for new records"><input type="number" inputMode="decimal" className="input h-10" value={bank.default_fee ?? 0} onChange={(e) => setBank({ ...bank, default_fee: Number(e.target.value) })} /></Field>
              <div className="flex items-center sm:pt-6"><Switch checked={bank.active ?? true} onChange={(v) => setBank({ ...bank, active: v })} label="Active" hint="Hidden from new records when off" /></div>
            </div>
            <div className="rounded-xl border border-ink-200">
              <button type="button" onClick={() => setAdvanced(!advanced)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm">
                <span className="flex-1"><span className="font-medium text-ink-900">Advanced</span> <span className="text-ink-500">· optional checklist and MIS layout</span></span>
                <ChevronDown size={17} className={cn('text-ink-500 transition-transform duration-300', advanced && 'rotate-180')} />
              </button>
              <Collapse open={advanced}>
                <div className="space-y-5 border-t border-ink-100 p-4">
                  <Field label="Document checklist" hint="One item per line. Leave empty to use the standard checklist.">
                    <textarea className="input h-32" placeholder={DEFAULT_CHECKLIST.join('\n')} value={(bank.checklist ?? []).join('\n')} onChange={(e) => setBank({ ...bank, checklist: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} />
                  </Field>
                  <MisEditor value={bank.mis_columns ?? []} onChange={(v) => setBank({ ...bank, mis_columns: v })} />
                </div>
              </Collapse>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!branch} onClose={() => setBranch(null)} icon={GitBranch} title={branch?.id ? 'Edit branch' : 'Add branch'} description={L.bankById[branch?.bank_id ?? '']?.name}
        footer={<><Button variant="ghost" onClick={() => setBranch(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={saveBranch}>Save branch</Button></>}>
        {branch && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Branch name" required><input className="input h-10" autoFocus value={branch.name ?? ''} onChange={(e) => setBranch({ ...branch, name: e.target.value })} /></Field>
            <Field label="City"><input className="input h-10" value={branch.city ?? ''} onChange={(e) => setBranch({ ...branch, city: e.target.value })} /></Field>
            <Field label="IFSC"><input className="input h-10 font-mono uppercase" value={branch.ifsc ?? ''} onChange={(e) => setBranch({ ...branch, ifsc: e.target.value.toUpperCase() })} /></Field>
            <Field label="Officer name"><input className="input h-10" value={branch.officer_name ?? ''} onChange={(e) => setBranch({ ...branch, officer_name: e.target.value })} /></Field>
            <Field label="Officer phone"><input className="input h-10" inputMode="tel" value={branch.officer_phone ?? ''} onChange={(e) => setBranch({ ...branch, officer_phone: e.target.value })} /></Field>
            <Field label="Officer e-mail"><input className="input h-10" type="email" value={branch.officer_email ?? ''} onChange={(e) => setBranch({ ...branch, officer_email: e.target.value })} /></Field>
            <Field label="Address" className="sm:col-span-2"><textarea className="input" value={branch.address ?? ''} onChange={(e) => setBranch({ ...branch, address: e.target.value })} /></Field>
            <Switch checked={branch.active ?? true} onChange={(v) => setBranch({ ...branch, active: v })} label="Active" />
          </div>
        )}
      </Modal>
    </div>
  )
}

function MisEditor({ value, onChange }: { value: MisColumn[]; onChange: (v: MisColumn[]) => void }) {
  const cols = value.length ? value : []
  const unused = Object.keys(FIELD_LABELS).filter((k) => !RETIRED.includes(k) && !cols.some((c) => c.key === k))
  const move = (i: number, d: number) => { const n = [...cols]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n) }
  return (
    <div className="rounded-xl border border-ink-200 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium text-ink-900">MIS columns</div>
          <div className="text-xs text-ink-500">The order and headings this bank wants in its MIS sheet.</div>
        </div>
        {!cols.length && <Button size="sm" variant="soft" onClick={() => onChange(DEFAULT_MIS.map((k) => ({ key: k, label: labelOf(k) })))}>Start from default</Button>}
      </div>
      <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
        {cols.map((c, i) => (
          <div key={c.key} className="flex items-center gap-2 rounded-lg bg-white p-1.5 pl-3 ring-1 ring-ink-200">
            <span className="w-6 text-center text-[11px] font-semibold text-ink-300">{i + 1}</span>
            <span className="hidden w-36 shrink-0 truncate text-xs text-ink-500 sm:block">{labelOf(c.key)}</span>
            <input className="input h-8 rounded-lg py-0" value={c.label} onChange={(e) => onChange(cols.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <Button size="icon-sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} title="Move up"><ArrowUp size={14} /></Button>
            <Button size="icon-sm" variant="ghost" disabled={i === cols.length - 1} onClick={() => move(i, 1)} title="Move down"><ArrowDown size={14} /></Button>
            <Button size="icon-sm" variant="ghost" className="hover:bg-red-50 hover:text-red-600" onClick={() => onChange(cols.filter((_, j) => j !== i))} title="Remove"><Trash2 size={14} /></Button>
          </div>
        ))}
      </div>
      <div className="mt-3 max-w-xs">
        <Select value="" placeholder="+ Add a column…" options={unused.map((k) => ({ value: k, label: labelOf(k) }))}
          onChange={(v) => v && onChange([...cols, { key: v, label: labelOf(v) }])} />
      </div>
    </div>
  )
}

/** Fields no longer captured in the app; hidden from new MIS layouts. */
const RETIRED = ['document_no', 'book_no', 'volume_no', 'pages', 'registration_date', 'stamp_duty', 'registration_fee', 'certified_copy_status', 'delivered_to_bank_date', 'courier_ref', 'token_no', 'appointment_time']
