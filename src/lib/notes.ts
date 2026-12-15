import { statusMeta, type ExecEvent, type Status } from './types'

/**
 * One kind of entry, three uses. All are stored on the record's permanent history:
 *   remark       something worth writing down
 *   query        a question that stays open until someone answers it
 *   instruction  something to do, open until it is marked done
 * An "answer" / "done" entry points at the one it closes.
 */
export type NoteKind = 'remark' | 'query' | 'instruction' | 'answer' | 'done'
export const NOTE_LABEL: Record<NoteKind, string> = { remark: 'Remark', query: 'Query', instruction: 'Instruction', answer: 'Answer', done: 'Done' }

type Meta = { kind?: NoteKind; ref?: number }
export const noteMeta = (ev: ExecEvent): Meta => (ev.type === 'remark' ? ((ev.diff ?? {}) as unknown as Meta) : {})
export const noteKind = (ev: ExecEvent): NoteKind | null => (ev.type === 'remark' ? noteMeta(ev).kind ?? 'remark' : null)

/** Queries without an answer and instructions not marked done, newest first. */
export function openNotes(events: ExecEvent[]) {
  const closed = new Set(events.map((e) => noteMeta(e).ref).filter((x) => x != null))
  return events.filter((e) => { const k = noteKind(e); return (k === 'query' || k === 'instruction') && !closed.has(e.id) })
}

/** History text as people say it: "Status: in_progress → on_hold" becomes "In progress → On hold". */
export function eventText(ev: ExecEvent) {
  const s = ev.diff?.status
  if (Array.isArray(s)) return `${statusMeta(s[0] as Status).label} → ${statusMeta(s[1] as Status).label}`
  return (ev.message ?? '').replace(/^Issue: /, '').replace(/^Issue resolved$/, 'Hold cleared')
}
