import { useEffect, useState, type ReactNode } from 'react'

import { Download } from 'lucide-react'

import { btn, btnGhost, Chip, Field, input, Notice, Select, useAction } from '@/components/research/ui'
import { ACCENT_KEYS, ACCENTS, accentColor, LOOK_KEYS, LOOKS, swatch, swatchText, useAppearance } from '@/lib/team/appearance'
import { AvatarEditor } from '@/components/ui/avatar-editor'
import { useToast } from '@/components/ui/toast'
import { ChangePasswordForm } from '@/components/team/change-password'
import { teamSignOut, useAuth, useMe } from '@/lib/auth/auth'
import { getReaderAccounts, setReaderAccounts } from '@/lib/articles/publish'
import { must, supabase } from '@/lib/research/db'
import { adminServiceStatus } from '@/lib/team/members'
import { roleLabel } from '@/lib/team/roles'
import { ALERT_KINDS, START_PAGES, useSettings, type StartPage, type TextSize } from '@/lib/team/settings'
import { useAsync } from '@/lib/use-async'
import { useTitle } from '@/lib/use-title'

function Block({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className='border-border grid gap-6 border-t py-8 lg:grid-cols-[14rem_1fr]'>
      <div>
        <h2 id={id} className='text-base font-semibold'>{title}</h2>
        {hint && <p className='text-muted-foreground mt-1 text-sm'>{hint}</p>}
      </div>
      <div className='max-w-xl space-y-4'>{children}</div>
    </section>
  )
}

