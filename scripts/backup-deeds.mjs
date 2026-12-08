// Used by the nightly GitHub Action: copies every final deed PDF and records the backup in the app.
import { createClient } from '@supabase/supabase-js'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const out = process.argv[2] || 'deeds'
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

let bytes = 0, count = 0, from = 0
for (;;) {
  const { data, error } = await sb.from('deed_versions').select('path').range(from, from + 999)
  if (error) throw error
  for (const { path: p } of data) {
    const { data: blob, error: e } = await sb.storage.from('final-deeds').download(p)
    if (e) { console.warn('skip', p, e.message); continue }
    const buf = Buffer.from(await blob.arrayBuffer())
    await mkdir(path.join(out, path.dirname(p)), { recursive: true })
    await writeFile(path.join(out, p), buf)
    bytes += buf.length; count++
  }
  if (data.length < 1000) break
  from += 1000
}
await sb.from('backups').insert({ type: 'nightly', size: bytes, note: `GitHub Action: database + ${count} deed PDFs`, created_by: null })
console.log(`Backed up ${count} deeds (${(bytes / 1048576).toFixed(1)} MB)`)
