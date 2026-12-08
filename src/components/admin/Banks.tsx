import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useLookups } from '../../lib/api'
import { DEFAULT_MIS, labelOf } from '../../lib/format'
import { FIELD_LABELS, type Bank, type Branch, type MisColumn } from '../../lib/types'
import { Button, errMsg, Field, Modal } from '../ui'

const blankBank: Partial<Bank> = { name: '', short_code: '', type: 'Bank', default_fee: 0, checklist: [], mis_columns: [], active: true, sort: 0 }
const blankBranch: Partial<Branch> = { name: '', city: '', ifsc: '', officer_name: '', officer_phone: '', officer_email: '', address: '', active: true }

export default function Banks() {
  const L = useLookups()
  const qc = useQueryClient()
  const [bank, setBank] = useState<Partial<Bank> | null>(null)
  const [branch, setBranch] = useState<Partial<Branch> | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const refresh = () => { qc.invalidateQueries({ queryKey: ['banks'] }); qc.invalidateQueries({ queryKey: ['branches'] }) }

  async function saveBank() {
    if (!bank?.name || !bank.short_code) return toast.error('Name and short code are required')
    const { id, ...rest } = bank
    const r = id ? await supabase.from('banks').update(rest).eq('id', id) : await supabase.from('banks').insert(rest)
    if (r.error) return toast.error(errMsg(r.error))
    toast.success('Bank saved'); setBank(null); refresh()
  }
  async function saveBranch() {
    if (!branch?.name || !branch.bank_id) return toast.error('Branch name is required')
    const { id, ...rest } = branch
    const r = id ? await supabase.from('bank_branches').update(rest).eq('id', id) : await supabase.from('bank_branches').insert(rest)
    if (r.error) return toast.error(errMsg(r.error))
    toast.success('Branch saved'); setBranch(null); refresh()
  }
  async function delBranch(b: Branch) {
    if (!confirm(`Delete branch ${b.name}?`)) return
    const r = await supabase.from('bank_branches').delete().eq('id', b.id)
    if (r.error) toast.error('Branch is used by records — deactivate it instead'); else refresh()
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-between">
        <p className="text-sm text-slate-500">Banks / NBFCs you work for, their branches & officers, default fee, document checklist and MIS layout.</p>
        <Button variant="primary" onClick={() => setBank({ ...blankBank })}><Plus size={14} /> Add bank</Button>
      </div>
      <div className="card divide-y divide-slate-100">
        {L.banks.map((b) => {
          const brs = L.branches.filter((x) => x.bank_id === b.id)
          return (
            <div key={b.id}>
              <div className="flex items-center gap-3 px-3 py-2">
                <button className="flex-1 text-left" onClick={() => setOpen(open === b.id ? null : b.id)}>
                  <span className="font-medium">{b.name}</span> <span className="text-xs text-slate-400">{b.short_code} · {b.type} · {brs.length} branches{!b.active && ' · inactive'}</span>
                </button>
                <Button size="sm" onClick={() => setBank({ ...b })}><Pencil size={13} /> Edit</Button>
                <Button size="sm" onClick={() => { setOpen(b.id); setBranch({ ...blankBranch, bank_id: b.id }) }}><Plus size={13} /> Branch</Button>
              </div>
              {open === b.id && (
                <table className="w-full bg-slate-50/60 text-sm">
                  <tbody>
                    {brs.map((x) => (
                      <tr key={x.id} className={x.active ? '' : 'text-slate-400'}>
                        <td className="td pl-6 font-medium">{x.name}</td><td className="td">{x.city}</td><td className="td">{x.ifsc}</td>
                        <td className="td">{x.officer_name} {x.officer_phone && <span className="text-xs text-slate-500">· {x.officer_phone}</span>}</td>
                        <td className="td whitespace-nowrap text-right"><Button size="sm" onClick={() => setBranch({ ...x })}><Pencil size={12} /></Button> <Button size="sm" variant="danger" onClick={() => delBranch(x)}><Trash2 size={12} /></Button></td>
                      </tr>
                    ))}
                    {brs.length === 0 && <tr><td className="td pl-6 text-slate-400">No branches yet</td></tr>}
                  </tbody>
                </table>
              )}
            </div>
          )
        })}
      </div>

      <Modal open={!!bank} onClose={() => setBank(null)} title={bank?.id ? 'Edit bank' : 'Add bank'} wide>
        {bank && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Field label="Name" className="col-span-2"><input className="input" value={bank.name ?? ''} onChange={(e) => setBank({ ...bank, name: e.target.value })} /></Field>
              <Field label="Short code"><input className="input" value={bank.short_code ?? ''} onChange={(e) => setBank({ ...bank, short_code: e.target.value.toUpperCase() })} /></Field>
              <Field label="Type"><select className="input" value={bank.type} onChange={(e) => setBank({ ...bank, type: e.target.value })}>{['Bank', 'NBFC', 'HFC', 'SFB', 'Other'].map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Default fee (₹)"><input type="number" className="input" value={bank.default_fee ?? 0} onChange={(e) => setBank({ ...bank, default_fee: Number(e.target.value) })} /></Field>
              <Field label="Tab order"><input type="number" className="input" value={bank.sort ?? 0} onChange={(e) => setBank({ ...bank, sort: Number(e.target.value) })} /></Field>
              <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={bank.active} onChange={(e) => setBank({ ...bank, active: e.target.checked })} /> Active</label>
            </div>
            <Field label="Document checklist (one item per line — copied into each new record for this bank)">
              <textarea className="input h-28" value={(bank.checklist ?? []).join('\n')} onChange={(e) => setBank({ ...bank, checklist: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })} />
            </Field>
            <MisEditor value={bank.mis_columns ?? []} onChange={(v) => setBank({ ...bank, mis_columns: v })} />
            <div className="flex justify-end gap-2"><Button onClick={() => setBank(null)}>Cancel</Button><Button variant="primary" onClick={saveBank}>Save bank</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!branch} onClose={() => setBranch(null)} title={branch?.id ? 'Edit branch' : `Add branch — ${L.bankById[branch?.bank_id ?? '']?.name ?? ''}`}>
        {branch && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Branch name"><input className="input" value={branch.name ?? ''} onChange={(e) => setBranch({ ...branch, name: e.target.value })} /></Field>
            <Field label="City"><input className="input" value={branch.city ?? ''} onChange={(e) => setBranch({ ...branch, city: e.target.value })} /></Field>
            <Field label="IFSC"><input className="input" value={branch.ifsc ?? ''} onChange={(e) => setBranch({ ...branch, ifsc: e.target.value.toUpperCase() })} /></Field>
            <Field label="Officer name"><input className="input" value={branch.officer_name ?? ''} onChange={(e) => setBranch({ ...branch, officer_name: e.target.value })} /></Field>
            <Field label="Officer phone"><input className="input" value={branch.officer_phone ?? ''} onChange={(e) => setBranch({ ...branch, officer_phone: e.target.value })} /></Field>
            <Field label="Officer e-mail"><input className="input" value={branch.officer_email ?? ''} onChange={(e) => setBranch({ ...branch, officer_email: e.target.value })} /></Field>
            <Field label="Address" className="col-span-2"><textarea className="input" value={branch.address ?? ''} onChange={(e) => setBranch({ ...branch, address: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={branch.active} onChange={(e) => setBranch({ ...branch, active: e.target.checked })} /> Active</label>
            <div className="col-span-2 flex justify-end gap-2"><Button onClick={() => setBranch(null)}>Cancel</Button><Button variant="primary" onClick={saveBranch}>Save branch</Button></div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function MisEditor({ value, onChange }: { value: MisColumn[]; onChange: (v: MisColumn[]) => void }) {
  const cols = value.length ? value : []
  const unused = Object.keys(FIELD_LABELS).filter((k) => !cols.some((c) => c.key === k))
  const move = (i: number, d: number) => { const n = [...cols]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n) }
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label">MIS columns for this bank (order + the heading the bank wants)</span>
        {!cols.length && <Button size="sm" onClick={() => onChange(DEFAULT_MIS.map((k) => ({ key: k, label: labelOf(k) })))}>Start from default</Button>}
      </div>
      <div className="max-h-64 space-y-1 overflow-y-auto">
        {cols.map((c, i) => (
          <div key={c.key} className="flex items-center gap-2">
            <span className="w-36 shrink-0 text-xs text-slate-500">{labelOf(c.key)}</span>
            <input className="input py-1" value={c.label} onChange={(e) => onChange(cols.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <button disabled={i === 0} onClick={() => move(i, -1)} className="text-slate-400 disabled:opacity-30"><ArrowUp size={14} /></button>
            <button disabled={i === cols.length - 1} onClick={() => move(i, 1)} className="text-slate-400 disabled:opacity-30"><ArrowDown size={14} /></button>
            <button onClick={() => onChange(cols.filter((_, j) => j !== i))} className="text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      <select className="input mt-2 max-w-xs" value="" onChange={(e) => e.target.value && onChange([...cols, { key: e.target.value, label: labelOf(e.target.value) }])}>
        <option value="">+ Add column…</option>
        {unused.map((k) => <option key={k} value={k}>{labelOf(k)}</option>)}
      </select>
    </div>
  )
}
