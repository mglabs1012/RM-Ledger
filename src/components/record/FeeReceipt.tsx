import { DatePicker, Field } from '../ui'
import { fmtMoney } from '../../lib/format'
import { FEE_AMOUNTS, feeSum, type Fees } from '../../lib/types'

/** Government fee receipt of the registered deed (as on the Rajasthan e-Panjiyan receipt). Read from the deed, editable by anyone. */
export default function FeeReceipt({ value, onChange, marked }: { value: Fees; onChange: (v: Fees) => void; marked?: (k: string) => boolean }) {
  const f = value ?? {}
  const set = (k: keyof Fees, v: Fees[keyof Fees]) => onChange({ ...f, [k]: v })
  const sum = feeSum(f)
  const printed = Number(f.total || 0)
  const mismatch = printed > 0 && sum > 0 && Math.abs(printed - sum) > 1
  const num = (k: keyof Fees) => (
    <input type="number" inputMode="decimal" className={'input h-10 tabular-nums' + (marked?.(`fees.${k}`) ? ' suggested' : '')}
      value={(f[k] as number | null | undefined) ?? ''} onChange={(e) => set(k, e.target.value === '' ? null : Number(e.target.value))} />
  )
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {FEE_AMOUNTS.map(([k, l]) => <Field key={k} label={`${l} (₹)`}>{num(k)}</Field>)}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Receipt no"><input className={'input h-10' + (marked?.('fees.receipt_no') ? ' suggested' : '')} value={f.receipt_no ?? ''} onChange={(e) => set('receipt_no', e.target.value || null)} /></Field>
        <Field label="Receipt date"><DatePicker value={f.receipt_date ?? null} onChange={(v) => set('receipt_date', v)} /></Field>
        <Field label="GRN / e-stamp no"><input className={'input h-10' + (marked?.('fees.grn_no') ? ' suggested' : '')} value={f.grn_no ?? ''} onChange={(e) => set('grn_no', e.target.value || null)} /></Field>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-xl bg-ink-50 p-4">
        <div className="w-44">
          <Field label="Total on receipt (₹)">
            <input type="number" inputMode="decimal" className={'input h-10 font-semibold tabular-nums' + (marked?.('fees.total') ? ' suggested' : '')} placeholder={sum ? String(sum) : undefined}
              value={f.total ?? ''} onChange={(e) => set('total', e.target.value === '' ? null : Number(e.target.value))} />
          </Field>
        </div>
        {mismatch ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 pb-1 text-[13px] text-amber-800">
            The lines above add up to {fmtMoney(sum)}.
            <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => set('total', sum)}>Use {fmtMoney(sum)}</button>
          </div>
        ) : <div className="pb-2.5 text-[13px] text-ink-500">{printed ? 'Used for billing.' : 'Leave empty to add up the lines.'}</div>}
      </div>
    </div>
  )
}
