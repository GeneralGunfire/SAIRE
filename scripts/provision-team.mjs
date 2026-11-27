#!/usr/bin/env node
/**
 * Provisions the two predefined SAIRE team accounts: Rajen and Huzayfa.
 * Run it yourself, locally. Safe to re-run: it creates missing accounts and resets passwords on existing ones.
 *
 * SECURITY
 *  - Uses the Supabase ADMIN API, so it needs the service-role key. That key is NEVER written to a file and
 *    NEVER put in client code. Keep it out of .env.local.
 *  - The service-role key and the password are read from the environment if set, otherwise typed at a hidden
 *    prompt. Nothing secret is printed or stored. Passwords are hashed by Supabase Auth, never saved by SAIRE.
 *  - It only touches the two auth users below and rows in schema `saire`. Margin's data is not touched.
 *
 * PREREQUISITE: supabase/saire/001 and 002 have been run in the SQL editor, and `saire` is added to
 * Project Settings > Data API > Exposed schemas.
 *
 * USAGE (PowerShell):  node scripts/provision-team.mjs
 *   Optional, to skip the prompts:  $env:SUPABASE_SERVICE_ROLE_KEY / $env:SAIRE_TEAM_PASSWORD
 */
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const ACCOUNTS = [
  { username: 'rajen', displayName: 'Rajen' },
  { username: 'huzayfa', displayName: 'Huzayfa' }
]

// Must match usernameToEmail() in lib/auth/team.ts.
const toEmail = username => `${username.trim().toLowerCase()}@team.saire.invalid`

/** A problem we want to explain to the user (as opposed to a crash). */
class Fatal extends Error {}
const fail = message => {
  throw new Fatal(message)
}

function readEnvFile(path) {
  try {
    return Object.fromEntries(
      readFileSync(path, 'utf8')
        .split(/\r?\n/)
        .filter(l => l.includes('=') && !l.trim().startsWith('#'))
        .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')])
    )
  } catch {
    return {}
  }
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(label) {
  if (!process.stdin.isTTY) fail(`"${label}" is needed, but there is no interactive terminal. Set it in the environment instead.`)
  return new Promise((resolve, reject) => {
    process.stdout.write(label + ': ')
    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.setEncoding('utf8')
    let value = ''
    const finish = () => {
      process.stdin.setRawMode(false)
      process.stdin.pause()
      process.stdin.off('data', onData)
      process.stdout.write('\n')
    }
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          finish()
          reject(new Fatal('Cancelled.'))
          return
        } else if (ch === '\r' || ch === '\n') {
          finish()
          resolve(value)
          return
        } else if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1)
        } else {
          value += ch
        }
      }
    }
    process.stdin.on('data', onData)
  })
}

/** Turns a failed API response into something a person can act on. Never includes the key. */
function explain(res) {
  const code = res.error?.code
  const status = res.status
  const detail = [status && `HTTP ${status}`, code, res.error?.message].filter(Boolean).join(' / ') || 'no details returned'
  let hint = ''
  if (status === 401 || status === 403 || code === '42501') {
    hint =
      'Permission refused. Either the key is not the service_role key for this project, or 002 has not been run ' +
      '(it grants the admin role access to the saire schema).'
  } else if (status === 404 || code === '42P01' || code === 'PGRST205') {
    hint = 'The table was not found. Run 001 and then 002 in the SQL editor.'
  } else if (status === 406 || code === 'PGRST106' || code === '3F000') {
    hint = 'The saire schema is not exposed. Add `saire` under Project Settings > Data API > Exposed schemas, and Save.'
  } else if (!status) {
    hint = 'Could not reach Supabase. Check your internet connection and that the URL in .env.local is right.'
  }
  return `${detail}.${hint ? '\n  ' + hint : ''}`
}

async function main() {
  const file = readEnvFile('.env.local')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? file.NEXT_PUBLIC_SUPABASE_URL ?? file.VITE_SUPABASE_URL
  if (!url) fail('No Supabase URL found in .env.local.')

  console.log(`Target project: ${new URL(url).hostname.split('.')[0]} (from .env.local)`)

  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || (await promptHidden('Service-role key (hidden)'))).trim()
  if (!serviceKey) fail('No key was entered. Paste the service_role key and press Enter.')
  console.log(`  key received (${serviceKey.length} characters)`)

  // Read the key's public role/project claims (NOT the secret) to catch the wrong key early.
  try {
    const claims = JSON.parse(Buffer.from(serviceKey.split('.')[1], 'base64url').toString())
    console.log(`  key role: ${claims.role ?? 'unknown'}, key project: ${claims.ref ?? 'unknown'}`)
    if (claims.role && claims.role !== 'service_role') {
      fail(`This is the "${claims.role}" key. Use the service_role key (Project Settings > API Keys).`)
    }
    if (claims.ref && claims.ref !== new URL(url).hostname.split('.')[0]) {
      fail(`This key belongs to a different project (${claims.ref}). Open project ${new URL(url).hostname.split('.')[0]} in the dashboard.`)
    }
  } catch (e) {
    if (e instanceof Fatal) throw e // not a legacy JWT key (e.g. a new sb_secret_ key): skip the check
  }

  let password = process.env.SAIRE_TEAM_PASSWORD
  if (!password) {
    password = await promptHidden('Password for both accounts (hidden)')
    const again = await promptHidden('Repeat password (hidden)')
    if (password !== again) fail('The passwords did not match.')
  }
  if (password.length < 6) fail('Password is shorter than the Supabase minimum (6 characters).')

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

  // Check the key works for THIS project and the SAIRE schema is ready, before changing anything.
  const check = await admin.schema('saire').from('profiles').select('id').limit(1)
  if (check.error) fail(`Cannot reach the SAIRE schema: ${explain(check)}`)

  async function findUserByEmail(email) {
    for (let page = 1; page <= 25; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
      if (error) throw new Fatal(`Could not list users: ${error.message}`)
      const hit = data.users.find(u => u.email?.toLowerCase() === email)
      if (hit) return hit
      if (data.users.length < 200) return null
    }
    return null
  }

  console.log('')
  for (const { username, displayName } of ACCOUNTS) {
    const email = toEmail(username)
    let user = await findUserByEmail(email)
    let action

    if (user) {
      const { error } = await admin.auth.admin.updateUserById(user.id, { password, email_confirm: true })
      if (error) fail(`Could not update ${username}: ${error.message}`)
      action = 'existing, password reset'
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true, // no email verification step
        app_metadata: { app: 'saire' },
        user_metadata: { username }
      })
      if (error) {
        fail(
          `Could not create ${username}: ${error.message}
` +
            `  (HTTP ${error.status ?? '?'}, code: ${error.code ?? 'none'}, time: ${new Date().toISOString()})
` +
            `  The specific reason is in the Supabase logs: Dashboard > Logs > Postgres Logs, around that time.`
        )
      }
      user = data.user
      action = 'created'
    }

    const profile = await admin
      .schema('saire')
      .from('profiles')
      .upsert({ id: user.id, account_type: 'team', username, display_name: displayName }, { onConflict: 'id' })
    if (profile.error) fail(`Profile for ${username} failed: ${explain(profile)}`)

    console.log(`  ${username.padEnd(8)} ${action}; team profile set`)
  }

  console.log('\nDone. Both accounts can log in at /team/login with their username and the password you set.')
}

// No process.exit(): on Windows it can crash while the terminal handle is still closing.
main().catch(err => {
  console.error('\nError: ' + (err instanceof Fatal ? err.message : `Unexpected problem: ${err?.message ?? err}`))
  process.exitCode = 1
})
