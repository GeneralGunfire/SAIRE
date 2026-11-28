import { useEffect, useState } from 'react'

import { Link, useNavigate } from 'react-router-dom'

import { btnLine, btnSolid, inputCls, useAccountsOpen, useMeta } from '@/components/reader/bits'
import { PrefsPanel } from '@/components/reader/prefs-panel'
import { AvatarEditor } from '@/components/ui/avatar-editor'
import { readerSignOut, setPassword, useAuth, useViewer } from '@/lib/auth/auth'
import { useReader } from '@/lib/reader/library'
import { supabase } from '@/lib/supabase'

function Block({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className='border-r-line grid gap-6 border-t py-10 md:grid-cols-[14rem_1fr] md:gap-10'>
      <div><h2 id={`${id}-h`} className='text-lg font-semibold tracking-tight'>{title}</h2>{hint && <p className='text-r-muted mt-1.5 text-sm leading-relaxed'>{hint}</p>}</div>
      <div className='min-w-0'>{children}</div>
    </section>
  )
}

export default function Account() {
  useMeta({ title: 'Account and settings — SAIRE', noindex: true })
  const viewer = useViewer()
  const { state, refresh } = useAuth()
  const navigate = useNavigate()
  const r = useReader()
  const accountsOpen = useAccountsOpen()
  const [name, setName] = useState('')
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [pw, setPw] = useState({ a: '', b: '' })
  const isReader = state.status === 'reader'

  useEffect(() => { if (state.status === 'reader') setName(state.me.display_name ?? '') }, [state])

  const say = (tone: 'ok' | 'error', text: string) => setMsg({ tone, text })
  const saveName = async (e: React.FormEvent) => {
    e.preventDefault()
    if (state.status !== 'reader') return
    const { error } = await supabase.from('profiles').update({ display_name: name.trim().slice(0, 120) || null }).eq('id', state.me.id)
    if (error) say('error', 'Your name could not be saved.'); else { say('ok', 'Saved.'); await refresh() }
  }
  const savePw = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pw.a.length < 8) return say('error', 'Use at least 8 characters.')
    if (pw.a !== pw.b) return say('error', 'The two passwords are not the same.')
    const x = await setPassword(pw.a)
    if (x) say('error', x.error); else { say('ok', 'Your password has been changed.'); setPw({ a: '', b: '' }) }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([r.exportAll()], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = 'saire-reading-data.json'; a.click(); URL.revokeObjectURL(url)
  }

  return (
    <div className='mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16'>
      <h1 className='reader-display text-4xl font-bold sm:text-5xl'>Account and settings</h1>
      <p className='text-r-muted mt-3'>{viewer ? `Signed in${viewer.kind === 'team' ? ' as a SAIRE team member' : ''}.` : 'You are reading without an account. Everything here still works, and is kept on this device.'}</p>
      {msg && <p role={msg.tone === 'error' ? 'alert' : 'status'} className={`mt-5 rounded-lg px-4 py-3 text-sm font-medium ${msg.tone === 'error' ? 'bg-red-600/10 text-red-700' : 'bg-r-surface'}`}>{msg.text}</p>}

      {!viewer && (
        <Block id='account' title='Account' hint='You never need an account to read.'>
          <p className='leading-relaxed'>An account keeps your saved reading, reading lists, followed subjects, history and settings together across your devices. Without one, they live in this browser only.</p>
          <div className='mt-5 flex flex-wrap gap-3'><Link to='/login' className={btnSolid}>Sign in</Link>{accountsOpen ? <Link to='/register' className={btnLine}>Create an account</Link> : <span className='text-r-muted self-center text-sm'>Account sign-up is not open yet.</span>}</div>
        </Block>
      )}

      {isReader && state.status === 'reader' && (
        <Block id='profile' title='Profile' hint='This is private. It is never shown to other readers.'>
          <div className='mb-6'><AvatarEditor userId={state.me.id} name={state.me.display_name || state.me.email || ''} buttonClass={btnLine} quietClass={btnLine} /></div>
          <form onSubmit={saveName} className='max-w-md space-y-4'>
            <div><label htmlFor='dn' className='mb-1.5 block text-sm font-medium'>Display name</label><input id='dn' className={inputCls} value={name} maxLength={120} onChange={e => setName(e.target.value)} autoComplete='name' /></div>
            <div><span className='mb-1.5 block text-sm font-medium'>Email address</span><p className='text-r-muted'>{state.me.email}</p></div>
            <button type='submit' className={btnSolid}>Save</button>
          </form>
        </Block>
      )}
      {viewer?.kind === 'team' && (
        <Block id='team' title='Team account' hint='You are signed in to the workspace.'>
          <p className='leading-relaxed'>Your saved reading and settings use your team account. To sign out, use the workspace.</p>
          <Link to='/team' className={`${btnLine} mt-4`}>Open the workspace</Link>
        </Block>
      )}

      <Block id='reading' title='Reading settings' hint='Background, typeface, size and spacing. They apply across the whole reader site.'><PrefsPanel /></Block>

      <Block id='personal' title='Personalisation' hint='What SAIRE may use to suggest reading. Nothing is shared with anyone else.'>
        <div className='space-y-4'>
          <label className='flex cursor-pointer items-start gap-3'>
            <input type='checkbox' className='accent-r-accent mt-1 size-4' checked={r.lib.settings.personalise} onChange={e => r.setSettings({ personalise: e.target.checked })} />
            <span><span className='font-medium'>Suggest reading for me</span><span className='text-r-muted block text-sm'>Uses the subjects you follow and what you have saved or read to suggest pieces, and says why. Turn it off and the home page shows editorial choices only.</span></span>
          </label>
          <label className='flex cursor-pointer items-start gap-3'>
            <input type='checkbox' className='accent-r-accent mt-1 size-4' checked={r.lib.settings.keepHistory} onChange={e => r.setSettings({ keepHistory: e.target.checked })} />
            <span><span className='font-medium'>Remember what I have read</span><span className='text-r-muted block text-sm'>Lets you continue where you left off. Switching it off stops new entries; clear what is already there below.</span></span>
          </label>
          <button type='button' className={btnLine} onClick={() => { if (window.confirm('Clear all of your reading history?')) r.clearHistory() }}>Clear reading history</button>
        </div>
      </Block>

      <Block id='updates' title='Updates' hint='How you hear about new work.'>
        <p className='leading-relaxed'>New publications and changes in the subjects and investigations you follow appear in your <Link to='/read/library?tab=following' className='underline underline-offset-4'>library</Link>, and as a number beside it. SAIRE does not send email or push notifications, and there is no newsletter yet.</p>
      </Block>

      <Block id='data' title='Your data' hint='You are in control of what is kept.'>
        <div className='flex flex-wrap gap-3'>
          <button type='button' className={btnLine} onClick={download}>Download my data</button>
          <button type='button' className={btnLine} onClick={async () => { if (window.confirm('Delete your saved pieces, lists, followed subjects and history? This cannot be undone.')) { await r.eraseAll(); say('ok', 'Your saved reading, lists, follows and history have been deleted.') } }}>Delete my saved reading and history</button>
        </div>
        <p className='text-r-muted mt-4 text-sm leading-relaxed'>SAIRE keeps only what is listed here: your preferences, saved pieces, lists, follows and reading history{isReader ? ', plus your email address and display name' : ''}. It does not track you across other sites or count which pieces you read.</p>
      </Block>

      {isReader && (
        <Block id='security' title='Security'>
          <form onSubmit={savePw} className='max-w-md space-y-4'>
            <div><label htmlFor='pw1' className='mb-1.5 block text-sm font-medium'>New password</label><input id='pw1' type='password' autoComplete='new-password' className={inputCls} value={pw.a} onChange={e => setPw({ ...pw, a: e.target.value })} /></div>
            <div><label htmlFor='pw2' className='mb-1.5 block text-sm font-medium'>Repeat it</label><input id='pw2' type='password' autoComplete='new-password' className={inputCls} value={pw.b} onChange={e => setPw({ ...pw, b: e.target.value })} /></div>
            <button type='submit' className={btnLine} disabled={!pw.a}>Change password</button>
          </form>
          <div className='border-r-line mt-8 flex flex-wrap gap-3 border-t pt-6'>
            <button type='button' className={btnSolid} onClick={async () => { await readerSignOut(); navigate('/read') }}>Sign out</button>
            <button type='button' className={btnLine} onClick={async () => { await readerSignOut(true); navigate('/read') }}>Sign out everywhere</button>
          </div>
          <p className='text-r-muted mt-5 text-sm leading-relaxed'>Closing an account entirely is not something you can do here yet. If you want yours removed, <Link to='/read/about#corrections' className='underline underline-offset-4'>contact the team</Link> and say so.</p>
        </Block>
      )}
    </div>
  )
}
