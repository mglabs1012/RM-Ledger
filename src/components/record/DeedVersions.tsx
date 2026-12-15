import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Eye, FileText, Trash2 } from 'lucide-react'
import { deleteDeed, openDeed, uploadDeed, useDeeds, type Lookups } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { cn, fmtDateTime, fmtMoney } from '../../lib/format'
import type { Execution } from '../../lib/types'
import { isPdf } from '../../lib/paperPages'
import { readDeed } from './autofill'
import { ask, Badge, Button, DropZone, errMsg, Select } from '../ui'

export default function DeedVersions({ executionId, L, onRead }: { executionId?: string; L: Lookups; onRead?: (v: Partial<Execution>) => void }) {
  const { role } = useAuth()
  const qc = useQueryClient()
  const { data: versions = [] } = useDeeds(executionId)
  const reasons = L.kind('version_reason')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const defaultReason = versions.length ? (reasons.find((r) => r.label.startsWith('Corrected'))?.label ?? reasons[0]?.label ?? 'Corrected copy') : (reasons[0]?.label ?? 'First upload')

  async function upload(f: File | undefined) {
    if (!f || !executionId) return
    if (!isPdf(f)) return toast.error('Only PDF files can be uploaded as the final deed')
    setBusy(true)
    try {
      await uploadDeed(executionId, f, reason || defaultReason)
      setReason('')
      qc.invalidateQueries({ queryKey: ['deeds', executionId] })
      qc.invalidateQueries({ queryKey: ['deed-flags'] })
    } catch (e) { setBusy(false); return void toast.error('Deed not uploaded', { description: errMsg(e) }) }
    setBusy(false)
    if (!onRead) return void toast.success('Final deed uploaded')
    // read stamp duty, registration fee and registration details from the deed for billing
    const id = toast.loading('Deed uploaded', { description: 'Reading the fees for billing…' })
    setReading(true)
    try {
      const v = await readDeed(f, L, (s) => toast.loading('Deed uploaded', { id, description: s.phase === 'prepare' ? `Preparing page ${Math.min(s.done + 1, s.total)} of ${s.total}…` : 'Reading the fees for billing…' }))
      if (Object.keys(v).length) {
        onRead(v)
        const fees = [v.stamp_duty && `stamp duty ${fmtMoney(v.stamp_duty)}`, v.registration_fee && `registration fee ${fmtMoney(v.registration_fee)}`].filter(Boolean).join(', ')
        toast.success(fees ? 'Fees read from the deed' : 'Registration details read from the deed', { id, duration: 8000, description: `${fees ? fees + '. ' : ''}Check them, then save the record.` })
      } else toast.success('Deed uploaded', { id, description: 'No fees were found in it. Enter them by hand.' })
    } catch (e) { toast.warning('Deed uploaded, but not read', { id, duration: 8000, description: `${errMsg(e)} Enter the fees by hand.` }) }
    setReading(false)
  }

  async function remove(id: string) {
    const d = versions.find((v) => v.id === id)
    if (!d) return
    const ok = await ask({ title: `Delete deed v${d.version}?`, message: <><b>{d.file_name}</b> moves to the Trash. You can restore it from Admin → Trash until the trash is emptied.</>, confirmLabel: 'Move to Trash', tone: 'danger' })
    if (!ok) return
    try { await deleteDeed(d); qc.invalidateQueries({ queryKey: ['deeds', executionId] }); qc.invalidateQueries({ queryKey: ['deed-flags'] }) }
    catch (e) { toast.error(errMsg(e)) }
  }

  if (!executionId) return <p className="text-sm text-ink-500">Save the record first, then upload the executed deed PDF.</p>

  return (
    <div className="space-y-4">
      {versions.length > 0 && (
        <ul className="overflow-hidden rounded-xl border border-ink-200">
          {versions.map((v) => (
            <li key={v.id} className={cn('flex flex-wrap items-center gap-3 px-3 py-2.5 sm:flex-nowrap [&+&]:border-t [&+&]:border-ink-100', v.is_current ? 'bg-white' : 'bg-ink-50/60')}>
              <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', v.is_current ? 'bg-red-50 text-red-700' : 'bg-ink-100 text-ink-400')}>
                <FileText size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-ink-900">{v.file_name}</span>
                  <Badge>v{v.version}</Badge>
                  {v.is_current && <Badge tone="emerald">Current</Badge>}
                </div>
                <div className="truncate text-xs text-ink-500">{v.reason} · {L.profileById[v.uploaded_by ?? '']?.full_name} · {fmtDateTime(v.uploaded_at)} · {((v.size ?? 0) / 1048576).toFixed(1)} MB</div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => openDeed(v.path).catch((e) => toast.error(errMsg(e)))}><Eye size={15} /> View</Button>
                {role === 'admin' && (!v.is_current || versions.length === 1) && (
                  <Button size="icon-sm" variant="ghost" className="text-ink-400 hover:text-red-600" onClick={() => remove(v.id)} title="Delete this version"><Trash2 size={15} /></Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
        <DropZone accept="application/pdf" onFiles={(f) => upload(f[0])} disabled={busy} compact
          title={busy ? 'Uploading…' : reading ? 'Reading fees from the deed…' : versions.length ? `Drop a corrected PDF to add v${versions[0].version + 1}` : 'Drop the executed deed PDF'}
          hint="PDF only, up to 15 MB. Older versions are kept." />
        {versions.length > 0 && (
          <div>
            <span className="label">Reason for the new version</span>
            <Select value={reason || defaultReason} onChange={setReason} options={reasons.map((r) => ({ value: r.label, label: r.label }))} />
            <p className="mt-2 text-xs text-ink-500">Only the admin can delete old versions.</p>
          </div>
        )}
      </div>
    </div>
  )
}
