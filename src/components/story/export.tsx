import { renderToStaticMarkup } from 'react-dom/server'

import { PageView, STORY_CSS } from '@/components/story/page-view'
import type { Analysis } from '@/lib/data/api'
import { inlineImages } from '@/lib/story/assets'
import { escapeHtml, pageSize, type Design, type ImageRef, type Page } from '@/lib/story/model'

const refsOf = (pages: Page[]): ImageRef[] => pages.flatMap(p => [...(p.bg.kind === 'image' && p.bg.image ? [p.bg.image] : []), ...p.els.flatMap(e => (e.type === 'image' && e.src ? [e.src] : []))])

/**
 * A complete page of HTML: every page of the story drawn exactly as it looks in the editor, with its pictures embedded so the
 * file keeps working after the temporary picture addresses expire. Printing it gives one story page per sheet.
 */
export async function storyToHtml(title: string, pages: Page[], design: Design, analyses: Map<string, Analysis>): Promise<string> {
  const urls = await inlineImages(refsOf(pages))
  const { w, h } = pageSize(design)
  const body = pages.map((p, i) => `<section class="sheet">${renderToStaticMarkup(<PageView page={p} design={design} index={i} total={pages.length} urls={urls} analyses={analyses} />)}</section>`).join('\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title || 'Untitled story')}</title><style>
${STORY_CSS}
html,body{margin:0;background:#e7e5de}
.sheet{width:${w}px;height:${h}px;margin:24px auto;box-shadow:0 10px 40px -12px rgba(0,0,0,.35);background:#fff}
@page{size:${w}px ${h}px;margin:0}
@media print{html,body{background:#fff}.sheet{margin:0;box-shadow:none;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}}
</style></head><body>
${body}
</body></html>`
}
