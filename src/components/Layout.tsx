import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, BarChart3, Bell, Check, Eye, FileUp, LogOut, MessageSquare, Plus, Settings2, Shield, Table2, UserRound, WifiOff, type LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useLookups, useRecentEvents } from '../lib/api'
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

  const items: NavItem[] = [
    { to: '/', label: 'Ledger', icon: Table2 },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    ...(role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: Settings2 }] : []),
  ]
  const onRecord = loc.pathname.startsWith('/e/')

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 px-2.5 pt-2.5 sm:px-4 sm:pt-3">
        <div className="glass mx-auto flex h-14 max-w-[1500px] items-center gap-2 rounded-2xl px-2 shadow-[0_1px_2px_rgb(60_20_90/0.04),0_12px_36px_-14px_rgb(60_20_90/0.22)] sm:gap-3 sm:px-2.5">
          <Link to="/" className="group flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-2">
            <img src="/icon.svg" className="size-9 rounded-xl shadow-glow transition-transform duration-500 ease-spring group-hover:rotate-[-8deg] group-hover:scale-105" alt="" />
            <span className="hidden leading-none sm:block">
              <span className="block text-[15px] font-extrabold tracking-tight text-ink-900">RM Ledger</span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-400">Executions</span>
            </span>
          </Link>

          <NavPills items={items} className="ml-1 hidden md:flex" />

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {!onRecord && (
              <div className="hidden md:block"><Button variant="primary" size="md" onClick={() => nav('/e/new')}>
                <Plus size={16} strokeWidth={2.6} /> <span className="hidden lg:inline">New execution</span><span className="lg:hidden">New</span>
              </Button></div>
            )}
            {role === 'admin' && <NotificationBell />}
            <UserMenu />
          </div>
        </div>
        <Banners online={online} />
      </header>

      <main key={loc.pathname} className={cn('mx-auto w-full max-w-[1500px] flex-1 animate-fade-up px-3 pb-10 pt-5 sm:px-5 sm:pt-6', !onRecord && 'pb-28 md:pb-10')}>
        {children}
      </main>

      {!onRecord && <BottomNav items={items} />}
    </div>
  )
}

/* ───────── desktop nav with a sliding highlight ───────── */
function NavPills({ items, className }: { items: NavItem[]; className?: string }) {
  const loc = useLocation()
  const track = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  const activeTo = items.find((i) => (i.to === '/' ? loc.pathname === '/' || loc.pathname.startsWith('/e/') : loc.pathname.startsWith(i.to)))?.to

  useLayoutEffect(() => {
    const el = track.current?.querySelector<HTMLElement>(`[data-to="${activeTo}"]`)
    setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
  }, [activeTo, items.length])

  return (
    <nav ref={track} className={cn('relative items-center gap-0.5 rounded-xl bg-ink-900/[0.035] p-1', className)}>
      {pill && <span className="absolute inset-y-1 rounded-lg bg-white shadow-[0_1px_2px_rgb(60_20_90/0.06),0_4px_12px_-4px_rgb(60_20_90/0.2)] transition-all duration-300 ease-fluid" style={{ left: pill.left, width: pill.width }} />}
      {items.map((n) => (
        <NavLink key={n.to} to={n.to} data-to={n.to}
          className={cn('relative z-10 flex h-8 items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold transition-colors duration-200',
            activeTo === n.to ? 'text-ink-900' : 'text-ink-500 hover:text-ink-800')}>
          <n.icon size={15} className={activeTo === n.to ? 'text-brand-500' : ''} />{n.label}
        </NavLink>
      ))}
    </nav>
  )
}

/* ───────── mobile bottom tab bar ───────── */
function BottomNav({ items }: { items: NavItem[] }) {
  const loc = useLocation()
  const nav = useNavigate()
  const isOn = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to))
  const left = items.slice(0, 1), right = items.slice(1)
  const Tab = ({ n }: { n: NavItem }) => (
    <NavLink to={n.to} className={cn('flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[10px] font-semibold transition-colors', isOn(n.to) ? 'text-brand-600' : 'text-ink-400')}>
      <span className={cn('flex h-7 w-12 items-center justify-center rounded-full transition-all duration-300 ease-fluid', isOn(n.to) && 'bg-brand-50')}>
        <n.icon size={19} strokeWidth={isOn(n.to) ? 2.4 : 2} />
      </span>
      {n.label}
    </NavLink>
  )
  return (
    <nav className="glass fixed inset-x-3 bottom-3 z-40 flex items-center rounded-[22px] px-2 py-1 shadow-pop md:hidden" style={{ paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom))' }}>
      {left.map((n) => <Tab key={n.to} n={n} />)}
      <div className="flex flex-1 justify-center">
        <button onClick={() => nav('/e/new')} aria-label="New execution"
          className="-mt-7 flex size-14 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-glow ring-4 ring-white/80 transition-transform active:scale-90">
          <Plus size={26} strokeWidth={2.6} />
        </button>
      </div>
      {right.map((n) => <Tab key={n.to} n={n} />)}
      {right.length < 2 && <div className="flex-1" />}
    </nav>
  )
}

