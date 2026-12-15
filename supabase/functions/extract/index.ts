// AI auto-fill: reads uploaded papers (page images or PDFs, Hindi or English) and returns suggested
// record fields. Files are held in memory for this request only — nothing is written to storage.
import Anthropic from 'npm:@anthropic-ai/sdk@1'
import { caller, cors, json } from '../_shared/auth.ts'

// Both can be changed without touching the code, as Supabase secrets:
//   AUTOFILL_MODEL   claude-haiku-5-5 (cheapest, default) · claude-sonnet-5-5 · claude-opus-5-5 (most accurate)
//   AUTOFILL_EFFORT  low · medium · high (default) · xhigh · max — how long the model thinks before it answers
const MODEL = Deno.env.get('AUTOFILL_MODEL') || 'claude-haiku-5-5'
const EFFORT = ['low', 'medium', 'high', 'xhigh', 'max'].find((e) => e === Deno.env.get('AUTOFILL_EFFORT')) ?? 'high'
// Haiku has no server-side refusal fallback; the other current models accept the 'default' routing.
const FALLBACK = MODEL.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
const MAX_TOTAL_BYTES = 24 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
// Supabase closes a request that has not answered within 150 seconds, so give up a little earlier with a clear message.
const TIME_LIMIT = 138_000
const SECOND_LOOK_BEFORE = 60_000

// Every field is a plain string ("" when absent): nullable/union types are capped at 16 per schema.
const str = { type: 'string' }
const person = (extra: Record<string, unknown> = {}) => ({
  type: 'object',
  additionalProperties: false,
  properties: { name: str, father_or_husband: str, address: str, mobile: str, ...extra },
  required: ['name', 'father_or_husband', 'address', 'mobile', ...Object.keys(extra)],
})
const objectOf = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) })

const SCHEMA = objectOf({
  bank_name: str, branch_name: str, bank_officer: str, bank_case_no: str, loan_account_no: str, application_no: str,
  borrower_name: str, loan_amount: str, deed_type: str,
  owners: { type: 'array', items: person({ aadhaar_last4: str }) },
  property_type: str, property_address: str, plot_khasra_no: str, area: str, area_unit: str,
  village_ward: str, tehsil: str, district: str,
  sro_name: str, execution_date: str,
  witness_1: person(), witness_2: person(),
  check_fields: { type: 'array', items: str },
  notes: str,
})

// Mode "deed": the executed / registered deed PDF uploaded after execution — fees for billing and registration details.
const DEED_SCHEMA = objectOf({
  stamp_duty: str, surcharge: str, registration_fee: str, scanning_fee: str, copying_fee: str, other_fee: str, total: str,
  receipt_no: str, receipt_date: str, grn_no: str,
  document_no: str, book_no: str, volume_no: str, page_from: str, page_to: str,
  registration_date: str, execution_date: str, sro_name: str,
})
const NUMERIC = new Set(['loan_amount', 'area', 'stamp_duty', 'surcharge', 'registration_fee', 'scanning_fee', 'copying_fee', 'other_fee', 'total'])
const DATES = new Set(['execution_date', 'registration_date', 'receipt_date'])

// Worth a second look when the first answer leaves them empty.
const KEY_FIELDS = {
  case: ['bank_name', 'borrower_name', 'owners', 'property_address', 'loan_amount', 'loan_account_no', 'branch_name', 'district', 'sro_name'],
  deed: ['total', 'stamp_duty', 'registration_fee', 'document_no', 'registration_date'],
}

