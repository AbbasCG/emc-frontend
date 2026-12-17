import { useMemo, useState } from 'react'
import { Crown, RotateCcw, Save } from 'lucide-react'
import type { EligiblePageEntry } from '@/api/accessControlApi'
import type { PageAccessCatalog } from '@/api/pageAccessCatalogApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { PageAccessSelector } from '@/components/access-control/PageAccessSelector'
import { buildSelectorRows, sameKeySet } from '@/components/access-control/selectorRows'
import { errorToast, successToast } from '@/lib/toast'

/**
 * PLATFORM OWNER ONLY — withdraw pages from a super_admin / tech_admin subject (the whole root role, or one such account).
 *
 * Root accounts open every page by root authority, so the editor lists the WHOLE catalog, protected pages included, checked by
 * default: unchecking a page withdraws it. The owner's own account is never affected (enforced by the backend, which also decides
 * whether this editor is offered at all through `can_withdraw`).
 */
export function OwnerWithdrawalEditor({
  catalog,
  withdrawn,
  subjectAr,
  onSave,
}: {
  catalog: PageAccessCatalog | null
  withdrawn: string[]
  /** e.g. «كل حسابات دور المدير التقني عدا حسابك» */
  subjectAr: string
  /** Persists the withdrawn keys; resolves to the stored list. */
  onSave: (withdrawnKeys: string[]) => Promise<string[]>
}) {
  const allKeys = useMemo(() => (catalog?.pages ?? []).map((p) => p.key), [catalog])
  const opened = (w: string[]) => allKeys.filter((k) => !w.includes(k))

  const [savedWithdrawn, setSavedWithdrawn] = useState<string[]>(withdrawn)
  const [draft, setDraft] = useState<string[]>(() => opened(withdrawn))
  const [saving, setSaving] = useState(false)

  // Every catalog page is editable here, protected ones included.
  const rows = useMemo(() => {
    const everything: EligiblePageEntry[] = (catalog?.pages ?? []).map((p) => ({
      key: p.key,
      labelAr: p.labelAr,
      category: p.category,
      categoryLabelAr: p.categoryLabelAr,
      riskLevel: p.riskLevel,
      departmentScoped: false,
      delegatable: false,
    }))
    return buildSelectorRows(catalog, everything, '')
  }, [catalog])

  const savedOpened = opened(savedWithdrawn)
  const dirty = !sameKeySet(savedOpened, draft)

  async function save() {
    setSaving(true)
    try {
      const stored = await onSave(allKeys.filter((k) => !draft.includes(k)))
      setSavedWithdrawn(stored)
      setDraft(opened(stored))
      successToast('تم حفظ الصفحات المسحوبة')
    } catch (e) {
      errorToast(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  if (!catalog) {
    return (
      <p className="rounded-2xl border border-ink-100 bg-white px-4 py-3 text-xs font-bold text-muted-600">
        تعذر تحميل قائمة الصفحات.
      </p>
    )
  }

  return (
    <div className="space-y-3" data-testid="owner-withdrawal-editor">
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs font-semibold text-amber-900">
        <Crown className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
        <p>
          أنت مالك المنصة. هذه الحسابات تفتح كل الصفحات بصلاحية النظام الكاملة؛ ألغِ تحديد أي صفحة لسحبها من {subjectAr}.
          تختفي الصفحة المسحوبة من قوائمهم ولا تُفتح. ويُغلق خادم المنصة فعليًا واجهتي «إدارة الوصول» و«الأدوار والصلاحيات»
          إن سحبتهما، أما بقية الصفحات فيبقى خلفها ما تمنحه صلاحيات الإجراءات. حسابك لا يتأثر أبدًا.
        </p>
      </div>

      <PageAccessSelector
        mode="toggle"
        rows={rows}
        value={draft}
        onChange={setDraft}
        loading={false}
        disabled={saving}
        emptyTitle="لا توجد صفحات"
        emptySubtitle="لم يُرجع الخادم أي صفحة."
      />

      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-100 bg-white/95 px-3 py-2.5 backdrop-blur">
        <p className="text-[11px] font-bold text-muted-600">
          {dirty ?
            <span className="text-amber-700">لديك تغييرات غير محفوظة</span>
          : <span className="text-slate-400">
              {savedWithdrawn.length ? `مسحوبة: ${savedWithdrawn.length} صفحة` : 'لا توجد صفحات مسحوبة'}
            </span>
          }
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDraft(savedOpened)}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ink-100 px-3 py-2 text-[11px] font-black text-muted-600 transition hover:border-customBlue/35 hover:text-customBlue disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            تراجع
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-[11px] font-black text-white shadow transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" aria-hidden />
            {saving ? 'جارٍ الحفظ…' : 'حفظ'}
          </button>
        </div>
      </div>
    </div>
  )
}
