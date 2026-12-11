import {
  forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, ChevronDown, Inbox, Search, UploadCloud, X, type LucideIcon } from 'lucide-react'
import { cn } from '../lib/format'
import { statusMeta, type Status } from '../lib/types'

/* ═════════════════════════ Buttons ═════════════════════════ */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid' | 'soft' | 'dark'
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-gradient text-white shadow-glow hover:brightness-110 hover:shadow-[0_10px_28px_-8px_rgb(192_68_232/0.7)]',
  secondary: 'border border-ink-200 bg-white/90 text-ink-700 shadow-xs hover:border-ink-300 hover:bg-white hover:text-ink-900',
  ghost: 'text-ink-600 hover:bg-ink-900/5 hover:text-ink-900',
  soft: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200/70 hover:bg-brand-100',
  danger: 'border border-rose-200 bg-white/90 text-rose-600 shadow-xs hover:border-rose-300 hover:bg-rose-50',
  'danger-solid': 'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_8px_24px_-8px_rgb(225_29_72/0.6)] hover:brightness-110',
  dark: 'bg-ink-900 text-white hover:bg-ink-800',
}
const SIZES: Record<Size, string> = {
  xs: 'h-7 gap-1 rounded-lg px-2 text-xs',
  sm: 'h-8 gap-1.5 rounded-lg px-2.5 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2 rounded-2xl px-6 text-[15px]',
  icon: 'size-10 justify-center rounded-xl',
  'icon-sm': 'size-8 justify-center rounded-lg',
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }>(
  function Button({ variant = 'secondary', size = 'md', loading, className, children, disabled, ...p }, ref) {
    return (
      <button ref={ref} type="button" {...p} disabled={disabled || loading}
        className={cn('inline-flex shrink-0 select-none items-center whitespace-nowrap font-semibold outline-none transition-all duration-200 ease-fluid',
          'focus-visible:ring-4 focus-visible:ring-brand-500/20 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
          VARIANTS[variant], SIZES[size], className)}>
        {loading && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
        {children}
      </button>
    )
  },
)

/* ═════════════════════════ Text & layout ═════════════════════════ */
export function Field({ label, children, className, hint, required }: { label: ReactNode; children: ReactNode; className?: string; hint?: ReactNode; required?: boolean }) {
  return (
    <label className={cn('block min-w-0', className)}>
      <span className="label">{label}{required && <span className="ml-0.5 text-brand-500">*</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-400">{hint}</span>}
    </label>
  )
}

export function PageHeader({ title, subtitle, actions, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && <IconTile icon={Icon} />}
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-bold leading-tight sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function IconTile({ icon: Icon, tone = 'brand', size = 'md' }: { icon: LucideIcon; tone?: 'brand' | 'soft' | 'rose' | 'ink'; size?: 'sm' | 'md' }) {
  const t = {
    brand: 'bg-brand-gradient text-white shadow-glow',
    soft: 'bg-gradient-to-br from-pink-50 to-violet-100 text-brand-600 ring-1 ring-inset ring-brand-200/60',
    rose: 'bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200',
    ink: 'bg-ink-100 text-ink-500',
  }[tone]
  return (
    <span className={cn('flex shrink-0 items-center justify-center', size === 'sm' ? 'size-8 rounded-lg' : 'size-10 rounded-xl', t)}>
      <Icon size={size === 'sm' ? 15 : 18} strokeWidth={2.2} />
    </span>
  )
}

const STATUS_STYLE: Record<Status, { pill: string; dot: string }> = {
  scheduled: { pill: 'bg-ink-100 text-ink-600 ring-ink-300/50', dot: 'bg-ink-400' },
  in_progress: { pill: 'bg-sky-50 text-sky-700 ring-sky-300/50', dot: 'bg-sky-500' },
  executed: { pill: 'bg-violet-50 text-violet-700 ring-violet-300/50', dot: 'bg-violet-500' },
  on_hold: { pill: 'bg-rose-50 text-rose-700 ring-rose-300/60', dot: 'bg-rose-500 animate-pulse' },
  completed: { pill: 'bg-emerald-50 text-emerald-700 ring-emerald-300/50', dot: 'bg-emerald-500' },
  delivered: { pill: 'bg-teal-50 text-teal-700 ring-teal-300/50', dot: 'bg-teal-500' },
  cancelled: { pill: 'bg-ink-100 text-ink-400 line-through ring-ink-200', dot: 'bg-ink-300' },
}
export const statusDot = (s: Status) => STATUS_STYLE[s]?.dot ?? 'bg-ink-400'

export function StatusBadge({ status, size = 'md' }: { status: Status; size?: 'sm' | 'md' }) {
  const m = statusMeta(status)
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.scheduled
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset',
      size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs', s.pill)}>
      <span className={cn('size-1.5 rounded-full', s.dot)} />{m.label}
    </span>
  )
}

export function Badge({ children, tone = 'ink', className }: { children: ReactNode; tone?: 'ink' | 'brand' | 'rose' | 'amber' | 'emerald'; className?: string }) {
  const t = {
    ink: 'bg-ink-100 text-ink-600', brand: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200/70',
    rose: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200', amber: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
    emerald: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  }[tone]
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold', t, className)}>{children}</span>
}

export function Chip({ active, onClick, children, count, tone = 'brand' }: { active?: boolean; onClick?: () => void; children: ReactNode; count?: number; tone?: 'brand' | 'red' | 'amber' | 'slate' }) {
  const on = {
    brand: 'border-transparent bg-brand-gradient text-white shadow-glow',
    slate: 'border-transparent bg-brand-gradient text-white shadow-glow',
    red: 'border-transparent bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-[0_6px_18px_-6px_rgb(225_29_72/0.6)]',
    amber: 'border-transparent bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_6px_18px_-6px_rgb(245_158_11/0.6)]',
  }[tone]
  return (
    <button type="button" onClick={onClick}
      className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-all duration-200 ease-fluid active:scale-95',
        active ? on : 'border-ink-200 bg-white/80 text-ink-600 hover:border-brand-300 hover:text-ink-900')}>
      {children}
      {count != null && <span className={cn('min-w-5 rounded-full px-1.5 text-center text-[10px] leading-4', active ? 'bg-white/25' : 'bg-ink-100 text-ink-500')}>{count}</span>}
    </button>
  )
}

