import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Execution } from './types'

/**
 * How good is the document reader really? When a record is saved, what the reader filled is compared with what was kept.
 * The result sits in the record's history, so the figure in Settings comes from your own papers.
 */
type Usage = { input: number; output: number; cache_write: number; cache_read: number }
export type ReadLog = { pages?: number; model?: string; effort?: string; looks?: number; usage?: Usage; filled: string[]; changed: string[]; missed: string[] }

/** Fields the papers normally contain. Empty after reading but typed by hand before saving = missed. */
const EXPECTED: (keyof Execution)[] = ['bank_id', 'branch_id', 'loan_account_no', 'borrower_name', 'loan_amount', 'owners', 'deed_type_id', 'property_type_id',
  'property_address', 'plot_khasra_no', 'area', 'tehsil', 'district', 'sro_id', 'witness_1', 'witness_2']

const empty = (k: string, v: unknown) => {
  if (v == null || v === '') return true
  if (k === 'owners') return !(v as { name?: string }[]).some((o) => o.name?.trim())
  if (k.startsWith('witness')) return !(v as { name?: string }).name?.trim()
  return Array.isArray(v) && !v.length
}
const same = (a: unknown, b: unknown) => {
  const flat = (v: unknown): string => (v && typeof v === 'object'
    ? (Array.isArray(v) ? v.map(flat).join('|') : Object.entries(v).filter(([, x]) => x != null && x !== '').sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, x]) => k + flat(x)).join('|'))
    : String(v ?? '').trim().toLowerCase())
  return flat(a) === flat(b)
}

export const blankFields = (e: Partial<Execution>) => EXPECTED.filter((k) => empty(k, e[k]))

/** Compare what was read with what is being saved. */
export function measure(read: Partial<Execution>, blankAfter: (keyof Execution)[], saved: Partial<Execution>): Pick<ReadLog, 'filled' | 'changed' | 'missed'> {
  const filled = Object.keys(read)
  return {
    filled,
    changed: filled.filter((k) => !same((read as Record<string, unknown>)[k], (saved as Record<string, unknown>)[k])),
    missed: blankAfter.filter((k) => !(k in read) && !empty(k, saved[k])),
  }
}

/** US dollars for 1 million tokens: input, output, and how much a cached page costs against a new one. Haiku costs 5× beyond 100K tokens. */
const PRICE: [RegExp, number, number, number][] = [[/haiku/, 0.1, 0.5, 0.1], [/sonnet/, 2, 10, 0.05], [/opus/, 4, 20, 0.05]]
export function costOf(r: ReadLog) {
  const p = PRICE.find(([re]) => re.test(r.model ?? ''))
  // readings made by an older version of the reader have no usable counts
  if (!p || typeof r.usage?.input !== 'number') return null
  const { input, output, cache_write, cache_read } = r.usage
  const prompt = (input + cache_write + cache_read) / Math.max(1, r.looks ?? 1)
  const band = p[0].test('haiku') && prompt > 100_000 ? 5 : 1
  return ((input + cache_write * 1.25 + cache_read * p[3]) * p[1] + output * p[2]) * band / 1e6
}

/** The last 200 readings, summed up for the admin. */
export function useReadStats() {
  return useQuery({
    queryKey: ['read-stats'],
    queryFn: async () => {
      const { data, error } = await supabase.from('execution_events').select('diff').eq('type', 'autofill_used').not('diff', 'is', null).order('created_at', { ascending: false }).limit(200)
      if (error) throw error
      const logs = (data ?? []).map((r) => r.diff as unknown as ReadLog).filter((r) => Array.isArray(r?.filled))
      const sum = (f: (r: ReadLog) => number) => logs.reduce((s, r) => s + f(r), 0)
      const filled = sum((r) => r.filled.length), changed = sum((r) => r.changed.length), missed = sum((r) => r.missed.length)
      const weak = new Map<string, number>()
      logs.forEach((r) => [...r.changed, ...r.missed].forEach((k) => weak.set(k, (weak.get(k) ?? 0) + 1)))
      const costs = logs.map(costOf).filter((c): c is number => c != null)
      return {
        count: logs.length,
        accuracy: filled + missed ? (filled - changed) / (filled + missed) : null,
        weakest: [...weak].sort((a, b) => b[1] - a[1]).slice(0, 4),
        cost: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null,
        model: logs[0]?.model, effort: logs[0]?.effort,
      }
    },
  })
}
