import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { DatabaseBackup, Download, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useLookups } from '../../lib/api'
import { buildBackup, readBackup, restoreBackup, saveBlob, type BackupPreview } from '../../lib/backup'
import { fmtDateTime } from '../../lib/format'
import { ask, Badge, Button, DropZone, Empty, errMsg, Modal, Switch } from '../ui'

export default function BackupPanel() {
  const L = useLookups()
  const { profile } = useAuth()
  const qc = useQueryClient()
  const [allVersions, setAllVersions] = useState(false)
  const [progress, setProgress] = useState('')
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('replace')
  const [history, setHistory] = useState<{ id: string; type: string; size: number | null; note: string | null; created_at: string }[]>([])

  const loadHistory = () => supabase.from('backups').select('*').order('created_at', { ascending: false }).limit(20).then(({ data }) => setHistory(data ?? []))
  useEffect(() => { loadHistory() }, [])

  async function download() {
    try {
      const { blob, name } = await buildBackup(L, allVersions, setProgress)
      saveBlob(blob, name)
      toast.success(`Backup downloaded (${(blob.size / 1048576).toFixed(1)} MB)`)
      loadHistory()
    } catch (e) { toast.error(errMsg(e)) }
    setProgress('')
  }

  async function restore() {
    if (!preview || !profile) return
    try {
      setProgress('Taking safety backup first…')
      const safety = await buildBackup(L, false, setProgress, 'restore')
      saveBlob(safety.blob, safety.name.replace('Backup', 'SAFETY-before-restore'))
      const res = await restoreBackup(preview, mode, L, profile.id, setProgress)
      toast.success(`Restore done: ${res.executions ?? 0} records, ${res.execution_events ?? 0} timeline entries`)
      setPreview(null)
      qc.invalidateQueries()
      loadHistory()
    } catch (e) { toast.error(errMsg(e)) }
    setProgress('')
  }

  async function confirmRestore() {
    if (mode === 'replace') {
      const ok = await ask({
        title: 'Replace everything with this backup?', tone: 'danger', confirmLabel: 'Replace all data',
        message: 'All current records, banks and dropdowns are deleted, then the backup is loaded. A safety backup downloads first.',
      })
      if (!ok) return
    }
    restore()
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="card flex flex-col gap-4 p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow"><Download size={18} /></span>
            <div><h3 className="text-[15px] font-bold">Download full backup</h3><p className="text-xs text-ink-500">One ZIP file you can keep anywhere</p></div>
          </div>
          <p className="text-sm leading-relaxed text-ink-600">Every record, the timeline, billing, banks and dropdowns (<code className="rounded bg-ink-100 px-1 text-xs">data.json</code>), a readable Excel copy (one sheet per bank) and all final deed PDFs.</p>
          <Switch checked={allVersions} onChange={setAllVersions} label="Include old deed versions" hint="Makes the file bigger" />
          <Button variant="primary" className="mt-auto self-start" disabled={!!progress} onClick={download}><DatabaseBackup size={16} /> Download backup</Button>
        </div>
        <div className="card flex flex-col gap-4 p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 to-violet-100 text-brand-600 ring-1 ring-inset ring-brand-200/60"><Upload size={18} /></span>
            <div><h3 className="text-[15px] font-bold">Restore from backup</h3><p className="text-xs text-ink-500">For example after moving to a new Supabase project</p></div>
          </div>
          <DropZone accept=".zip" compact disabled={!!progress} title="Drop a backup ZIP made by this app" hint="Logins are not part of backups. Create them again first."
            onFiles={async (fs) => { try { setPreview(await readBackup(fs[0])) } catch (err) { toast.error(errMsg(err)) } }} />
        </div>
      </div>
      {progress && (
        <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-gradient-to-r from-pink-50 to-violet-50 px-4 py-3 text-sm font-medium text-brand-800 animate-scale-in">
          <span className="size-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />{progress}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="border-b border-ink-100 px-4 py-3 text-[15px] font-bold">Backup history</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm"><tbody>
            {history.map((h) => (
              <tr key={h.id} className="row-hover">
                <td className="td whitespace-nowrap">{fmtDateTime(h.created_at)}</td>
                <td className="td"><Badge tone={h.type === 'auto' ? 'brand' : 'ink'} className="capitalize">{h.type}</Badge></td>
                <td className="td whitespace-nowrap tabular-nums">{h.size ? `${(h.size / 1048576).toFixed(1)} MB` : ''}</td>
                <td className="td text-ink-500">{h.note}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
        {!history.length && <Empty icon={DatabaseBackup} title="No backups yet">The nightly automatic backup appears here once the GitHub Action runs.</Empty>}
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} title="Restore backup" icon={Upload}
        description={preview ? <>Backup from <b>{fmtDateTime(preview.created_at)}</b></> : undefined}
        footer={<><Button onClick={() => setPreview(null)}>Cancel</Button><Button variant={mode === 'replace' ? 'danger-solid' : 'primary'} loading={!!progress} onClick={confirmRestore}>Restore</Button></>}>
        {preview && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-2">
              {['executions', 'execution_events', 'banks', 'bank_branches', 'masters', 'execution_billing', 'deed_versions'].map((k) => (
                <div key={k} className="rounded-xl bg-ink-50 px-3 py-2"><div className="text-[11px] capitalize text-ink-500">{k.replace(/_/g, ' ')}</div><div className="font-bold tabular-nums">{preview.counts[k] ?? 0}</div></div>
              ))}
              <div className="rounded-xl bg-ink-50 px-3 py-2"><div className="text-[11px] text-ink-500">deed PDFs in file</div><div className="font-bold tabular-nums">{preview.deedFiles}</div></div>
            </div>
            {([['replace', 'Replace', 'Wipe current data and load the backup exactly. Use for a new or empty project.'], ['merge', 'Merge', 'Keep current data and add the records that are missing.']] as const).map(([k, t, d]) => (
              <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-all ${mode === k ? 'border-brand-300 bg-brand-50/60 ring-4 ring-brand-500/10' : 'border-ink-200 hover:border-ink-300'}`}>
                <input type="radio" className="mt-0.5" checked={mode === k} onChange={() => setMode(k)} />
                <span><b className="text-ink-900">{t}</b><span className="block text-xs text-ink-500">{d}</span></span>
              </label>
            ))}
          </div>
        )}
      </Modal>
    </div>
  )
}
