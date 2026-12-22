import apiClient from './axios'
import { asList, unwrapLms } from './lmsApi'
import type { AdminKnowledgeCategory, KnowledgeArticle, KnowledgeCategory } from '@/types/platform'

/** GET /knowledge and /knowledge/{slug}: the server says `content`, `category` and `published_at` where the pages read these names. */
type PublicArticleRow = Omit<KnowledgeArticle, 'body' | 'category_id' | 'updated_at'> & {
  content?: string | null
  category?: { id: number | null; name: string | null } | null
  published_at?: string | null
}

function toPublicArticle(row: PublicArticleRow): KnowledgeArticle {
  return { ...row, body: row.content, category_id: row.category?.name ?? '', updated_at: (row.published_at ?? '').slice(0, 10) }
}

export async function fetchKnowledgeCategories(): Promise<KnowledgeCategory[]> {
  try {
    const res = await apiClient.get<unknown>('/knowledge/categories')
    return asList<KnowledgeCategory>(res.data)
  } catch {
    return []
  }
}

export async function fetchAdminKnowledgeCategories(): Promise<AdminKnowledgeCategory[]> {
  try {
    const res = await apiClient.get<unknown>('/admin/knowledge/categories')
    return asList<AdminKnowledgeCategory>(res.data)
  } catch {
    return []
  }
}

export async function fetchKnowledgeArticles(params?: {
  category?: string
  q?: string
}): Promise<KnowledgeArticle[]> {
  try {
    const res = await apiClient.get<unknown>('/knowledge', { params })
    return asList<PublicArticleRow>(res.data).map(toPublicArticle)
  } catch {
    return []
  }
}

export async function fetchKnowledgeArticleBySlug(slug: string): Promise<KnowledgeArticle> {
  const res = await apiClient.get<unknown>(`/knowledge/${encodeURIComponent(slug)}`)
  return toPublicArticle(unwrapLms<PublicArticleRow>(res.data))
}

export async function fetchKnowledgeArticleById(id: number): Promise<KnowledgeArticle> {
  const res = await apiClient.get<unknown>(`/admin/knowledge/articles/${id}`)
  return unwrapLms<KnowledgeArticle>(res.data)
}

export async function createKnowledgeArticle(body: Partial<KnowledgeArticle>): Promise<KnowledgeArticle> {
  const res = await apiClient.post<unknown>('/admin/knowledge/articles', body)
  return unwrapLms<KnowledgeArticle>(res.data)
}

export async function updateKnowledgeArticle(
  id: number,
  body: Partial<KnowledgeArticle>,
): Promise<KnowledgeArticle> {
  const res = await apiClient.patch<unknown>(`/admin/knowledge/articles/${id}`, body)
  return unwrapLms<KnowledgeArticle>(res.data)
}
