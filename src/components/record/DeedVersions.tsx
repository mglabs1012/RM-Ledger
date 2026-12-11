import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Eye, FileText, Sparkles, Trash2 } from 'lucide-react'
import { deleteDeed, openDeed, uploadDeed, useDeeds, type Lookups } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { cn, fmtDateTime } from '../../lib/format'
import { ask, Button, DropZone, errMsg, Select } from '../ui'

export default function DeedVersions({ executionId, L, onAutofill }: { executionId?: string; L: Lookups; onAutofill: (f: File) => void }) {
  const { role, viewAs } = useAuth()
  const qc = useQueryClient()
  const { data: versions = [] } = useDeeds(executionId)
  const reasons = L.kind('version_reason')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const defaultReason = versions.length ? (reasons.find((r) => r.label.startsWith('Corrected'))?.label ?? '') : (reasons[0]?.label ?? 'First upload')

  async function upload(f: File | undefined) {
    if (!f || !executionId) return
    if (f.type && f.type !== 'application/pdf') return toast.error('Only PDF files can be uploaded as the final deed')
    setBusy(true)
    try {
      await uploadDeed(executionId, f, reason || defaultReason, viewAs?.id ?? null)
      toast.success('Final deed uploaded', { action: { label: 'Auto-fill registration details', onClick: () => onAutofill(f) } })
      qc.invalidateQueries({ queryKey: ['deeds', executionId] })
      qc.invalidateQueries({ queryKey: ['deed-flags'] })
    } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }

  async function remove(id: string) {
    const d = versions.find((v) => v.id === id)
    if (!d) return
    const ok = await ask({ title: `Delete deed v${d.version}?`, message: <><b>{d.file_name}</b> will be deleted permanently. This cannot be undone.</>, confirmLabel: 'Delete permanently', tone: 'danger' })
    if (!ok) return
    try { await deleteDeed(d); qc.invalidateQueries({ queryKey: ['deeds', executionId] }); qc.invalidateQueries({ queryKey: ['deed-flags'] }) }
    catch (e) { toast.error(errMsg(e)) }
  }

  if (!executionId) return <p className="text-sm text-ink-400">Save the record first, then upload the final deed PDF.</p>

  return (
    <div className="space-y-4">
      {versions.length > 0 && (
        <ul className="space-y-2">
          {versions.map((v) => (
            <li key={v.id} className={cn('flex flex-wrap items-center gap-3 rounded-2xl border p-3 transition-colors sm:flex-nowrap',
              v.is_current ? 'border-brand-200 bg-gradient-to-r from-pink-50/70 to-violet-50/70' : 'border-ink-100 bg-white')}>
              <span className={cn('relative flex size-10 shrink-0 items-center justify-center rounded-xl', v.is_current ? 'bg-brand-gradient text-white shadow-glow' : 'bg-ink-100 text-ink-400')}>
                <FileText size={18} />
                <span className="absolute -bottom-1 -right-1 rounded-md bg-white px-1 text-[9px] font-extrabold text-ink-700 shadow-sm ring-1 ring-ink-200">v{v.version}</span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-ink-800">{v.file_name}</span>
                  {v.is_current && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 ring-1 ring-inset ring-emerald-200">Current</span>}
                </div>
                <div className="truncate text-[11px] text-ink-400">{v.reason} · {L.profileById[v.uploaded_by ?? '']?.full_name} · {fmtDateTime(v.uploaded_at)} · {((v.size ?? 0) / 1048576).toFixed(1)} MB</div>
              </div>
              <div className="flex gap-1.5">
                <Button size="sm" onClick={() => openDeed(v.path).catch((e) => toast.error(errMsg(e)))}><Eye size={14} /> View</Button>
                {role === 'admin' && (!v.is_current || versions.length === 1) && (
                  <Button size="icon-sm" variant="danger" onClick={() => remove(v.id)} title="Delete this version"><Trash2 size={14} /></Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_240px]">
        <DropZone accept="application/pdf" onFiles={(f) => upload(f[0])} disabled={busy} compact
          title={busy ? 'Uploading…' : versions.length ? `Drop the corrected PDF to add v${versions[0].version + 1}` : 'Drop the final deed PDF here'}
          hint="PDF only, up to 15 MB. Older versions are kept." />
        <div className="space-y-3">
          <div>
            <span className="label">{versions.length ? 'Reason for the new version' : 'Upload reason'}</span>
            <Select value={reason || defaultReason} onChange={setReason} options={reasons.map((r) => ({ value: r.label, label: r.label }))} />
          </div>
          {versions.length > 0 && L.settings?.autofill_enabled && (
            <Button variant="soft" className="w-full justify-center" onClick={async () => {
              try {
                const { data } = await supabase.storage.from('final-deeds').download(versions[0].path)
                if (data) onAutofill(new File([data], versions[0].file_name, { type: 'application/pdf' }))
              } catch (e) { toast.error(errMsg(e)) }
            }}><Sparkles size={15} /> Read registration details</Button>
          )}
          <p className="text-[11px] text-ink-400">Only the admin can delete old versions.</p>
        </div>
      </div>
    </div>
  )
}
