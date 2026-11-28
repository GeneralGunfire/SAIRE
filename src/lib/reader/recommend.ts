import type { Pub, PublicInvestigation, Topic } from './api'

/**
 * Suggestions are worked out from real data only: what is published, the subjects and investigations a reader follows,
 * and what they have saved or read. Every suggestion says why it was made. Nothing here counts views or "trends".
 */

export type Why = { pub: Pub; reason: string; score: number }
type Names = { topics: Topic[]; investigations: PublicInvestigation[] }

const topicName = (n: Names, slug: string) => n.topics.find(t => t.slug === slug)?.name ?? slug
const invName = (n: Names, slug: string) => n.investigations.find(i => i.slug === slug)?.title ?? slug
const newest = (a: Pub, b: Pub) => b.published_at.localeCompare(a.published_at)
const overlap = (a: string[], b: string[]) => a.filter(x => b.includes(x))

/** What to read next after the current piece: same investigation first, then shared subjects, then shared tags. */
export function related(cur: Pub, all: Pub[], names: Names, limit = 4): Why[] {
  const out: Why[] = []
  for (const p of all) {
    if (p.id === cur.id) continue
    let score = 0
    let reason = ''
    if (cur.investigation && p.investigation === cur.investigation) { score += 6; reason = `Part of the same investigation: ${invName(names, cur.investigation)}` }
    const t = overlap(cur.topics, p.topics)
    if (t.length) { score += t.length * 2; reason ||= `Also on ${topicName(names, t[0])}` }
    const g = overlap(cur.tags, p.tags)
    if (g.length) { score += g.length; reason ||= `Shares the tag “${g[0]}”` }
    if (score > 0 && p.type === cur.type) score += 0.4
    if (score > 0) out.push({ pub: p, reason, score })
  }
  return out.sort((a, b) => b.score - a.score || newest(a.pub, b.pub)).slice(0, limit)
}

export type Signals = {
  followedTopics: string[]; followedInvestigations: string[]
  savedIds: string[]; readIds: string[]; finishedIds: string[]; personalise: boolean
}

/** Reading chosen for this reader, with the reason for each pick. Returns nothing when there is nothing real to go on. */
export function forYou(all: Pub[], s: Signals, names: Names, limit = 6): Why[] {
  if (!s.personalise) return []
  const done = new Set(s.finishedIds)
  const saved = all.filter(p => s.savedIds.includes(p.id))
  const read = all.filter(p => s.readIds.includes(p.id))
  const savedTopics = new Set(saved.flatMap(p => p.topics))
  const readTopics = new Set(read.flatMap(p => p.topics))
  const out: Why[] = []
  for (const p of all) {
    if (done.has(p.id) || s.savedIds.includes(p.id)) continue
    let score = 0
    let reason = ''
    const fi = p.investigation && s.followedInvestigations.includes(p.investigation)
    if (fi) { score += 5; reason = `You follow ${invName(names, p.investigation!)}` }
    const ft = p.topics.filter(t => s.followedTopics.includes(t))
    if (ft.length) { score += ft.length * 3; reason ||= `You follow ${topicName(names, ft[0])}` }
    const st = p.topics.filter(t => savedTopics.has(t))
    if (st.length) { score += 1.5; reason ||= `Similar to something you saved, on ${topicName(names, st[0])}` }
    const rt = p.topics.filter(t => readTopics.has(t))
    if (rt.length) { score += 1; reason ||= `On ${topicName(names, rt[0])}, which you have read about` }
    if (score > 0) out.push({ pub: p, reason, score })
  }
  return out.sort((a, b) => b.score - a.score || newest(a.pub, b.pub)).slice(0, limit)
}

/** Published or changed since the reader last looked, in the subjects and investigations they follow. */
export function updatesSince(all: Pub[], followedTopics: string[], followedInvestigations: string[], since: string): { pub: Pub; kind: 'new' | 'updated'; reason: string }[] {
  const out: { pub: Pub; kind: 'new' | 'updated'; reason: string }[] = []
  for (const p of all) {
    const hit = (p.investigation && followedInvestigations.includes(p.investigation)) || p.topics.some(t => followedTopics.includes(t))
    if (!hit) continue
    if (p.published_at > since) out.push({ pub: p, kind: 'new', reason: 'Newly published' })
    else if (p.updated && p.updated_at > since) out.push({ pub: p, kind: 'updated', reason: 'Updated since you last looked' })
  }
  return out.sort((a, b) => b.pub.updated_at.localeCompare(a.pub.updated_at))
}

/** Subjects that appear alongside the given one in published work, most shared first. */
export function relatedTopics(slug: string, all: Pub[], topics: Topic[]): Topic[] {
  const counts = new Map<string, number>()
  for (const p of all) if (p.topics.includes(slug)) for (const t of p.topics) if (t !== slug) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => topics.find(t => t.slug === s)).filter((t): t is Topic => !!t)
}

/** Featured first, then newest. The lead story and the shortlist of the home page. */
export function editorialOrder(all: Pub[]): Pub[] {
  return [...all].sort((a, b) => Number(b.featured) - Number(a.featured) || newest(a, b))
}

/** Local matching over titles, subjects and investigations, for suggestions while typing. */
export function suggest(q: string, all: Pub[], names: Names, limit = 6): { kind: 'topic' | 'investigation' | 'article'; label: string; href: string }[] {
  const t = q.trim().toLowerCase()
  if (t.length < 2) return []
  const out: { kind: 'topic' | 'investigation' | 'article'; label: string; href: string }[] = []
  for (const x of names.topics) if (x.name.toLowerCase().includes(t)) out.push({ kind: 'topic', label: x.name, href: `/read/topics/${x.slug}` })
  for (const x of names.investigations) if (x.title.toLowerCase().includes(t)) out.push({ kind: 'investigation', label: x.title, href: `/read/investigations/${x.slug}` })
  for (const p of all) if (p.title.toLowerCase().includes(t)) out.push({ kind: 'article', label: p.title, href: `/read/a/${p.slug}` })
  return out.slice(0, limit)
}
