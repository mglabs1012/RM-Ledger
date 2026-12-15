import JSZip from 'jszip'
import { fetchAll, supabase } from './supabase'
import type { Lookups } from './api'
import { DEFAULT_MIS, fmtDateTime, today } from './format'
import { toRows, workbookBytes } from './excel'
import type { Bank, Branch, DeedVersion, ExecEvent, Execution, Master } from './types'

export const BACKUP_TABLES = ['settings', 'banks', 'bank_branches', 'masters', 'imports', 'executions', 'execution_events', 'deed_versions', 'execution_billing', 'profiles', 'backups'] as const
type Tables = Record<(typeof BACKUP_TABLES)[number], Record<string, unknown>[]>

type Progress = (msg: string) => void

async function readTable(t: string) {
  return fetchAll<Record<string, unknown>>((a, b) => supabase.from(t).select('*').order(t === 'execution_billing' ? 'execution_id' : 'id').range(a, b))
}

/** Build the one-file backup: data.json (restorable) + ledger.xlsx (readable) + deeds/ (PDFs). */
export async function buildBackup(L: Lookups, allVersions: boolean, progress: Progress, note = 'manual'): Promise<{ blob: Blob; name: string }> {
  const zip = new JSZip()
  const tables = {} as Tables
  for (const t of BACKUP_TABLES) { progress(`Reading ${t}…`); tables[t] = await readTable(t) }

  zip.file('data.json', JSON.stringify({ app: 'rm-ledger', version: 1, created_at: new Date().toISOString(), tables }))

  progress('Building Excel…')
  const ex = tables.executions as unknown as Execution[]
  const live = ex.filter((e) => !e.deleted_at)
  const keys = [...DEFAULT_MIS, 'deed_type', 'bank_case_no', 'plot_khasra_no', 'property_address', 'district', 'book_no', 'volume_no', 'pages', 'stamp_duty', 'registration_fee', 'witnesses', 'certified_copy_status', 'delivered_to_bank_date', 'updated_at']
  const sheets = [
    { name: 'All banks', rows: toRows(live, keys, L) },
    ...L.banks.filter((b) => live.some((e) => e.bank_id === b.id)).map((b) => ({ name: b.short_code, rows: toRows(live.filter((e) => e.bank_id === b.id), keys, L) })),
    { name: 'Timeline', rows: (tables.execution_events as unknown as ExecEvent[]).map((ev) => ({
      Ref: ex.find((e) => e.id === ev.execution_id)?.ref_no ?? '', When: fmtDateTime(ev.created_at), Who: L.profileById[ev.actor ?? '']?.full_name ?? '', Type: ev.type, Message: ev.message ?? '' })) },
    { name: 'Billing', rows: tables.execution_billing.map((b) => ({ Ref: ex.find((e) => e.id === b.execution_id)?.ref_no ?? '', ...b, expenses: JSON.stringify(b.expenses) })) },
    { name: 'Users', rows: tables.profiles.map((p) => ({ Name: p.full_name, Username: p.username, Role: p.role, Active: p.active })) },
  ]
  zip.file('ledger.xlsx', workbookBytes(sheets))

  const deeds = (tables.deed_versions as unknown as DeedVersion[]).filter((d) => allVersions || d.is_current)
  let i = 0
  for (const d of deeds) {
    progress(`Downloading deed ${++i} of ${deeds.length}…`)
    const { data, error } = await supabase.storage.from('final-deeds').download(d.path)
    if (!error && data) zip.file(`deeds/${d.path}`, data)
  }
  zip.file('README.txt', `RM Ledger backup ${new Date().toLocaleString()}\n\ndata.json  - all data (used by Admin → Backup → Restore)\nledger.xlsx - readable copy: one sheet per bank, timeline, billing, users\ndeeds/      - final deed PDFs (${allVersions ? 'all versions' : 'current versions only'})\n`)

  progress('Compressing…')
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  await supabase.from('backups').insert({ type: note === 'restore' ? 'restore' : 'manual', size: blob.size, note: note === 'restore' ? 'Safety copy before restore' : (allVersions ? 'All deed versions' : 'Current deeds') })
  return { blob, name: `RM-Ledger-Backup-${today()}.zip` }
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export interface BackupPreview { created_at: string; counts: Record<string, number>; deedFiles: number; zip: JSZip; tables: Tables }

export async function readBackup(file: File): Promise<BackupPreview> {
  const zip = await JSZip.loadAsync(file)
  const dataFile = zip.file('data.json')
  if (!dataFile) throw new Error('Not an RM Ledger backup (data.json missing)')
  const data = JSON.parse(await dataFile.async('string'))
  if (data.app !== 'rm-ledger') throw new Error('Not an RM Ledger backup')
  const tables = data.tables as Tables
  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]))
  return { created_at: data.created_at, counts, deedFiles: Object.keys(zip.files).filter((n) => n.startsWith('deeds/') && !zip.files[n].dir).length, zip, tables }
}

