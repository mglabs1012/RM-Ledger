import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, DatabaseBackup, Trash2, FileSpreadsheet, ListChecks, Save, Settings2, Sparkles, Users as UsersIcon, type LucideIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useSettings } from '../lib/api'
import { cn } from '../lib/format'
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
  { key: 'users', label: 'Team', icon: UsersIcon, hint: 'Logins for your staff' },
  { key: 'banks', label: 'Banks & branches', icon: Building2, hint: 'Add one or import a list' },
  { key: 'dropdowns', label: 'Lists', icon: ListChecks, hint: 'Issues, remarks, SRO offices' },
  { key: 'import', label: 'Import records', icon: FileSpreadsheet, hint: 'From a bank Excel sheet' },
  { key: 'backup', label: 'Backup', icon: DatabaseBackup, hint: 'Download or restore' },
  { key: 'trash', label: 'Trash & clean-up', icon: Trash2, hint: 'Restore or delete for good' },
  { key: 'settings', label: 'Settings', icon: Settings2, hint: 'Firm details' },
]

export default function Admin() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab') === 'lists' ? 'dropdowns' : params.get('tab')
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : 'users'
  const cur = TABS.find((t) => t.key === tab) ?? TABS[0]
  return (
    <div className="space-y-5">
      <PageHeader title="Admin" subtitle="Team, banks, lists and data — set up once, then forget about it." />
      <div className="lg:hidden"><Tabs tabs={TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon }))} value={tab} onChange={(t) => setParams({ tab: t })} /></div>
      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav className="hidden h-fit flex-col gap-0.5 lg:sticky lg:top-20 lg:flex">
          {TABS.map((t) => {
            const on = t.key === tab
            return (
              <button key={t.key} onClick={() => setParams({ tab: t.key })}
                className={cn('flex items-center gap-3 rounded-full px-4 py-2.5 text-left transition-colors duration-150',
                  on ? 'bg-brand-100 text-brand-900' : 'text-ink-700 hover:bg-ink-900/[0.05]')}>
                <t.icon size={18} className={on ? 'text-brand-800' : 'text-ink-500'} />
                <span className="min-w-0">
                  <span className={cn('block text-sm', on && 'font-medium')}>{t.label}</span>
                  <span className={cn('block truncate text-xs', on ? 'text-brand-800/70' : 'text-ink-500')}>{t.hint}</span>
                </span>
              </button>
            )
          })}
        </nav>
        <div key={tab} className="min-w-0 animate-fade-up">
          <h2 className="mb-4 hidden text-xl font-semibold lg:block">{cur.label}</h2>
          {tab === 'users' && <Users />}
          {tab === 'banks' && <Banks />}
          {tab === 'dropdowns' && <Dropdowns />}
          {tab === 'import' && <ImportWizard />}
          {tab === 'backup' && <BackupPanel />}
          {tab === 'trash' && <Trash />}
          {tab === 'settings' && <SettingsForm />}
        </div>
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
    if (r.error) toast.error(errMsg(r.error)); else { toast.success('Settings saved'); qc.invalidateQueries({ queryKey: ['settings'] }) }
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
          <p className="text-sm text-ink-500">A record with no update for this many days is flagged as idle in the ledger.</p>
        </div>
        <Segmented className="max-w-sm" value={(['2', '3', '5', '7'].includes(idle) ? idle : '3') as '2' | '3' | '5' | '7'} onChange={(v) => set('overdue_days', Number(v))}
          options={(['2', '3', '5', '7'] as const).map((d) => ({ value: d, label: `${d} days` }))} />
      </div>
      <div className="flex items-start gap-3 rounded-2xl border border-ink-200 bg-white p-4 text-sm">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Sparkles size={17} /></span>
        <div><div className="font-medium text-ink-900">Document reading is on</div><div className="text-ink-500">New records start from uploaded documents. Files are read once and never stored.</div></div>
      </div>
      <div className="flex justify-end"><Button variant="primary" loading={busy} onClick={save}><Save size={16} /> Save settings</Button></div>
    </div>
  )
}