export function Avatar({ name, size = 32 }: { name?: string | null; size?: number }) {
  const initials = (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'
  const palettes = ['from-pink-400 to-fuchsia-600', 'from-fuchsia-400 to-violet-600', 'from-violet-400 to-indigo-600', 'from-rose-400 to-pink-600', 'from-purple-400 to-fuchsia-600']
  const h = [...(name ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0) % palettes.length
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-bold text-white ring-2 ring-white', palettes[h])}>
      {initials}
    </span>
  )
}

export function StatCard({ label, value, icon: Icon, tone = 'brand', active, onClick, hint }: {
  label: string; value: ReactNode; icon: LucideIcon; tone?: 'brand' | 'rose' | 'amber' | 'sky' | 'emerald' | 'violet'; active?: boolean; onClick?: () => void; hint?: string
}) {
  const t = {
    brand: 'from-pink-500 to-fuchsia-600', rose: 'from-rose-500 to-red-600', amber: 'from-amber-400 to-orange-500',
    sky: 'from-sky-400 to-indigo-500', emerald: 'from-emerald-400 to-teal-600', violet: 'from-violet-500 to-purple-700',
  }[tone]
  return (
    <button type="button" onClick={onClick} title={hint}
      className={cn('group relative overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-300 ease-fluid sm:p-4',
        active ? 'border-transparent bg-white shadow-pop ring-2 ring-brand-400/70' : 'border-ink-200/70 bg-white/80 shadow-card hover:-translate-y-0.5 hover:shadow-pop')}>
      <div className={cn('pointer-events-none absolute -right-6 -top-6 size-20 rounded-full bg-gradient-to-br opacity-10 transition-all duration-500 group-hover:scale-125 group-hover:opacity-20', t)} />
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold text-ink-500">{label}</span>
        <span className={cn('flex size-7 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm', t)}><Icon size={14} strokeWidth={2.4} /></span>
      </div>
      <div className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-ink-900">{value}</div>
    </button>
  )
}

export function Empty({ children, icon: Icon = Inbox, title, action }: { children?: ReactNode; icon?: LucideIcon; title?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center animate-fade-in">
      <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-50 to-violet-100 text-brand-500 ring-1 ring-inset ring-brand-200/60">
        <Icon size={24} />
      </div>
      {title && <div className="text-sm font-semibold text-ink-800">{title}</div>}
      {children && <div className="mt-1 max-w-sm text-sm text-ink-400">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-48 items-center justify-center', className)}>
      <div className="relative size-10">
        <div className="absolute inset-0 rounded-full border-[3px] border-brand-100" />
        <div className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-r-violet-500 border-t-pink-500" />
      </div>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton h-4', className)} />
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-ink-200 bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-ink-500 shadow-xs">{children}</kbd>
}

/* ═════════════════════════ Collapse & sections ═════════════════════════ */
export function Collapse({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  const [settled, setSettled] = useState(open)
  useEffect(() => { if (!open) setSettled(false) }, [open])
  return (
    <div className="collapse-grid" data-open={open} data-settled={open && settled} aria-hidden={!open} inert={!open}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && open) setSettled(true) }}>
      <div className="collapse-inner"><div className={className}>{children}</div></div>
    </div>
  )
}

export function Section({ id, title, icon, summary, open, onToggle, tone, badge, children, bodyClassName }: {
  id?: string; title: ReactNode; icon?: LucideIcon; summary?: ReactNode; open: boolean; onToggle: () => void
  tone?: 'red'; badge?: ReactNode; children: ReactNode; bodyClassName?: string
}) {
  return (
    <section id={id} className={cn('card scroll-mt-28 transition-shadow duration-300', tone === 'red' && 'border-rose-200 ring-1 ring-rose-200/60')}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="group flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15 sm:px-5">
        {icon && <IconTile icon={icon} tone={tone === 'red' ? 'rose' : open ? 'brand' : 'soft'} size="sm" />}
        <div className="min-w-0 flex-1">
          <div className={cn('text-[15px] font-bold tracking-tight', tone === 'red' ? 'text-rose-700' : 'text-ink-900')}>{title}</div>
          {summary && (
            <div className={cn('truncate text-xs text-ink-400 transition-all duration-300', open ? 'max-h-0 opacity-0' : 'max-h-5 opacity-100')}>{summary}</div>
          )}
        </div>
        {badge}
        <span className={cn('flex size-7 items-center justify-center rounded-lg text-ink-400 transition-all duration-300 ease-fluid group-hover:bg-ink-900/5 group-hover:text-ink-700', open && 'rotate-180')}>
          <ChevronDown size={17} />
        </span>
      </button>
      <Collapse open={open}>
        <div className={cn('border-t border-ink-100 px-4 py-4 sm:px-5 sm:py-5', bodyClassName)}>{children}</div>
      </Collapse>
    </section>
  )
}

/* ═════════════════════════ Tabs (segmented, sliding pill) ═════════════════════════ */
export function Tabs<T extends string>({ tabs, value, onChange, className, size = 'md' }: {
  tabs: { key: T; label: ReactNode; icon?: LucideIcon; count?: number }[]; value: T; onChange: (t: T) => void; className?: string; size?: 'sm' | 'md'
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)

  useLayoutEffect(() => {
    const measure = () => {
      const el = track.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(value)}"]`)
      if (!el) return setPill(null)
      setPill({ left: el.offsetLeft, width: el.offsetWidth })
      const sc = scroller.current
      if (sc && (el.offsetLeft < sc.scrollLeft || el.offsetLeft + el.offsetWidth > sc.scrollLeft + sc.clientWidth)) {
        sc.scrollTo({ left: el.offsetLeft - 24, behavior: 'smooth' })
      }
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (track.current) ro.observe(track.current)
    return () => ro.disconnect()
  }, [value, tabs.length])

  return (
    <div ref={scroller} className={cn('no-scrollbar -mx-1 overflow-x-auto px-1 py-1', className)}>
      <div ref={track} className="glass relative inline-flex gap-0.5 rounded-2xl p-1 shadow-soft">
        {pill && (
          <span className="absolute inset-y-1 rounded-xl bg-white shadow-[0_1px_2px_rgb(60_20_90/0.06),0_4px_12px_-4px_rgb(60_20_90/0.18)] ring-1 ring-ink-200/50 transition-all duration-300 ease-fluid"
            style={{ left: pill.left, width: pill.width }} />
        )}
        {tabs.map((t) => {
          const on = value === t.key
          return (
            <button key={t.key} type="button" data-key={t.key} onClick={() => onChange(t.key)}
              className={cn('relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl font-semibold transition-colors duration-200',
                size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-3.5 text-[13px]', on ? 'text-ink-900' : 'text-ink-500 hover:text-ink-800')}>
              {t.icon && <t.icon size={15} className={cn('transition-colors', on ? 'text-brand-500' : '')} />}
              {t.label}
              {t.count != null && (
                <span className={cn('min-w-5 rounded-full px-1.5 text-center text-[10px] leading-[18px] transition-colors',
                  on ? 'bg-brand-gradient text-white' : 'bg-ink-100 text-ink-500')}>{t.count}</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ═════════════════════════ Floating layer helpers ═════════════════════════ */
function useAnchor(ref: RefObject<HTMLElement | null>, open: boolean, o: { width?: number; minWidth?: number; align?: 'start' | 'end'; maxH?: number } = {}) {
  const [pos, setPos] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' })
  useLayoutEffect(() => {
    if (!open) return
    const upd = () => {
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const vw = window.innerWidth, vh = window.innerHeight
      const width = Math.min(o.width ?? Math.max(r.width, o.minWidth ?? 0), vw - 16)
      let left = o.align === 'end' ? r.right - width : r.left
      left = Math.max(8, Math.min(left, vw - width - 8))
      const maxH = o.maxH ?? 320
      const below = vh - r.bottom - 12, above = r.top - 12
      const up = below < Math.min(maxH, 240) && above > below
      const maxHeight = Math.max(120, Math.min(maxH, up ? above : below))
      setPos(up
        ? { position: 'fixed', left, width, bottom: vh - r.top + 6, maxHeight, transformOrigin: 'bottom center' }
        : { position: 'fixed', left, width, top: r.bottom + 6, maxHeight, transformOrigin: 'top center' })
    }
    upd()
    window.addEventListener('resize', upd)
    window.addEventListener('scroll', upd, true)
    return () => { window.removeEventListener('resize', upd); window.removeEventListener('scroll', upd, true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return pos
}

function useDismiss(refs: RefObject<HTMLElement | null>[], open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent | TouchEvent) => { if (!refs.some((r) => r.current?.contains(e.target as Node))) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    document.addEventListener('mousedown', down)
    document.addEventListener('touchstart', down)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('touchstart', down); document.removeEventListener('keydown', key, true) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
}

/** A floating panel anchored to its trigger. Renders in a portal so it is never clipped. */
export function Popover({ trigger, children, width = 260, align = 'end', maxH = 480, className }: {
  trigger: (p: { ref: RefObject<HTMLButtonElement | null>; open: boolean; toggle: () => void }) => ReactNode
  children: (close: () => void) => ReactNode; width?: number; align?: 'start' | 'end'; maxH?: number; className?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const pos = useAnchor(ref, open, { width, align, maxH })
  useDismiss([ref, pop], open, () => setOpen(false))
  return (
    <>
      {trigger({ ref, open, toggle: () => setOpen((o) => !o) })}
      {open && createPortal(
        <div ref={pop} style={pos} className={cn('glass z-[80] flex flex-col overflow-hidden rounded-2xl shadow-pop animate-scale-in', className)}
          onMouseDown={(e) => e.stopPropagation()}>
          {children(() => setOpen(false))}
        </div>, document.body)}
    </>
  )
}

export type MenuItem = { label: ReactNode; icon?: LucideIcon; onClick: () => void; danger?: boolean; hint?: string; disabled?: boolean } | 'divider'

export function Menu({ items, button, buttonClassName, align = 'end', width = 230, title, variant = 'secondary', size = 'md' }: {
  items: MenuItem[]; button: ReactNode; buttonClassName?: string; align?: 'start' | 'end'; width?: number; title?: string; variant?: Variant; size?: Size
}) {
  return (
    <Popover width={width} align={align} trigger={({ ref, toggle, open }) => (
      <Button ref={ref} variant={variant} size={size} onClick={toggle} title={title} className={cn(open && 'ring-4 ring-brand-500/10', buttonClassName)}>{button}</Button>
    )}>
      {(close) => (
        <div className="overflow-y-auto p-1.5">
          {items.map((it, i) => it === 'divider'
            ? <div key={i} className="my-1 h-px bg-ink-200/70" />
            : (
              <button key={i} type="button" disabled={it.disabled} onClick={() => { close(); it.onClick() }}
                className={cn('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors disabled:opacity-40',
                  it.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-ink-700 hover:bg-brand-50/80 hover:text-ink-900')}>
                {it.icon && <it.icon size={16} className={it.danger ? '' : 'text-ink-400'} />}
                <span className="flex-1">{it.label}</span>
                {it.hint && <span className="text-[11px] text-ink-400">{it.hint}</span>}
              </button>
            ))}
        </div>
      )}
    </Popover>
  )
}

/* ═════════════════════════ Select (custom dropdown) ═════════════════════════ */
export type Opt = { value: string; label: string; hint?: string; group?: string }
export const toOpts = <T,>(arr: T[], value: (x: T) => string, label: (x: T) => string, hint?: (x: T) => string | undefined, group?: (x: T) => string | undefined): Opt[] =>
  arr.map((x) => ({ value: value(x), label: label(x), hint: hint?.(x), group: group?.(x) }))

export function Select({ value, onChange, options, placeholder = 'Select…', searchable, clearable, disabled, className, size = 'md', suggested, emptyLabel, minWidth, prefix, title, dark }: {
  value: string | null | undefined; onChange: (v: string) => void; options: Opt[]; placeholder?: string; searchable?: boolean; clearable?: boolean
  disabled?: boolean; className?: string; size?: 'sm' | 'md'; suggested?: boolean; emptyLabel?: string; minWidth?: number; prefix?: ReactNode; title?: string; dark?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const pos = useAnchor(btn, open, { minWidth: minWidth ?? 220, maxH: 340 })
  useDismiss([btn, pop], open, () => setOpen(false))

  const all = useMemo(() => (emptyLabel != null ? [{ value: '', label: emptyLabel }, ...options] : options), [options, emptyLabel])
  const showSearch = searchable ?? all.length > 8
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? all.filter((o) => `${o.label} ${o.hint ?? ''} ${o.group ?? ''}`.toLowerCase().includes(s)) : all
  }, [all, q])
  const current = all.find((o) => o.value === (value ?? ''))

  useEffect(() => {
    if (open) { setQ(''); setActive(Math.max(0, all.findIndex((o) => o.value === (value ?? '')))) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useEffect(() => { list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active, open])

  const choose = (v: string) => { onChange(v); setOpen(false); btn.current?.focus() }
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setOpen(true) }
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(filtered.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) choose(filtered[active].value) }
    else if (e.key === 'Tab') setOpen(false)
  }

  let lastGroup: string | undefined
  return (
    <>
      <button ref={btn} type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} onKeyDown={onKey} title={title}
        aria-haspopup="listbox" aria-expanded={open}
        className={cn('input flex items-center gap-2 text-left', size === 'sm' ? 'h-8 rounded-lg px-2.5 py-0 text-xs' : 'h-10',
          open && 'border-brand-400 ring-4 ring-brand-500/12', suggested && 'suggested', dark && 'border-white/15 bg-white/10 text-white hover:border-white/30 focus:bg-white/15', className)}>
        {prefix}
        <span className={cn('min-w-0 flex-1 truncate', dark ? 'text-white/85' : !current?.value && !current?.label ? 'text-ink-400' : current?.value === '' ? 'text-ink-500' : 'text-ink-800')}>
          {current?.label ?? placeholder}
        </span>
        {clearable && value && !disabled && (
          <span role="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onChange('') }}
            className="-mr-1 rounded-md p-0.5 text-ink-300 transition-colors hover:bg-ink-100 hover:text-ink-600"><X size={14} /></span>
        )}
        <ChevronDown size={size === 'sm' ? 14 : 16} className={cn('shrink-0 text-ink-400 transition-transform duration-300 ease-fluid', open && 'rotate-180 text-brand-500')} />
      </button>
      {open && createPortal(
        <div ref={pop} style={pos} role="listbox" onMouseDown={(e) => e.stopPropagation()}
          className="glass z-[80] flex flex-col overflow-hidden rounded-2xl shadow-pop animate-scale-in">
          {showSearch && (
            <div className="relative border-b border-ink-200/60 p-1.5">
              <Search size={14} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0) }} onKeyDown={onKey}
                placeholder="Type to search…" className="h-9 w-full rounded-xl bg-ink-900/[0.035] pl-8 pr-3 text-sm outline-none placeholder:text-ink-400 focus:bg-ink-900/5" />
            </div>
          )}
          <div ref={list} className="overflow-y-auto overscroll-contain p-1.5" tabIndex={-1} onKeyDown={onKey}>
            {filtered.map((o, i) => {
              const header = o.group && o.group !== lastGroup ? o.group : null
              lastGroup = o.group
              const sel = o.value === (value ?? '')
              return (
                <div key={o.value + i}>
                  {header && <div className="px-3 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-400">{header}</div>}
                  <button type="button" data-i={i} role="option" aria-selected={sel} onMouseEnter={() => setActive(i)} onClick={() => choose(o.value)}
                    className={cn('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors duration-100',
                      i === active ? 'bg-brand-50 text-ink-900' : 'text-ink-700', sel && 'font-semibold')}>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate', o.value === '' && 'text-ink-500')}>{o.label}</span>
                      {o.hint && <span className="block truncate text-[11px] font-normal text-ink-400">{o.hint}</span>}
                    </span>
                    {sel && <Check size={15} strokeWidth={2.6} className="shrink-0 text-brand-500 animate-pop" />}
                  </button>
                </div>
              )
            })}
            {filtered.length === 0 && <div className="px-3 py-6 text-center text-sm text-ink-400">No matches for “{q}”</div>}
          </div>
        </div>, document.body)}
    </>
  )
}

/* ═════════════════════════ Switch ═════════════════════════ */
export function Switch({ checked, onChange, label, hint, disabled, className }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; hint?: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <label className={cn('flex cursor-pointer select-none items-start gap-3', disabled && 'cursor-not-allowed opacity-50', className)}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn('relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full outline-none transition-all duration-300 ease-fluid focus-visible:ring-4 focus-visible:ring-brand-500/20',
          checked ? 'bg-brand-gradient shadow-glow' : 'bg-ink-200')}>
        <span className={cn('inline-block size-5 rounded-full bg-white shadow-md transition-transform duration-300 ease-spring', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
      </button>
      {(label || hint) && (
        <span className="min-w-0">
          {label && <span className="block text-sm font-medium text-ink-800">{label}</span>}
          {hint && <span className="block text-xs text-ink-400">{hint}</span>}
        </span>
      )}
    </label>
  )
}

/** Checkbox with a label, using the global custom checkbox style. */
export function Check2({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2.5 text-sm text-ink-700', disabled && 'cursor-not-allowed opacity-50', className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/* ═════════════════════════ Drop zone ═════════════════════════ */
export function DropZone({ accept, multiple, onFiles, title = 'Drop a file here or click to browse', hint, disabled, compact, icon: Icon = UploadCloud }: {
  accept?: string; multiple?: boolean; onFiles: (f: File[]) => void; title?: ReactNode; hint?: ReactNode; disabled?: boolean; compact?: boolean; icon?: LucideIcon
}) {
  const [over, setOver] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const take = (list: FileList | null | undefined) => {
    const fs = Array.from(list ?? [])
    if (fs.length) onFiles(multiple ? fs : fs.slice(0, 1))
  }
  return (
    <div role="button" tabIndex={disabled ? -1 : 0}
      onClick={() => !disabled && ref.current?.click()}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !disabled) { e.preventDefault(); ref.current?.click() } }}
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files) }}
      className={cn('group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-5 text-center outline-none transition-all duration-300 ease-fluid focus-visible:ring-4 focus-visible:ring-brand-500/15',
        compact ? 'py-5' : 'py-9',
        over ? 'scale-[1.01] border-brand-400 bg-brand-50/80' : 'border-ink-200 bg-white/60 hover:border-brand-300 hover:bg-brand-50/40',
        disabled && 'pointer-events-none opacity-50')}>
      <span className={cn('flex items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-glow transition-transform duration-300 ease-spring group-hover:-translate-y-1',
        compact ? 'size-9' : 'size-12', over && '-translate-y-1 scale-110')}>
        <Icon size={compact ? 17 : 22} />
      </span>
      <span className="text-sm font-semibold text-ink-800">{over ? 'Release to upload' : title}</span>
      {hint && <span className="text-xs text-ink-400">{hint}</span>}
      <input ref={ref} type="file" hidden accept={accept} multiple={multiple}
        onChange={(e) => { take(e.target.files); e.target.value = '' }} />
    </div>
  )
}

/* ═════════════════════════ Modal ═════════════════════════ */
export function Modal({ open, onClose, title, description, icon, children, wide, size, footer, tone }: {
  open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; icon?: LucideIcon; children?: ReactNode
  wide?: boolean; size?: 'sm' | 'md' | 'lg' | 'xl'; footer?: ReactNode; tone?: 'danger'
}) {
  const [mounted, setMounted] = useState(open)
  const [show, setShow] = useState(false)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (open) {
      setMounted(true)
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShow(true)))
      return () => cancelAnimationFrame(r)
    }
    setShow(false)
    const t = setTimeout(() => setMounted(false), 220)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [open])

  if (!mounted) return null
  const w = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl' }[size ?? (wide ? 'lg' : 'md')]

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-start sm:p-6 sm:pt-[7vh]">
      <div className={cn('absolute inset-0 bg-ink-900/35 backdrop-blur-[3px] transition-opacity duration-200', show ? 'opacity-100' : 'opacity-0')} onMouseDown={onClose} />
      <div role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}
        className={cn('relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-white/80 bg-white/95 shadow-pop backdrop-blur-xl',
          'transition-all duration-300 ease-fluid sm:max-h-[86vh] sm:rounded-3xl', w,
          show ? 'translate-y-0 opacity-100 sm:scale-100' : 'translate-y-10 opacity-0 sm:translate-y-3 sm:scale-[0.97]')}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-brand-50/80 to-transparent" />
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-ink-200 sm:hidden" />
        <div className="relative flex items-start gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
          {icon && <IconTile icon={icon} tone={tone === 'danger' ? 'rose' : 'brand'} />}
          <div className="min-w-0 flex-1 pt-0.5">
            <h3 className="text-[17px] font-bold leading-snug">{title}</h3>
            {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="-mr-1 rounded-xl p-2 text-ink-400 transition-all hover:rotate-90 hover:bg-ink-900/5 hover:text-ink-700"><X size={18} /></button>
        </div>
        <div className="relative overflow-y-auto px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
        {footer && (
          <div className="relative flex flex-col-reverse gap-2 border-t border-ink-100 bg-ink-50/70 px-5 py-3.5 sm:flex-row sm:justify-end sm:px-6 [&>button]:justify-center">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/* ═════════════════════════ Confirm dialog (replaces window.confirm) ═════════════════════════ */
type Ask = { title: ReactNode; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: 'danger' | 'brand' }
let pushAsk: ((a: Ask & { resolve: (v: boolean) => void }) => void) | null = null

export function ask(a: Ask): Promise<boolean> {
  return new Promise((resolve) => (pushAsk ? pushAsk({ ...a, resolve }) : resolve(window.confirm(String(a.title)))))
}

export function ConfirmHost() {
  const [cur, setCur] = useState<(Ask & { resolve: (v: boolean) => void }) | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    pushAsk = (a) => { setCur(a); setOpen(true) }
    return () => { pushAsk = null }
  }, [])
  const done = (v: boolean) => { cur?.resolve(v); setOpen(false) }
  const danger = cur?.tone === 'danger'
  return (
    <Modal open={open} onClose={() => done(false)} size="sm" title={cur?.title} icon={danger ? AlertTriangle : undefined} tone={danger ? 'danger' : undefined}
      footer={<>
        <Button onClick={() => done(false)}>{cur?.cancelLabel ?? 'Cancel'}</Button>
        <Button autoFocus variant={danger ? 'danger-solid' : 'primary'} onClick={() => done(true)}>{cur?.confirmLabel ?? 'Confirm'}</Button>
      </>}>
      {cur?.message && <div className="text-sm leading-relaxed text-ink-600">{cur.message}</div>}
    </Modal>
  )
}

/* ═════════════════════════ misc ═════════════════════════ */
export function errMsg(e: unknown) {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: string }).message)
  return String(e)
}

/** Renders children at the end of <body>, so fixed bars always stick to the screen. */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}