const SYSTEM = `You fill a law firm's register of mortgage (REM / registered mortgage) executions in Rajasthan, India, from the case papers of
one loan. The papers are page images, in Hindi, English or both: sanction letters, title and sale deeds, pattas, jamabandi,
draft or executed mortgage deeds, MODT, SRO slips, receipts, and ID cards. Pages can be rotated, faint, stamped over or handwritten.
Some pages also come with the typed text of the page; use it for exact spelling and digits, and trust the image if they differ.

How to work:
1. Go through every page and decide what each document is, its date, and who the parties in it are.
2. Work out the present case: which lender is giving the loan now, who is borrowing, who owns the property today, which property is mortgaged.
3. Fill each field from the document that has the most authority for it, then check it against the others.
4. Re-read every number digit by digit. Amounts must agree with the words ("Rupees Twelve Lakh Fifty Thousand" = 1250000).

Which document wins:
- Loan details (lender, branch, officer, account / application number, amount, borrowers): sanction letter, then the mortgage deed.
- Owners and property: the mortgage deed's parties and its schedule of property, then the latest title deed or patta.
- Dates and SRO office: SRO slip or endorsement, then the mortgage deed.

Easy mistakes to avoid:
- In an old sale deed the buyer is the owner today, not the seller. With several old deeds, follow the chain to the latest buyer.
- An earlier lender (loan closed, taken over, release deed) is not the lender of this case.
- The price in a sale deed or the stamp valuation is not the loan amount.
- The borrower's home address is not the property address. Take the property from the schedule ("अनुसूची", "Schedule of Property").
- Witnesses of an old sale deed are not the witnesses of this mortgage. Use the mortgage deed's witnesses only.

Fields:
- bank_name = the lender now (bank / NBFC / housing finance company). branch_name = the lender's branch (city or locality).
  bank_officer = the branch manager or authorised officer who signs for the lender.
- loan_account_no = loan account number (LAN, Loan A/c No, Prospect No). application_no = application / proposal / login number.
  bank_case_no = any other reference or file number of the lender.
- borrower_name = the main borrower / applicant. loan_amount = the sanctioned amount secured by the mortgage.
- owners = every mortgagor / present owner of the property, each with the father's or husband's name (S/o, W/o, D/o, पुत्र, पत्नी, पुत्री),
  address and mobile. Include co-owners who mortgage the property.
- deed_type = the deed being executed now (mortgage deed, MODT / equitable mortgage, release deed, further charge...).
- property_type = plot, house, flat, shop, agricultural land... property_address = the full address of the mortgaged property.
  plot_khasra_no = plot / house / patta / khasra number. area and area_unit as written (वर्ग गज = Sq Yd, वर्ग फुट = Sq Ft, वर्ग मीटर = Sq M, बीघा = Bigha).
  village_ward, tehsil, district = where the property lies.
- sro_name = the Sub-Registrar office where this deed is or will be registered. If no page names it, use the Sub-Registrar office of the
  property's tehsil, and list sro_name in check_fields.
- execution_date = the SRO appointment / execution date of this mortgage, if a page gives one.
- witness_1, witness_2 ("गवाह", "साक्षी", "Witness"): name = the witness's own name; father_or_husband = ONLY the name after S/o, W/o, D/o, पुत्र,
  पत्नी, पुत्री (a person, never a place); address = where the witness lives.
- aadhaar_last4 = only the last 4 digits. Never write a full Aadhaar number anywhere.
- check_fields = the names of fields you filled but are not sure about (hard to read, papers disagree, or worked out instead of read).
- notes = one short line if the papers disagree on something the firm must know, otherwise "".

Writing rules:
- Return what the papers state. Use "" when no page gives a value; never invent one.
- Names and addresses in English letters ("रामेश्वर लाल" → "Rameshwar Lal"). If an ID card or sanction letter shows the person's own
  English spelling, use that spelling. No titles such as Mr, Smt, Shri.
- Dates as YYYY-MM-DD; Indian papers write day first. Amounts and area as plain digits, without commas or symbols. Mobile as 10 digits.
- When KNOWN OPTIONS are given and a paper means one of them (other spelling, short form, Hindi, extra words like "Ltd" or "Branch"),
  return that option's exact text. Otherwise return the name from the paper in English.`

