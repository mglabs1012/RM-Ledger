import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, ChevronsUpDown, Inbox, KeyRound, LogOut, Plus, Settings2, Table2, WifiOff, type LucideIcon } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { usePending } from '../lib/pending'
import { cn } from '../lib/format'
import type { Profile } from '../lib/types'
import { NotificationBell, useAutoSro, useRealtime } from './Notifications'
import { PasswordDialog } from './Password'
import { Avatar, Button, Popover, useMedia } from './ui'

type NavItem = { to: string; label: string; icon: LucideIcon; badge?: number }

export default function Layout({ children }: { children: ReactNode }) {
  const { role } = useAuth()
  const online = useOnline()
  const loc = useLocation()
  const nav = useNavigate()
  const wide = useMedia('(min-width: 1024px)')
  const { urgent } = usePending()
  useRealtime()
  useAutoSro(role === 'admin')
  // every page opens at the top; the ledger goes back to where you were
  useLayoutEffect(() => { if (loc.pathname !== '/') window.scrollTo(0, 0) }, [loc.pathname])

  const items: NavItem[] = [
    { to: '/', label: 'Ledger', icon: Table2 },
    { to: '/pending', label: 'Pending', icon: Inbox, badge: urgent },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    ...(role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: Settings2 }] : []),
  ]
  const onRecord = loc.pathname.startsWith('/e/')

  return (
    <div className="flex min-h-dvh">
      {wide && (
        <aside className="sticky top-0 flex h-dvh w-60 shrink-0 flex-col border-r border-ink-200 bg-white px-3 py-4">
          <div className="flex items-center justify-between pl-2">
            <Brand />
            <NotificationBell wide />
          </div>
          <Button variant="primary" className="mt-5 w-full justify-center" onClick={() => nav('/e/new')}><Plus size={17} /> New execution</Button>
          <nav className="mt-5 flex flex-1 flex-col gap-0.5">
            {items.map((n) => {
              const on = isActive(n.to, loc.pathname)
              return (
                <NavLink key={n.to} to={n.to}
                  className={cn('flex h-10 items-center gap-3 rounded-[10px] px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-brand-600',
                    on ? 'bg-ink-100 font-medium text-ink-900' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900')}>
                  <n.icon size={18} className={on ? 'text-brand-600' : 'text-ink-400'} />{n.label}
                  {!!n.badge && <span className="ml-auto min-w-5 rounded-full bg-red-50 px-1.5 text-center text-xs font-semibold leading-5 text-red-700">{n.badge}</span>}
                </NavLink>
              )
            })}
          </nav>
          <UserMenu wide />
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {!wide && (
          <header className="sticky top-0 z-40 flex h-14 items-center border-b border-ink-200 bg-white/90 px-3 backdrop-blur sm:px-5">
            <Brand />
            <div className="ml-auto flex items-center gap-1"><NotificationBell /><UserMenu /></div>
          </header>
        )}
        {!online && (
          <div role="status" className="flex items-center justify-center gap-2 bg-ink-900 px-4 py-2 text-sm text-white animate-fade-in">
            <WifiOff size={15} /> No internet connection. Changes can't be saved.
          </div>
        )}
        <main key={loc.pathname} className={cn('mx-auto w-full max-w-[1440px] flex-1 animate-fade-in px-3 pb-10 pt-5 sm:px-6 lg:pt-7', !onRecord && 'pb-28 lg:pb-10')}>
          {children}
        </main>
      </div>

      {!wide && !onRecord && <BottomNav items={items} />}
    </div>
  )
}

const isActive = (to: string, path: string) => (to === '/' ? path === '/' || path.startsWith('/e/') : path.startsWith(to))

const Brand = () => (
  <Link to="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-600">
    <img src="/icon.svg" className="size-8 rounded-[9px]" alt="" />
    <span className="text-[16px] font-semibold tracking-tight text-ink-900">RM Ledger</span>
  </Link>
)

/* ───────── phone and tablet: bottom menu + floating New button ───────── */
function BottomNav({ items }: { items: NavItem[] }) {
  const loc = useLocation()
  const nav = useNavigate()
  return (
    <>
      <button onClick={() => nav('/e/new')} aria-label="New execution" style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
        className="fixed right-4 z-30 flex size-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lift transition-transform active:scale-95">
        <Plus size={24} />
      </button>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-ink-200 bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {items.map((n) => {
          const on = isActive(n.to, loc.pathname)
          return (
            <NavLink key={n.to} to={n.to} className={cn('flex flex-1 flex-col items-center gap-1 py-2.5 text-xs transition-colors', on ? 'font-medium text-brand-700' : 'text-ink-500')}>
              <span className="relative">
                <n.icon size={21} />
                {!!n.badge && <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">{n.badge > 99 ? '99+' : n.badge}</span>}
              </span>
              {n.label}
            </NavLink>
          )
        })}
      </nav>
    </>
  )
}

/* ───────── account menu ───────── */
function UserMenu({ wide }: { wide?: boolean }) {
  const { profile, role, signOut } = useAuth()
  const [pw, setPw] = useState<Profile | null>(null)
  const roleName = role === 'admin' ? 'Admin' : 'Employee'
  const item = 'flex h-10 w-full items-center gap-3 px-4 text-left text-sm text-ink-800 transition-colors hover:bg-ink-50'
  return (
    <>
      <Popover width={wide ? 214 : 260} align={wide ? 'start' : 'end'} trigger={({ ref, toggle, open }) => (
        <button ref={ref} onClick={toggle} aria-label="Your account"
          className={cn('flex items-center gap-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600',
            wide ? 'w-full rounded-xl p-2 text-left hover:bg-ink-50' : 'rounded-full p-1', open && 'bg-ink-50')}>
          <Avatar name={profile?.full_name} size={34} />
          {wide && (
            <>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[13px] font-medium text-ink-900">{profile?.full_name}</span>
                <span className="block text-xs text-ink-500">{roleName}</span>
              </span>
              <ChevronsUpDown size={15} className="text-ink-400" />
            </>
          )}
        </button>
      )}>
        {(close) => (
          <>
            <div className="border-b border-ink-100 px-4 py-3">
              <div className="truncate text-sm font-medium text-ink-900">{profile?.full_name}</div>
              <div className="truncate text-xs text-ink-500">{profile?.username} · {roleName}</div>
            </div>
            <div className="py-1.5">
              {role === 'admin' && <button className={item} onClick={() => { close(); setPw(profile) }}><KeyRound size={16} className="text-ink-500" /> Change password</button>}
              <button className={item} onClick={() => { close(); signOut() }}><LogOut size={16} className="text-ink-500" /> Sign out</button>
            </div>
          </>
        )}
      </Popover>
      <PasswordDialog person={pw} onClose={() => setPw(null)} />
    </>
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
