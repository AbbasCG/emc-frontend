import apiClient from './axios'
import { unwrapLms } from './lmsApi'
import type { AiSearchResponse, AiSearchResult } from '@/types/ai'

/** The server refuses a shorter search. */
export const SEARCH_MIN_LENGTH = 2

/** A background lookup: no toast, and a 401 neither ends the visit nor leaves the page. */
const QUIET = { skipErrorToast: true, skipAuthRedirect: true }

/** One row of POST /ai/search: a passage of a knowledge article this account may read. */
type AiSearchRow = {
  score: number
  chunk_text?: string | null
  metadata?: { title?: string } | null
  entity_id: number
  slug?: string | null
}

function articleHref(slug: string): string {
  return `/knowledge/${encodeURIComponent(slug)}`
}

/** An article indexed in several passages comes back once per passage: keep the first (best) one. */
function toArticles(rows: AiSearchRow[]): AiSearchResult[] {
  const found = new Map<number, AiSearchResult>()
  for (const row of rows) {
    if (!row.slug || found.has(row.entity_id)) continue
    found.set(row.entity_id, {
      id: row.entity_id,
      title: row.metadata?.title ?? '',
      href: articleHref(row.slug),
      subtitle: row.chunk_text?.replace(/<[^>]*>/g, ' ').trim().slice(0, 200) || undefined, // a passage can hold the article's HTML
      relevance: row.score,
    })
  }
  return [...found.values()]
}

async function postAiSearch(query: string): Promise<AiSearchResult[]> {
  const res = await apiClient.post<unknown>('/ai/search', { query, top_k: 10 }, QUIET)
  return toArticles(unwrapLms<{ results?: AiSearchRow[] }>(res.data)?.results ?? [])
}

export async function semanticSearch(query: string): Promise<AiSearchResponse> {
  const q = query.trim()
  if (q.length < SEARCH_MIN_LENGTH) return { query, groups: [] }
  try {
    const items = await postAiSearch(q)
    return { query, groups: items.length ? [{ scope: 'knowledge', label: 'المعرفة', items }] : [] }
  } catch {
    return { query, groups: [] }
  }
}

/**
 * The knowledge articles of the search window. A signed-in account uses the AI search; a visitor, or an AI search that is busy, down
 * or empty (it only knows indexed articles), uses the general search. The server decides which articles each of them may find.
 */
export async function searchArticles(query: string, signedIn: boolean): Promise<AiSearchResult[]> {
  const q = query.trim()
  if (q.length < SEARCH_MIN_LENGTH) return []
  if (signedIn) {
    try {
      const found = await postAiSearch(q)
      if (found.length) return found
    } catch {
      // the general search below
    }
  }
  try {
    const res = await apiClient.get<unknown>('/search', { params: { q }, ...QUIET })
    const rows = unwrapLms<{ knowledge?: { id: number; title: string; slug: string }[] }>(res.data)?.knowledge ?? []
    return rows.map((row) => ({ id: row.id, title: row.title, href: articleHref(row.slug), relevance: 0 }))
  } catch {
    return []
  }
}