const DEED_SYSTEM = `You read an executed and registered Indian mortgage / property deed (Hindi, English or both), given as page images, for a law firm's
billing. It includes the e-stamp certificate, the Sub-Registrar's endorsement pages and the registration fee receipt.

How to work: go through every page, find the fee receipt (शुल्क रसीद / Receipt of fees), the e-stamp certificate and the registration
endorsement (usually on the last pages or the back of the first page), then copy the values and check every digit again.

- Receipt lines: stamp_duty = मुद्रांक कर / stamp duty without surcharge; surcharge = अधिभार / all surcharges on stamp duty (cow protection,
  infrastructure, etc.) added together; registration_fee = पंजीयन शुल्क; scanning_fee = स्कैनिंग शुल्क; copying_fee = प्रतिलिपि / folio / copying fee;
  other_fee = every other government charge on the receipt added together; total = the total printed on the receipt (कुल योग).
- Amounts in rupees as plain digits. The lines should add up to the total. If no total is printed, add the lines yourself. If the lines
  and the printed total disagree, keep both as printed.
- If stamp duty was paid by e-stamp, and the e-stamp shows stamp duty and surcharge separately, use those amounts.
- receipt_no = receipt number; receipt_date = its date; grn_no = e-GRAS GRN or e-stamp certificate number.
- document_no, book_no, volume_no, page_from, page_to = registration details from the endorsement ("दस्तावेज़ संख्या", "पुस्तक संख्या",
  "जिल्द", "पृष्ठ"). sro_name = the Sub-Registrar office.
- Use this deed's own registration, not the details of an older deed it recites.
- Dates as YYYY-MM-DD; Indian papers write day first. Use "" for anything the document does not state; never guess.`

// also refuses days that do not exist, such as 31 February
const isDate = (t: string) => { const d = /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(`${t}T00:00:00Z`) : null; return !!d && !isNaN(+d) && d.toISOString().startsWith(t) }

const emptyValue = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)

// Turn the model's "" into null, numeric strings into numbers, and drop values the database would refuse.
function clean(v: unknown, key = ''): unknown {
  if (key === 'check_fields') return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []
  if (Array.isArray(v)) return v.map((x) => clean(x)).filter((o) => o && typeof o === 'object' && Object.values(o).some((x) => x != null))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, k)]))
  if (typeof v !== 'string') return v ?? null
  const t = v.trim()
  if (!t || /^(null|n\/?a|none|nil|not (given|stated|available|mentioned)|-+|—)$/i.test(t)) return null
  if (NUMERIC.has(key)) { const n = Number((t.match(/\d[\d,]*(\.\d+)?/)?.[0] ?? '').replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : null }
  if (DATES.has(key)) return isDate(t) ? t : null
  if (key === 'aadhaar_last4') { const d = t.replace(/\D/g, ''); return d.length >= 4 ? d.slice(-4) : null }
  return t
}

interface InFile { name: string; media_type: string; data: string; label?: string; text?: string }
type Known = Partial<Record<'banks' | 'branches' | 'sro_offices' | 'deed_types' | 'property_types' | 'area_units', string[]>>

