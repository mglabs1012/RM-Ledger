// AI auto-fill: reads uploaded documents (PDF / photos, Hindi or English) and returns suggested
// record fields. Files are held in memory for this request only — nothing is written to storage.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { caller, cors, json } from '../_shared/auth.ts'

// Default model per Anthropic guidance; set the AUTOFILL_MODEL secret (e.g. claude-haiku-5-5) to trade quality for cost.
const MODEL = Deno.env.get('AUTOFILL_MODEL') || 'claude-opus-5-5'
const MAX_TOTAL_BYTES = 24 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

const str = { type: ['string', 'null'] }
const num = { type: ['number', 'null'] }
const person = (extra: Record<string, unknown> = {}) => ({
  type: 'object',
  additionalProperties: false,
  properties: { name: str, father_or_husband: str, address: str, mobile: str, ...extra },
  required: ['name', 'father_or_husband', 'address', 'mobile', ...Object.keys(extra)],
})

const FIELDS = {
  bank_name: str, branch_name: str, bank_case_no: str, loan_account_no: str, application_no: str,
  borrower_name: str, loan_amount: num, deed_type: str,
  owners: { type: 'array', items: person({ aadhaar_last4: str }) },
  property_type: str, property_address: str, plot_khasra_no: str, area: num, area_unit: str,
  village_ward: str, tehsil: str, district: str,
  sro_name: str, execution_date: str, token_no: str,
  document_no: str, book_no: str, volume_no: str, page_from: str, page_to: str,
  registration_date: str, stamp_duty: num, registration_fee: num,
  witness_1: person(), witness_2: person(),
  notes: str,
}
const SCHEMA = { type: 'object', additionalProperties: false, properties: FIELDS, required: Object.keys(FIELDS) }

const SYSTEM = `You extract data from Indian property and mortgage documents (sale deeds, title deeds, sanction letters,
REM / MODT / mortgage deeds, SRO registration receipts and endorsements, ID cards). Documents may be in Hindi, English or both.
Rules:
- Return only what the documents actually state. Use null for anything not present — never guess.
- Write names and addresses in English (transliterate Hindi names, e.g. "रामेश्वर लाल" → "Rameshwar Lal").
- Dates as YYYY-MM-DD. Amounts as plain numbers in rupees (no commas or symbols).
- owners = the mortgagor(s) / property owner(s). borrower_name = the loan borrower (may equal an owner).
- Registration details (document_no, book_no, volume_no, pages, registration_date, sro_name, fees) usually appear in the
  Sub-Registrar endorsement / registration receipt.
- aadhaar_last4: only the last 4 digits if an Aadhaar number is visible, otherwise null. Never return a full Aadhaar number.
- Use "notes" for one short line about anything conflicting or unclear across documents.`

interface InFile { name: string; media_type: string; data: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const me = await caller(req)
  if (!me) return json({ error: 'Not signed in' }, 401)

  const { data: settings } = await me.admin.from('settings').select('autofill_enabled').single()
  if (!settings?.autofill_enabled) return json({ error: 'Auto-fill is switched off (Admin → Settings)' }, 403)
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'ANTHROPIC_API_KEY secret is not set' }, 500)

  let files: InFile[]
  try {
    files = ((await req.json()).files ?? []) as InFile[]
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
  content.push({ type: 'text', text: `Extract the record fields from these ${files.length} document(s).` })

  try {
    const client = new Anthropic()
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: 'user', content }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      // On a safety decline, let the API retry on a suitable fallback model inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    } as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming)

    if (res.stop_reason === 'refusal') return json({ error: 'The AI declined to read these documents. Please fill in manually.' }, 422)
    if (res.stop_reason === 'max_tokens') return json({ error: 'Documents too long to read in one go — upload fewer pages.' }, 422)
    const text = res.content.find((b) => b.type === 'text')
    if (!text || text.type !== 'text') return json({ error: 'No result from AI' }, 502)
    const fields = JSON.parse(text.text)
    return json({ fields, model: res.model, usage: res.usage })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'AI is busy — try again in a minute' }, 429)
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'Anthropic API key is invalid' }, 500)
    if (e instanceof Anthropic.BadRequestError) return json({ error: `AI request rejected: ${e.message}` }, 400)
    if (e instanceof Anthropic.APIError) return json({ error: `AI error ${e.status}: ${e.message}` }, 502)
    return json({ error: (e as Error).message }, 500)
  } finally {
    files.length = 0 // drop references; nothing was persisted
  }
})
