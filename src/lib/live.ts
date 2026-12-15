import type { QueryClient } from '@tanstack/react-query'
import type { RealtimeChannel } from '@supabase/supabase-js'

/** Shared lists every screen uses. Records, remarks and deeds are pushed by the database itself. */
export type ListKey = 'banks' | 'branches' | 'masters' | 'profiles' | 'settings'

let channel: RealtimeChannel | null = null
export const setLiveChannel = (c: RealtimeChannel | null) => { channel = c }

/** After changing a shared list: reload it here and tell everyone else who is signed in to reload it too. */
export async function refreshLists(qc: QueryClient, ...keys: ListKey[]) {
  channel?.send({ type: 'broadcast', event: 'lists', payload: { keys } }).catch(() => {})
  await Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })))
}
