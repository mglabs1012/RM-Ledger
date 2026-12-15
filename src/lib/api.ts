import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { recall, remember } from './deviceCache'
import { openNotes, type NoteKind } from './notes'
import { fetchAll, supabase } from './supabase'
import { useAuth } from './auth'
import type { ListKey } from './live'
import type { Bank, Billing, Branch, DeedVersion, ExecEvent, Execution, Master, MasterKind, Profile, Settings, Status } from './types'

const throwIf = <T,>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data }

// ---------- reference data ----------
// Banks, lists and team: shown from this device at once, then checked against the server. Changes made by
// anyone are announced live (see live.ts), so they are not downloaded again every minute.
const REF_STALE = 10 * 60_000
function useList<T>(key: ListKey, load: () => PromiseLike<{ data: unknown; error: unknown }>) {
  return useQuery({
    queryKey: [key], staleTime: REF_STALE, gcTime: Infinity,
    initialData: () => recall<T>(key), initialDataUpdatedAt: 0,
    queryFn: async () => { const rows = throwIf(await load()) as T; remember(key, rows); return rows },
  })
}
export const useProfiles = () => useList<Profile[]>('profiles', () => supabase.from('profiles').select('*').order('full_name'))
export const useBanks = () => useList<Bank[]>('banks', () => supabase.from('banks').select('*').order('name'))
export const useBranches = () => useList<Branch[]>('branches', async () => ({ data: await fetchAll<Branch>((a, b) => supabase.from('bank_branches').select('*').order('name').order('id').range(a, b)), error: null }))
export const useMasters = () => useList<Master[]>('masters', async () => ({ data: await fetchAll<Master>((a, b) => supabase.from('masters').select('*').order('label').order('id').range(a, b)), error: null }))
export const useSettings = () => useList<Settings>('settings', () => supabase.from('settings').select('*').single())

const NONE: never[] = []
const byId = <T extends { id: string }>(arr: T[]) => Object.fromEntries(arr.map((x) => [x.id, x])) as Record<string, T>
function buildLookups(profiles: Profile[], banks: Bank[], branches: Branch[], masters: Master[], settings: Settings | undefined) {
  const kinds = new Map<string, Master[]>()
  const kind = (k: MasterKind, includeInactive = false) => {
    const key = k + includeInactive
    if (!kinds.has(key)) kinds.set(key, masters.filter((m) => m.kind === k && (includeInactive || m.active)))
    return kinds.get(key)!
  }
  return {
    profiles, banks, branches, masters, settings,
    profileById: byId(profiles), bankById: byId(banks), branchById: byId(branches), masterById: byId(masters),
    kind,
  }
}
let built: { from: unknown[]; value: ReturnType<typeof buildLookups> } | null = null

/** Lookup helpers, built once for the whole app and again only when a list really changes. */
export function useLookups() {
  const from = [useProfiles().data ?? NONE, useBanks().data ?? NONE, useBranches().data ?? NONE, useMasters().data ?? NONE, useSettings().data] as const
  if (!built || from.some((x, i) => x !== built!.from[i])) built = { from: [...from], value: buildLookups(...from) }
  return built.value
}
export type Lookups = ReturnType<typeof useLookups>

// ---------- executions ----------
/** Put changed rows into the cached ledger instead of downloading every record again. */
export function patchExecutions(qc: ReturnType<typeof useQueryClient>, rows: Partial<Execution>[], removedIds: string[] = []) {
  qc.setQueryData<Execution[]>(['executions'], (old) => {
    if (!old) return old
    const gone = new Set(removedIds)
    const byId = new Map(rows.filter((r) => r.id).map((r) => [r.id!, r]))
    const next: Execution[] = []
    for (const e of old) {
      if (gone.has(e.id)) continue
      const r = byId.get(e.id)
      if (!r) { next.push(e); continue }
      byId.delete(e.id)
      if (!r.deleted_at) next.push({ ...e, ...r } as Execution)
    }
    // new rows go on top (the list is newest-first)
    const added = [...byId.values()].filter((r) => !r.deleted_at && r.ref_no) as Execution[]
    return [...added, ...next].sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0))
  })
}

const LIVE_STALE = 10 * 60_000

export function useExecutions() {
  const { profile } = useAuth()
  const only = profile && profile.role !== 'admin' ? profile.id : null
  // employees see their own records (the database enforces this too)
  const select = useCallback((rows: Execution[]) => (only ? rows.filter((r) => r.assigned_to === only || r.created_by === only) : rows), [only])
  return useQuery({
    queryKey: ['executions'],
    staleTime: LIVE_STALE, // every change is pushed live; after a lost connection Layout reloads this
    queryFn: () => fetchAll<Execution>((a, b) => supabase.from('executions').select('*').is('deleted_at', null).order('updated_at', { ascending: false }).order('id').range(a, b)),
    select,
  })
}

