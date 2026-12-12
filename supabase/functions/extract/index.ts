// AI auto-fill: reads uploaded documents (PDF / photos, Hindi or English) and returns suggested
// record fields. Files are held in memory for this request only — nothing is written to storage.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { caller, cors, json } from '../_shared/auth.ts'

// Reading case papers is a focused extraction job, so a mid-size model is the default.
// Change it any time with the AUTOFILL_MODEL secret: claude-haiku-5-5 (cheapest) or claude-opus-5-5 (most accurate).
const MODEL = Deno.env.get('AUTOFILL_MODEL') || 'claude-sonnet-5-5'
// Haiku has no server-side refusal fallback; the other current models accept the 'default' routing.
const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
const MAX_TOTAL_BYTES = 24 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

// Every field is a plain string ("" when absent): nullable/union types are capped at 16 per schema.
const str = { type: 'string' }
const person = (extra: Record<string, unknown> = {}) => ({
  type: 'object',
  additionalProperties: false,
  properties: { name: str, father_or_husband: str, address: str, mobile: str, ...extra },
  required: ['name', 'father_or_husband', 'address', 'mobile', ...Object.keys(extra)],
})

const FIELDS = {
  bank_name: str, branch_name: str, bank_officer: str, bank_case_no: str, loan_account_no: str, application_no: str,
  borrower_name: str, loan_amount: str, deed_type: str,
  owners: { type: 'array', items: person({ aadhaar_last4: str }) },
  property_type: str, property_address: str, plot_khasra_no: str, area: str, area_unit: str,
  village_ward: str, tehsil: str, district: str,
  sro_name: str, execution_date: str,
  witness_1: person(), witness_2: person(),
  notes: str,
}
const SCHEMA = { type: 'object', additionalProperties: false, properties: FIELDS, required: Object.keys(FIELDS) }
const NUMERIC = new Set(['loan_amount', 'area', 'stamp_duty', 'surcharge', 'registration_fee', 'scanning_fee', 'copying_fee', 'other_fee', 'total'])

// Mode "deed": the executed / registered deed PDF uploaded after execution — fees for billing and registration details.
const DEED_FIELDS = {
  stamp_duty: str, surcharge: str, registration_fee: str, scanning_fee: str, copying_fee: str, other_fee: str, total: str,
  receipt_no: str, receipt_date: str, grn_no: str,
  document_no: str, book_no: str, volume_no: str, page_from: str, page_to: str,
  registration_date: str, execution_date: str, sro_name: str,
}
const DEED_SCHEMA = { type: 'object', additionalProperties: false, properties: DEED_FIELDS, required: Object.keys(DEED_FIELDS) }
const DEED_SYSTEM = `You read an executed and registered Indian mortgage / property deed (Hindi, English or both), including the
Sub-Registrar endorsement pages, e-stamp certificate and registration fee receipt.
Rules:
- Return only what the document states; use "" for anything not present — never guess.
- The fee receipt (शुल्क रसीद / Receipt of fees) and e-stamp certificate list the amounts. Read each line into:
  stamp_duty = मुद्रांक कर / stamp duty (without surcharge); surcharge = अधिभार / surcharge on stamp duty (cow protection,
  infrastructure, etc. added together); registration_fee = पंजीयन शुल्क; scanning_fee = स्कैनिंग शुल्क; copying_fee =
  प्रतिलिपि / folio / copying fee; other_fee = every other government charge on the receipt added together;
  total = the total shown on the receipt (कुल योग). All amounts in rupees as plain numbers.
- Check your arithmetic: the lines should add up to the total. If the receipt shows no total, add the lines yourself. If the
  lines and the printed total disagree, keep the printed total and the lines as printed.
- If stamp duty was paid by e-stamp and the e-stamp shows stamp duty and surcharge separately, use those amounts.
- receipt_no = receipt number; receipt_date as YYYY-MM-DD; grn_no = e-GRAS GRN or e-stamp certificate number.
- document_no, book_no, volume_no, page_from, page_to = registration details from the SRO endorsement ("दस्तावेज़ संख्या", "पुस्तक संख्या",
  "जिल्द", "पृष्ठ"). registration_date and execution_date as YYYY-MM-DD. sro_name = the Sub-Registrar office.`

// Turn the model's "" back into null and numeric strings into numbers, so the app receives the same shape as before.
function clean(v: unknown, key = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => clean(x)).filter((o) => o && Object.values(o as object).some((x) => x != null))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, k)]))
  if (typeof v !== 'string') return v ?? null
  const t = v.trim()
  if (!t || /^(null|n\/a|na|none|-|—)$/i.test(t)) return null
  if (NUMERIC.has(key)) { const n = Number(t.replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null }
  return t
}

