// Admin-only user management: create logins, reset passwords, (de)activate, change role.
// Uses the service-role key, which never leaves the server.
import { caller, cors, json } from '../_shared/auth.ts'

const DOMAIN = 'rmledger.local'
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const me = await caller(req)
  if (!me || me.profile.role !== 'admin') return json({ error: 'Admin only' }, 403)
  const { admin } = me

  try {
    const body = await req.json()
    switch (body.action) {
      case 'create': {
        const username = String(body.username ?? '').trim().toLowerCase()
        if (!USERNAME_RE.test(username)) return json({ error: 'Username: 3–32 chars, letters/numbers/._- only' }, 400)
        if (String(body.password ?? '').length < 8) return json({ error: 'Password must be at least 8 characters' }, 400)
        const role = body.role === 'admin' ? 'admin' : 'rm'
        const { data, error } = await admin.auth.admin.createUser({
          email: `${username}@${DOMAIN}`,
          password: body.password,
          email_confirm: true,
          user_metadata: { username, full_name: String(body.full_name ?? username).trim(), phone: body.phone ?? null, role },
        })
        if (error) return json({ error: error.message.includes('already') ? 'Username already exists' : error.message }, 400)
        return json({ id: data.user.id })
      }
      case 'reset_password': {
        if (String(body.password ?? '').length < 8) return json({ error: 'Password must be at least 8 characters' }, 400)
        const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password })
        if (error) return json({ error: error.message }, 400)
        return json({ ok: true })
      }
      case 'set_active': {
        if (body.id === me.profile.id) return json({ error: 'You cannot deactivate yourself' }, 400)
        const active = Boolean(body.active)
        const { error } = await admin.auth.admin.updateUserById(body.id, { ban_duration: active ? 'none' : '876000h' })
        if (error) return json({ error: error.message }, 400)
        await admin.from('profiles').update({ active }).eq('id', body.id)
        return json({ ok: true })
      }
      case 'update_profile': {
        const patch: Record<string, unknown> = {}
        if (body.full_name) patch.full_name = String(body.full_name).trim()
        if ('phone' in body) patch.phone = body.phone || null
        if (body.role === 'admin' || body.role === 'rm') {
          if (body.id === me.profile.id && body.role !== 'admin') return json({ error: 'You cannot remove your own admin role' }, 400)
          patch.role = body.role
        }
        const { error } = await admin.from('profiles').update(patch).eq('id', body.id)
        if (error) return json({ error: error.message }, 400)
        return json({ ok: true })
      }
      default:
        return json({ error: 'Unknown action' }, 400)
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