// The app's own list names, so answers line up with what the user already has.
function knownText(k: Known) {
  const part = (title: string, xs?: string[]) => (xs?.length ? `${title}:\n${xs.slice(0, 700).map((x) => `- ${String(x).slice(0, 120)}`).join('\n')}` : '')
  const body = [part('Banks', k.banks), part('Branches (bank code: branch)', k.branches), part('SRO offices', k.sro_offices),
    part('Deed types', k.deed_types), part('Property types', k.property_types), part('Area units', k.area_units)].filter(Boolean).join('\n\n')
  return body ? `\n\nKNOWN OPTIONS (return these exact names when they match):\n\n${body}` : ''
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const started = Date.now()
  const me = await caller(req)
  if (!me) return json({ error: 'Not signed in' }, 401)
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'ANTHROPIC_API_KEY secret is not set' }, 500)

  let files: InFile[]
  let known: Known = {}
  let mode: 'case' | 'deed' = 'case'
  try {
    const body = await req.json()
    files = (body.files ?? []) as InFile[]
    known = (body.known ?? {}) as Known
    mode = body.mode === 'deed' ? 'deed' : 'case'
  } catch {
    return json({ error: 'The upload did not arrive completely. Check the internet connection and try again.' }, 400)
  }
  if (!files.length) return json({ error: 'No files' }, 400)
  const total = files.reduce((s, f) => s + (f.data?.length ?? 0) * 0.75, 0)
  if (total > MAX_TOTAL_BYTES) return json({ error: 'The papers are too large together. Upload fewer files at a time.' }, 413)

  type Block = Anthropic.Beta.BetaContentBlockParam
  const content: Block[] = []
  for (const f of files) {
    if (f.label) content.push({ type: 'text', text: `[${f.label}]` })
    if (f.media_type === 'application/pdf') {
      content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data }, title: f.name })
    } else if (IMAGE_TYPES.includes(f.media_type)) {
      content.push({ type: 'image', source: { type: 'base64', media_type: f.media_type as 'image/jpeg', data: f.data } })
    } else {
      return json({ error: `Unsupported file type: ${f.name}` }, 400)
    }
    if (f.text) content.push({ type: 'text', text: `Typed text of this page:\n${String(f.text).slice(0, 12_000)}` })
  }
  content.push({
    type: 'text',
    text: mode === 'deed' ? 'Read the fees and registration details of this executed deed.' : `Fill the register from these papers.${knownText(known)}`,
    // a second look at the same pages then costs a tenth of the first
    cache_control: { type: 'ephemeral' },
  })

  const usage = { input: 0, output: 0, cache_write: 0, cache_read: 0 }
  const signal = AbortSignal.timeout(TIME_LIMIT)

  try {
    const client = new Anthropic({ maxRetries: 1 })
    const askModel = async (messages: Anthropic.Beta.BetaMessageParam[]) => {
      const res = await client.beta.messages.stream({
        model: MODEL,
        max_tokens: 32_000,
        system: mode === 'deed' ? DEED_SYSTEM : SYSTEM,
        messages,
        output_config: { effort: EFFORT, format: { type: 'json_schema', schema: mode === 'deed' ? DEED_SCHEMA : SCHEMA } },
        // On a safety decline, let the API retry on a suitable fallback model inside the same call.
        ...FALLBACK,
      } as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming, { signal }).finalMessage()
      usage.input += res.usage.input_tokens
      usage.output += res.usage.output_tokens
      usage.cache_write += res.usage.cache_creation_input_tokens ?? 0
      usage.cache_read += res.usage.cache_read_input_tokens ?? 0
      return res
    }
    const fieldsOf = (res: Anthropic.Beta.BetaMessage) => {
      const text = res.content.find((b) => b.type === 'text')
      try { return text?.type === 'text' ? clean(JSON.parse(text.text)) as Record<string, unknown> : null } catch { return null }
    }

    const first = await askModel([{ role: 'user', content }])
    if (first.stop_reason === 'refusal') return json({ error: 'The AI declined to read these documents. Please fill in manually.' }, 422)
    if (first.stop_reason === 'max_tokens') return json({ error: 'These papers are too long to read in one go. Upload fewer pages.' }, 422)
    const fields = fieldsOf(first)
    if (!fields) return json({ error: 'The AI gave no answer. Please try again.' }, 502)

    // Important fields still empty: ask once more about exactly those, while there is time.
    const missing = KEY_FIELDS[mode].filter((k) => emptyValue(fields[k]))
    const worthIt = mode === 'deed' ? missing.includes('total') : missing.some((k) => KEY_FIELDS.case.indexOf(k) < 4) || missing.length >= 3
    let looks = 1
    if (worthIt && Date.now() - started < SECOND_LOOK_BEFORE) {
      try {
        const second = await askModel([
          { role: 'user', content },
          { role: 'assistant', content: first.content as Anthropic.Beta.BetaContentBlockParam[] },
          { role: 'user', content: `These are still empty: ${missing.join(', ')}. Look at every page again for each of them, including letterheads, stamps, `
            + 'handwriting, schedules and the last pages. Fill one only if a page really gives it, otherwise leave it "". '
            + 'Return the complete answer again, and keep the values that were already right.' },
        ])
        const again = second.stop_reason === 'end_turn' ? fieldsOf(second) : null
        // only gaps are filled from the second look; what was read the first time stays
        if (again) for (const k of Object.keys(fields)) if (emptyValue(fields[k]) && !emptyValue(again[k])) fields[k] = again[k]
        looks = 2
      } catch { /* the first answer is still good */ }
    }
    return json({ fields, model: first.model, effort: EFFORT, looks, usage, ms: Date.now() - started })
  } catch (e) {
    if (signal.aborted) return json({ error: 'Reading took too long. Upload fewer pages at a time, or try again.' }, 504)
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'AI is busy — try again in a minute' }, 429)
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Anthropic API key is invalid or was revoked' }, 500)
    if (e instanceof Anthropic.BadRequestError) return json({ error: `AI request rejected: ${e.message}` }, 400)
    if (e instanceof Anthropic.APIError) return json({ error: `AI error ${e.status ?? ''}: ${e.message}` }, 502)
    return json({ error: (e as Error).message }, 500)
  } finally {
    files.length = 0 // drop references; nothing was persisted
  }
})
