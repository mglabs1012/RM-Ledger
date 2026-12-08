import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'
import { useSettings } from '../lib/api'
import type { Settings as SettingsT } from '../lib/types'
import { Button, errMsg, Field, Tabs } from '../components/ui'
import Users from '../components/admin/Users'
import Banks from '../components/admin/Banks'
import Dropdowns from '../components/admin/Dropdowns'
import ImportWizard from '../components/admin/ImportWizard'
import BackupPanel from '../components/admin/BackupPanel'

type Tab = 'users' | 'banks' | 'dropdowns' | 'import' | 'backup' | 'settings'
const TABS: { key: Tab; label: string }[] = [
  { key: 'users', label: 'Users' }, { key: 'banks', label: 'Banks & branches' }, { key: 'dropdowns', label: 'Dropdowns' },
  { key: 'import', label: 'Import' }, { key: 'backup', label: 'Backup & restore' }, { key: 'settings', label: 'Settings' },
]

export default function Admin() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'users'
  return (
    <div className="space-y-4">
      <Tabs tabs={TABS} value={tab} onChange={(t) => setParams({ tab: t })} />
      {tab === 'users' && <Users />}
      {tab === 'banks' && <Banks />}
      {tab === 'dropdowns' && <Dropdowns />}
      {tab === 'import' && <ImportWizard />}
      {tab === 'backup' && <BackupPanel />}
      {tab === 'settings' && <SettingsForm />}
    </div>
  )
}

function SettingsForm() {
  const { data } = useSettings()
  const qc = useQueryClient()
  const [s, setS] = useState<SettingsT | null>(null)
  useEffect(() => { if (data) setS(data) }, [data])
  if (!s) return null
  const set = <K extends keyof SettingsT>(k: K, v: SettingsT[K]) => setS({ ...s, [k]: v })

  async function save() {
    const { id: _id, ...rest } = s!
    const r = await supabase.from('settings').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', 1)
    if (r.error) toast.error(errMsg(r.error)); else { toast.success('Settings saved'); qc.invalidateQueries({ queryKey: ['settings'] }) }
  }

  return (
    <div className="card max-w-2xl space-y-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Firm name (shown on PDFs)" className="col-span-2"><input className="input" value={s.firm_name} onChange={(e) => set('firm_name', e.target.value)} /></Field>
        <Field label="Address" className="col-span-2"><input className="input" value={s.firm_address} onChange={(e) => set('firm_address', e.target.value)} /></Field>
        <Field label="Phone"><input className="input" value={s.firm_phone} onChange={(e) => set('firm_phone', e.target.value)} /></Field>
        <Field label="E-mail"><input className="input" value={s.firm_email} onChange={(e) => set('firm_email', e.target.value)} /></Field>
        <Field label="Mark overdue when no update for (days)"><input type="number" min={1} className="input" value={s.overdue_days} onChange={(e) => set('overdue_days', Number(e.target.value))} /></Field>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={s.autofill_enabled} onChange={(e) => set('autofill_enabled', e.target.checked)} /> AI auto-fill from documents (uses your Anthropic API key — paid per use)</label>
      </div>
      <Button variant="primary" onClick={save}>Save settings</Button>
    </div>
  )
}
