import { useMemo } from 'react'
import { useAllDeedFlags, useExecutions, useLookups, useOpenNotes } from './api'
import { daysSince } from './format'
import { noteKind } from './notes'
import { POST_EXECUTION, type ExecEvent, type Execution } from './types'

/** Everything that waits for someone, in one list: the same rules for the Pending page, its badge and the ledger. */
export type PendingKind = 'hold' | 'query' | 'instruction' | 'deed' | 'idle'
export type PendingItem = { id: string; kind: PendingKind; e: Execution; text: string; note?: string | null; since: string; ev?: ExecEvent }

export const isIdle = (e: Execution, days: number) =>
  !['completed', 'delivered', 'cancelled'].includes(e.status) && (daysSince(e.updated_at) ?? 0) > days

export function usePending() {
  const L = useLookups()
  const { data: rows, isLoading } = useExecutions()
  const { data: notes } = useOpenNotes()
  const { data: deeds } = useAllDeedFlags()
  const idleDays = L.settings?.overdue_days ?? 3

  return useMemo(() => {
    const items: PendingItem[] = []
    const byId = new Map((rows ?? []).map((e) => [e.id, e]))
    for (const ev of notes ?? []) {
      const e = byId.get(ev.execution_id)
      if (e) items.push({ id: `n${ev.id}`, kind: noteKind(ev) as 'query' | 'instruction', e, text: ev.message ?? '', since: ev.created_at, ev })
    }
    for (const e of rows ?? []) {
      if (e.issue_open || e.status === 'on_hold') items.push({ id: 'h' + e.id, kind: 'hold', e, text: e.issue_ids.map((i) => L.masterById[i]?.label).filter(Boolean).join(', ') || 'On hold', note: e.issue_note, since: e.updated_at })
      else if (isIdle(e, idleDays)) items.push({ id: 'i' + e.id, kind: 'idle', e, text: `No update for ${daysSince(e.updated_at)} days`, since: e.updated_at })
      if (deeds && POST_EXECUTION.includes(e.status) && !deeds.has(e.id)) items.push({ id: 'd' + e.id, kind: 'deed', e, text: 'Final deed not uploaded', since: e.execution_date ?? e.updated_at })
    }
    const count = (k: PendingKind) => items.filter((x) => x.kind === k).length
    const counts: Record<PendingKind, number> = { hold: count('hold'), query: count('query'), instruction: count('instruction'), deed: count('deed'), idle: count('idle') }
    return { items, counts, urgent: counts.hold + counts.query + counts.instruction, isLoading }
  }, [rows, notes, deeds, L, idleDays, isLoading])
}
