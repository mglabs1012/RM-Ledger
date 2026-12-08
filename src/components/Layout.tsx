import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Bell, Eye, LogOut, WifiOff } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useLookups, useRecentEvents } from '../lib/api'
import { cn, fmtDateTime } from '../lib/format'
import type { ExecEvent, Execution } from '../lib/types'

export default function Layout({ children }: { children: ReactNode }) {
  const { profile, role, isRealAdmin, viewAs, setViewAs, signOut } = useAuth()
  const L = useLookups()
  const online = useOnline()
  useRealtime()

  const nav = [
    { to: '/', label: 'Ledger' },
    { to: '/reports', label: 'Reports' },
    ...(role === 'admin' ? [{ to: '/admin', label: 'Admin' }] : []),
  ]
  const employees = L.profiles.filter((p) => p.role === 'rm' && p.active)

  return (
    <div className="flex min-h-full flex-col">
      {viewAs && (
        <div className="flex items-center justify-center gap-3 bg-amber-400 px-4 py-1.5 text-sm font-medium text-amber-950">
          <Eye size={15} /> Viewing as {viewAs.full_name} — edits are recorded under your name
          <button className="rounded bg-amber-950/10 px-2 py-0.5 hover:bg-amber-950/20" onClick={() => setViewAs(null)}>Exit</button>
        </div>
      )}
      {!online && (
        <div className="flex items-center justify-center gap-2 bg-red-600 px-4 py-1 text-sm text-white"><WifiOff size={14} /> No internet connection — changes can't be saved</div>
      )}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-[1500px] items-center gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold"><img src="/icon.svg" className="h-6 w-6" alt="" /> <span className="hidden sm:inline">RM Ledger</span></Link>
          <nav className="flex gap-1">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'}
                className={({ isActive }) => cn('rounded-md px-3 py-1.5 text-sm font-medium', isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-900')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {isRealAdmin && (
              <select className="input w-auto py-1 text-xs" title="View the app exactly as an employee sees it"
                value={viewAs?.id ?? ''} onChange={(e) => setViewAs(employees.find((p) => p.id === e.target.value) ?? null)}>
                <option value="">View as: Admin</option>
                {employees.map((p) => <option key={p.id} value={p.id}>View as: {p.full_name}</option>)}
              </select>
            )}
            {role === 'admin' && <NotificationBell />}
            <span className="hidden text-sm text-slate-500 md:inline">{profile?.full_name}</span>
            <button onClick={signOut} title="Sign out" className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><LogOut size={16} /></button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-4">{children}</main>
    </div>
  )
}

function useOnline() {
  const [on, setOn] = useState(navigator.onLine)
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  return on
}

/** Live sync: any change by anyone refreshes the right caches and shows a toast. */
function useRealtime() {
  const qc = useQueryClient()
  const { profile } = useAuth()
  const L = useLookups()
  const lookupsRef = useRef(L)
  lookupsRef.current = L

  useEffect(() => {
    if (!profile) return
    const ch = supabase
      .channel('rm-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'executions' }, (p) => {
        const row = (p.new ?? {}) as Partial<Execution>
        qc.invalidateQueries({ queryKey: ['executions'] })
        if (row.id) qc.invalidateQueries({ queryKey: ['execution', row.id] })
        if (row.updated_by && row.updated_by !== profile.id) {
          const who = lookupsRef.current.profileById[row.updated_by]?.full_name ?? 'Someone'
          const bank = lookupsRef.current.bankById[row.bank_id ?? '']?.short_code
          toast(`${who} ${p.eventType === 'INSERT' ? 'created' : 'updated'} ${row.ref_no ?? ''}${bank ? ' · ' + bank : ''}`)
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'execution_events' }, (p) => {
        const ev = p.new as ExecEvent
        qc.invalidateQueries({ queryKey: ['events', ev.execution_id] })
        qc.invalidateQueries({ queryKey: ['recent-events'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deed_versions' }, (p) => {
        const d = (p.new && 'execution_id' in p.new ? p.new : p.old) as { execution_id?: string }
        if (d.execution_id) qc.invalidateQueries({ queryKey: ['deeds', d.execution_id] })
        qc.invalidateQueries({ queryKey: ['deed-flags'] })
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [profile, qc])
}

const BELL_TYPES = ['issue_raised', 'status_changed', 'delivered', 'deed_uploaded', 'created', 'imported', 'remark']
const SEEN_KEY = 'rm.bellSeen'

function NotificationBell() {
  const { profile } = useAuth()
  const { data = [] } = useRecentEvents(true)
  const L = useLookups()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' } })
  const items = data.filter((e) => BELL_TYPES.includes(e.type) && e.actor !== profile?.id)
  const unread = items.filter((e) => e.created_at > seen).length

  function toggle() {
    setOpen(!open)
    if (!open && items[0]) {
      setSeen(items[0].created_at)
      try { localStorage.setItem(SEEN_KEY, items[0].created_at) } catch { /* ignore */ }
    }
  }

  return (
    <div className="relative">
      <button onClick={toggle} className="relative rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Activity">
        <Bell size={16} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="card absolute right-0 z-50 mt-2 max-h-[70vh] w-80 overflow-y-auto shadow-lg">
            <div className="border-b border-slate-100 px-3 py-2 text-xs font-semibold uppercase text-slate-500">Recent activity</div>
            {items.length === 0 && <div className="p-4 text-sm text-slate-400">Nothing yet</div>}
            {items.map((e) => (
              <button key={e.id} onClick={() => { setOpen(false); nav(`/e/${e.execution_id}`) }}
                className={cn('block w-full border-b border-slate-50 px-3 py-2 text-left text-sm hover:bg-slate-50', e.type === 'issue_raised' && 'bg-red-50/60')}>
                <div className="font-medium">{L.profileById[e.actor ?? '']?.full_name ?? 'System'}</div>
                <div className="text-slate-600">{e.message}</div>
                <div className="text-xs text-slate-400">{fmtDateTime(e.created_at)}</div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
