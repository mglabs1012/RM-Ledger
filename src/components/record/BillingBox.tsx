import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { saveBilling, useBilling } from '../../lib/api'
import { fmtMoney } from '../../lib/format'
import type { Billing } from '../../lib/types'
import { Button, errMsg, Field } from '../ui'

const EXP = [['conveyance', 'Conveyance'], ['certified_copy', 'Certified copy'], ['misc', 'Misc']] as const

export default function BillingBox({ executionId, defaultFee }: { executionId: string; defaultFee: number }) {
  const qc = useQueryClient()
  const existing = useBilling(true).data?.[executionId]
  const blank: Billing = { execution_id: executionId, professional_fee: defaultFee, expenses: {}, invoice_no: null, invoice_date: null, billed: false, payment_received: false, amount_received: null, payment_date: null, payment_ref: null }
  const [b, setB] = useState<Billing>(existing ?? blank)
  useEffect(() => { if (existing) setB(existing) }, [existing])
  const set = <K extends keyof Billing>(k: K, v: Billing[K]) => setB((x) => ({ ...x, [k]: v }))
  const total = Number(b.professional_fee || 0) + Object.values(b.expenses ?? {}).reduce((s, v) => s + Number(v || 0), 0)

  async function save() {
    try { await saveBilling(b); toast.success('Billing saved'); qc.invalidateQueries({ queryKey: ['billing'] }) }
    catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Field label="Professional fee"><input type="number" className="input" value={b.professional_fee ?? ''} onChange={(e) => set('professional_fee', Number(e.target.value))} /></Field>
      {EXP.map(([k, l]) => (
        <Field key={k} label={l}><input type="number" className="input" value={b.expenses?.[k] ?? ''} onChange={(e) => set('expenses', { ...b.expenses, [k]: Number(e.target.value) })} /></Field>
      ))}
      <Field label="Invoice no"><input className="input" value={b.invoice_no ?? ''} onChange={(e) => set('invoice_no', e.target.value || null)} /></Field>
      <Field label="Invoice date"><input type="date" className="input" value={b.invoice_date ?? ''} onChange={(e) => set('invoice_date', e.target.value || null)} /></Field>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={b.billed} onChange={(e) => set('billed', e.target.checked)} /> Billed</label>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={b.payment_received} onChange={(e) => set('payment_received', e.target.checked)} /> Payment received</label>
      <Field label="Amount received"><input type="number" className="input" value={b.amount_received ?? ''} onChange={(e) => set('amount_received', e.target.value ? Number(e.target.value) : null)} /></Field>
      <Field label="Payment date"><input type="date" className="input" value={b.payment_date ?? ''} onChange={(e) => set('payment_date', e.target.value || null)} /></Field>
      <Field label="Payment ref / UTR"><input className="input" value={b.payment_ref ?? ''} onChange={(e) => set('payment_ref', e.target.value || null)} /></Field>
      <div className="col-span-2 flex items-end justify-between gap-2 md:col-span-4">
        <span className="text-sm text-slate-600">Total billable: <b>{fmtMoney(total)}</b></span>
        <Button variant="primary" onClick={save}>Save billing</Button>
      </div>
    </div>
  )
}
