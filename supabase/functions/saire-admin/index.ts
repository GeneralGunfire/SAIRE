// SAIRE team administration: a Supabase Edge Function that creates team accounts and resets passwords.
//
// WHY A SERVER: creating a login needs the service-role key, which must never reach a browser. The key is provided to Edge
// Functions by Supabase itself (SUPABASE_SERVICE_ROLE_KEY); nothing is added to the front end. Every request is checked
// against the CALLER's own profile: only an active team account with the admin role may use this function.
//
// DEPLOY (by hand, to the SAIRE project only; see docs/research-setup.md):
//   supabase functions deploy saire-admin
//
// Modes: create_member | reset_password | set_active
// Temporary passwords are generated here, returned ONCE to the administrator, and never stored or logged. The person must
// choose their own password at first sign-in (profiles.must_change_password).

// @ts-nocheck  (Deno runtime: URL imports and the Deno global are not known to the project's TypeScript config)
import { createClient } from 'npm:@supabase/supabase-js@2'

import { checkCreate, generatePassword, normaliseUsername, usernameToEmail } from '../_shared/admin.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string) => json({ error }, status)
const random = (n: number) => { const b = new Uint32Array(1); const max = Math.floor(0x100000000 / n) * n; do crypto.getRandomValues(b); while (b[0] >= max); return b[0] % n }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail(405, 'Use POST.')
  const auth = req.headers.get('Authorization')
  if (!auth) return fail(401, 'Not signed in.')

  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, db: { schema: 'saire' }, auth: { persistSession: false } })
  const { data: u } = await caller.auth.getUser()
  if (!u?.user) return fail(401, 'Not signed in.')
  const { data: me } = await caller.from('profiles').select('account_type, team_role, active').eq('id', u.user.id).maybeSingle()
  if (!me || me.account_type !== 'team' || !me.active || me.team_role !== 'admin') return fail(403, 'Only an administrator can do this.')

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { db: { schema: 'saire' }, auth: { persistSession: false, autoRefreshToken: false } })

  let body: any
  try { body = await req.json() } catch { return fail(400, 'Invalid request.') }

  try {
    switch (body.mode) {
      case 'create_member': {
        const problem = checkCreate(body)
        if (problem) return fail(400, problem)
        const username = normaliseUsername(body.username)
        const taken = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
        if (taken.data) return fail(409, 'That username is already taken.')
        const password = generatePassword(random)
        const created = await admin.auth.admin.createUser({ email: usernameToEmail(username), password, email_confirm: true, user_metadata: { saire_team: true } })
        if (created.error || !created.data.user) {
          console.error('saire-admin create', created.error?.message)
          return fail(/already|registered|exists/i.test(created.error?.message ?? '') ? 409 : 500, /already|registered|exists/i.test(created.error?.message ?? '') ? 'That username is already in use.' : 'The account could not be created.')
        }
        const id = created.data.user.id
        const ins = await admin.from('profiles').insert({ id, account_type: 'team', display_name: String(body.display_name).trim(), username, team_role: body.role, active: true, must_change_password: true })
        if (ins.error) {
          console.error('saire-admin profile', ins.error.message)
          await admin.auth.admin.deleteUser(id) // leave nothing half-made
          return fail(500, 'The account could not be set up. Nothing was created.')
        }
        try { await admin.from('activity').insert({ actor_id: u.user.id, type: 'member_added', summary: `Added ${String(body.display_name).trim().slice(0, 80)} to the team`, investigation_id: null }) } catch { /* the log is best-effort */ }
        return json({ id, username, temporaryPassword: password })
      }

      case 'reset_password': {
        const id = String(body.userId ?? '')
        if (id === u.user.id) return fail(400, 'Change your own password in Settings.')
        const t = await admin.from('profiles').select('id, account_type, active').eq('id', id).maybeSingle()
        if (!t.data || t.data.account_type !== 'team') return fail(404, 'That person was not found.')
        const password = generatePassword(random)
        const r = await admin.auth.admin.updateUserById(id, { password })
        if (r.error) { console.error('saire-admin reset', r.error.message); return fail(500, 'The password could not be reset.') }
        await admin.from('profiles').update({ must_change_password: true }).eq('id', id)
        return json({ temporaryPassword: password })
      }

      case 'set_active': {
        const id = String(body.userId ?? '')
        const active = body.active === true
        if (id === u.user.id) return fail(400, 'You cannot deactivate your own account.')
        const t = await admin.from('profiles').select('id, account_type, team_role, active').eq('id', id).maybeSingle()
        if (!t.data || t.data.account_type !== 'team') return fail(404, 'That person was not found.')
        if (!active && t.data.team_role === 'admin') {
          const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('account_type', 'team').eq('active', true).eq('team_role', 'admin').neq('id', id)
          if (!count) return fail(400, 'There must always be at least one active administrator.')
        }
        const r = await admin.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' })
        if (r.error) { console.error('saire-admin ban', r.error.message); return fail(500, 'The account could not be changed.') }
        await admin.from('profiles').update({ active }).eq('id', id)
        return json({ ok: true })
      }

      default:
        return fail(400, 'Unknown mode.')
    }
  } catch (e) {
    console.error('saire-admin', e instanceof Error ? e.message : e)
    return fail(500, 'Something went wrong. Please try again.')
  }
})
