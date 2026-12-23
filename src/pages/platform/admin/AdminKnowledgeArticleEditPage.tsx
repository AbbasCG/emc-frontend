import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  fetchKnowledgeArticleById,
  KnowledgeArticleSaveError,
  updateKnowledgeArticle,
  validateArticleForm,
} from '@/api/knowledgeApi'
import ArticleEditor from '@/components/platform/ArticleEditor'
import { useArticleEditorOptions } from '@/components/platform/useArticleEditorOptions'
import EmptyState from '@/components/dashboard/EmptyState'
import type { KnowledgeArticleForm, KnowledgeVisibility } from '@/types/platform'

export default function AdminKnowledgeArticleEditPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { categories, departments, categoriesState, departmentsState } = useArticleEditorOptions()
  const [value, setValue] = useState<KnowledgeArticleForm | null>(null)
  const [saved, setSaved] = useState<{ visibility?: KnowledgeVisibility; slug?: string }>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const a = await fetchKnowledgeArticleById(Number(id))
        if (!cancelled) {
          setValue(a)
          setSaved({ visibility: a.visibility, slug: a.slug })
          setLoadError(null)
        }
      } catch (err) {
        if (!cancelled) {
          const status = (err as { response?: { status?: number } } | null)?.response?.status
          setValue(null)
          setLoadError(
            status === 404
              ? 'المقال غير موجود'
              : status === 403
                ? 'لا تملك صلاحية تحرير مقالات المعرفة'
                : 'تعذر تحميل المقال. أعد المحاولة.',
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) {
    return <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
  }

  if (!value) {
    return <EmptyState title={loadError ?? 'المقال غير موجود'} />
  }

  async function save() {
    if (!value || !id) return
    const local = validateArticleForm(value, saved)
    setErrors(local)
    if (Object.keys(local).length > 0) {
      setMessage('لم يُحفظ المقال: راجع الحقول المشار إليها.')
      return
    }
    setMessage(null)
    setSaving(true)
    try {
      await updateKnowledgeArticle(Number(id), value)
      nav('/dashboard/admin/knowledge')
    } catch (err) {
      const e = err instanceof KnowledgeArticleSaveError ? err : null
      setErrors(e?.fieldErrors ?? {})
      setMessage(e?.message ?? 'تعذر حفظ المقال. أعد المحاولة.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-deepBlue">تحرير المقال</h1>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-xl bg-customBlue px-5 py-2.5 text-xs font-black text-white shadow-lg disabled:opacity-50"
        >
          {saving ? 'جارٍ الحفظ…' : 'تحديث'}
        </button>
      </div>
      {message && (
        <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-black text-rose-800">
          {message}
        </p>
      )}
      <ArticleEditor
        mode="edit"
        value={value}
        onChange={setValue}
        categories={categories}
        departments={departments}
        categoriesState={categoriesState}
        departmentsState={departmentsState}
        errors={errors}
        savedVisibility={saved.visibility}
      />
    </div>
  )
}
