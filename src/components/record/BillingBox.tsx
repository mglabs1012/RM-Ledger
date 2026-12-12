import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Save } from 'lucide-react'
import { saveBilling, useBilling } from '../../lib/api'
import { fmtMoney } from '../../lib/format'
import type { Billing } from '../../lib/types'
import { Button, DatePicker, errMsg, Field, Switch } from '../ui'

const EXP = [['conveyance', 'Conveyance'], ['certified_copy', 'Certified copy'], ['misc', 'Misc']] as const

/** Admin billing. Government fees come from the record's fee receipt (read from the deed); only our own charges are typed here. */
export default function BillingBox({ executionId, defaultFee, govFees }: { executionId: string; defaultFee: number; govFees: number }) {
  const qc = useQueryClient()
  const existing = useBilling(true).data?.[executionId]
  const blank: Billing = { execution_id: executionId, professional_fee: defaultFee, expenses: {}, invoice_no: null, invoice_date: null, billed: false, payment_received: false, amount_received: null, payment_date: null, payment_ref: null }
  const [b, setB] = useState<Billing>(existing ?? blank)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (existing) setB(existing) }, [existing])
  const set = <K extends keyof Billing>(k: K, v: Billing[K]) => setB((x) => ({ ...x, [k]: v }))
  // government fees are kept on the fee receipt; stored here too so invoices and reports have them
  const own = EXP.reduce((s, [k]) => s + Number(b.expenses?.[k] || 0), 0)
  const total = Number(b.professional_fee || 0) + govFees + own

  async function save() {
    setBusy(true)
    try { await saveBilling({ ...b, expenses: { ...b.expenses, government_fees: govFees } }); toast.success('Billing saved'); qc.invalidateQueries({ queryKey: ['billing'] }) }
    catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }

  const num = (v: number | null | undefined, on: (n: number | null) => void) => (
    <input type="number" inputMode="decimal" className="input h-10" value={v ?? ''} onChange={(e) => on(e.target.value === '' ? null : Number(e.target.value))} />
  )

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Field label="Professional fee (₹)">{num(b.professional_fee, (n) => set('professional_fee', n ?? 0))}</Field>
        <Field label="Government fees (₹)" hint="From the fee receipt above">
          <div className="input flex h-10 items-center bg-ink-50 tabular-nums text-ink-700">{fmtMoney(govFees) || '₹0'}</div>
        </Field>
        {EXP.map(([k, l]) => <Field key={k} label={`${l} (₹)`}>{num(b.expenses?.[k], (n) => set('expenses', { ...b.expenses, [k]: n ?? 0 }))}</Field>)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Invoice no"><input className="input h-10" value={b.invoice_no ?? ''} onChange={(e) => set('invoice_no', e.target.value || null)} /></Field>
        <Field label="Invoice date"><DatePicker value={b.invoice_date} onChange={(v) => set('invoice_date', v)} /></Field>
        <div className="flex items-end pb-1"><Switch checked={b.billed} onChange={(v) => set('billed', v)} label="Billed" /></div>
        <div className="flex items-end pb-1"><Switch checked={b.payment_received} onChange={(v) => set('payment_received', v)} label="Payment received" /></div>
        <Field label="Amount received (₹)">{num(b.amount_received, (n) => set('amount_received', n))}</Field>
        <Field label="Payment date"><DatePicker value={b.payment_date} onChange={(v) => set('payment_date', v)} /></Field>
        <Field label="Payment ref / UTR" className="sm:col-span-2"><input className="input h-10" value={b.payment_ref ?? ''} onChange={(e) => set('payment_ref', e.target.value || null)} /></Field>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-ink-200 bg-ink-50 p-4 sm:flex-row sm:items-center">
        <div>
          <div className="text-xs text-ink-500">Total billable</div>
          <div className="text-2xl font-semibold tabular-nums text-ink-900">{fmtMoney(total) || '₹0'}</div>
        </div>
        <Button variant="primary" className="sm:ml-auto" loading={busy} onClick={save}><Save size={15} /> Save billing</Button>
      </div>
    </div>
  )
}
