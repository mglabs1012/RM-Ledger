import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Eraser, FileText, RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { purgeDeeds, purgeRecords, useExecutions, useLookups } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import type { DeedVersion, Execution } from '../../lib/types'
import { ask, Badge, Button, errMsg } from '../ui'

type TrashedDeed = DeedVersion & { deleted_at: string; executions?: { ref_no: string; borrower_name: string | null } | null }
const DAY = 86_400_000

/** Admin: everything deleted lands here first; restore it, or delete it for good. Plus one-click clean-up. */
export default function Trash() {
  const qc = useQueryClient()
  const L = useLookups()
  const live = useExecutions().data ?? []
  const [busy, setBusy] = useState<string | null>(null)

  const records = useQuery({
    queryKey: ['trash', 'records'],
    queryFn: async () => {
      const { data, error } = await supabase.from('executions').select('id, ref_no, borrower_name, bank_id, deleted_at, updated_by').not('deleted_at', 'is', null).order('deleted_at', { ascending: false })
      if (error) throw error
      return data as Pick<Execution, 'id' | 'ref_no' | 'borrower_name' | 'bank_id' | 'deleted_at' | 'updated_by'>[]
    },
  })
  const deeds = useQuery({
    queryKey: ['trash', 'deeds'],
    queryFn: async () => {
      const { data, error } = await supabase.from('deed_versions').select('*, executions(ref_no, borrower_name)').not('deleted_at', 'is', null).order('deleted_at', { ascending: false })
      if (error) throw error
      return data as TrashedDeed[]
    },
  })
  const oldVersions = useQuery({
    queryKey: ['trash', 'old-versions'],
    queryFn: async () => {
      const { count, error } = await supabase.from('deed_versions').select('id', { count: 'exact', head: true }).eq('is_current', false).is('deleted_at', null)
      if (error) throw error
      return count ?? 0
    },
  })

  // unfinished drafts: no borrower, no bank, no loan account — older than a day
  const emptyDrafts = useMemo(() => live.filter((e) => !e.borrower_name && !e.bank_id && !e.loan_account_no && Date.now() - +new Date(e.created_at) > DAY), [live])
  const R = records.data ?? []
  const D = deeds.data ?? []
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['trash'] })
    qc.invalidateQueries({ queryKey: ['executions'] })
    qc.invalidateQueries({ queryKey: ['deeds'] })
    qc.invalidateQueries({ queryKey: ['deed-flags'] })
  }
  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key)
    try { await fn(); toast.success(done); refresh() } catch (e) { toast.error(errMsg(e)) }
    setBusy(null)
  }

  const restoreRecord = (id: string) => run('r' + id, async () => { const { error } = await supabase.from('executions').update({ deleted_at: null }).eq('id', id); if (error) throw error }, 'Record restored')
  const restoreDeed = (d: TrashedDeed) => run('d' + d.id, async () => {
    // becomes the current deed again if the record has none
    const { count } = await supabase.from('deed_versions').select('id', { count: 'exact', head: true }).eq('execution_id', d.execution_id).eq('is_current', true).is('deleted_at', null)
    const { error } = await supabase.from('deed_versions').update({ deleted_at: null, is_current: !count }).eq('id', d.id)
    if (error) throw error
  }, 'Deed restored')

  async function purgeRecord(r: (typeof R)[number]) {
    if (!(await ask({ title: `Delete ${r.ref_no} for good?`, message: 'The record, its timeline, billing and deed files are deleted permanently. This cannot be undone.', confirmLabel: 'Delete forever', tone: 'danger' }))) return
    run('r' + r.id, () => purgeRecords([r.id]), `${r.ref_no} deleted for good`)
  }
  async function purgeDeed(d: TrashedDeed) {
    if (!(await ask({ title: 'Delete this deed file for good?', message: `${d.file_name} is deleted permanently. This cannot be undone.`, confirmLabel: 'Delete forever', tone: 'danger' }))) return
    run('d' + d.id, () => purgeDeeds([d]), 'Deed file deleted for good')
  }
  async function emptyTrash() {
    const n = R.length + D.length
    if (!n) return
    if (!(await ask({ title: `Empty the trash (${n} item${n === 1 ? '' : 's'})?`, message: `${R.length} record(s) and ${D.length} deed file(s) are deleted permanently, with their files, timeline and billing. This cannot be undone.`, confirmLabel: 'Empty trash', tone: 'danger' }))) return
    run('empty', async () => { await purgeDeeds(D); await purgeRecords(R.map((r) => r.id)) }, 'Trash emptied')
  }
  async function trashDrafts() {
    if (!(await ask({ title: `Move ${emptyDrafts.length} empty draft(s) to the Trash?`, message: 'Records with no borrower, bank or loan account, started more than a day ago. You can restore them from here.', confirmLabel: 'Move to Trash' }))) return
    run('drafts', async () => {
      const ids = emptyDrafts.map((e) => e.id)
      for (let i = 0; i < ids.length; i += 200) { const { error } = await supabase.from('executions').update({ deleted_at: new Date().toISOString() }).in('id', ids.slice(i, i + 200)); if (error) throw error }
    }, 'Empty drafts moved to the Trash')
  }
  async function trashOldVersions() {
    if (!(await ask({ title: `Move ${oldVersions.data} old deed version(s) to the Trash?`, message: 'Only replaced versions. Every record keeps its current deed.', confirmLabel: 'Move to Trash' }))) return
    run('versions', async () => { const { error } = await supabase.from('deed_versions').update({ deleted_at: new Date().toISOString() }).eq('is_current', false).is('deleted_at', null); if (error) throw error }, 'Old deed versions moved to the Trash')
  }

  return (
    <div className="space-y-6">
      <section className="card p-5">
        <div className="mb-4 flex items-center gap-2"><Sparkles size={18} className="text-brand-700" /><h3 className="font-semibold">Clean up</h3></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <CleanTile title="Empty drafts" body="Records started but never filled in (no borrower, bank or loan account), older than a day." count={emptyDrafts.length}
            action={<Button variant="secondary" size="sm" disabled={!emptyDrafts.length} loading={busy === 'drafts'} onClick={trashDrafts}><Eraser size={15} /> Move to Trash</Button>} />
          <CleanTile title="Old deed versions" body="Earlier uploads that a newer final deed replaced. The current deed always stays." count={oldVersions.data ?? 0}
            action={<Button variant="secondary" size="sm" disabled={!oldVersions.data} loading={busy === 'versions'} onClick={trashOldVersions}><Eraser size={15} /> Move to Trash</Button>} />
        </div>
        <p className="mt-3 text-xs text-ink-500">Documents you drop in for automatic reading are never stored, so there's nothing to clear there.</p>
      </section>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 px-5 py-4">
          <Trash2 size={18} className="text-ink-600" /><h3 className="font-semibold">Trash</h3>
          <Badge tone="ink">{R.length + D.length}</Badge>
          <Button variant="danger" size="sm" className="ml-auto" disabled={!R.length && !D.length} loading={busy === 'empty'} onClick={emptyTrash}><Trash2 size={15} /> Empty trash</Button>
        </div>
        {records.isLoading || deeds.isLoading ? <div className="p-6 text-sm text-ink-500">Loading…</div>
          : !R.length && !D.length ? <div className="p-10 text-center text-sm text-ink-500">The trash is empty.</div>
          : <ul className="divide-y divide-ink-100">
              {R.map((r) => (
                <TrashRow key={r.id} icon={<FileText size={16} />} title={<>{r.ref_no} · {r.borrower_name || 'No borrower'}</>}
                  sub={`Record · ${L.bankById[r.bank_id ?? '']?.short_code ?? 'No bank'} · deleted ${fmtDateTime(r.deleted_at)}`}
                  busy={busy === 'r' + r.id} onRestore={() => restoreRecord(r.id)} onPurge={() => purgeRecord(r)} />
              ))}
              {D.map((d) => (
                <TrashRow key={d.id} icon={<FileText size={16} className="text-red-700" />} title={<>{d.file_name}</>}
                  sub={`Deed v${d.version} of ${d.executions?.ref_no ?? 'a deleted record'} · deleted ${fmtDateTime(d.deleted_at)}`}
                  busy={busy === 'd' + d.id} onRestore={() => restoreDeed(d)} onPurge={() => purgeDeed(d)} />
              ))}
            </ul>}
      </section>
    </div>
  )
}

function CleanTile({ title, body, count, action }: { title: string; body: string; count: number; action: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-ink-200 p-4">
      <div className="flex items-center gap-2"><span className="font-medium">{title}</span><Badge tone={count ? 'amber' : 'ink'}>{count}</Badge></div>
      <p className="flex-1 text-sm text-ink-500">{body}</p>
      <div>{action}</div>
    </div>
  )
}

function TrashRow({ icon, title, sub, busy, onRestore, onPurge }: { icon: React.ReactNode; title: React.ReactNode; sub: string; busy: boolean; onRestore: () => void; onPurge: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3 sm:flex-nowrap">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-600">{icon}</span>
      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{title}</div><div className="truncate text-xs text-ink-500">{sub}</div></div>
      <Button size="sm" variant="secondary" disabled={busy} onClick={onRestore}><RotateCcw size={14} /> Restore</Button>
      <Button size="sm" variant="ghost" className="text-red-700" disabled={busy} onClick={onPurge}><Trash2 size={14} /> Delete forever</Button>
    </li>
  )
}
