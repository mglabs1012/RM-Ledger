import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, BarChart3, Bell, FileUp, LogOut, MessageSquare, Plus, Settings2, Shield, Table2, UserRound, WifiOff, type LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { missingRajasthanSro, syncRajasthanSro } from '../lib/rajasthanSro'
import { patchExecutions, useLookups, useRecentEvents } from '../lib/api'
import { cn, fmtDateTime } from '../lib/format'
import type { ExecEvent, Execution } from '../lib/types'
import { Avatar, Button, Popover } from './ui'

type NavItem = { to: string; label: string; icon: LucideIcon }

export default function Layout({ children }: { children: ReactNode }) {
  const { role } = useAuth()
  const online = useOnline()
  const loc = useLocation()
  const nav = useNavigate()
  useRealtime()
  useAutoSro(role === 'admin')

  const items: NavItem[] = [
    { to: '/', label: 'Ledger', icon: Table2 },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    ...(role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: Settings2 }] : []),
  ]
  const onRecord = loc.pathname.startsWith('/e/')

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-ink-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-2 px-3 sm:gap-4 sm:px-5">
          <Link to="/" className="flex items-center gap-2.5 rounded-full py-1 pr-2">
            <img src="/icon.svg" className="size-9 rounded-[10px]" alt="" />
            <span className="text-[17px] font-semibold tracking-tight text-ink-900">RM Ledger</span>
          </Link>

          <NavTabs items={items} className="ml-2 hidden md:flex" />

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {!onRecord && (
              <div className="hidden md:block"><Button variant="primary" onClick={() => nav('/e/new')}>
                <Plus size={18} /> New execution
              </Button></div>
            )}
            {role === 'admin' && <NotificationBell />}
            <UserMenu />
          </div>
        </div>
      </header>
      <Banners online={online} />

      <main key={loc.pathname} className={cn('mx-auto w-full max-w-[1500px] flex-1 animate-fade-in px-3 pb-10 pt-5 sm:px-5 sm:pt-7', !onRecord && 'pb-28 md:pb-10')}>
        {children}
      </main>

      {!onRecord && <BottomNav items={items} />}
    </div>
  )
}

const isActive = (to: string, path: string) => (to === '/' ? path === '/' || path.startsWith('/e/') : path.startsWith(to))