/** Restore a backup. replace = wipe ledger data first; merge = add what is missing. */
export async function restoreBackup(p: BackupPreview, mode: 'merge' | 'replace', L: Lookups, meId: string, progress: Progress) {
  const t = structuredClone(p.tables) as Tables
  const known = new Set(L.profiles.map((x) => x.id))
  const fixUser = (v: unknown, fallback: string | null = null) => (typeof v === 'string' && known.has(v) ? v : fallback)

  // Merge: point backup references at matching existing banks / branches / dropdowns (seeded ids differ per project)
  if (mode === 'merge') {
    const bankMap = new Map<string, string>(), branchMap = new Map<string, string>(), masterMap = new Map<string, string>()
    for (const b of t.banks as unknown as Bank[]) { const m = L.banks.find((x) => x.name === b.name); if (m) bankMap.set(b.id, m.id) }
    for (const b of t.bank_branches as unknown as Branch[]) {
      const bank = bankMap.get(b.bank_id) ?? b.bank_id
      const m = L.branches.find((x) => x.bank_id === bank && x.name === b.name)
      if (m) branchMap.set(b.id, m.id); else b.bank_id = bank
    }
    for (const m of t.masters as unknown as Master[]) { const x = L.masters.find((y) => y.kind === m.kind && y.label === m.label); if (x) masterMap.set(m.id, x.id) }
    t.banks = t.banks.filter((b) => !bankMap.has(b.id as string))
    t.bank_branches = t.bank_branches.filter((b) => !branchMap.has(b.id as string))
    t.masters = t.masters.filter((m) => !masterMap.has(m.id as string))
    const mm = (v: unknown) => (typeof v === 'string' ? masterMap.get(v) ?? v : v)
    for (const e of t.executions as unknown as Execution[]) {
      e.bank_id = e.bank_id ? bankMap.get(e.bank_id) ?? e.bank_id : null
      e.branch_id = e.branch_id ? branchMap.get(e.branch_id) ?? e.branch_id : null
      e.sro_id = mm(e.sro_id) as string | null; e.deed_type_id = mm(e.deed_type_id) as string | null; e.property_type_id = mm(e.property_type_id) as string | null
      e.issue_ids = (e.issue_ids ?? []).map((x) => mm(x) as string)
    }
    for (const i of t.imports) i.bank_id = i.bank_id ? bankMap.get(i.bank_id as string) ?? i.bank_id : null
  }

  // Users can't be restored (logins live in Supabase Auth) — unknown ones become blank / you
  for (const e of t.executions) { e.assigned_to = fixUser(e.assigned_to, meId); e.created_by = fixUser(e.created_by, meId); e.updated_by = fixUser(e.updated_by, meId); e.acting_as = fixUser(e.acting_as) }
  for (const e of t.execution_events) { e.actor = fixUser(e.actor); e.acting_as = fixUser(e.acting_as) }
  for (const d of t.deed_versions) { d.uploaded_by = fixUser(d.uploaded_by); d.acting_as = fixUser(d.acting_as) }
  for (const i of t.imports) i.created_by = fixUser(i.created_by)

  if (mode === 'replace') { progress('Clearing current data…'); const r = await supabase.rpc('admin_restore_wipe'); if (r.error) throw r.error }

  const order = ['settings', 'banks', 'bank_branches', 'masters', 'imports', 'executions', 'execution_events', 'deed_versions', 'execution_billing'] as const
  const result: Record<string, number> = {}
  for (const tbl of order) {
    const rows = t[tbl] ?? []
    result[tbl] = 0
    for (let i = 0; i < rows.length; i += 300) {
      progress(`Restoring ${tbl} ${Math.min(i + 300, rows.length)}/${rows.length}…`)
      const { data, error } = await supabase.rpc('admin_restore_rows', { tbl, rows: rows.slice(i, i + 300), merge: mode === 'merge' })
      if (error) throw new Error(`${tbl}: ${error.message}`)
      result[tbl] += Number(data ?? 0)
    }
  }

  const files = Object.keys(p.zip.files).filter((n) => n.startsWith('deeds/') && !p.zip.files[n].dir)
  let k = 0
  for (const n of files) {
    progress(`Uploading deed ${++k}/${files.length}…`)
    const blob = await p.zip.files[n].async('blob')
    await supabase.storage.from('final-deeds').upload(n.slice('deeds/'.length), blob, { contentType: 'application/pdf', upsert: true })
  }
  const fin = await supabase.rpc('admin_restore_finish'); if (fin.error) throw fin.error
  await supabase.from('backups').insert({ type: 'restore', note: `${mode} from backup of ${p.created_at.slice(0, 10)}` })
  return result
}
