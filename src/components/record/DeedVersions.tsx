import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Eye, FileUp, Sparkles, Trash2 } from 'lucide-react'
import { deleteDeed, openDeed, uploadDeed, useDeeds, type Lookups } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { fmtDateTime } from '../../lib/format'
import { Button, errMsg } from '../ui'

export default function DeedVersions({ executionId, L, onAutofill }: { executionId?: string; L: Lookups; onAutofill: (f: File) => void }) {
  const { role, viewAs } = useAuth()
  const qc = useQueryClient()
  const { data: versions = [] } = useDeeds(executionId)
  const reasons = L.kind('version_reason')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const defaultReason = versions.length ? (reasons.find((r) => r.label.startsWith('Corrected'))?.label ?? '') : (reasons[0]?.label ?? 'First upload')

  async function upload(f: File | undefined) {
    if (!f || !executionId) return
    setBusy(true)
    try {
      await uploadDeed(executionId, f, reason || defaultReason, viewAs?.id ?? null)
      toast.success('Final deed uploaded', { action: { label: 'Auto-fill registration details', onClick: () => onAutofill(f) } })
      qc.invalidateQueries({ queryKey: ['deeds', executionId] })
      qc.invalidateQueries({ queryKey: ['deed-flags'] })
    } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function remove(id: string) {
    const d = versions.find((v) => v.id === id)
    if (!d || !confirm(`Delete deed v${d.version} (${d.file_name}) permanently? This cannot be undone.`)) return
    try { await deleteDeed(d); qc.invalidateQueries({ queryKey: ['deeds', executionId] }); qc.invalidateQueries({ queryKey: ['deed-flags'] }) }
    catch (e) { toast.error(errMsg(e)) }
  }

  if (!executionId) return <p className="text-sm text-slate-400">Save the record first, then upload the final deed PDF.</p>

  return (
    <div className="space-y-3">
      {versions.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${v.is_current ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>v{v.version}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{v.file_name}</div>
                <div className="text-xs text-slate-400">{v.reason} · {L.profileById[v.uploaded_by ?? '']?.full_name} · {fmtDateTime(v.uploaded_at)} · {((v.size ?? 0) / 1048576).toFixed(1)} MB</div>
              </div>
              <Button size="sm" onClick={() => openDeed(v.path).catch((e) => toast.error(errMsg(e)))}><Eye size={13} /> View</Button>
              {role === 'admin' && !v.is_current && <Button size="sm" variant="danger" onClick={() => remove(v.id)}><Trash2 size={13} /></Button>}
              {role === 'admin' && v.is_current && versions.length === 1 && <Button size="sm" variant="danger" onClick={() => remove(v.id)}><Trash2 size={13} /></Button>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1">
          <span className="label">{versions.length ? 'Reason for new version' : 'Upload'}</span>
          <select className="input" value={reason || defaultReason} onChange={(e) => setReason(e.target.value)}>
            {reasons.map((r) => <option key={r.id}>{r.label}</option>)}
          </select>
        </label>
        <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        <Button variant="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
          <FileUp size={14} /> {busy ? 'Uploading…' : versions.length ? `Upload v${versions[0].version + 1}` : 'Upload final deed PDF'}
        </Button>
        {versions.length > 0 && L.settings?.autofill_enabled && (
          <Button onClick={async () => {
            try {
              const { data } = await supabase.storage.from('final-deeds').download(versions[0].path)
              if (data) onAutofill(new File([data], versions[0].file_name, { type: 'application/pdf' }))
            } catch (e) { toast.error(errMsg(e)) }
          }}><Sparkles size={14} /> Read registration details</Button>
        )}
      </div>
      <p className="text-xs text-slate-400">PDF only, up to 15 MB. Older versions are kept; only the admin can delete them.</p>
    </div>
  )
}
