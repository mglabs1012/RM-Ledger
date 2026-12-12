import { supabase } from './supabase'
import type { Master } from './types'

// Full-time Sub-Registrar offices of Rajasthan, grouped by DIG (stamps) circle.
// Source: Department of Registration & Stamps, Rajasthan — "Contacts of Full Time Sub Registrar Offices"
// (igrs.rajasthan.gov.in, Circle (DIG) Office page), read December 2026.
// Tehsil offices where the Tehsildar acts as ex-officio Sub-Registrar are not on that list; the document reader
// offers to add any of those the first time it sees one.
const RAW: Record<string, string[]> = {
  Ajmer: ['Ajmer 1', 'Ajmer 2', 'Beawar', 'Kishangarh', 'Malpura', 'Merta City', 'Nagaur', 'Niwai', 'Tonk'],
  'Alwar 1': ['Alwar 1', 'Alwar 2', 'Bahadurpur', 'Bansur', 'Behror', 'Kotputli', 'Neemrana', 'Ramgarh'],
  'Alwar 2': ['Bhiwadi', 'Kishangarh Bas', 'Kotkasim', 'Mundawar', 'Tijara'],
  Banswara: ['Banswara', 'Dungarpur', 'Pratapgarh'],
  Barmer: ['Barmer', 'Jaisalmer', 'Jasol', 'Pokaran'],
  Bharatpur: ['Bharatpur', 'Dholpur', 'Hindaun', 'Karauli'],
  Bhilwara: ['Bhilwara 1', 'Bhilwara 2', 'Chittorgarh', 'Nimbahera'],
  Bikaner: ['Bikaner 1', 'Bikaner 2', 'Bikaner 3', 'Nokha'],
  Hanumangarh: ['Anupgarh', 'Hanumangarh', 'Nohar', 'Sri Ganganagar', 'Suratgarh', 'Vijaynagar'],
  'Jaipur 1': ['Jaipur 1', 'Jaipur 2', 'Jaipur 3', 'Jaipur 5', 'Jaipur 9', 'Jaipur 10', 'Jaipur 12'],
  'Jaipur 2': ['Amer', 'Bassi', 'Chomu', 'Jaipur 4', 'Jaipur 6', 'Jaipur 7', 'Jaipur 8', 'Jaipur 11'],
  'Jaipur 3': ['Chaksu', 'Dausa', 'Dudu', 'Jamwa Ramgarh', 'Madhorajpura', 'Phagi', 'Sambhar', 'Sanganer 1', 'Sanganer 2', 'Sawai Madhopur', 'Shahpura'],
  Jodhpur: ['Jhanwar', 'Jodhpur 1', 'Jodhpur 2', 'Jodhpur 3', 'Jodhpur 4', 'Jodhpur 5', 'Jodhpur 6', 'Luni', 'Phalodi', 'Tinwari'],
  Kota: ['Baran', 'Bundi', 'Jhalawar', 'Kota 1', 'Kota 2'],
  Pali: ['Abu Road', 'Bali', 'Bhinmal', 'Desuri', 'Jalore', 'Pali 1', 'Pali 2', 'Rohat', 'Sanchore', 'Sheoganj', 'Sirohi', 'Sojat', 'Sumerpur'],
  Sikar: ['Churu', 'Dantaramgarh', 'Jhunjhunu', 'Kuchaman City', 'Nawalgarh', 'Neem Ka Thana', 'Shrimadhopur', 'Sikar', 'Sujangarh', 'Surajgarh'],
  Udaipur: ['Mavli', 'Nathdwara', 'Rajsamand', 'Udaipur 1', 'Udaipur 2'],
}

export const RAJASTHAN_SRO = Object.entries(RAW).flatMap(([circle, names]) =>
  names.map((n) => ({ label: `SRO ${n}`, group: `DIG ${circle}` })))

/** Starter names shipped before the official list; hidden (not deleted) when the official list is loaded. */
export const OLD_STARTER_SRO = ['Jaipur-I', 'Jaipur-II', 'Jaipur-III', 'Jaipur-IV', 'Jaipur-V', 'Jaipur-VI', 'Jaipur-VII', 'Jaipur-VIII',
  'Ajmer', 'Alwar', 'Bhilwara', 'Bikaner', 'Jodhpur', 'Kota', 'Pali', 'Udaipur'].map((d) => `SRO ${d}`)

/** Same office written differently ("SRO Jaipur-I" / "Sub Registrar Jaipur 1") → same key. */
export function sroKey(label: string) {
  const roman: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' }
  return label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').map((t) => roman[t] ?? t)
    .filter((t) => t && !['sro', 'sr', 'sub', 'registrar', 'office'].includes(t)).join(' ')
}

/** Add missing official offices, tidy matching old names, hide generic starter names. Safe to run repeatedly. */
export async function syncRajasthanSro(all: Master[]) {
  const sro = all.filter((m) => m.kind === 'sro')
  const inserts: { kind: 'sro'; label: string; group: string; sort: number }[] = []
  for (const o of RAJASTHAN_SRO) {
    const same = sro.find((m) => sroKey(m.label) === sroKey(o.label))
    if (!same) { inserts.push({ kind: 'sro', label: o.label, group: o.group, sort: 0 }); continue }
    const patch: Partial<Master> = {}
    if (!same.active) patch.active = true
    if (!same.group) patch.group = o.group
    if (OLD_STARTER_SRO.includes(same.label) && !sro.some((m) => m.label === o.label)) patch.label = o.label
    if (Object.keys(patch).length) { const u = await supabase.from('masters').update(patch).eq('id', same.id); if (u.error) throw u.error }
  }
  // one round trip for all new offices; duplicates (added meanwhile by someone else) are ignored
  if (inserts.length) { const i = await supabase.from('masters').upsert(inserts, { onConflict: 'kind,label', ignoreDuplicates: true }); if (i.error) throw i.error }
  const official = new Set(RAJASTHAN_SRO.map((o) => sroKey(o.label)))
  const generic = sro.filter((m) => m.active && OLD_STARTER_SRO.includes(m.label) && !official.has(sroKey(m.label))).map((m) => m.id)
  if (generic.length) { const h = await supabase.from('masters').update({ active: false }).in('id', generic); if (h.error) throw h.error }
  return { added: inserts.length, hidden: generic.length }
}

/** Missing official offices in the current list (active ones only). */
export const missingRajasthanSro = (all: Master[]) =>
  RAJASTHAN_SRO.filter((o) => !all.some((m) => m.kind === 'sro' && m.active && sroKey(m.label) === sroKey(o.label)))
