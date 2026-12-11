import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, DatabaseBackup, FileSpreadsheet, ListChecks, Save, Settings2, Users as UsersIcon, type LucideIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useSettings } from '../lib/api'
import { cn } from '../lib/format'
import type { Settings as SettingsT } from '../lib/types'
import { Button, errMsg, Field, PageHeader, Spinner, Switch, Tabs } from '../components/ui'
import Users from '../components/admin/Users'
import Banks from '../components/admin/Banks'
import Dropdowns from '../components/admin/Dropdowns'
import ImportWizard from '../components/admin/ImportWizard'
import BackupPanel from '../components/admin/BackupPanel'

type Tab = 'users' | 'banks' | 'dropdowns' | 'import' | 'backup' | 'settings'
const TABS: { key: Tab; label: string; icon: LucideIcon; hint: string }[] = [
  { key: 'users', label: 'Users', icon: UsersIcon, hint: 'Logins and roles' },
  { key: 'banks', label: 'Banks & branches', icon: Building2, hint: 'Banks, NBFCs, officers' },
  { key: 'dropdowns', label: 'Dropdowns', icon: ListChecks, hint: 'Issues, remarks, SROs' },
  { key: 'import', label: 'Import records', icon: FileSpreadsheet, hint: 'Bank Excel / CSV sheets' },
  { key: 'backup', label: 'Backup & restore', icon: DatabaseBackup, hint: 'One-file ZIP backup' },
  { key: 'settings', label: 'Settings', icon: Settings2, hint: 'Firm details, AI' },
]

export default function Admin() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'users'
  const cur = TABS.find((t) => t.key === tab) ?? TABS[0]
  return (
    <div className="space-y-5">
      <PageHeader title="Admin" subtitle="Everything you control: people, banks, dropdowns, data." />
      <div className="lg:hidden"><Tabs tabs={TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon }))} value={tab} onChange={(t) => setParams({ tab: t })} /></div>
      <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
        <nav className="card hidden h-fit flex-col gap-0.5 p-2 lg:sticky lg:top-24 lg:flex">
          {TABS.map((t) => {
            const on = t.key === tab
            return (
              <button key={t.key} onClick={() => setParams({ tab: t.key })}
                className={cn('group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-200',
                  on ? 'bg-gradient-to-r from-pink-50 to-violet-50 ring-1 ring-inset ring-brand-200/70' : 'hover:bg-ink-900/[0.035]')}>
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg transition-all duration-300',
                  on ? 'bg-brand-gradient text-white shadow-glow' : 'bg-ink-100 text-ink-500 group-hover:text-ink-700')}><t.icon size={16} /></span>
                <span className="min-w-0">
                  <span className={cn('block text-sm font-semibold', on ? 'text-ink-900' : 'text-ink-700')}>{t.label}</span>
                  <span className="block truncate text-[11px] text-ink-400">{t.hint}</span>
                </span>
              </button>
            )
          })}
        </nav>
        <div key={tab} className="min-w-0 animate-fade-up">
          <h2 className="mb-4 hidden text-lg font-bold lg:block">{cur.label}</h2>
          {tab === 'users' && <Users />}
          {tab === 'banks' && <Banks />}
          {tab === 'dropdowns' && <Dropdowns />}
          {tab === 'import' && <ImportWizard />}
          {tab === 'backup' && <BackupPanel />}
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
    const r = await supabase.from('settings').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', 1)
    setBusy(false)
    if (r.error) toast.error(errMsg(r.error)); else { toast.success('Settings saved'); qc.invalidateQueries({ queryKey: ['settings'] }) }
  }

  return (
    <div className="card max-w-3xl space-y-6 p-5 sm:p-6">
      <div>
        <h3 className="text-[15px] font-bold">Firm details</h3>
        <p className="text-sm text-ink-500">Printed on PDFs and covering letters.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Firm name" className="sm:col-span-2"><input className="input h-10" value={s.firm_name} onChange={(e) => set('firm_name', e.target.value)} /></Field>
        <Field label="Address" className="sm:col-span-2"><textarea className="input" value={s.firm_address} onChange={(e) => set('firm_address', e.target.value)} /></Field>
        <Field label="Phone"><input className="input h-10" value={s.firm_phone} onChange={(e) => set('firm_phone', e.target.value)} /></Field>
        <Field label="E-mail"><input className="input h-10" value={s.firm_email} onChange={(e) => set('firm_email', e.target.value)} /></Field>
      </div>
      <div className="h-px bg-ink-100" />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Mark a record idle after (days with no update)"><input type="number" min={1} className="input h-10" value={s.overdue_days} onChange={(e) => set('overdue_days', Number(e.target.value))} /></Field>
        <Switch checked={s.autofill_enabled} onChange={(v) => set('autofill_enabled', v)} label="AI auto-fill from documents"
          hint="Uses your Anthropic API key (paid per use). Files are never stored." className="sm:pt-6" />
      </div>
      <div className="flex justify-end"><Button variant="primary" loading={busy} onClick={save}><Save size={15} /> Save settings</Button></div>
    </div>
  )
}