/** A record opens from the ledger already in memory, then the server copy is checked in the background. */
export function useExecution(id: string | undefined) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: ['execution', id],
    enabled: Boolean(id) && id !== 'new',
    staleTime: 0,
    initialData: () => qc.getQueryData<Execution[]>(['executions'])?.find((e) => e.id === id),
    initialDataUpdatedAt: 0,
    queryFn: async () => throwIf(await supabase.from('executions').select('*').eq('id', id!).single()) as Execution,
  })
}

const eventsQuery = (id: string | undefined) => ({
  queryKey: ['events', id],
  queryFn: async () => throwIf(await supabase.from('execution_events').select('*').eq('execution_id', id!).order('created_at', { ascending: false }).order('id', { ascending: false })) as ExecEvent[],
})
const deedsQuery = (id: string | undefined) => ({
  queryKey: ['deeds', id],
  queryFn: async () => throwIf(await supabase.from('deed_versions').select('*').eq('execution_id', id!).is('deleted_at', null).order('version', { ascending: false })) as DeedVersion[],
})
export const useEvents = (id: string | undefined) => useQuery({ ...eventsQuery(id), enabled: Boolean(id) && id !== 'new' })
export const useDeeds = (id: string | undefined) => useQuery({ ...deedsQuery(id), enabled: Boolean(id) && id !== 'new' })

/** Fetch a record's remarks and deeds while the pointer is still on its row, so the page opens complete. */
export function usePrefetchRecord() {
  const qc = useQueryClient()
  return useCallback((id: string) => {
    qc.prefetchQuery({ ...eventsQuery(id), staleTime: 30_000 })
    qc.prefetchQuery({ ...deedsQuery(id), staleTime: 30_000 })
  }, [qc])
}

/** Every query and instruction that is still open, across all records you can see. */
export function useOpenNotes() {
  return useQuery({
    queryKey: ['open-notes'],
    staleTime: LIVE_STALE,
    queryFn: async () => openNotes(await fetchAll<ExecEvent>((a, b) => supabase.from('execution_events').select('*')
      .eq('type', 'remark').not('diff', 'is', null).order('created_at', { ascending: false }).order('id', { ascending: false }).range(a, b))),
  })
}

export function useAllDeedFlags() {
  return useQuery({
    queryKey: ['deed-flags'],
    staleTime: LIVE_STALE,
    queryFn: async () => {
      const rows = await fetchAll<{ execution_id: string }>((a, b) => supabase.from('deed_versions').select('execution_id').eq('is_current', true).is('deleted_at', null).order('execution_id').range(a, b))
      return new Set(rows.map((r) => r.execution_id))
    },
  })
}

export function useBilling(enabled: boolean) {
  return useQuery({
    queryKey: ['billing'],
    enabled,
    queryFn: () => fetchAll<Billing>((a, b) => supabase.from('execution_billing').select('*').order('execution_id').range(a, b)),
    select: (rows) => Object.fromEntries(rows.map((r) => [r.execution_id, r])) as Record<string, Billing>,
  })
}

export function useRecentEvents() {
  return useQuery({
    queryKey: ['recent-events'],
    staleTime: LIVE_STALE,
    queryFn: async () => throwIf(await supabase.from('execution_events').select('*').order('created_at', { ascending: false }).limit(60)) as ExecEvent[],
  })
}

/** Columns the client may write (server-managed columns are stripped). */
const READONLY = ['id', 'ref_no', 'created_at', 'updated_at', 'updated_by', 'created_by'] as const
export function cleanForWrite(e: Partial<Execution>) {
  const out: Record<string, unknown> = { ...e }
  READONLY.forEach((k) => delete out[k])
  return out
}

export function useSaveExecution() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (e: Partial<Execution>) => {
      const payload = { ...cleanForWrite(e), acting_as: null }
      if (e.id) return throwIf(await supabase.from('executions').update(payload).eq('id', e.id).select().single()) as Execution
      return throwIf(await supabase.from('executions').insert(payload).select().single()) as Execution
    },
    onSuccess: (row) => {
      patchExecutions(qc, [row])
      qc.setQueryData(['execution', row.id], row)
      qc.invalidateQueries({ queryKey: ['events', row.id] })
    },
  })
}

