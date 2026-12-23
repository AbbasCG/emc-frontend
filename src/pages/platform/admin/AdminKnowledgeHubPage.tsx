import { motion } from 'framer-motion'
import { Link } from 'react-router'
import { useEffect, useState } from 'react'
import { fetchAdminKnowledgeArticles, type AdminKnowledgeArticlePage } from '@/api/knowledgeApi'
import VisibilityBadge from '@/components/platform/VisibilityBadge'
import EmptyState from '@/components/dashboard/EmptyState'
import { describeLoadError, type DescribedLoadError } from '@/lib/describeLoadError'
import { formatDate } from '@/utils/dateTime'

/** Every article (drafts and archived included) from GET /admin/knowledge/articles, not the public list. */
export default function AdminKnowledgeHubPage() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AdminKnowledgeArticlePage | null>(null)
  const [error, setError] = useState<DescribedLoadError | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const res = await fetchAdminKnowledgeArticles({ page })
        if (!cancelled) {
          setData(res)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) {
          // The page shown so far (if any) stays, with its pager, under the error.
          setError(describeLoadError(err, { forbiddenMessage: 'لا تملك صلاحية إدارة مقالات المعرفة.' }))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [page, reloadKey])

  const items = data?.items ?? []
  const errorBox = error && (
    <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-black text-rose-800">
      <span>{error.message_ar}</span>
      {error.retryable && (
        <button
          type="button"
          disabled={loading}
          onClick={() => setReloadKey((k) => k + 1)}
          className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-black text-rose-800 disabled:opacity-50"
        >
          إعادة المحاولة
        </button>
      )}
    </div>
  )

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-customBlue">Admin</p>
          <h1 className="text-2xl font-black text-deepBlue">إدارة قاعدة المعرفة</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/dashboard/admin/knowledge/categories"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-deepBlue shadow-sm"
          >
            الفئات
          </Link>
          <Link
            to="/dashboard/admin/knowledge/articles/create"
            className="rounded-xl bg-customBlue px-4 py-2 text-xs font-black text-white shadow-md"
          >
            مقال جديد
          </Link>
        </div>
      </div>

      {errorBox}
      {loading && !data ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
      ) : !data ? null : items.length === 0 ? (
        <EmptyState title="لا مقالات" action={{ label: 'إنشاء مقال', href: '/dashboard/admin/knowledge/articles/create' }} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
          <table className="w-full text-right text-sm">
            <thead className="bg-[#F6F8FB] text-[11px] font-black uppercase tracking-widest text-slate-400">
              <tr>
                <th className="px-5 py-3">المقال</th>
                <th className="px-5 py-3">الجمهور</th>
                <th className="px-5 py-3">الحالة</th>
                <th className="px-5 py-3">النشر / الإنشاء</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((a, idx) => (
                <motion.tr key={a.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: idx * 0.02 }}>
                  <td className="px-5 py-4">
                    <p className="font-black text-deepBlue">{a.title}</p>
                    {a.category_name && <p className="mt-0.5 text-[11px] font-bold text-slate-400">{a.category_name}</p>}
                  </td>
                  <td className="px-5 py-4">
                    <VisibilityBadge variant="knowledge_visibility" value={a.visibility} />
                  </td>
                  <td className="px-5 py-4">
                    <VisibilityBadge variant="knowledge_status" value={a.status} />
                  </td>
                  <td className="px-5 py-4 text-xs font-bold text-slate-400">{formatDate(a.published_at ?? a.created_at)}</td>
                  <td className="px-5 py-4">
                    <Link className="text-xs font-black text-customBlue hover:underline" to={`/dashboard/admin/knowledge/articles/${a.id}/edit`}>
                      تحرير
                    </Link>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {data && data.lastPage > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs font-black text-slate-500">
              <span>
                صفحة {data.page} من {data.lastPage} — {data.total} مقال
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={loading || data.page <= 1}
                  onClick={() => setPage(Math.max(1, data.page - 1))}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                >
                  السابق
                </button>
                <button
                  type="button"
                  disabled={loading || data.page >= data.lastPage}
                  onClick={() => setPage(data.page + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                >
                  التالي
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
