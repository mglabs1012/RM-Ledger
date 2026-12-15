import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { refreshLists } from '../lib/live'
import { Building2, DatabaseBackup, Trash2, FileSpreadsheet, ListChecks, Save, ScanText, Settings2, Users as UsersIcon, type LucideIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useSettings } from '../lib/api'
import { useReadStats } from '../lib/readStats'
import { fieldLabel } from '../components/record/autofill'
import type { Settings as SettingsT } from '../lib/types'
import { Button, errMsg, Field, PageHeader, Segmented, Spinner, Tabs } from '../components/ui'
import Users from '../components/admin/Users'
import Banks from '../components/admin/Banks'
import Dropdowns from '../components/admin/Dropdowns'
import ImportWizard from '../components/admin/ImportWizard'
import BackupPanel from '../components/admin/BackupPanel'
import Trash from '../components/admin/Trash'

type Tab = 'users' | 'banks' | 'dropdowns' | 'import' | 'backup' | 'trash' | 'settings'
const TABS: { key: Tab; label: string; icon: LucideIcon; hint: string }[] = [
  { key: 'users', label: 'Team', icon: UsersIcon, hint: 'Logins and passwords for your staff' },
  { key: 'banks', label: 'Banks', icon: Building2, hint: 'Banks, NBFCs and their branches' },
  { key: 'dropdowns', label: 'Lists', icon: ListChecks, hint: 'Hold reasons, ready-made remarks, SRO offices and other choices' },
  { key: 'import', label: 'Import', icon: FileSpreadsheet, hint: 'Bring in records from a bank Excel sheet' },
  { key: 'backup', label: 'Backup', icon: DatabaseBackup, hint: 'Download a copy or restore one' },
  { key: 'trash', label: 'Trash', icon: Trash2, hint: 'Restore deleted records, or delete them for good' },
  { key: 'settings', label: 'Settings', icon: Settings2, hint: 'Firm details and document reading' },
]

export default function Admin() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab') === 'lists' ? 'dropdowns' : params.get('tab')
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : 'users'
  const cur = TABS.find((t) => t.key === tab) ?? TABS[0]
  return (
    <div className="space-y-5">
      <PageHeader title="Admin" subtitle={cur.hint} />
      <Tabs tabs={TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon }))} value={tab} onChange={(t) => setParams({ tab: t })} />
      <div key={tab} className="min-w-0 animate-fade-in">
        {tab === 'users' && <Users />}
        {tab === 'banks' && <Banks />}
        {tab === 'dropdowns' && <Dropdowns />}
        {tab === 'import' && <ImportWizard />}
        {tab === 'backup' && <BackupPanel />}
        {tab === 'trash' && <Trash />}
        {tab === 'settings' && <SettingsForm />}
      </div>
    </div>
  )
}

function SettingsForm() {
  const { data } = useSettings()
  const qc = useQueryClient()
  const [s, setS] = useState<SettingsT | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setS(data) }, [data])
  if (!s) return <Spinner />
  const set = <K extends keyof SettingsT>(k: K, v: SettingsT[K]) => setS({ ...s, [k]: v })

  async function save() {
    setBusy(true)
    const { id: _id, ...rest } = s!
    // reading documents is part of the app now, so it always stays on
    const r = await supabase.from('settings').update({ ...rest, autofill_enabled: true, updated_at: new Date().toISOString() }).eq('id', 1)
    setBusy(false)
    if (r.error) toast.error('Settings not saved', { description: errMsg(r.error) }); else { toast.success('Settings saved'); refreshLists(qc, 'settings') }
  }

  const idle = String(s.overdue_days) as '2' | '3' | '5' | '7'
  return (
    <div className="max-w-3xl space-y-4">
      <div className="card space-y-5 p-5 sm:p-6">
        <div>
          <h3 className="text-base font-medium">Firm details</h3>
          <p className="text-sm text-ink-500">Printed on case summaries and covering letters.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Firm name" className="sm:col-span-2"><input className="input h-10" value={s.firm_name} onChange={(e) => set('firm_name', e.target.value)} /></Field>
          <Field label="Address" className="sm:col-span-2"><textarea className="input" value={s.firm_address} onChange={(e) => set('firm_address', e.target.value)} /></Field>
          <Field label="Phone"><input className="input h-10" inputMode="tel" value={s.firm_phone} onChange={(e) => set('firm_phone', e.target.value)} /></Field>
          <Field label="E-mail"><input className="input h-10" type="email" value={s.firm_email} onChange={(e) => set('firm_email', e.target.value)} /></Field>
        </div>
      </div>
      <div className="card space-y-4 p-5 sm:p-6">
        <div>
          <h3 className="text-base font-medium">Idle records</h3>
          <p className="text-sm text-ink-500">A record with no update for this many days shows as idle in the ledger and in Pending.</p>
        </div>
        <Segmented className="max-w-sm" value={(['2', '3', '5', '7'].includes(idle) ? idle : '3') as '2' | '3' | '5' | '7'} onChange={(v) => set('overdue_days', Number(v))}
          options={(['2', '3', '5', '7'] as const).map((d) => ({ value: d, label: `${d} days` }))} />
      </div>
      <div className="flex justify-end"><Button variant="primary" loading={busy} onClick={save}><Save size={16} /> Save settings</Button></div>
      <ReadingCard />
    </div>
  )
}

/** Real accuracy and cost of the document reader, measured on saved records. */
function ReadingCard() {
  const { data: r, isLoading } = useReadStats()
  const fact = (label: string, value: string, hint?: string) => (
    <div className="min-w-0"><div className="text-[13px] text-ink-500">{label}</div><div className="mt-0.5 text-xl font-semibold tabular-nums text-ink-900">{value}</div>{hint && <div className="text-xs text-ink-500">{hint}</div>}</div>
  )
  return (
    <div className="card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-50 text-brand-700"><ScanText size={17} /></span>
        <div><h3 className="text-base font-medium">Document reading</h3><p className="text-sm text-ink-500">Files are read once and never stored. These figures compare what was read with what you saved.</p></div>
      </div>
      {isLoading ? null : !r?.count ? <p className="mt-4 rounded-xl bg-ink-50 p-4 text-sm text-ink-600">The figures start with the next record you fill from documents.</p> : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {fact('Read correctly', r.accuracy == null ? '–' : `${Math.round(r.accuracy * 100)}%`, 'of the details')}
            {fact('Records', String(r.count), 'last 200 at most')}
            {fact('Cost per record', r.cost == null ? '–' : r.cost < 0.01 ? `${(r.cost * 100).toFixed(1)}¢` : `$${r.cost.toFixed(2)}`, 'US, estimated')}
            {fact('Model', (r.model ?? '–').replace(/^claude-/, '').replace(/-(\d)-(\d).*$/, ' $1.$2').replace(/^./, (c) => c.toUpperCase()), r.effort ? `${r.effort} effort` : undefined)}
          </div>
          {r.weakest.length > 0 && <p className="mt-4 text-[13px] text-ink-600">Corrected most often: {r.weakest.map(([k, n]) => `${fieldLabel(k)} (${n})`).join(', ')}</p>}
        </>
      )}
    </div>
  )
}
