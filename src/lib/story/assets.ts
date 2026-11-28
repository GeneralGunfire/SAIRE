import { useEffect, useState } from 'react'

import { must, supabase } from '../research/db'

import type { ImageRef } from './model'

export const BUCKET = 'saire-repository'
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export type Asset = { id: string; article_id: string; path: string; name: string | null; mime: string | null; size: number | null; width: number | null; height: number | null; created_by: string; created_at: string }

/** Pictures SAIRE ships with. Only the sharp ones. */
export const STOCK: { ref: string; label: string }[] = [
  { ref: '/assets/saire/hero-city.webp', label: 'City from above' },
  { ref: '/assets/saire/hero-energy.webp', label: 'Power lines' },
  { ref: '/assets/saire/login-flag-building.webp', label: 'Flag over the city' },
  { ref: '/assets/saire/process-grid.webp', label: 'Motorway interchange' },
  { ref: '/assets/saire/public-services-water.webp', label: 'Water works' },
  { ref: '/assets/saire/geography-context.webp', label: 'Settlement and farmland' },
  { ref: '/assets/saire/standards-court.webp', label: 'Court building' },
  { ref: '/assets/saire/institutions-civic.webp', label: 'Civic building' },
  { ref: '/assets/saire/evidence-desk.webp', label: 'Maps and notes' },
  { ref: '/assets/saire/closing-landscape.webp', label: 'Open landscape' },
  { ref: '/assets/saire/economy-small-business.webp', label: 'Small shop' },
  { ref: '/images/urban.webp', label: 'City skyline' },
]

const safe = (n: string) => n.normalize('NFKD').replace(/[^\w.\- ]+/g, '_').slice(0, 80) || 'image'

async function dimensions(file: File): Promise<{ width: number; height: number } | null> {
  try {
    const b = await createImageBitmap(file)
    const d = { width: b.width, height: b.height }
    b.close()
    return d
  } catch {
    return null
  }
}

/** Puts a picture in the private bucket and records it against the article. Nothing is left behind if either step fails. */
export async function uploadImage(articleId: string, file: File): Promise<Asset> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a PNG, JPEG, WebP or GIF picture.')
  if (file.size > MAX_IMAGE_BYTES) throw new Error('That picture is over 10 MB. Make it smaller and try again.')
  const dim = await dimensions(file)
  if (!dim) throw new Error('That file could not be read as a picture.')
  const path = `articles/${articleId}/${crypto.randomUUID()}-${safe(file.name)}`
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) throw new Error('The picture could not be uploaded. Please try again.')
  const row = await supabase.from('article_assets').insert({ article_id: articleId, path, name: file.name.slice(0, 200), mime: file.type, size: file.size, width: dim.width, height: dim.height }).select('*').single()
  if (row.error || !row.data) {
    await supabase.storage.from(BUCKET).remove([path])
    throw new Error('The picture could not be saved. Please try again.')
  }
  return row.data as Asset
}

export async function listAssets(articleId: string): Promise<Asset[]> {
  const r = await supabase.from('article_assets').select('*').eq('article_id', articleId).order('created_at', { ascending: false }).limit(200)
  if (r.error) return []
  return (r.data ?? []) as Asset[]
}

export async function deleteAsset(a: Asset) {
  must(await supabase.from('article_assets').delete().eq('id', a.id), 'remove the picture')
  await supabase.storage.from(BUCKET).remove([a.path])
}

/* ---------- showing a picture ---------- */

const cache = new Map<string, { url: string; at: number }>()
const TTL = 50 * 60 * 1000

/** A temporary address for a private picture. Cached for most of an hour so the same picture is not asked for twice. */
export async function signedUrl(path: string): Promise<string | null> {
  const hit = cache.get(path)
  if (hit && Date.now() - hit.at < TTL) return hit.url
  const r = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
  if (r.error || !r.data) return null
  cache.set(path, { url: r.data.signedUrl, at: Date.now() })
  return r.data.signedUrl
}

/** The address to draw a picture from: stock pictures directly, uploaded ones through a signed address. */
export function useImageUrl(ref: ImageRef | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (ref?.kind === 'stock' ? ref.ref : ref ? (cache.get(ref.ref)?.url ?? null) : null))
  useEffect(() => {
    if (!ref) { setUrl(null); return }
    if (ref.kind === 'stock') { setUrl(ref.ref); return }
    let live = true
    void signedUrl(ref.ref).then(u => live && setUrl(u))
    return () => { live = false }
  }, [ref?.kind, ref?.ref]) // eslint-disable-line react-hooks/exhaustive-deps
  return url
}

/** Pictures turned into data addresses, so an exported file keeps working after the temporary addresses expire. */
export async function inlineImages(refs: ImageRef[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  await Promise.all([...new Map(refs.map(r => [`${r.kind}:${r.ref}`, r])).entries()].map(async ([key, r]) => {
    try {
      const u = r.kind === 'stock' ? new URL(r.ref, window.location.origin).href : await signedUrl(r.ref)
      if (!u) return
      const blob = await (await fetch(u)).blob()
      out.set(key, await new Promise<string>((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.onerror = rej; f.readAsDataURL(blob) }))
    } catch { /* an unreadable picture is left out of the export */ }
  }))
  return out
}
