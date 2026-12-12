import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchAll, supabase } from './supabase'
import { useAuth } from './auth'
import type { Bank, Billing, Branch, DeedVersion, ExecEvent, Execution, Master, MasterKind, Profile, Settings } from './types'

const throwIf = <T,>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data }

// ---------- reference data ----------
const REF_STALE = 5 * 60_000 // banks, lists, team: changes are pushed live, so no need to re-download every minute
export const useProfiles = () =>
  useQuery({ queryKey: ['profiles'], staleTime: REF_STALE, queryFn: async () => throwIf(await supabase.from('profiles').select('*').order('full_name')) as Profile[] })

export const useBanks = () =>
  useQuery({ queryKey: ['banks'], staleTime: REF_STALE, queryFn: async () => throwIf(await supabase.from('banks').select('*').order('name')) as Bank[] })

export const useBranches = () =>
  useQuery({ queryKey: ['branches'], staleTime: REF_STALE, queryFn: async () => throwIf(await supabase.from('bank_branches').select('*').order('name')) as Branch[] })

export const useMasters = () =>
  useQuery({ queryKey: ['masters'], staleTime: REF_STALE, queryFn: async () => throwIf(await supabase.from('masters').select('*').order('label')) as Master[] })

export const useSettings = () =>
  useQuery({ queryKey: ['settings'], staleTime: REF_STALE, queryFn: async () => throwIf(await supabase.from('settings').select('*').single()) as Settings })

/** Lookup helpers built once per render from cached reference data. */
export function useLookups() {
  const profiles = useProfiles().data ?? []
  const banks = useBanks().data ?? []
  const branches = useBranches().data ?? []
  const masters = useMasters().data ?? []
  const settings = useSettings().data
  const byId = <T extends { id: string }>(arr: T[]) => Object.fromEntries(arr.map((x) => [x.id, x])) as Record<string, T>
  const kind = (k: MasterKind, includeInactive = false) => masters.filter((m) => m.kind === k && (includeInactive || m.active))
  return {
    profiles, banks, branches, masters, settings,
    profileById: byId(profiles), bankById: byId(banks), branchById: byId(branches), masterById: byId(masters),
    kind,
  }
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

export function useExecutions() {
  const { scopeUserId } = useAuth()
  return useQuery({
    queryKey: ['executions'],
    queryFn: () => fetchAll<Execution>((a, b) => supabase.from('executions').select('*').is('deleted_at', null).order('updated_at', { ascending: false }).range(a, b)),
    // employees see their own records (the database enforces this too)
    select: (rows) => (scopeUserId ? rows.filter((r) => r.assigned_to === scopeUserId || r.created_by === scopeUserId) : rows),
  })
}

export const useExecution = (id: string | undefined) =>
  useQuery({
    queryKey: ['execution', id],
    enabled: Boolean(id) && id !== 'new',
    queryFn: async () => throwIf(await supabase.from('executions').select('*').eq('id', id!).single()) as Execution,
  })

export const useEvents = (id: string | undefined) =>
  useQuery({
    queryKey: ['events', id],
    enabled: Boolean(id) && id !== 'new',
    queryFn: async () => throwIf(await supabase.from('execution_events').select('*').eq('execution_id', id!).order('created_at', { ascending: false })) as ExecEvent[],
  })

export const useDeeds = (id: string | undefined) =>
  useQuery({
    queryKey: ['deeds', id],
    enabled: Boolean(id) && id !== 'new',
    queryFn: async () => throwIf(await supabase.from('deed_versions').select('*').eq('execution_id', id!).is('deleted_at', null).order('version', { ascending: false })) as DeedVersion[],
  })

export function useAllDeedFlags() {
  return useQuery({
    queryKey: ['deed-flags'],
    queryFn: async () => {
      const rows = await fetchAll<{ execution_id: string }>((a, b) => supabase.from('deed_versions').select('execution_id').eq('is_current', true).is('deleted_at', null).range(a, b))
      return new Set(rows.map((r) => r.execution_id))
    },
  })
}

export function useBilling(enabled: boolean) {
  return useQuery({
    queryKey: ['billing'],
    enabled,
    queryFn: () => fetchAll<Billing>((a, b) => supabase.from('execution_billing').select('*').range(a, b)),
    select: (rows) => Object.fromEntries(rows.map((r) => [r.execution_id, r])) as Record<string, Billing>,
  })
}

export function useRecentEvents(enabled: boolean) {
  return useQuery({
    queryKey: ['recent-events'],
    enabled,
    queryFn: async () => throwIf(await supabase.from('execution_events').select('*').order('created_at', { ascending: false }).limit(40)) as ExecEvent[],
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

export function useBulkUpdate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: Partial<Execution> }) =>
      throwIf(await supabase.from('executions').update({ ...patch, acting_as: null }).in('id', ids).select()) as Execution[],
    onSuccess: (rows) => patchExecutions(qc, rows ?? []),
  })
}

export async function addEvent(execution_id: string, type: 'remark' | 'autofill_used', message: string, actor: string, acting_as: string | null) {
  throwIf(await supabase.from('execution_events').insert({ execution_id, type, message, actor, acting_as }))
}

export async function uploadDeed(executionId: string, file: File, reason: string, actingAs: string | null) {
  if (file.type !== 'application/pdf') throw new Error('Only PDF files are allowed')
  if (file.size > 15 * 1024 * 1024) throw new Error('PDF is larger than 15 MB — please compress it')
  const path = `${executionId}/${Date.now()}.pdf`
  const up = await supabase.storage.from('final-deeds').upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (up.error) throw up.error
  const ins = await supabase.from('deed_versions').insert({ execution_id: executionId, path, file_name: file.name, size: file.size, reason, version: 0, acting_as: actingAs })
  if (ins.error) {
    await supabase.storage.from('final-deeds').remove([path])
    throw ins.error
  }
}

export async function openDeed(path: string) {
  const { data, error } = await supabase.storage.from('final-deeds').createSignedUrl(path, 120)
  if (error) throw error
  window.open(data.signedUrl, '_blank', 'noopener')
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