const download = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Settings: who you are here, how SAIRE looks and starts for you, which alerts you see, your password, and (for an administrator) the workspace. */
export default function Settings() {
  useTitle('Settings — SAIRE Team')
  const me = useMe()
  const { refresh } = useAuth()
  const { settings, workspace, update, updateWorkspace, saved } = useSettings()
  const act = useAction()
  const [name, setName] = useState(me.display_name ?? '')
  const [msg, setMsg] = useState<string | null>(null)
  const [nameSaved, setNameSaved] = useState(false)
  const isAdmin = me.role === 'admin'

  const toast = useToast()
  const change = async (patch: Parameters<typeof update>[0]) => { const m = await update(patch); setMsg(m); if (!m) toast('Saved') }
  const svc = useAsync(() => (isAdmin ? adminServiceStatus() : Promise.resolve(undefined)), [isAdmin])

  const exportMine = async () => {
    const mine = (t: string, col = 'created_by') => supabase.from(t).select('*').eq(col, me.id).limit(5000).then(r => (r.error ? [] : (r.data ?? [])))
    const [notes, articles, analyses, datasets, claims] = await Promise.all([mine('investigation_notes'), mine('articles'), mine('analyses'), mine('datasets'), mine('article_claims')])
    const data = { exportedAt: new Date().toISOString(), account: { username: me.username, display_name: me.display_name, role: me.role }, notes, articles, analyses, datasets: datasets.map(({ columns, ...d }) => ({ ...d, columns })), claims, note: 'Your own work only. Dataset rows and uploaded files are not included: download them from the dataset or source page.' }
    download(`saire-my-work-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json')
    toast('Your work has been downloaded')
  }

  return (
    <div>
      <h1 className='text-3xl font-bold tracking-[-0.025em] sm:text-4xl'>Settings</h1>
      <p className='text-muted-foreground mt-2 max-w-2xl'>Your account, how SAIRE looks and starts for you, and which alerts you see.</p>
      {!saved && <div className='mt-4 max-w-2xl'><Notice tone='info'>Your choices are being kept on this device only, because the database is not set up for settings yet. They still apply here.</Notice></div>}
      {msg && <div className='mt-4 max-w-2xl'><Notice tone='info'>{msg}</Notice></div>}

      <div className='mt-8'>
        <Block id='s-profile' title='Profile' hint='Who you are to the rest of the team.'>
          <div className='mb-6'><AvatarEditor userId={me.id} name={name || me.username || ''} buttonClass={btnGhost} quietClass={btnGhost} textClass='text-xs' /></div>
          <form className='space-y-4' onSubmit={async e => { e.preventDefault(); const ok = await act.run(async () => { must(await supabase.from('profiles').update({ display_name: name.trim() || null }).eq('id', me.id), 'save your name'); await refresh(); return true }); setNameSaved(!!ok) }}>
            <Field label='Name' hint='Shown on everything you write.' htmlFor='s-name'><input id='s-name' className={input} maxLength={120} value={name} onChange={e => { setName(e.target.value); setNameSaved(false) }} /></Field>
            <dl className='grid grid-cols-[7rem_1fr] gap-y-2 text-sm'>
              <dt className='text-muted-foreground'>Username</dt><dd>{me.username ?? '—'}</dd>
              <dt className='text-muted-foreground'>Role</dt><dd><Chip tone={me.role === 'admin' ? 'dark' : 'soft'}>{roleLabel(me.role)}</Chip></dd>
            </dl>
            {act.error && <Notice>{act.error}</Notice>}
            <div className='flex items-center gap-3'>
              <button type='submit' className={btn} disabled={act.pending || name.trim() === (me.display_name ?? '')}>Save name</button>
              {nameSaved && <span className='text-sm' role='status'>Saved.</span>}
            </div>
            <p className='text-muted-foreground text-xs'>Your username and role are set by an administrator. There is no profile picture.</p>
          </form>
        </Block>

        <Block id='s-look' title='Appearance and start' hint='These apply at once, on every page.'>
          <Field label='Where to start' hint='The first page you see each time you sign in.' htmlFor='s-start'>
            <Select id='s-start' value={settings.start_page} onChange={v => v && void change({ start_page: v as StartPage })} options={START_PAGES.map(p => ({ value: p.value, label: p.label }))} />
          </Field>
          <Field label='Text size' htmlFor='s-size'>
            <Select id='s-size' value={settings.text_size} onChange={v => v && void change({ text_size: v as TextSize })} options={[{ value: 'normal', label: 'Normal' }, { value: 'large', label: 'Large' }, { value: 'larger', label: 'Larger' }]} />
          </Field>
          <label className='flex items-start gap-3 text-sm'>
            <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={settings.reduce_motion} onChange={e => void change({ reduce_motion: e.target.checked })} />
            <span><span className='font-medium'>Reduce motion</span><span className='text-muted-foreground block text-xs'>Turns off animations and smooth scrolling. SAIRE already follows your device’s own setting.</span></span>
          </label>
        </Block>

        <Block id='s-colours' title='Colours' hint='The same backgrounds as the reader site, plus an accent colour. Only colours change: typefaces and text in articles are never affected. Kept on this device.'>
          <ColoursAndLayout />
        </Block>

        <Block id='s-alerts' title='Alerts' hint='Choose which alerts appear under the bell. Turning one off hides it; it is still recorded.'>
          {ALERT_KINDS.map(k => (
            <label key={k.kind} className='flex items-start gap-3 text-sm'>
              <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={!settings.muted_kinds.includes(k.kind)} onChange={e => void change({ muted_kinds: e.target.checked ? settings.muted_kinds.filter(x => x !== k.kind) : [...settings.muted_kinds, k.kind] })} />
              <span>{k.label}</span>
            </label>
          ))}
          <p className='text-muted-foreground text-xs'>Alerts appear in SAIRE only. SAIRE does not send email or text messages.</p>
        </Block>

        <Block id='s-security' title='Password and sign-in' hint='Choose a password only you know.'>
          <ChangePasswordForm />
          <div className='border-t pt-4'>
            <p className='text-muted-foreground mb-2 text-sm'>Signed in somewhere you no longer trust? This signs you out on every device, including this one.</p>
            <button type='button' className={btnGhost} onClick={() => void supabase.auth.signOut({ scope: 'global' }).then(() => { void teamSignOut().then(() => window.location.assign('/team/login')) })}>Sign out everywhere</button>
          </div>
        </Block>

        <Block id='s-data' title='Your data' hint='What you have written, to keep or to move.'>
          <p className='text-muted-foreground text-sm'>Download your own notes, articles, claims, analyses and dataset records as one file.</p>
          <button type='button' className={btnGhost} onClick={() => void exportMine()}><Download className='size-4' aria-hidden='true' /> Download my work</button>
          <p className='text-muted-foreground text-xs'>Team accounts are made and removed by an administrator, so there is no delete-my-account button. Ask one if you need your account closed.</p>
        </Block>

        {isAdmin && (
          <Block id='s-workspace' title='Workspace' hint='Only administrators see and change this. It applies to everyone.'>
            <label className='flex items-start gap-3 text-sm'>
              <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={workspace.strict_publish} onChange={async e => setMsg(await updateWorkspace({ strict_publish: e.target.checked }))} />
              <span><span className='font-medium'>Publish only with a clean checklist</span><span className='text-muted-foreground block text-xs'>When on, an article cannot be published while any warning is open, such as unchecked claims or unresolved comments. Blockers always stop publication.</span></span>
            </label>
            <ReaderAccountsSwitch />
          </Block>
        )}

        {isAdmin && (
          <Block id='s-status' title='What is switched on' hint='Whether the services SAIRE relies on are set up.'>
            <dl className='grid grid-cols-[10rem_1fr] gap-y-3 text-sm'>
              <dt className='text-muted-foreground'>Account service</dt>
              <dd>{svc.loading ? 'Checking…' : svc.data === 'deployed' ? <Chip tone='dark'>Ready</Chip> : svc.data === 'missing' ? <Chip tone='red'>Not deployed: adding people will not work</Chip> : <Chip tone='amber'>Could not be checked</Chip>}</dd>
            </dl>
            <p className='text-muted-foreground text-xs'>See docs/research-setup.md for how to deploy each.</p>
          </Block>
        )}
      </div>
    </div>
  )
}


/** Opens or closes reader sign-up. Off by default: the sign-in service is shared with another application. */
function ReaderAccountsSwitch() {
  const me = useMe()
  const [on, setOn] = useState<boolean | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { void getReaderAccounts().then(setOn) }, [])
  if (on === undefined) return null
  if (on === null) return <p className='text-muted-foreground text-xs'>Reader sign-up cannot be switched here until supabase/saire/011_readers.sql has been run.</p>
  return (
    <div className='space-y-1.5'>
      <label className='flex items-start gap-3 text-sm'>
        <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={on} onChange={async e => { setErr(null); try { await setReaderAccounts(e.target.checked, me.id); setOn(e.target.checked) } catch { setErr('That could not be saved.') } }} />
        <span><span className='font-medium'>Let readers create accounts</span><span className='text-muted-foreground block text-xs'>Off by default. Reader accounts share the sign-in service with Margin, which currently refuses new accounts and adds its own records for each one. Switch this on only after that has been made safe (see docs/readers.md). Until then readers use the site without an account and their library stays on their device.</span></span>
      </label>
      {err && <p className='text-destructive text-xs' role='alert'>{err}</p>}
    </div>
  )
}


function ColoursAndLayout() {
  const me = useMe()
  const a = useAppearance(me.id)
  const ring = (on: boolean) => (on ? 'border-foreground ring-foreground ring-1' : 'border-border hover:border-foreground/40')
  return (
    <div className='space-y-6'>
      <div>
        <p className='mb-2 text-sm font-medium'>Background</p>
        <div role='radiogroup' aria-label='Background' className='grid grid-cols-3 gap-2.5 sm:grid-cols-6'>
          {LOOK_KEYS.map(k => (
            <button key={k} type='button' role='radio' aria-checked={a.look === k} title={LOOKS[k].hint} onClick={() => a.set({ look: k })} className={`flex flex-col items-center gap-1.5 rounded-lg border bg-white p-2 text-xs font-medium transition-colors ${ring(a.look === k)}`}>
              <span className='grid h-9 w-full place-items-center rounded-md border text-sm font-semibold' style={{ background: swatch(k), color: swatchText(k), borderColor: 'rgba(128,128,128,.35)' }}>Aa</span>
              {LOOKS[k].label}
            </button>
          ))}
        </div>
        <p className='text-muted-foreground mt-2 text-xs'>{LOOKS[a.look].hint}.</p>
      </div>
      <div>
        <p className='mb-1 text-sm font-medium'>Accent colour</p>
        <p className='text-muted-foreground mb-2 text-xs'>Used for buttons and the selected item in the sidebar.</p>
        <div role='radiogroup' aria-label='Accent colour' className='flex flex-wrap gap-2'>
          {ACCENT_KEYS.map(k => {
            const c = accentColor(k, a.look) ?? LOOKS[a.look].tokens?.primary ?? '#2a2926'
            return (
              <button key={k} type='button' role='radio' aria-checked={a.accent === k} onClick={() => a.set({ accent: k })} className={`inline-flex items-center gap-2 rounded-full border bg-white py-1.5 pr-3.5 pl-2 text-sm ${ring(a.accent === k)}`}>
                <span aria-hidden='true' className='size-5 rounded-full border border-black/10' style={{ background: c }} />{ACCENTS[k].label}
              </button>
            )
          })}
        </div>
      </div>
      <label className='flex items-start gap-3 text-sm'>
        <input type='checkbox' className='mt-1 accent-[#2a2926]' checked={a.pictures} onChange={e => a.set({ pictures: e.target.checked })} />
        <span><span className='font-medium'>Show a picture at the top of each page</span><span className='text-muted-foreground block text-xs'>Turn off for a plainer, more compact page.</span></span>
      </label>
      <button type='button' className={btnGhost} onClick={() => a.reset()}>Reset colours</button>
    </div>
  )
}
