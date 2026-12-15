import { createClient } from '@supabase/supabase-js'

// strip stray invisible characters (e.g. a byte-order mark) that break request headers
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[^!-~]/g, '') : undefined)
const url = clean(import.meta.env.VITE_SUPABASE_URL)
const anon = clean(import.meta.env.VITE_SUPABASE_ANON_KEY)

export const isConfigured = Boolean(url && anon && !url.includes('YOUR-PROJECT'))

export const supabase = createClient(url || 'http://localhost:54321', anon || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
})

/** Usernames map to internal e-mails so staff never need a real e-mail address. */
export const USERNAME_DOMAIN = 'rmledger.local'
export const usernameToEmail = (u: string) => `${u.trim().toLowerCase()}@${USERNAME_DOMAIN}`

/** Fetch every row of a query, past Supabase's 1000-row page limit. */
export async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const page = 1000
  const get = async (n: number) => {
    const { data, error } = await build(n * page, (n + 1) * page - 1)
    if (error) throw error
    return data ?? []
  }
  const first = await get(0)
  if (first.length < page) return first
  // more than one page: fetch the rest four at a time instead of one after another
  const out = [...first]
  for (let n = 1; ; n += 4) {
    const batch = await Promise.all([n, n + 1, n + 2, n + 3].map(get))
    batch.forEach((b) => out.push(...b))
    if (batch.some((b) => b.length < page)) return out
  }
}

/** Calls a Supabase Edge Function and surfaces its error message. */
export async function callFunction<T>(name: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown>, signal })
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
  if (error) {
    let msg = navigator.onLine ? 'The server did not answer. Check the connection and try again.' : 'No internet connection'
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) {
      msg = ctx.status === 504 || ctx.status === 546 ? 'The server took too long. Try again with fewer pages.' : error.message
      try { msg = (await ctx.json()).error ?? msg } catch { /* keep default */ }
    }
    throw new Error(msg)
  }
  return data as T
}