/* ───────── status banners under the bar ───────── */
function Banners({ online }: { online: boolean }) {
  const { viewAs, setViewAs } = useAuth()
  if (!viewAs && online) return null
  return (
    <div className="mx-auto mt-2 flex max-w-[1500px] flex-col gap-2 animate-fade-up">
      {viewAs && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-200 to-orange-200 px-4 py-2 text-sm font-medium text-amber-950 shadow-soft">
          <Eye size={15} /> Viewing as <b>{viewAs.full_name}</b> <span className="hidden text-amber-900/70 sm:inline">· edits are recorded under your name</span>
          <button className="rounded-lg bg-amber-950/10 px-2.5 py-0.5 text-xs font-semibold transition hover:bg-amber-950/20" onClick={() => setViewAs(null)}>Exit view</button>
        </div>
      )}
      {!online && (
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-red-600 px-4 py-2 text-sm font-medium text-white shadow-soft">
          <WifiOff size={15} /> No internet connection. Changes can't be saved.
        </div>
      )}
    </div>
  )
}

/* ───────── user menu (profile, view-as, sign out) ───────── */
function UserMenu() {
  const { profile, isRealAdmin, viewAs, setViewAs, signOut } = useAuth()
  const L = useLookups()
  const employees = L.profiles.filter((p) => p.role === 'rm' && p.active)
  return (
    <Popover width={290} trigger={({ ref, toggle, open }) => (
      <button ref={ref} onClick={toggle}
        className={cn('flex items-center gap-2 rounded-xl py-1 pl-1 pr-1 transition-colors hover:bg-ink-900/5 sm:pr-2.5', open && 'bg-ink-900/5')}>
        <Avatar name={viewAs?.full_name ?? profile?.full_name} size={34} />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block max-w-36 truncate text-[13px] font-semibold text-ink-800">{profile?.full_name}</span>
          <span className="block text-[11px] text-ink-400">{viewAs ? `as ${viewAs.full_name}` : isRealAdmin ? 'Admin' : 'Employee'}</span>
        </span>
      </button>
    )}>
      {(close) => (
        <>
          <div className="flex items-center gap-3 border-b border-ink-200/60 bg-gradient-to-br from-pink-50/80 to-violet-50/80 p-4">
            <Avatar name={profile?.full_name} size={42} />
            <div className="min-w-0">
              <div className="truncate font-semibold text-ink-900">{profile?.full_name}</div>
              <div className="flex items-center gap-1 text-xs text-ink-500">{isRealAdmin ? <><Shield size={12} /> Admin</> : <><UserRound size={12} /> Employee</>} · {profile?.username}</div>
            </div>
          </div>
          {isRealAdmin && (
            <div className="border-b border-ink-200/60 p-1.5">
              <div className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-400">View the app as</div>
              <div className="max-h-56 overflow-y-auto">
                {[{ id: '', full_name: 'Admin (you)' }, ...employees].map((p) => {
                  const on = (viewAs?.id ?? '') === p.id
                  return (
                    <button key={p.id} onClick={() => { setViewAs(employees.find((e) => e.id === p.id) ?? null); close() }}
                      className={cn('flex w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-sm transition-colors hover:bg-brand-50', on && 'font-semibold text-ink-900')}>
                      <Avatar name={p.full_name} size={24} />
                      <span className="flex-1 truncate">{p.full_name}</span>
                      {on && <Check size={15} className="text-brand-500" />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div className="p-1.5">
            <button onClick={() => { close(); signOut() }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50">
              <LogOut size={16} /> Sign out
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
        className={cn('relative flex size-10 items-center justify-center rounded-xl text-ink-500 transition-colors hover:bg-ink-900/5 hover:text-ink-800', open && 'bg-ink-900/5 text-ink-800')}>
        <Bell size={19} className={unread ? 'origin-top animate-[wiggle_1s_ease-in-out_2]' : ''} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-brand-gradient px-1 text-[10px] font-bold leading-[18px] text-white ring-2 ring-white animate-pop">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
    )}>
      {(close) => (
        <>
          <div className="flex items-center justify-between border-b border-ink-200/60 px-4 py-3">
            <span className="text-sm font-bold text-ink-900">Recent activity</span>
            {unread > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{unread} new</span>}
          </div>
          <div className="overflow-y-auto p-1.5">
            {items.length === 0 && <div className="px-4 py-10 text-center text-sm text-ink-400">Nothing yet</div>}
            {items.map((e) => {
              const Icon = BELL_ICON[e.type] ?? Bell
              const isNew = e.created_at > seen
              return (
                <button key={e.id} onClick={() => { close(); nav(`/e/${e.execution_id}`) }}
                  className={cn('flex w-full gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-brand-50/70', e.type === 'issue_raised' && 'bg-rose-50/60')}>
                  <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
                    e.type === 'issue_raised' ? 'bg-rose-100 text-rose-600' : 'bg-gradient-to-br from-pink-50 to-violet-100 text-brand-600')}><Icon size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-800">
                      {L.profileById[e.actor ?? '']?.full_name ?? 'System'}
                      {isNew && <span className="size-1.5 rounded-full bg-brand-500" />}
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
