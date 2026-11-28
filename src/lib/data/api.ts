import { applySteps, profileColumn, type AnalysisSpec, type ColumnInfo, type Filter, type Step, type Table } from '../../../supabase/functions/_shared/data-engine'
import { logActivity, must, supabase, uuid } from '../research/db'
import { cleanTags, likeTerm } from '../research/types'

import { deserialise, serialise } from './import'

export const BUCKET = 'saire-repository'

export type DatasetColumn = ColumnInfo & { label?: string }
export type Dataset = {
  id: string
  title: string
  description: string | null
  source_name: string | null
  source_url: string | null
  data_type: 'imported' | 'manual' | 'derived'
  tags: string[]
  coverage_start: string | null
  coverage_end: string | null
  row_count: number | null
  col_count: number | null
  columns: DatasetColumn[]
  steps: Step[]
  import_notes: { level: 'info' | 'warning'; text: string }[]
  original_path: string | null
  original_name: string | null
  original_mime: string | null
  original_size: number | null
  data_path: string | null
  parent_id: string | null
  notes: string | null
  archived: boolean
  created_by: string
  created_at: string
  updated_at: string
}

const LIST_COLS = 'id, title, description, source_name, source_url, data_type, tags, coverage_start, coverage_end, row_count, col_count, columns, steps, import_notes, original_path, original_name, original_mime, original_size, data_path, parent_id, notes, archived, created_by, created_at, updated_at'

export type DatasetFilters = { q?: string; type?: string; tag?: string; archived?: boolean; sort?: 'added' | 'updated' | 'title' | 'rows' }
const SORTS = { added: ['created_at', false], updated: ['updated_at', false], title: ['title', true], rows: ['row_count', false] } as const