/** Put a case on hold, or take it off again. Off hold, it goes back to the status it had before. */
export function useHold() {
  const save = useSaveExecution()
  return {
    busy: save.isPending,
    raise: (id: string, issue_ids: string[], issue_note: string | null) => save.mutateAsync({ id, issue_ids, issue_note, issue_open: true, status: 'on_hold' }),
    clear: async (id: string) => {
      const { data } = await supabase.from('execution_events').select('diff').eq('execution_id', id).eq('type', 'status_changed').order('created_at', { ascending: false }).limit(20)
      const went = (data ?? []).map((r) => (r.diff as ExecEvent['diff'])?.status).find((s) => s?.[1] === 'on_hold')
      const before = went?.[0] as Status | undefined
      return save.mutateAsync({ id, issue_open: false, issue_ids: [], issue_note: null, status: before && before !== 'cancelled' ? before : 'in_progress' })
    },
  }
}

export function useBulkUpdate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: Partial<Execution> }) =>
      throwIf(await supabase.from('executions').update({ ...patch, acting_as: null }).in('id', ids).select()) as Execution[],
    onSuccess: (rows) => patchExecutions(qc, rows ?? []),
  })
}

export async function addEvent(execution_id: string, type: 'remark' | 'autofill_used', message: string, actor: string, diff: Record<string, unknown> | null = null) {
  throwIf(await supabase.from('execution_events').insert({ execution_id, type, message, actor, diff }))
}

/** Add a remark, query, instruction, answer or "done". Plain remarks also become the record's latest remark. */
export function useAddNote() {
  const qc = useQueryClient()
  const { profile } = useAuth()
  return useMutation({
    mutationFn: async ({ executionId, text, kind = 'remark', ref }: { executionId: string; text: string; kind?: NoteKind; ref?: number }) => {
      if (!profile) throw new Error('Not signed in')
      const add = addEvent(executionId, 'remark', text, profile.id, kind === 'remark' ? null : { kind, ...(ref != null ? { ref } : {}) })
      if (kind !== 'remark') return void (await add)
      const [, upd] = await Promise.all([add, supabase.from('executions').update({ remarks: text, acting_as: null }).eq('id', executionId)])
      if (upd.error) throw upd.error
      patchExecutions(qc, [{ id: executionId, remarks: text }])
    },
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['events', v.executionId] })
      if (v.kind && v.kind !== 'remark') qc.invalidateQueries({ queryKey: ['open-notes'] })
    },
  })
}

export async function uploadDeed(executionId: string, file: File, reason: string) {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) throw new Error('Only PDF files are allowed')
  if (file.size > 15 * 1024 * 1024) throw new Error('PDF is larger than 15 MB — please compress it')
  const path = `${executionId}/${Date.now()}.pdf`
  const up = await supabase.storage.from('final-deeds').upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (up.error) throw up.error
  const ins = await supabase.from('deed_versions').insert({ execution_id: executionId, path, file_name: file.name, size: file.size, reason, version: 0 })
  if (ins.error) {
    await supabase.storage.from('final-deeds').remove([path])
    throw ins.error
  }
}

export async function openDeed(path: string) {
  // open the tab inside the click, or phones and pop-up blockers refuse it once the link arrives
  const tab = window.open('', '_blank')
  const { data, error } = await supabase.storage.from('final-deeds').createSignedUrl(path, 300)
  if (error) { tab?.close(); throw error }
  if (tab) { tab.opener = null; tab.location.href = data.signedUrl } else window.location.href = data.signedUrl
}

/** Move a deed version to the trash (admin). The file stays until the trash is emptied. */
export async function deleteDeed(d: DeedVersion) {
  throwIf(await supabase.from('deed_versions').update({ deleted_at: new Date().toISOString(), is_current: false }).eq('id', d.id))
}

/* ---------- trash (admin) ---------- */
export async function purgeDeeds(rows: { id: string; path: string }[]) {
  if (!rows.length) return
  const paths = rows.map((r) => r.path)
  for (let i = 0; i < paths.length; i += 100) await supabase.storage.from('final-deeds').remove(paths.slice(i, i + 100))
  for (let i = 0; i < rows.length; i += 200) throwIf(await supabase.from('deed_versions').delete().in('id', rows.slice(i, i + 200).map((r) => r.id)))
}
export async function purgeRecords(ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200)
    const deeds = throwIf(await supabase.from('deed_versions').select('id, path').in('execution_id', part)) as { id: string; path: string }[]
    await purgeDeeds(deeds)
    throwIf(await supabase.from('executions').delete().in('id', part))
  }
}

export async function saveBilling(b: Partial<Billing> & { execution_id: string }) {
  throwIf(await supabase.from('execution_billing').upsert(b))
}
