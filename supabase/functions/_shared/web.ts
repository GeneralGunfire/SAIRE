// URL safety and page-metadata extraction for the "add a URL" flow. Pure functions; the network call lives in index.ts.

/** True for hostnames/addresses a server must never be pointed at (loopback, private, link-local, metadata, internal). */
export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!h) return true
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan')) return true
  if (!h.includes('.') && !h.includes(':')) return true // single-label names resolve inside private networks
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224 || (a === 100 && b >= 64 && b <= 127)
  }
  if (h.includes(':')) {
    // IPv6: block loopback, unspecified, unique-local, link-local, and IPv4-mapped (which could hide a private v4)
    return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith('::ffff:')
  }
  return false
}

export function parsePublicUrl(input: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    return { ok: false, reason: 'That is not a valid web address.' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'Only http and https addresses can be fetched.' }
  if (url.username || url.password) return { ok: false, reason: 'Addresses with a username or password are not supported.' }
  if (isBlockedHost(url.hostname)) return { ok: false, reason: 'That address is not a public website.' }
  return { ok: true, url }
}

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ', '&ndash;': '-', '&mdash;': '-', '&rsquo;': "'", '&lsquo;': "'", '&ldquo;': '"', '&rdquo;': '"' }
export const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&[a-z]+;|&#39;/gi, m => entities[m.toLowerCase()] ?? m)

function meta(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key.replace(/[.]/g, '\\.')}["'][^>]*>`, 'i')
    const tag = html.match(re)?.[0]
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1]
    if (content && content.trim()) return decode(content.trim())
  }
  return null
}

export type PageMeta = {
  title: string | null
  publisher: string | null
  author: string | null
  publishedAt: string | null
  description: string | null
  text: string
}

export function extractPageMeta(html: string, url: URL): PageMeta {
  const title =
    meta(html, ['og:title', 'twitter:title']) ?? (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)![1].replace(/\s+/g, ' ').trim()) : null)
  const published = meta(html, ['article:published_time', 'og:article:published_time', 'date', 'dc.date', 'DC.date.issued', 'pubdate'])
  const iso = published?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null

  // Readable text: drop scripts, styles and obvious page furniture, keep paragraph breaks.
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|br|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  const text = decode(body)
    .split('\n')
    .map(l => l.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')

  return {
    title,
    publisher: meta(html, ['og:site_name', 'application-name']) ?? url.hostname.replace(/^www\./, ''),
    author: meta(html, ['author', 'article:author', 'dc.creator', 'twitter:creator']),
    publishedAt: iso,
    description: meta(html, ['og:description', 'description', 'twitter:description']),
    text,
  }
}