export async function listDatasets(f: DatasetFilters = {}): Promise<Dataset[]> {
  let q = supabase.from('datasets').select(LIST_COLS).eq('archived', !!f.archived)
  if (f.type) q = q.eq('data_type', f.type)
  if (f.tag) q = q.contains('tags', [f.tag])
  const term = f.q ? likeTerm(f.q) : ''
  if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%,source_name.ilike.%${term}%`)
  const [col, asc] = SORTS[f.sort ?? 'added']
  return must(await q.order(col, { ascending: asc, nullsFirst: false }).limit(500), 'load the datasets') as Dataset[]
}

export async function getDataset(id: string): Promise<Dataset | null> {
  return must(await supabase.from('datasets').select(LIST_COLS).eq('id', id).maybeSingle(), 'load the dataset') as Dataset | null
}

/* ---------- the stored data ---------- */

const cache = new Map<string, Table>()

/** The stored (base) data exactly as imported. Cached for the session, because it never changes after import. */
export async function loadBase(d: Pick<Dataset, 'id' | 'data_path'>): Promise<Table> {
  const hit = cache.get(d.id)
  if (hit) return hit
  if (!d.data_path) throw new Error('This dataset has no stored data.')
  const { data, error } = await supabase.storage.from(BUCKET).download(d.data_path)
  if (error || !data) throw new Error('The data could not be loaded. The stored file may be missing.')
  const table = deserialise(await data.text())
  cache.set(d.id, table)
  return table
}

/** The working copy: the base data with the dataset's saved steps applied. */
export async function loadWorking(d: Dataset) {
  const base = await loadBase(d)
  return { base, ...applySteps(base, d.steps) }
}

export const forget = (id: string) => cache.delete(id)

export async function downloadOriginal(d: Pick<Dataset, 'original_path' | 'original_name'>): Promise<{ url: string; name: string }> {
  if (!d.original_path) throw new Error('The original file was not kept.')
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(d.original_path, 300, { download: d.original_name ?? true })
  if (error || !data) throw new Error('The original file could not be opened.')
  return { url: data.signedUrl, name: d.original_name ?? 'original' }
}

/* ---------- creating ---------- */

export type NewDataset = {
  title: string
  description?: string
  source_name?: string
  source_url?: string
  tags?: string[]
  coverage_start?: string | null
  coverage_end?: string | null
  data_type: Dataset['data_type']
  notes?: string
  import_notes?: Dataset['import_notes']
  parent_id?: string | null
  steps?: Step[]
}

const nul = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)

/** Stores the table (and, for an import, the original file) and records the dataset. Cleans up if any part fails. */
export async function createDataset(meta: NewDataset, table: Table, original?: File): Promise<string> {
  const title = meta.title.trim()
  if (!title) throw new Error('Give the dataset a name.')
  if (!table.columns.length) throw new Error('The dataset has no columns.')
  const id = uuid()
  const dataPath = `datasets/${id}/data.json`
  const originalPath = original ? `datasets/${id}/original-${original.name.normalize('NFKD').replace(/[^\w.\- ]+/g, '_').slice(0, 100)}` : null
  const uploaded: string[] = []
  try {
    const up = await supabase.storage.from(BUCKET).upload(dataPath, new Blob([serialise(table)], { type: 'application/json' }), { contentType: 'application/json', upsert: false })
    if (up.error) throw new Error(/size|exceed|too large|payload/i.test(up.error.message) ? 'This dataset is too large to store (over 50 MB once processed). Filter it down or split it, then import again.' : 'The data could not be stored. Nothing was added. Please try again.')
    uploaded.push(dataPath)
    if (original && originalPath) {
      const o = await supabase.storage.from(BUCKET).upload(originalPath, original, { contentType: original.type || undefined, upsert: false })
      if (o.error) throw new Error('The original file could not be stored. Nothing was added. Please try again.')
      uploaded.push(originalPath)
    }
    must(
      await supabase.from('datasets').insert({
        id, title, description: nul(meta.description), source_name: nul(meta.source_name), source_url: nul(meta.source_url), data_type: meta.data_type,
        tags: cleanTags(meta.tags ?? []), coverage_start: meta.coverage_start || null, coverage_end: meta.coverage_end || null,
        row_count: table.rows.length, col_count: table.columns.length, columns: table.columns, steps: meta.steps ?? [], import_notes: meta.import_notes ?? [],
        original_path: originalPath, original_name: original?.name ?? null, original_mime: original?.type || null, original_size: original?.size ?? null,
        data_path: dataPath, parent_id: meta.parent_id ?? null, notes: nul(meta.notes),
      }),
      'add the dataset',
    )
  } catch (e) {
    if (uploaded.length) await supabase.storage.from(BUCKET).remove(uploaded) // leave nothing half-made
    throw e
  }
  cache.set(id, table)
  await logActivity({ type: 'dataset_added', summary: `Added the dataset “${title.slice(0, 120)}”` })
  return id
}

export type DatasetPatch = Partial<Pick<Dataset, 'title' | 'description' | 'source_name' | 'source_url' | 'tags' | 'coverage_start' | 'coverage_end' | 'notes' | 'columns' | 'archived'>>

export async function updateDataset(id: string, p: DatasetPatch, note?: string) {
  const row: Record<string, unknown> = {}
  if (p.title !== undefined) {
    if (!p.title.trim()) throw new Error('A dataset needs a name.')
    row.title = p.title.trim()
  }
  for (const k of ['description', 'source_name', 'source_url', 'notes'] as const) if (p[k] !== undefined) row[k] = nul(p[k])
  if (p.tags !== undefined) row.tags = cleanTags(p.tags)
  if (p.coverage_start !== undefined) row.coverage_start = p.coverage_start || null
  if (p.coverage_end !== undefined) row.coverage_end = p.coverage_end || null
  if (p.columns !== undefined) row.columns = p.columns
  if (p.archived !== undefined) row.archived = p.archived
  if (p.source_url && !/^https?:\/\//i.test(p.source_url.trim())) throw new Error('The web address must start with http:// or https://.')
  must(await supabase.from('datasets').update(row).eq('id', id), 'save the dataset')
  await logActivity({ type: p.archived !== undefined ? 'dataset_archived' : 'dataset_updated', summary: note ?? (p.archived ? 'Archived a dataset' : 'Updated a dataset') })
}

/** Saves the working-copy pipeline. The stored base data is untouched. */
export async function saveSteps(id: string, steps: Step[]) {
  must(await supabase.from('datasets').update({ steps }).eq('id', id), 'save the changes')
}

export async function deleteDataset(d: Pick<Dataset, 'id' | 'original_path' | 'data_path'>) {
  must(await supabase.from('datasets').delete().eq('id', d.id), 'delete the dataset')
  await supabase.storage.from(BUCKET).remove([d.data_path, d.original_path].filter((x): x is string => !!x))
  forget(d.id)
}

/** A derived dataset: the working copy frozen as a new dataset of its own, remembering where it came from. */
export async function deriveDataset(parent: Dataset, title: string, table: Table): Promise<string> {
  return createDataset(
    { title, data_type: 'derived', parent_id: parent.id, description: `Derived from “${parent.title}”.`, source_name: parent.source_name ?? undefined, source_url: parent.source_url ?? undefined, tags: parent.tags, steps: [], import_notes: [{ level: 'info', text: `Created from “${parent.title}” after: ${parent.steps.length ? parent.steps.length + ' transformation step(s)' : 'no transformations'}.` }] },
    table,
  )
}

/* ---------- investigation links ---------- */

export type DatasetLink = { investigation_id: string; dataset_id: string; question_id: string | null; note: string | null; added_by: string; added_at: string }

export async function linksForDataset(datasetId: string): Promise<{ links: DatasetLink[]; investigations: { id: string; title: string; status: string }[] }> {
  const links = (must(await supabase.from('investigation_datasets').select('*').eq('dataset_id', datasetId), 'load links') ?? []) as DatasetLink[]
  const invs = links.length ? ((must(await supabase.from('investigations').select('id, title, status').in('id', links.map(l => l.investigation_id)), 'load investigations') ?? []) as { id: string; title: string; status: string }[]) : []
  return { links, investigations: invs }
}

export async function linksForInvestigation(investigationId: string): Promise<{ link: DatasetLink; dataset: Dataset }[]> {
  const links = (must(await supabase.from('investigation_datasets').select('*').eq('investigation_id', investigationId).order('added_at', { ascending: false }), 'load datasets') ?? []) as DatasetLink[]
  if (!links.length) return []
  const ds = (must(await supabase.from('datasets').select(LIST_COLS).in('id', links.map(l => l.dataset_id)), 'load datasets') ?? []) as Dataset[]
  return links.flatMap(link => {
    const dataset = ds.find(d => d.id === link.dataset_id)
    return dataset ? [{ link, dataset }] : []
  })
}

export async function allLinks(): Promise<Map<string, string[]>> {
  const rows = must(await supabase.from('investigation_datasets').select('investigation_id, dataset_id').limit(20000), 'load links') ?? []
  const m = new Map<string, string[]>()
  for (const r of rows) m.set(r.dataset_id, [...(m.get(r.dataset_id) ?? []), r.investigation_id])
  return m
}

export async function linkDataset(investigationId: string, datasetId: string, userId: string, opts: { question_id?: string | null; note?: string } = {}) {
  must(await supabase.from('investigation_datasets').upsert({ investigation_id: investigationId, dataset_id: datasetId, added_by: userId, question_id: opts.question_id ?? null, note: nul(opts.note) }, { onConflict: 'investigation_id,dataset_id', ignoreDuplicates: true }), 'add the dataset')
  await logActivity({ investigation_id: investigationId, type: 'dataset_linked', summary: 'Added a dataset to the investigation' })
}

export async function updateDatasetLink(investigationId: string, datasetId: string, p: { question_id?: string | null; note?: string }) {
  const row: Record<string, unknown> = {}
  if (p.question_id !== undefined) row.question_id = p.question_id || null
  if (p.note !== undefined) row.note = nul(p.note)
  must(await supabase.from('investigation_datasets').update(row).eq('investigation_id', investigationId).eq('dataset_id', datasetId), 'save')
}

/** Removes the link only. The dataset stays in the library and in every other investigation. */
export async function unlinkDataset(investigationId: string, datasetId: string) {
  must(await supabase.from('investigation_datasets').delete().eq('investigation_id', investigationId).eq('dataset_id', datasetId), 'remove the dataset')
  await logActivity({ investigation_id: investigationId, type: 'dataset_unlinked', summary: 'Removed a dataset from the investigation' })
}

/* ---------- analyses ---------- */

export type AnalysisConfig = {
  mode: 'table' | 'chart'
  spec: AnalysisSpec
  chart?: ChartConfig
  filters?: Filter[]
}
export type Analysis = {
  id: string
  title: string
  dataset_id: string
  investigation_id: string | null
  question_id: string | null
  config: AnalysisConfig
  interpretation: string | null
  notes: string | null
  snapshot: { columns: ColumnInfo[]; rows: Record<string, unknown>[]; rowCount: number; savedAt: string; datasetRows: number } | null
  steps_at_save: Step[]
  created_by: string
  created_at: string
  updated_at: string
}

export type ChartType = 'bar' | 'hbar' | 'line' | 'area' | 'pie' | 'scatter' | 'hist' | 'table'
export type ChartConfig = {
  type: ChartType
  title?: string
  xLabel?: string
  yLabel?: string
  unit?: string
  stacked?: boolean
  /** scatter: the two number columns; other charts take x and y from the result columns */
  xCol?: string
  yCol?: string
  seriesCol?: string
  limit?: number
}

export async function listAnalyses(f: { datasetId?: string; investigationId?: string } = {}): Promise<Analysis[]> {
  let q = supabase.from('analyses').select('*').order('updated_at', { ascending: false }).limit(300)
  if (f.datasetId) q = q.eq('dataset_id', f.datasetId)
  if (f.investigationId) q = q.eq('investigation_id', f.investigationId)
  return (must(await q, 'load the analyses') ?? []) as Analysis[]
}

export async function getAnalysis(id: string): Promise<Analysis | null> {
  return must(await supabase.from('analyses').select('*').eq('id', id).maybeSingle(), 'load the analysis') as Analysis | null
}

export type AnalysisInput = Pick<Analysis, 'title' | 'dataset_id' | 'config'> & Partial<Pick<Analysis, 'investigation_id' | 'question_id' | 'interpretation' | 'notes' | 'snapshot' | 'steps_at_save'>>

export async function createAnalysis(i: AnalysisInput): Promise<string> {
  if (!i.title.trim()) throw new Error('Give the analysis a title.')
  const row = must(await supabase.from('analyses').insert({ ...i, title: i.title.trim(), steps_at_save: i.steps_at_save ?? [] }).select('id').single(), 'save the analysis') as { id: string }
  await logActivity({ investigation_id: i.investigation_id ?? null, type: 'analysis_saved', summary: `Saved the analysis “${i.title.trim().slice(0, 120)}”` })
  return row.id
}

export async function updateAnalysis(id: string, p: Partial<AnalysisInput>) {
  const row: Record<string, unknown> = { ...p }
  if (p.title !== undefined) {
    if (!p.title.trim()) throw new Error('An analysis needs a title.')
    row.title = p.title.trim()
  }
  must(await supabase.from('analyses').update(row).eq('id', id), 'save the analysis')
}

export async function deleteAnalysis(id: string) {
  must(await supabase.from('analyses').delete().eq('id', id), 'delete the analysis')
}

/* ---------- recently opened ---------- */

export async function markOpened(kind: 'dataset' | 'analysis' | 'note' | 'article' | 'investigation' | 'source', itemId: string) {
  try {
    await supabase.from('recent_items').upsert({ kind, item_id: itemId, opened_at: new Date().toISOString() }, { onConflict: 'user_id,kind,item_id' })
  } catch {
    /* "recent" is a convenience; never block opening something */
  }
}

export async function recentIds(kind: 'dataset' | 'analysis' | 'note' | 'article', limit = 6): Promise<string[]> {
  const rows = must(await supabase.from('recent_items').select('item_id').eq('kind', kind).order('opened_at', { ascending: false }).limit(limit), 'load recent items') ?? []
  return rows.map(r => r.item_id)
}

/** Derived facts for the list view, computed from the real column profile (nothing invented). */
export function coverageFrom(table: Table, column?: string): { start: string | null; end: string | null } {
  const col = column ? table.columns.find(c => c.name === column && c.type === 'date') : table.columns.find(c => c.type === 'date')
  if (!col) return { start: null, end: null }
  const p = profileColumn(table.rows, col)
  return { start: typeof p.min === 'string' ? p.min.slice(0, 10) : null, end: typeof p.max === 'string' ? p.max.slice(0, 10) : null }
}