/* ───────── desktop navigation ───────── */
function NavTabs({ items, className }: { items: NavItem[]; className?: string }) {
  const loc = useLocation()
  return (
    <nav className={cn('items-center gap-1', className)}>
      {items.map((n) => {
        const on = isActive(n.to, loc.pathname)
        return (
          <NavLink key={n.to} to={n.to}
            className={cn('flex h-9 items-center gap-2 rounded-full px-4 text-sm transition-colors duration-150',
              on ? 'bg-brand-100 font-medium text-brand-900' : 'text-ink-600 hover:bg-ink-900/[0.05] hover:text-ink-900')}>
            <n.icon size={17} />{n.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

/* ───────── mobile bottom navigation + floating New button ───────── */
function BottomNav({ items }: { items: NavItem[] }) {
  const loc = useLocation()
  const nav = useNavigate()
  return (
    <>
      <button onClick={() => nav('/e/new')} aria-label="New execution"
        className="fixed bottom-24 right-4 z-40 flex h-14 items-center gap-2 rounded-2xl bg-brand-600 pl-4 pr-5 font-medium text-white shadow-lift transition-transform active:scale-95 md:hidden">
        <Plus size={22} /> New
      </button>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-ink-200 bg-white md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {items.map((n) => {
          const on = isActive(n.to, loc.pathname)
          return (
            <NavLink key={n.to} to={n.to} className={cn('flex flex-1 flex-col items-center gap-1 pb-3 pt-2.5 text-xs transition-colors', on ? 'font-medium text-ink-900' : 'text-ink-500')}>
              <span className={cn('flex h-8 w-16 items-center justify-center rounded-full transition-colors duration-200', on && 'bg-brand-100 text-brand-900')}>
                <n.icon size={20} />
              </span>
              {n.label}
            </NavLink>
          )
        })}
      </nav>
    </>
  )
}

/* ───────── status banners under the bar ───────── */
function Banners({ online }: { online: boolean }) {
  if (online) return null
  return (
    <div className="flex items-center justify-center gap-2 bg-ink-900 px-4 py-2 text-sm text-white animate-fade-in">
      <WifiOff size={15} /> No internet connection. Changes can't be saved.
    </div>
  )
}

/* ───────── user menu (profile, sign out) ───────── */
function UserMenu() {
  const { profile, isRealAdmin, signOut } = useAuth()
  return (
    <Popover width={290} trigger={({ ref, toggle, open }) => (
      <button ref={ref} onClick={toggle}
        className={cn('flex items-center gap-2 rounded-full p-1 transition-colors hover:bg-ink-900/[0.05] lg:pr-3', open && 'bg-ink-900/[0.05]')}>
        <Avatar name={profile?.full_name} size={34} />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block max-w-36 truncate text-[13px] font-medium text-ink-900">{profile?.full_name}</span>
          <span className="block text-[11px] text-ink-400">{isRealAdmin ? 'Admin' : 'Employee'}</span>
        </span>
      </button>
    )}>
      {(close) => (
        <>
          <div className="flex items-center gap-3 border-b border-ink-200 p-4">
            <Avatar name={profile?.full_name} size={42} />
            <div className="min-w-0">
              <div className="truncate font-semibold text-ink-900">{profile?.full_name}</div>
              <div className="flex items-center gap-1 text-xs text-ink-500">{isRealAdmin ? <><Shield size={12} /> Admin</> : <><UserRound size={12} /> Employee</>} · {profile?.username}</div>
            </div>
          </div>
          <div className="py-1.5">
            <button onClick={() => { close(); signOut() }}
              className="flex h-10 w-full items-center gap-3 px-4 text-left text-sm text-ink-800 transition-colors hover:bg-ink-100">
              <LogOut size={17} className="text-ink-500" /> Sign out
            </button>
          </div>
        </>
      )}
    </Popover>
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
        // patch the one changed row instead of re-downloading the whole ledger
        if (p.eventType === 'DELETE') patchExecutions(qc, [], [(p.old as { id?: string })?.id ?? ''])
        else patchExecutions(qc, [row])
        if (row.id && row.updated_by !== profile.id) qc.invalidateQueries({ queryKey: ['execution', row.id] })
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
const BELL_ICON: Record<string, LucideIcon> = { issue_raised: AlertTriangle, deed_uploaded: FileUp, remark: MessageSquare, created: Plus, imported: Plus }
const SEEN_KEY = 'rm.bellSeen'

function NotificationBell() {
  const { profile } = useAuth()
  const { data = [] } = useRecentEvents(true)
  const L = useLookups()
  const nav = useNavigate()
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' } })
  const items = data.filter((e) => BELL_TYPES.includes(e.type) && e.actor !== profile?.id)
  const unread = items.filter((e) => e.created_at > seen).length

  function markSeen() {
    if (!items[0]) return
    setSeen(items[0].created_at)
    try { localStorage.setItem(SEEN_KEY, items[0].created_at) } catch { /* ignore */ }
  }

  return (
    <Popover width={360} trigger={({ ref, toggle, open }) => (
      <button ref={ref} onClick={() => { toggle(); if (!open) setTimeout(markSeen, 1200) }} title="Activity"
        className={cn('relative flex size-10 items-center justify-center rounded-full text-ink-600 transition-colors hover:bg-ink-900/[0.06] hover:text-ink-900', open && 'bg-ink-900/[0.06] text-ink-900')}>
        <Bell size={19} className={unread ? 'origin-top animate-[wiggle_1s_ease-in-out_2]' : ''} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-medium leading-[18px] text-white ring-2 ring-white animate-pop">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    )}>
      {(close) => (
        <>
          <div className="flex items-center justify-between border-b border-ink-200 px-4 py-3">
            <span className="text-[15px] font-medium text-ink-900">Recent activity</span>
            {unread > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">{unread} new</span>}
          </div>
          <div className="overflow-y-auto py-1">
            {items.length === 0 && <div className="px-4 py-10 text-center text-sm text-ink-400">Nothing yet</div>}
            {items.map((e) => {
              const Icon = BELL_ICON[e.type] ?? Bell
              const isNew = e.created_at > seen
              return (
                <button key={e.id} onClick={() => { close(); nav(`/e/${e.execution_id}`) }}
                  className={cn('flex w-full gap-3 px-4 py-2.5 text-left transition-colors hover:bg-ink-50', e.type === 'issue_raised' && 'bg-red-50/50')}>
                  <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
                    e.type === 'issue_raised' ? 'bg-red-50 text-red-700' : 'bg-ink-100 text-ink-600')}><Icon size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
                      {L.profileById[e.actor ?? '']?.full_name ?? 'System'}
                      {isNew && <span className="size-1.5 rounded-full bg-brand-600" />}
                    </span>
                    <span className="line-clamp-2 block text-[13px] text-ink-600">{e.message}</span>
                    <span className="block text-[11px] text-ink-400">{fmtDateTime(e.created_at)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </Popover>
  )
}

/** Keep the official Rajasthan SRO offices in the list without anyone having to click anything. */
function useAutoSro(enabled: boolean) {
  const qc = useQueryClient()
  const masters = useLookups().masters
  const done = useRef(false)
  useEffect(() => {
    if (!enabled || done.current || !masters.length || !missingRajasthanSro(masters).length) return
    done.current = true
    syncRajasthanSro(masters)
      .then((r) => { if (r.added) { qc.invalidateQueries({ queryKey: ['masters'] }); toast.success(`Added ${r.added} official Rajasthan SRO offices to your list`) } })
      .catch(() => { done.current = false })
  }, [enabled, masters, qc])
}
