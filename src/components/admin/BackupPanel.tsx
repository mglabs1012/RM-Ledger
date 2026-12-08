import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { DatabaseBackup, Download, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useLookups } from '../../lib/api'
import { buildBackup, readBackup, restoreBackup, saveBlob, type BackupPreview } from '../../lib/backup'
import { fmtDateTime } from '../../lib/format'
import { Button, errMsg, Modal } from '../ui'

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
    if (mode === 'replace' && !confirm('REPLACE will delete all current records, banks and dropdowns, then load the backup. A safety backup downloads first. Continue?')) return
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

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="card space-y-3 p-4">
          <h3 className="flex items-center gap-2 font-semibold"><Download size={16} /> Download full backup</h3>
          <p className="text-sm text-slate-500">One ZIP file with every record, the timeline, billing, banks and dropdowns (<code>data.json</code>), a readable Excel copy (one sheet per bank) and all final deed PDFs.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allVersions} onChange={(e) => setAllVersions(e.target.checked)} /> Include old deed versions (bigger file)</label>
          <Button variant="primary" disabled={!!progress} onClick={download}><DatabaseBackup size={14} /> Download backup</Button>
        </div>
        <div className="card space-y-3 p-4">
          <h3 className="flex items-center gap-2 font-semibold"><Upload size={16} /> Restore from backup</h3>
          <p className="text-sm text-slate-500">Load a backup ZIP made by this app — e.g. after moving to a new Supabase project. Logins are not part of backups; create them again first.</p>
          <input type="file" accept=".zip" className="input" disabled={!!progress}
            onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setPreview(await readBackup(f)) } catch (err) { toast.error(errMsg(err)) } } e.target.value = '' }} />
        </div>
      </div>
      {progress && <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">{progress}</div>}

      <div className="card overflow-x-auto">
        <div className="px-3 py-2 text-sm font-semibold">Backup history</div>
        <table className="w-full text-sm"><tbody>
          {history.map((h) => <tr key={h.id}><td className="td">{fmtDateTime(h.created_at)}</td><td className="td capitalize">{h.type}</td><td className="td">{h.size ? `${(h.size / 1048576).toFixed(1)} MB` : ''}</td><td className="td text-slate-500">{h.note}</td></tr>)}
          {!history.length && <tr><td className="td text-slate-400">No backups yet. The nightly automatic backup appears here once the GitHub Action is set up (see SETUP.md).</td></tr>}
        </tbody></table>
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} title="Restore backup">
        {preview && (
          <div className="space-y-3 text-sm">
            <p>Backup from <b>{fmtDateTime(preview.created_at)}</b></p>
            <ul className="grid grid-cols-2 gap-1 text-slate-600">
              {['executions', 'execution_events', 'banks', 'bank_branches', 'masters', 'execution_billing', 'deed_versions'].map((k) => <li key={k}>{k.replace(/_/g, ' ')}: <b>{preview.counts[k] ?? 0}</b></li>)}
              <li>deed PDFs in file: <b>{preview.deedFiles}</b></li>
            </ul>
            <label className="flex items-start gap-2"><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} /> <span><b>Replace</b> — wipe current data and load the backup exactly (use for a new/empty project).</span></label>
            <label className="flex items-start gap-2"><input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} /> <span><b>Merge</b> — keep current data and add records that are missing.</span></label>
            <div className="flex justify-end gap-2"><Button onClick={() => setPreview(null)}>Cancel</Button><Button variant="primary" disabled={!!progress} onClick={restore}>Restore</Button></div>
          </div>
        )}
      </Modal>
    </div>
  )
}
