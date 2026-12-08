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
  const out: T[] = []
  for (let from = 0; ; from += page) {
    const { data, error } = await build(from, from + page - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < page) break
  }
  return out
}

/** Calls a Supabase Edge Function and surfaces its error message. */
export async function callFunction<T>(name: string, body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body: body as Record<string, unknown> })
  if (error) {
    let msg = error.message
    try {
      const ctx = (error as { context?: Response }).context
      if (ctx) msg = (await ctx.json()).error ?? msg
    } catch { /* keep default */ }
    throw new Error(msg)
  }
  return data as T
}
