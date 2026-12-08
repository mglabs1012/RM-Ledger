import * as XLSX from 'xlsx'
import type { Lookups } from './api'
import { fieldValue, labelOf } from './format'
import type { Execution } from './types'

/** Rows as plain objects keyed by column label. */
export function toRows(list: Execution[], keys: string[], L: Lookups, labels?: Record<string, string>) {
  return list.map((e) => Object.fromEntries(keys.map((k) => [labels?.[k] ?? labelOf(k), fieldValue(e, k, L)])))
}

export function downloadXlsx(fileName: string, sheets: { name: string; rows: Record<string, unknown>[] }[]) {
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ '': 'No records' }])
    const headers = Object.keys(s.rows[0] ?? {})
    ws['!cols'] = headers.map((h) => ({ wch: Math.min(40, Math.max(10, h.length + 2, ...s.rows.slice(0, 200).map((r) => String(r[h] ?? '').length))) }))
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName(s.name))
  }
  XLSX.writeFile(wb, fileName)
}

export function workbookBytes(sheets: { name: string; rows: Record<string, unknown>[] }[]): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  const used = new Set<string>()
  for (const s of sheets) {
    let n = safeSheetName(s.name)
    for (let i = 2; used.has(n); i++) n = safeSheetName(`${s.name} ${i}`)
    used.add(n)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ '': 'No records' }]), n)
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
}

const safeSheetName = (n: string) => n.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet'

/** Read the first sheet of an uploaded Excel/CSV file. */
export async function readSheet(file: File): Promise<{ headers: string[]; rows: Record<string, unknown>[] }> {
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: true })
  const headers = (XLSX.utils.sheet_to_json<string[]>(ws, { header: 1 })[0] ?? []).map((h) => String(h).trim()).filter(Boolean)
  return { headers, rows }
}

/** Turn whatever a bank puts in a date cell into yyyy-MM-dd (or null). */
export function parseDateCell(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date && !isNaN(+v)) return iso(v)
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/)  // dd/mm/yyyy (Indian format)
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]
    const d = new Date(y, +m[2] - 1, +m[1])
    return isNaN(+d) ? null : iso(d)
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const d = new Date(s)
  return isNaN(+d) ? null : iso(d)
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function templateFor(bankName: string) {
  const headers = ['Bank case no', 'Loan A/c no', 'Application no', 'Branch', 'Bank officer', 'Assigned date', 'Borrower', 'Owner(s)',
    'Owner mobile', 'Loan amount', 'Property address', 'Plot / Khasra no', 'Area', 'Area unit', 'Village / Ward', 'Tehsil', 'District',
    'SRO', 'Execution date', 'Deed type', 'Property type', 'Remarks']
  downloadXlsx(`RM-import-template-${bankName}.xlsx`, [{ name: 'Import', rows: [Object.fromEntries(headers.map((h) => [h, '']))] }])
}