const SYSTEM = `You extract data from Indian property and mortgage documents (sale deeds, title deeds, sanction letters,
REM / MODT / mortgage deeds, SRO registration receipts and endorsements, ID cards). Documents may be in Hindi, English or both.
Rules:
- Your only job is to fill the fields below for a law firm's mortgage execution register. Do not summarise or comment.
- Return only what the documents actually state. Use an empty string "" for anything not present — never guess.
- Reason carefully before answering: compare all documents, prefer the most authoritative one (sanction letter for loan
  details, title deed / patta for property and owners, SRO slip for dates), and make numbers consistent (amounts in rupees,
  area with its unit).
- Write names and addresses in English (transliterate Hindi names, e.g. "रामेश्वर लाल" → "Rameshwar Lal").
- Dates as YYYY-MM-DD. Amounts as plain numbers in rupees (no commas or symbols).
- bank_name = the lender (bank / NBFC / housing finance company), usually on the sanction letter letterhead or in the mortgage deed
  ("in favour of ..."). branch_name = the lender's branch (city or locality). bank_officer = the branch manager / authorised
  officer named or signing for the lender.
- loan_account_no = loan account number (LAN); application_no = loan application / proposal number; bank_case_no = any other
  bank reference or file number.
- owners = the mortgagor(s) / property owner(s), each with father's or husband's name (S/o, W/o, D/o, पुत्र, पत्नी) and address.
  borrower_name = the loan borrower (may equal an owner). Include co-owners and co-applicants who mortgage the property.
- property_type: plot, house, flat, shop, agricultural land, etc. property_address = the full address of the mortgaged property.
  plot_khasra_no = plot / house / khasra / survey number. area and area_unit as written (sq ft, sq yd, sq m, bigha, hectare...).
  village_ward, tehsil, district = where the property lies.
- sro_name = the Sub-Registrar office where the deed is (or will be) registered — usually the tehsil or city of the property.
  execution_date = the SRO appointment / execution date, if a slip or letter gives one.
- deed_type = the kind of deed being executed (mortgage deed, MODT / equitable mortgage, release deed, etc.).
- witness_1, witness_2 = the witnesses named in the deed (usually at the end, "गवाह" / "Witness 1, 2"). For each witness:
  name = the witness's own name; father_or_husband = ONLY the name written after S/o, W/o, D/o, पुत्र, पत्नी, पुत्री
  (a person's name, never a place or address); address = where the witness lives. If no father's name is written, use "".
- When KNOWN OPTIONS are given below, and the document refers to one of them (even with different spelling, an abbreviation,
  Hindi, or extra words like "Ltd" / "Branch" / "Sub Registrar"), return that option's exact text. Otherwise return the name
  as the document gives it, in English.
- aadhaar_last4: only the last 4 digits if an Aadhaar number is visible, otherwise "". Never return a full Aadhaar number.
- Use "notes" for one short line about anything conflicting or unclear across documents.`

interface InFile { name: string; media_type: string; data: string }
type Known = Partial<Record<'banks' | 'branches' | 'sro_offices' | 'deed_types' | 'property_types' | 'area_units', string[]>>

// The app's own list names, so answers line up with what the user already has.
function knownText(k: Known) {
  const part = (title: string, xs?: string[]) => (xs?.length ? `${title}:\n${xs.slice(0, 400).map((x) => `- ${String(x).slice(0, 120)}`).join('\n')}` : '')
  const body = [part('Banks', k.banks), part('Branches (bank code: branch)', k.branches), part('SRO offices', k.sro_offices),
    part('Deed types', k.deed_types), part('Property types', k.property_types), part('Area units', k.area_units)].filter(Boolean).join('\n\n')
  return body ? `\n\nKNOWN OPTIONS (prefer these exact names when they match):\n\n${body}` : ''
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const me = await caller(req)
  if (!me) return json({ error: 'Not signed in' }, 401)

  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'ANTHROPIC_API_KEY secret is not set' }, 500)

  let files: InFile[]
  let known: Known = {}
  let mode = 'case'
  try {
    const body = await req.json()
    files = (body.files ?? []) as InFile[]
    known = (body.known ?? {}) as Known
    mode = body.mode === 'deed' ? 'deed' : 'case'
  } catch {
    return json({ error: 'Invalid request' }, 400)
  }
  if (!files.length) return json({ error: 'No files' }, 400)
  const total = files.reduce((s, f) => s + (f.data?.length ?? 0) * 0.75, 0)
  if (total > MAX_TOTAL_BYTES) return json({ error: 'Files too large together (max ~24 MB). Upload fewer pages.' }, 413)

  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  for (const f of files) {
    if (f.media_type === 'application/pdf') {
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data }, title: f.name })
    } else if (IMAGE_TYPES.includes(f.media_type)) {
      content.push({ type: 'image', source: { type: 'base64', media_type: f.media_type as 'image/jpeg', data: f.data } })
    } else {
      return json({ error: `Unsupported file type: ${f.name}` }, 400)
    }
  }
  content.push({ type: 'text', text: mode === 'deed'
    ? 'Extract the fees and registration details from this executed deed.'
    : `Extract the record fields from these ${files.length} document(s).${knownText(known)}` })

  try {
    const client = new Anthropic()
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: mode === 'deed' ? DEED_SYSTEM : SYSTEM,
      messages: [{ role: 'user', content }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: mode === 'deed' ? DEED_SCHEMA : SCHEMA } },
      // On a safety decline, let the API retry on a suitable fallback model inside the same call.
      ...FALLBACK,
    } as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming)

    if (res.stop_reason === 'refusal') return json({ error: 'The AI declined to read these documents. Please fill in manually.' }, 422)
    if (res.stop_reason === 'max_tokens') return json({ error: 'Documents too long to read in one go — upload fewer pages.' }, 422)
    const text = res.content.find((b) => b.type === 'text')
    if (!text || text.type !== 'text') return json({ error: 'No result from AI' }, 502)
    const fields = clean(JSON.parse(text.text))
    return json({ fields, model: res.model, usage: res.usage })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'AI is busy — try again in a minute' }, 429)
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Anthropic API key is invalid or was revoked' }, 500)
    if (e instanceof Anthropic.BadRequestError) return json({ error: `AI request rejected: ${e.message}` }, 400)
    if (e instanceof Anthropic.APIError) return json({ error: `AI error ${e.status}: ${e.message}` }, 502)
    return json({ error: (e as Error).message }, 500)
  } finally {
    files.length = 0 // drop references; nothing was persisted
  }
})
