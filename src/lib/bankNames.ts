// Small helpers shared by the bank import, the bank form and the document reader (kept out of the Excel bundle).
export const BANK_TYPES = ['Bank', 'NBFC', 'HFC', 'SFB', 'Other']

export const bankTypeOf = (raw: string, name: string): string => {
  const s = `${raw} ${raw ? '' : name}`.toLowerCase()
  if (BANK_TYPES.some((t) => t.toLowerCase() === raw.toLowerCase())) return BANK_TYPES.find((t) => t.toLowerCase() === raw.toLowerCase())!
  if (/small finance|sfb/.test(s)) return 'SFB'
  if (/housing|hfc|home finance|home loans/.test(s)) return 'HFC'
  if (/nbfc|finance|fincorp|capital|credit|leasing|investment/.test(s)) return 'NBFC'
  if (/bank/.test(s)) return 'Bank'
  return raw ? 'Other' : 'Bank'
}

export function makeShortCode(name: string, taken: Set<string>) {
  const stop = new Set(['of', 'and', 'the', 'ltd', 'limited', 'pvt', 'private', 'co', 'company', '&'])
  const words = name.replace(/[^A-Za-z0-9 &]/g, ' ').split(/\s+/).filter((w) => w && !stop.has(w.toLowerCase()))
  let base = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? 'BANK').slice(0, 5)
  base = base.toUpperCase().slice(0, 8) || 'BANK'
  let code = base
  for (let i = 2; taken.has(code); i++) code = `${base}${i}`
  taken.add(code)
  return code
}
