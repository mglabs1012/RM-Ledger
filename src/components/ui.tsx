import {
  forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Inbox, Search, UploadCloud, X, type LucideIcon, Plus } from 'lucide-react'
import { cn } from '../lib/format'
import { statusMeta, type Status } from '../lib/types'

/* ═════════════════════════ Buttons ═════════════════════════ */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid' | 'soft' | 'dark'
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-xs hover:bg-brand-700 active:bg-brand-800',
  secondary: 'border border-ink-300 bg-white text-ink-800 shadow-xs hover:bg-ink-50 active:bg-ink-100',
  ghost: 'text-ink-700 hover:bg-ink-900/[0.06] active:bg-ink-900/10',
  soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100 active:bg-brand-200/70',
  danger: 'border border-ink-300 bg-white text-red-700 hover:bg-red-50 hover:border-red-300',
  'danger-solid': 'bg-red-600 text-white hover:bg-red-700 hover:shadow-soft',
  dark: 'bg-ink-900 text-white hover:bg-ink-800',
}
const SIZES: Record<Size, string> = {
  xs: 'h-7 gap-1 rounded-lg px-2.5 text-xs',
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  md: 'h-10 gap-2 rounded-[10px] px-4 text-sm',
  lg: 'h-12 gap-2 rounded-xl px-6 text-[15px]',
  icon: 'size-10 justify-center rounded-[10px]',
  'icon-sm': 'size-8 justify-center rounded-lg',
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }>(
  function Button({ variant = 'secondary', size = 'md', loading, className, children, disabled, ...p }, ref) {
    return (
      <button ref={ref} type="button" {...p} disabled={disabled || loading}
        className={cn('inline-flex shrink-0 select-none items-center whitespace-nowrap font-medium tracking-[0.005em] outline-none transition-all duration-150 ease-fluid',
          'focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45',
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
      <span className="label">{label}{required && <span className="ml-0.5 text-red-600">*</span>}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-500">{hint}</span>}
    </label>
  )
}

export function PageHeader({ title, subtitle, actions, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && <IconTile icon={Icon} />}
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold leading-tight sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function IconTile({ icon: Icon, tone = 'brand', size = 'md' }: { icon: LucideIcon; tone?: 'brand' | 'soft' | 'rose' | 'ink' | 'solid'; size?: 'sm' | 'md' }) {
  const t = {
    brand: 'bg-brand-50 text-brand-700',
    soft: 'bg-ink-100 text-ink-600',
    solid: 'bg-brand-600 text-white',
    rose: 'bg-red-50 text-red-700',
    ink: 'bg-ink-100 text-ink-500',
  }[tone]
  return (
    <span className={cn('flex shrink-0 items-center justify-center', size === 'sm' ? 'size-8 rounded-[10px]' : 'size-10 rounded-xl', t)}>
      <Icon size={size === 'sm' ? 16 : 19} strokeWidth={2} />
    </span>
  )
}

const STATUS_STYLE: Record<Status, { pill: string; dot: string }> = {
  scheduled: { pill: 'bg-ink-100 text-ink-700', dot: 'bg-ink-400' },
  in_progress: { pill: 'bg-brand-50 text-brand-700', dot: 'bg-brand-500' },
  executed: { pill: 'bg-violet-50 text-violet-700', dot: 'bg-violet-500' },
  on_hold: { pill: 'bg-red-50 text-red-700', dot: 'bg-red-500' },
  completed: { pill: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  delivered: { pill: 'bg-teal-50 text-teal-700', dot: 'bg-teal-500' },
  cancelled: { pill: 'bg-ink-100 text-ink-400 line-through', dot: 'bg-ink-300' },
}
export const statusDot = (s: Status) => STATUS_STYLE[s]?.dot ?? 'bg-ink-400'

export function StatusBadge({ status, size = 'md' }: { status: Status; size?: 'sm' | 'md' }) {
  const m = statusMeta(status)
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.scheduled
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium',
      size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs', s.pill)}>
      <span className={cn('size-1.5 rounded-full', s.dot)} />{m.label}
    </span>
  )
}

export function Badge({ children, tone = 'ink', className }: { children: ReactNode; tone?: 'ink' | 'brand' | 'rose' | 'amber' | 'emerald'; className?: string }) {
  const t = {
    ink: 'bg-ink-100 text-ink-600', brand: 'bg-brand-50 text-brand-700',
    rose: 'bg-red-50 text-red-700', amber: 'bg-amber-50 text-amber-800', emerald: 'bg-emerald-50 text-emerald-700',
  }[tone]
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium', t, className)}>{children}</span>
}

/** Material filter chip. */
export function Chip({ active, onClick, children, count, tone = 'brand' }: { active?: boolean; onClick?: () => void; children: ReactNode; count?: number; tone?: 'brand' | 'red' | 'amber' | 'slate' }) {
  const on = { brand: 'bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200', slate: 'bg-ink-900 text-white', red: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200', amber: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200' }[tone]
  return (
    <button type="button" onClick={onClick}
      className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors duration-150',
        active ? cn('border-transparent', on) : 'border-ink-300 bg-white text-ink-700 hover:bg-ink-50')}>
      {active && <Check size={14} strokeWidth={2.5} className="-ml-0.5 animate-pop" />}
      {children}
      {count != null && <span className={cn('text-xs tabular-nums', active ? 'opacity-80' : 'text-ink-500')}>{count}</span>}
    </button>
  )
}

const AVATAR_COLORS = [['#dde8ff', '#1c42b8'], ['#d3f8df', '#087443'], ['#fee4e2', '#b42318'], ['#fef0c7', '#93370d'], ['#ebe9fe', '#5925dc'], ['#cff9fe', '#0e7090'], ['#fce7f6', '#c11574'], ['#e6e9ee', '#364152']]
export function Avatar({ name, size = 32 }: { name?: string | null; size?: number }) {
  const initials = (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'
  const h = [...(name ?? '')].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.38, background: AVATAR_COLORS[h][0], color: AVATAR_COLORS[h][1] }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold">
      {initials}
    </span>
  )
}

const TONE: Record<string, string> = {
  brand: 'bg-brand-50 text-brand-700', rose: 'bg-red-50 text-red-700', amber: 'bg-amber-50 text-amber-700',
  sky: 'bg-sky-50 text-sky-700', emerald: 'bg-emerald-50 text-emerald-700', violet: 'bg-violet-50 text-violet-700',
}
export function StatCard({ label, value, icon: Icon, tone = 'brand', active, onClick, hint }: {
  label: string; value: ReactNode; icon: LucideIcon; tone?: 'brand' | 'rose' | 'amber' | 'sky' | 'emerald' | 'violet'; active?: boolean; onClick?: () => void; hint?: string
}) {
  return (
    <button type="button" onClick={onClick} title={hint}
      aria-pressed={active}
      className={cn('group flex min-w-0 items-start justify-between gap-2 rounded-2xl border bg-white px-4 py-3.5 text-left outline-none transition-[border-color,box-shadow,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-brand-600',
        active ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500' : 'border-ink-200 shadow-xs hover:border-ink-300 hover:shadow-card')}>
      <span className="min-w-0">
        <span className={cn('block truncate text-[13px]', active ? 'text-brand-700' : 'text-ink-500')}>{label}</span>
        <span className="mt-1.5 block text-[22px] font-semibold leading-none tabular-nums text-ink-900">{value}</span>
      </span>
      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-[10px]', TONE[tone])}><Icon size={16} /></span>
    </button>
  )
}

export function Empty({ children, icon: Icon = Inbox, title, action }: { children?: ReactNode; icon?: LucideIcon; title?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center animate-fade-in">
      <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-ink-100 text-ink-500"><Icon size={22} /></div>
      {title && <div className="text-[15px] font-medium text-ink-900">{title}</div>}
      {children && <div className="mt-1 max-w-sm text-sm text-ink-500">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-48 items-center justify-center', className)}>
      <div className="size-9 animate-spin rounded-full border-[3px] border-brand-100 border-t-brand-600" />
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton h-4', className)} />
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-ink-300 bg-white px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-500">{children}</kbd>
}

/** Thin indeterminate progress bar. */
export function ProgressBar({ className, value }: { className?: string; value?: number }) {
  return (
    <div className={cn('h-1 overflow-hidden rounded-full bg-brand-100', className)}>
      {value == null
        ? <div className="h-full w-full origin-left rounded-full bg-brand-600 animate-progress" />
        : <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500 ease-fluid" style={{ width: `${value}%` }} />}
    </div>
  )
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

export function Section({ id, title, icon: Icon, summary, open, onToggle, tone, badge, children, bodyClassName }: {
  id?: string; title: ReactNode; icon?: LucideIcon; summary?: ReactNode; open: boolean; onToggle: () => void
  tone?: 'red'; badge?: ReactNode; children: ReactNode; bodyClassName?: string
}) {
  return (
    <section id={id} className={cn('card scroll-mt-24 transition-shadow duration-200', open && 'shadow-card', tone === 'red' && 'border-red-200')}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="group flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 sm:px-5">
        {Icon && (
          <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-[10px] transition-colors duration-200',
            tone === 'red' ? 'bg-red-50 text-red-700' : open ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-600')}>
            <Icon size={17} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className={cn('text-[15px] font-medium', tone === 'red' ? 'text-red-700' : 'text-ink-900')}>{title}</div>
          {summary && (
            <div className={cn('truncate text-[13px] text-ink-500 transition-all duration-200', open ? 'max-h-0 opacity-0' : 'max-h-5 opacity-100')}>{summary}</div>
          )}
        </div>
        {badge}
        <span className={cn('flex size-8 items-center justify-center rounded-full text-ink-500 transition-all duration-300 ease-fluid group-hover:bg-ink-900/[0.06]', open && 'rotate-180')}>
          <ChevronDown size={18} />
        </span>
      </button>
      <Collapse open={open}>
        <div className={cn('px-4 pb-5 pt-1 sm:px-5', bodyClassName)}>{children}</div>
      </Collapse>
    </section>
  )
}

/* ═════════════════════════ Tabs (segmented control) ═════════════════════════ */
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
    <div ref={scroller} className={cn('no-scrollbar overflow-x-auto', className)}>
      <div ref={track} className="relative inline-flex gap-0.5 rounded-xl bg-ink-100 p-1">
        {pill && (
          <span className="absolute inset-y-1 rounded-lg bg-white shadow-soft transition-all duration-300 ease-fluid" style={{ left: pill.left, width: pill.width }} />
        )}
        {tabs.map((t) => {
          const on = value === t.key
          return (
            <button key={t.key} type="button" data-key={t.key} onClick={() => onChange(t.key)}
              className={cn('relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors duration-150',
                size === 'sm' ? 'h-7 px-3 text-xs' : 'h-8 px-3.5 text-[13px]', on ? 'text-ink-900' : 'text-ink-500 hover:text-ink-800')}>
              {t.icon && <t.icon size={15} className={cn('transition-colors', on && 'text-brand-600')} />}
              {t.label}
              {t.count != null && <span className={cn('text-[11px] tabular-nums', on ? 'text-brand-700' : 'text-ink-400')}>{t.count}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Small inline segmented choice (e.g. priority). */
export function Segmented<T extends string>({ value, onChange, options, className, tone }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string; tone?: (v: T) => string | undefined
}) {
  return (
    <div className={cn('flex h-10 rounded-[10px] bg-ink-100 p-1', className)}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button key={o.value} type="button" onClick={() => onChange(o.value)}
            className={cn('flex flex-1 items-center justify-center gap-1 rounded-[7px] px-2 text-[13px] font-medium transition-all duration-150',
              on ? cn('shadow-soft', tone?.(o.value) ?? 'bg-white text-ink-900') : 'text-ink-500 hover:text-ink-800')}>
            {o.label}
          </button>
        )
      })}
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
      const up = below < Math.min(maxH, 260) && above > below
      const maxHeight = Math.max(120, Math.min(maxH, up ? above : below))
      setPos(up
        ? { position: 'fixed', left, width, bottom: vh - r.top + 4, maxHeight, transformOrigin: 'bottom center' }
        : { position: 'fixed', left, width, top: r.bottom + 4, maxHeight, transformOrigin: 'top center' })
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

const SURFACE = 'z-[80] flex flex-col overflow-hidden rounded-[14px] border border-ink-200 bg-white shadow-pop animate-scale-in'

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
        <div ref={pop} style={pos} className={cn(SURFACE, className)} onMouseDown={(e) => e.stopPropagation()}>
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
      <Button ref={ref} variant={variant} size={size} onClick={toggle} title={title} className={cn(open && 'bg-ink-900/[0.06]', buttonClassName)}>{button}</Button>
    )}>
      {(close) => (
        <div className="overflow-y-auto py-1.5">
          {items.map((it, i) => it === 'divider'
            ? <div key={i} className="my-1.5 h-px bg-ink-200" />
            : (
              <button key={i} type="button" disabled={it.disabled} onClick={() => { close(); it.onClick() }}
                className={cn('flex h-10 w-full items-center gap-3 px-4 text-left text-sm transition-colors disabled:opacity-40',
                  it.danger ? 'text-red-700 hover:bg-red-50' : 'text-ink-800 hover:bg-ink-100')}>
                {it.icon && <it.icon size={17} className={it.danger ? '' : 'text-ink-500'} />}
                <span className="flex-1">{it.label}</span>
                {it.hint && <span className="text-xs text-ink-400">{it.hint}</span>}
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

export function Select({ value, onChange, options, placeholder = 'Select…', searchable, clearable, disabled, className, size = 'md', suggested, emptyLabel, minWidth, prefix, title, dark, icon: Icon, onCreate, createLabel = 'Add' }: {
  value: string | null | undefined; onChange: (v: string) => void; options: Opt[]; placeholder?: string; searchable?: boolean; clearable?: boolean
  disabled?: boolean; className?: string; size?: 'sm' | 'md'; suggested?: boolean; emptyLabel?: string; minWidth?: number; prefix?: ReactNode; title?: string; dark?: boolean; icon?: LucideIcon
  /** shows an "Add …" row for what was typed in the search box */
  onCreate?: (text: string) => void; createLabel?: string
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
  const showSearch = searchable ?? (all.length > 8 || !!onCreate)
  const typed = q.trim()
  const canCreate = !!onCreate && typed.length > 1 && !all.some((o) => o.label.toLowerCase() === typed.toLowerCase())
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
    else if (e.key === 'Enter') { e.preventDefault(); if (filtered[active]) choose(filtered[active].value); else if (canCreate) { onCreate!(typed); setOpen(false) } }
    else if (e.key === 'Tab') setOpen(false)
  }

  let lastGroup: string | undefined
  return (
    <>
      <button ref={btn} type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} onKeyDown={onKey} title={title}
        aria-haspopup="listbox" aria-expanded={open}
        className={cn('input flex items-center gap-2 text-left', size === 'sm' ? 'h-8 rounded-lg px-2.5 py-0 text-[13px]' : 'h-10',
          open && 'border-brand-500 ring-[3px] ring-brand-500/15', suggested && 'suggested',
          dark && 'border-white/15 bg-white/10 text-white hover:border-white/30 focus:border-white/40 focus:ring-0', className)}>
        {Icon && <Icon size={size === 'sm' ? 14 : 16} className="shrink-0 text-ink-500" />}
        {prefix}
        <span className={cn('min-w-0 flex-1 truncate', dark ? 'text-white/90' : !current ? 'text-ink-400' : current.value === '' ? 'text-ink-500' : 'text-ink-900')}>
          {current?.label ?? placeholder}
        </span>
        {clearable && value && !disabled && (
          <span role="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onChange('') }}
            className="-mr-1 rounded-full p-0.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"><X size={14} /></span>
        )}
        <ChevronDown size={size === 'sm' ? 15 : 17} className={cn('shrink-0 text-ink-500 transition-transform duration-200 ease-fluid', open && 'rotate-180', dark && 'text-white/70')} />
      </button>
      {open && createPortal(
        <div ref={pop} style={pos} role="listbox" onMouseDown={(e) => e.stopPropagation()} className={SURFACE}>
          {showSearch && (
            <div className="relative border-b border-ink-200 p-2">
              <Search size={15} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0) }} onKeyDown={onKey}
                placeholder={onCreate ? 'Search or type a new name…' : 'Search…'} className="h-9 w-full rounded-lg bg-ink-100 pl-9 pr-3 text-sm outline-none placeholder:text-ink-400" />
            </div>
          )}
          <div ref={list} className="overflow-y-auto overscroll-contain py-1.5" tabIndex={-1} onKeyDown={onKey}>
            {filtered.map((o, i) => {
              const header = o.group && o.group !== lastGroup ? o.group : null
              lastGroup = o.group
              const sel = o.value === (value ?? '')
              return (
                <div key={o.value + i}>
                  {header && <div className="eyebrow px-4 pb-1 pt-3">{header}</div>}
                  <button type="button" data-i={i} role="option" aria-selected={sel} onMouseEnter={() => setActive(i)} onClick={() => choose(o.value)}
                    className={cn('flex w-full items-center gap-2 px-4 py-2 text-left text-sm transition-colors duration-75',
                      i === active ? 'bg-ink-100' : '', sel ? 'text-brand-700' : 'text-ink-800')}>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate', o.value === '' && 'text-ink-500', sel && 'font-medium')}>{o.label}</span>
                      {o.hint && <span className="block truncate text-xs text-ink-500">{o.hint}</span>}
                    </span>
                    {sel && <Check size={16} strokeWidth={2.4} className="shrink-0 text-brand-600" />}
                  </button>
                </div>
              )
            })}
            {filtered.length === 0 && !canCreate && <div className="px-4 py-6 text-center text-sm text-ink-500">{onCreate ? 'Type a name to add it' : <>No matches for “{q}”</>}</div>}
            {canCreate && (
              <button type="button" onClick={() => { onCreate!(typed); setOpen(false) }}
                className="mt-1 flex w-full items-center gap-2 border-t border-ink-100 px-4 py-2.5 text-left text-sm font-medium text-brand-700 hover:bg-brand-50">
                <Plus size={16} /> {createLabel} “{typed}”
              </button>
            )}
          </div>
        </div>, document.body)}
    </>
  )
}

/* ═════════════════════════ Date picker ═════════════════════════ */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parseIso = (s: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}
export const todayIso = () => iso(new Date())
const niceDate = (s: string) => parseIso(s)?.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) ?? s

export function DatePicker({ value, onChange, placeholder = 'Pick a date', clearable = true, disabled, size = 'md', suggested, className, quick }: {
  value: string | null | undefined; onChange: (v: string | null) => void; placeholder?: string; clearable?: boolean
  disabled?: boolean; size?: 'sm' | 'md'; suggested?: boolean; className?: string; quick?: boolean
}) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const pos = useAnchor(btn, open, { width: 304, maxH: 420 })
  useDismiss([btn, pop], open, () => setOpen(false))
  const sel = parseIso(value)
  const [view, setView] = useState<Date>(() => sel ?? new Date())
  const [mode, setMode] = useState<'days' | 'months'>('days')
  const [focus, setFocus] = useState<Date>(() => sel ?? new Date())

  useEffect(() => {
    if (open) { const d = parseIso(value) ?? new Date(); setView(new Date(d.getFullYear(), d.getMonth(), 1)); setFocus(d); setMode('days') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const pick = (d: Date | null) => { onChange(d ? iso(d) : null); setOpen(false); btn.current?.focus() }
  const y = view.getFullYear(), m = view.getMonth()
  const first = new Date(y, m, 1)
  const start = new Date(y, m, 1 - first.getDay())
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  const today = todayIso()

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) { if (['ArrowDown', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setOpen(true) } return }
    if (mode !== 'days') return
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in step) {
      e.preventDefault()
      const n = new Date(focus.getFullYear(), focus.getMonth(), focus.getDate() + step[e.key])
      setFocus(n); if (n.getMonth() !== m || n.getFullYear() !== y) setView(new Date(n.getFullYear(), n.getMonth(), 1))
    } else if (e.key === 'Enter') { e.preventDefault(); pick(focus) }
  }

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} onKeyDown={onKey}
        className={cn('input flex items-center gap-2 text-left', size === 'sm' ? 'h-8 rounded-lg px-2.5 py-0 text-[13px]' : 'h-10',
          open && 'border-brand-500 ring-[3px] ring-brand-500/15', suggested && 'suggested', className)}>
        <CalendarDays size={size === 'sm' ? 14 : 16} className={cn('shrink-0', value ? 'text-brand-600' : 'text-ink-500')} />
        <span className={cn('min-w-0 flex-1 truncate', value ? 'text-ink-900' : 'text-ink-400')}>{value ? niceDate(value) : placeholder}</span>
        {clearable && value && !disabled && (
          <span role="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onChange(null) }}
            className="-mr-1 rounded-full p-0.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"><X size={14} /></span>
        )}
      </button>
      {open && createPortal(
        <div ref={pop} style={pos} onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey} className={cn(SURFACE, 'select-none p-3')}>
          <div className="flex items-center gap-1 pb-2">
            <button type="button" onClick={() => setMode(mode === 'days' ? 'months' : 'days')}
              className="flex h-9 items-center gap-1 rounded-full pl-3 pr-2 text-sm font-medium text-ink-900 transition-colors hover:bg-ink-100">
              {mode === 'days' ? `${MONTHS[m]} ${y}` : y}
              <ChevronDown size={16} className={cn('text-ink-500 transition-transform duration-200', mode === 'months' && 'rotate-180')} />
            </button>
            <div className="ml-auto flex">
              <button type="button" aria-label="Previous" onClick={() => setView(mode === 'days' ? new Date(y, m - 1, 1) : new Date(y - 1, m, 1))}
                className="flex size-9 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100"><ChevronLeft size={18} /></button>
              <button type="button" aria-label="Next" onClick={() => setView(mode === 'days' ? new Date(y, m + 1, 1) : new Date(y + 1, m, 1))}
                className="flex size-9 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100"><ChevronRight size={18} /></button>
            </div>
          </div>

          {mode === 'days' ? (
            <div key={`${y}-${m}`} className="animate-fade-in">
              <div className="grid grid-cols-7 pb-1">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} className="flex h-8 items-center justify-center text-xs font-medium text-ink-500">{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5">
                {days.map((d) => {
                  const k = iso(d)
                  const out = d.getMonth() !== m
                  const isSel = k === value
                  const isToday = k === today
                  const isFocus = k === iso(focus)
                  return (
                    <button key={k} type="button" onClick={() => pick(d)} onMouseEnter={() => setFocus(d)}
                      className={cn('mx-auto flex size-9 items-center justify-center rounded-full text-[13px] tabular-nums transition-colors duration-100',
                        isSel ? 'bg-brand-600 font-medium text-white' : isToday ? 'font-semibold text-brand-700 ring-1 ring-inset ring-brand-600' : out ? 'text-ink-300' : 'text-ink-800',
                        !isSel && isFocus && 'bg-ink-100')}>
                      {d.getDate()}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 py-1 animate-fade-in">
              {MONTHS.map((name, i) => (
                <button key={name} type="button" onClick={() => { setView(new Date(y, i, 1)); setMode('days') }}
                  className={cn('h-10 rounded-full text-sm transition-colors', i === m ? 'bg-brand-600 font-medium text-white' : 'text-ink-800 hover:bg-ink-100')}>
                  {name.slice(0, 3)}
                </button>
              ))}
            </div>
          )}

          <div className="mt-2 flex items-center gap-1 border-t border-ink-100 pt-2">
            <button type="button" onClick={() => pick(new Date())} className="h-8 rounded-full px-3 text-[13px] font-medium text-brand-700 hover:bg-brand-50">Today</button>
            {quick && <button type="button" onClick={() => { const d = new Date(); d.setDate(d.getDate() + 1); pick(d) }} className="h-8 rounded-full px-3 text-[13px] font-medium text-brand-700 hover:bg-brand-50">Tomorrow</button>}
            {clearable && value && <button type="button" onClick={() => pick(null)} className="ml-auto h-8 rounded-full px-3 text-[13px] font-medium text-ink-600 hover:bg-ink-100">Clear</button>}
          </div>
        </div>, document.body)}
    </>
  )
}

/* ═════════════════════════ Time picker (15-minute slots) ═════════════════════════ */
const fmtTime = (t: string) => {
  const [h, mi] = t.split(':').map(Number)
  if (isNaN(h)) return t
  return `${((h + 11) % 12) + 1}:${String(mi || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const SLOTS = Array.from({ length: (20 - 8) * 4 + 1 }, (_, i) => {
  const mins = 8 * 60 + i * 15
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
})
export function TimePicker({ value, onChange, suggested, disabled }: { value: string | null | undefined; onChange: (v: string | null) => void; suggested?: boolean; disabled?: boolean }) {
  const v = value ? value.slice(0, 5) : ''
  const opts = useMemo(() => {
    const list = v && !SLOTS.includes(v) ? [...SLOTS, v].sort() : SLOTS
    return list.map((t) => ({ value: t, label: fmtTime(t) }))
  }, [v])
  return <Select value={v} onChange={(x) => onChange(x || null)} options={opts} placeholder="Pick a time" clearable suggested={suggested} disabled={disabled} icon={Clock} searchable={false} />
}

/* ═════════════════════════ Switch ═════════════════════════ */
export function Switch({ checked, onChange, label, hint, disabled, className }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; hint?: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <label className={cn('flex cursor-pointer select-none items-start gap-3', disabled && 'cursor-not-allowed opacity-50', className)}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn('relative mt-px inline-flex h-6 w-10 shrink-0 items-center rounded-full outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2',
          checked ? 'bg-brand-600' : 'bg-ink-300')}>
        <span className={cn('flex size-[18px] items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ease-fluid', checked ? 'translate-x-[19px]' : 'translate-x-[3px]')}>
          {checked && <Check size={11} strokeWidth={3} className="text-brand-600" />}
        </span>
      </button>
      {(label || hint) && (
        <span className="min-w-0">
          {label && <span className="block text-sm text-ink-900">{label}</span>}
          {hint && <span className="block text-xs text-ink-500">{hint}</span>}
        </span>
      )}
    </label>
  )
}

/** Checkbox with a label, using the global checkbox style. */
export function Check2({ checked, onChange, label, className, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2.5 text-sm text-ink-800', disabled && 'cursor-not-allowed opacity-50', className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

/* ═════════════════════════ Drop zone ═════════════════════════ */
export function DropZone({ accept, multiple, onFiles, title = 'Drop a file here or click to browse', hint, disabled, compact, icon: Icon = UploadCloud, className }: {
  accept?: string; multiple?: boolean; onFiles: (f: File[]) => void; title?: ReactNode; hint?: ReactNode; disabled?: boolean; compact?: boolean; icon?: LucideIcon; className?: string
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
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); if (!disabled) setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); if (!disabled) take(e.dataTransfer.files) }}
      className={cn('group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed px-5 text-center outline-none transition-all duration-200 ease-fluid focus-visible:ring-2 focus-visible:ring-brand-600',
        compact ? 'py-5' : 'py-10',
        over ? 'border-brand-600 bg-brand-50' : 'border-ink-300 bg-ink-50/50 hover:border-brand-400 hover:bg-brand-50/40',
        disabled && 'pointer-events-none opacity-50', className)}>
      <span className={cn('flex items-center justify-center rounded-full bg-brand-50 text-brand-700 transition-transform duration-300 ease-spring group-hover:-translate-y-0.5',
        compact ? 'size-10' : 'size-12', over && '-translate-y-1 scale-110 bg-brand-600 text-white')}>
        <Icon size={compact ? 19 : 22} />
      </span>
      <span className="text-sm font-medium text-ink-900">{over ? 'Release to upload' : title}</span>
      {hint && <span className="max-w-md text-xs text-ink-500">{hint}</span>}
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
    const t = setTimeout(() => setMounted(false), 200)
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
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className={cn('absolute inset-0 bg-ink-900/40 transition-opacity duration-200', show ? 'opacity-100' : 'opacity-0')} onMouseDown={onClose} />
      <div role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}
        className={cn('relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[20px] bg-white shadow-lift',
          'transition-all duration-250 ease-fluid sm:max-h-[88vh] sm:rounded-[20px]', w,
          show ? 'translate-y-0 opacity-100 sm:scale-100' : 'translate-y-8 opacity-0 sm:translate-y-0 sm:scale-95')}>
        <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-ink-300 sm:hidden" />
        <div className="flex items-start gap-3.5 px-6 pb-3 pt-5">
          {icon && (
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tone === 'danger' ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700')}>
              {(() => { const I = icon; return <I size={19} /> })()}
            </span>
          )}
          <div className="min-w-0 flex-1 pt-0.5">
            <h3 className="text-[17px] font-semibold leading-snug">{title}</h3>
            {description && <p className="mt-1 text-sm text-ink-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="-mr-2 -mt-1 flex size-10 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-ink-900/[0.06] hover:text-ink-800"><X size={19} /></button>
        </div>
        <div className="overflow-y-auto px-6 pb-6">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-ink-100 px-6 py-4 sm:flex-row sm:justify-end [&>button]:justify-center">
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
        <Button variant="ghost" onClick={() => done(false)}>{cur?.cancelLabel ?? 'Cancel'}</Button>
        <Button autoFocus variant={danger ? 'danger-solid' : 'primary'} onClick={() => done(true)}>{cur?.confirmLabel ?? 'Confirm'}</Button>
      </>}>
      {cur?.message && <div className="text-sm leading-relaxed text-ink-600">{cur.message}</div>}
    </Modal>
  )
}

/* ═════════════════════════ misc ═════════════════════════ */
export function errMsg(e: unknown) {
  const m = e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : ''
  // the browser's own words for "no connection", and the database's for "not allowed"
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'No connection to the server. Check the internet and try again.'
  if (/row-level security|permission denied/i.test(m)) return 'You do not have permission to do this.'
  if (m) return m
  return String(e)
}

/** True while the screen matches, e.g. useMedia('(min-width: 768px)'). Lets a page draw only the layout in use. */
export function useMedia(query: string) {
  const [on, setOn] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const upd = () => setOn(m.matches)
    upd()
    m.addEventListener('change', upd)
    return () => m.removeEventListener('change', upd)
  }, [query])
  return on
}

/** Renders children at the end of <body>, so fixed bars always stick to the screen. */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}
