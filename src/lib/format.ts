import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { Lookups } from './api'
import { FIELD_LABELS, statusMeta, type Execution } from './types'

export const fmtDate = (d?: string | null) => (d ? format(parseISO(d), 'dd MMM yyyy') : '')
export const fmtDateTime = (d?: string | null) => (d ? format(parseISO(d), 'dd MMM yyyy, h:mm a') : '')
export const fmtMoney = (n?: number | null) => (n == null ? '' : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }))
export const daysSince = (d?: string | null) => (d ? differenceInCalendarDays(new Date(), parseISO(d)) : null)
/** "5 min ago", "yesterday", then the date. */
export function timeAgo(d?: string | null) {
  if (!d) return ''
  const t = parseISO(d), mins = Math.floor((Date.now() - t.getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const days = differenceInCalendarDays(new Date(), t)
  if (days === 0) return `${Math.floor(mins / 60)} h ago`
  if (days === 1) return 'yesterday'
  return days < 7 ? `${days} days ago` : format(t, 'dd MMM yyyy')
}
export function dayLabel(d: string) {
  const days = differenceInCalendarDays(new Date(), parseISO(d))
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : format(parseISO(d), 'EEE, dd MMM yyyy')
}
export const tomorrow = () => format(addDays(new Date(), 1), 'yyyy-MM-dd')
export const today = () => format(new Date(), 'yyyy-MM-dd')

export const ownerNames = (e: Execution) => (e.owners ?? []).map((o) => o.name).filter(Boolean).join(', ')

/** Plain display value of any FIELD_LABELS key for exports, MIS and PDFs. */
export function fieldValue(e: Execution, key: string, L: Lookups): string {
  switch (key) {
    case 'bank': return L.bankById[e.bank_id ?? '']?.name ?? ''
    case 'branch': return L.branchById[e.branch_id ?? '']?.name ?? ''
    case 'status': return statusMeta(e.status).label
    case 'assigned_to': return L.profileById[e.assigned_to ?? '']?.full_name ?? ''
    case 'deed_type': return L.masterById[e.deed_type_id ?? '']?.label ?? ''
    case 'property_type': return L.masterById[e.property_type_id ?? '']?.label ?? ''
    case 'sro': return L.masterById[e.sro_id ?? '']?.label ?? ''
    case 'owners': return ownerNames(e)
    case 'owner_mobile': return (e.owners ?? []).map((o) => o.mobile).filter(Boolean).join(', ')
    case 'pages': return [e.page_from, e.page_to].filter(Boolean).join('–')
    case 'witnesses': return [e.witness_1?.name, e.witness_2?.name].filter(Boolean).join(', ')
    case 'issues': return e.issue_open ? (e.issue_ids ?? []).map((i) => L.masterById[i]?.label).filter(Boolean).join(', ') : ''
    case 'certified_copy_status': return { not_applied: 'Not applied', applied: 'Applied', received: 'Received' }[e.certified_copy_status] ?? ''
    case 'execution_date': case 'registration_date': case 'assigned_date': case 'delivered_to_bank_date': return fmtDate(e[key])
    case 'updated_at': return fmtDateTime(e.updated_at)
    default: {
      const v = (e as unknown as Record<string, unknown>)[key]
      return v == null ? '' : String(v)
    }
  }
}

export const labelOf = (key: string) => FIELD_LABELS[key] ?? key.replace(/_/g, ' ')

export const DEFAULT_MIS: string[] = [
  'ref_no', 'bank', 'branch', 'loan_account_no', 'borrower_name', 'owners', 'sro', 'execution_date',
  'status', 'issues', 'assigned_to', 'remarks',
]

export function cn(...c: (string | false | null | undefined)[]) { return c.filter(Boolean).join(' ') }
