import { useCallback, useEffect, useState } from 'react'

import { supabase } from '@/lib/supabase'

/** Profile pictures. Each is a small square WebP in the public avatars bucket, under the person's own folder. */

const BUCKET = 'saire-avatars'
const BASE = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').replace(/\/$/, '')
export const avatarUrl = (path: string | null | undefined) => (path ? `${BASE}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}` : null)

export const MAX_SOURCE_BYTES = 8 * 1024 * 1024
const SIZE = 256

/** Crops to a centred square and shrinks, so every picture is small and sharp. */
export async function squareWebp(file: File): Promise<Blob> {
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error('Use a PNG, JPEG, WebP or GIF picture.')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('That picture is over 8 MB. Choose a smaller one.')
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch { throw new Error('That file could not be read as a picture.') }
  const side = Math.min(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Your browser cannot prepare the picture.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  bmp.close()
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/webp', 0.88))
  if (!blob) throw new Error('Your browser cannot prepare the picture.')
  return blob
}

const listeners = new Set<() => void>()
const changed = () => listeners.forEach(f => f())

export async function getMyAvatarPath(userId: string): Promise<string | null> {
  const r = await supabase.from('profiles').select('avatar_path').eq('id', userId).maybeSingle()
  if (r.error) return null // migration 012 has not been run
  return (r.data as { avatar_path: string | null } | null)?.avatar_path ?? null
}

export async function uploadAvatar(userId: string, file: File): Promise<void> {
  const blob = await squareWebp(file)
  const old = await getMyAvatarPath(userId)
  const path = `${userId}/${crypto.randomUUID()}.webp`
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/webp', upsert: false })
  if (up.error) throw new Error('The picture could not be uploaded. Profile pictures need the latest database setup (supabase/saire/012_avatars.sql).')
  const set = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId)
  if (set.error) { await supabase.storage.from(BUCKET).remove([path]); throw new Error('The picture could not be saved. Please try again.') }
  if (old) await supabase.storage.from(BUCKET).remove([old])
  changed()
}

export async function removeAvatar(userId: string): Promise<void> {
  const old = await getMyAvatarPath(userId)
  const r = await supabase.from('profiles').update({ avatar_path: null }).eq('id', userId)
  if (r.error) throw new Error('The picture could not be removed. Please try again.')
  if (old) await supabase.storage.from(BUCKET).remove([old])
  changed()
}

/** The signed-in person's own picture address (or null), kept up to date when they change it. */
export function useMyAvatar(userId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  const load = useCallback(() => { if (userId) void getMyAvatarPath(userId).then(p => setUrl(avatarUrl(p))); else setUrl(null) }, [userId])
  useEffect(() => { load(); listeners.add(load); return () => { listeners.delete(load) } }, [load])
  return url
}

/** Every active team member's picture address, by person id. Empty if the pictures are not set up yet. */
export async function teamAvatarMap(): Promise<Map<string, string>> {
  const r = await supabase.rpc('avatar_paths')
  const m = new Map<string, string>()
  if (r.error) return m
  for (const row of (r.data ?? []) as { id: string; avatar_path: string }[]) { const u = avatarUrl(row.avatar_path); if (u) m.set(row.id, u) }
  return m
}
export const onAvatarChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
