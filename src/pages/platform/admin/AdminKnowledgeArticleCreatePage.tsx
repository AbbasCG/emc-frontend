import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  createKnowledgeArticle,
  EMPTY_ARTICLE_FORM,
  KnowledgeArticleSaveError,
  validateArticleForm,
} from '@/api/knowledgeApi'
import ArticleEditor from '@/components/platform/ArticleEditor'
import { useArticleEditorOptions } from '@/components/platform/useArticleEditorOptions'
import type { KnowledgeArticleForm } from '@/types/platform'

export default function AdminKnowledgeArticleCreatePage() {
  const nav = useNavigate()
  const { categories, departments, categoriesState, departmentsState } = useArticleEditorOptions()
  const [value, setValue] = useState<KnowledgeArticleForm>({ ...EMPTY_ARTICLE_FORM, body: '<p></p>' })
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)

  async function save() {
    const local = validateArticleForm(value)
    setErrors(local)
    if (Object.keys(local).length > 0) {
      setMessage('لم يُحفظ المقال: راجع الحقول المشار إليها.')
      return
    }
    setMessage(null)
    setSaving(true)
    try {
      await createKnowledgeArticle(value)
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
        <h1 className="text-2xl font-black text-deepBlue">مقال جديد</h1>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="rounded-xl bg-deepBlue px-5 py-2.5 text-xs font-black text-white shadow-lg disabled:opacity-50"
        >
          {saving ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
      </div>
      {message && (
        <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-black text-rose-800">
          {message}
        </p>
      )}
      <ArticleEditor
        mode="create"
        value={value}
        onChange={setValue}
        categories={categories}
        departments={departments}
        categoriesState={categoriesState}
        departmentsState={departmentsState}
        errors={errors}
      />
    </div>
  )
}
