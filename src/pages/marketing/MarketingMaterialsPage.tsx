import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { ChevronLeft, ChevronRight, LayoutGrid, List, Megaphone, RotateCcw, Search } from 'lucide-react'
import DashboardPageShell from '@/components/ui/DashboardPageShell'
import MarketingTabs from '@/components/marketingContent/MarketingTabs'
import {
  fetchMaterials,
  MATERIAL_TYPES,
  parseMaterialKey,
  type MaterialItem,
  type MaterialsListMeta,
  type MaterialType,
} from '@/api/marketingMaterialsApi'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import MaterialDetailDrawer from '@/components/marketing/MaterialDetailDrawer'
import MaterialListItem, { type MaterialsView } from '@/components/marketing/MaterialListItem'
import { cn } from '@/lib/utils'
import { TYPE_FILTERS } from '@/components/marketing/materialFormat'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'

const PER_PAGE = 20

/** The viewer's «شبكة / قائمة» choice, kept on this device. */
const VIEW_KEY = 'emc.marketing.materials.view'

function readView(): MaterialsView {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

/**
 * The grid follows the CONTENT width (not the viewport): a column is at least 18rem (or the whole width when narrower) and at least a
 * third of the row, so it is 1 column on a phone, 2 on a medium width and 3 at most on a wide one. `items-start`: each card keeps
 * its own height instead of stretching to the row's tallest.
 */
const GRID = 'grid items-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(max(min(100%,18rem),calc((100%_-_1.5rem)/3)),1fr))]'

const VIEWS: ReadonlyArray<{ id: MaterialsView; label: string; icon: typeof LayoutGrid }> = [
  { id: 'grid', label: 'شبكة', icon: LayoutGrid },
  { id: 'list', label: 'قائمة', icon: List },
]

type ListState =
  | { status: 'loading'; rows: MaterialItem[]; meta: MaterialsListMeta | null }
  | { status: 'ready'; rows: MaterialItem[]; meta: MaterialsListMeta }
  | { status: 'error'; rows: MaterialItem[]; meta: MaterialsListMeta | null }

function typeFrom(raw: string | null): MaterialType | '' {
  return raw && (MATERIAL_TYPES as readonly string[]).includes(raw) ? (raw as MaterialType) : ''
}

function pageFrom(raw: string | null): number {
  const n = Number(raw)

  return Number.isInteger(n) && n > 0 ? n : 1
}

/**
 * «مواد النشر والروابط» — /dashboard/marketing/materials.
 *
 * Every workshop, course and path with what the media team needs to publish it: approved date, registration state, cover, presenter
 * photo and one registration link per platform. Filters live in the URL (`q`, `type`, `page`); `?item=workshop:12` opens that item's
 * detail directly (the creation alert links there, and it survives a reload). Opening from the list adds a history entry, so Back closes.
 */
export default function MarketingMaterialsPage() {
  const nowMs = useScheduleNow()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const searchId = useId()

  const q = params.get('q') ?? ''
  const type = typeFrom(params.get('type'))
  const page = pageFrom(params.get('page'))
  const itemParam = params.get('item')
  const target = useMemo(() => parseMaterialKey(itemParam), [itemParam])

  const [searchInput, setSearchInput] = useState(q)
  const debouncedSearch = useDebouncedValue(searchInput, 350)
  const [list, setList] = useState<ListState>({ status: 'loading', rows: [], meta: null })
  const [attempt, setAttempt] = useState(0)
  const [view, setView] = useState<MaterialsView>(readView)
  const chooseView = (next: MaterialsView) => {
    setView(next)
    try {
      window.localStorage.setItem(VIEW_KEY, next)
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  }

  // Re-arm the loading state during render when the query changes (react.dev "adjusting state when a prop changes").
  const [seenQuery, setSeenQuery] = useState({ q, type, page, attempt })
  if (seenQuery.q !== q || seenQuery.type !== type || seenQuery.page !== page || seenQuery.attempt !== attempt) {
    setSeenQuery({ q, type, page, attempt })
    setList((prev) => ({ status: 'loading', rows: prev.rows, meta: prev.meta }))
  }

  /** Writes the list filters into the URL, keeping `item` and anything else there. */
  const updateQuery = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params)
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === '') next.delete(k)
        else next.set(k, v)
      }
      setParams(next, { replace: true, state: location.state })
    },
    [params, setParams, location.state],
  )

  // the typed search reaches the URL once typing pauses (a new search starts at page 1); only a NEW typed value is written, so Back to
  // an older `q` is not overwritten by what the box still holds
  const lastTyped = useRef(debouncedSearch)
  useEffect(() => {
    if (debouncedSearch === lastTyped.current) return
    lastTyped.current = debouncedSearch
    const trimmed = debouncedSearch.trim()
    if (trimmed === q.trim()) return
    updateQuery({ q: trimmed || null, page: null })
  }, [debouncedSearch, q, updateQuery])

  useEffect(() => {
    let alive = true
    fetchMaterials({ search: q, type, page, per_page: PER_PAGE }).then(
      (res) => {
        if (alive) setList({ status: 'ready', rows: res.data, meta: res.meta })
      },
      () => {
        if (alive) setList((prev) => ({ status: 'error', rows: prev.rows, meta: prev.meta }))
      },
    )

    return () => {
      alive = false
    }
  }, [q, type, page, attempt])

  const openItem = useCallback(
    (item: MaterialItem) => {
      const next = new URLSearchParams(params)
      next.set('item', item.key)
      setParams(next, { state: { materialOpenedFromList: true } })
    },
    [params, setParams],
  )

  const closeItem = useCallback(() => {
    if ((location.state as { materialOpenedFromList?: boolean } | null)?.materialOpenedFromList) {
      navigate(-1)

      return
    }
    const next = new URLSearchParams(params)
    next.delete('item')
    setParams(next, { replace: true })
  }, [location.state, navigate, params, setParams])

  const replaceRow = useCallback((item: MaterialItem) => {
    setList((prev) => ({ ...prev, rows: prev.rows.map((r) => (r.key === item.key ? item : r)) }) as ListState)
  }, [])

  const meta = list.meta
  const lastPage = Math.max(1, meta?.last_page ?? 1)
  const filtered = q.trim() !== '' || type !== ''
  const initialRow = target ? (list.rows.find((r) => r.key === `${target.type}:${target.id}`) ?? null) : null

  return (
    <DashboardPageShell
      title="مواد النشر والروابط"
      description="الورش والدورات والمسارات بموعدها المعتمد وحالة التسجيل، مع صورة المقدم وصورة البرنامج ورابط تسجيل ثابت لكل منصة."
      eyebrow={
        <span className="inline-flex items-center gap-1.5">
          <Megaphone className="size-3.5" aria-hidden />
          الإعلام والتسويق
        </span>
      }
      density="compact"
      tabs={<MarketingTabs />}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative min-w-0 flex-1 sm:max-w-md">
            <label htmlFor={searchId} className="sr-only">بحث بالعنوان</label>
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              id={searchId}
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث بعنوان الورشة أو الدورة أو المسار"
              maxLength={200}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pe-3 ps-9 text-sm font-semibold text-deepBlue placeholder:text-slate-400 focus:border-customBlue focus:outline-none focus:ring-2 focus:ring-customBlue/20"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="نوع المادة" className="flex flex-wrap gap-1.5">
              {TYPE_FILTERS.map((f) => {
                const active = type === f.value

                return (
                  <button
                    key={f.value || 'all'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateQuery({ type: f.value || null, page: null })}
                    className={`min-h-10 rounded-xl px-3.5 py-1.5 text-xs font-black transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue ${
                      active ? 'bg-deepBlue text-white' : 'border border-slate-200 bg-white text-deepBlue hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>
            <div role="group" aria-label="طريقة العرض" className="inline-flex gap-1 rounded-xl bg-ink-50 p-1 ring-1 ring-ink-100">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => chooseView(v.id)}
                  className={cn(
                    'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-black transition-colors emc-focus-ring',
                    view === v.id ? 'bg-white text-navy shadow-emc-xs ring-1 ring-ink-200' : 'text-ink-500 hover:text-navy',
                  )}
                >
                  <v.icon size={16} strokeWidth={1.8} aria-hidden="true" />
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-500" aria-live="polite">
          {list.status === 'ready' && meta ?
            <span data-testid="materials-total">{formatEnglishCount(meta.total)} عنصر</span>
          : <span />}
        </div>

        {list.status === 'error' ?
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-200 bg-accent-50 px-4 py-3">
            <p className="text-sm font-bold text-accent-800">تعذّر تحميل مواد النشر. تحقّق من الاتصال وحاول مرة أخرى.</p>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-accent-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              إعادة المحاولة
            </button>
          </div>
        : null}

        {list.status === 'loading' && list.rows.length === 0 ?
          <ul className={view === 'grid' ? GRID : 'space-y-2'} aria-busy="true" aria-label="جارٍ تحميل المواد">
            {Array.from({ length: view === 'grid' ? 6 : 4 }, (_, i) => (
              <li key={i} className="flex animate-pulse items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <span className="size-16 shrink-0 rounded-xl bg-slate-100" />
                <span className="flex-1 space-y-2">
                  <span className="block h-3 w-24 rounded bg-slate-100" />
                  <span className="block h-4 w-3/4 rounded bg-slate-100" />
                  <span className="block h-3 w-1/3 rounded bg-slate-100" />
                </span>
              </li>
            ))}
          </ul>
        : list.status === 'ready' && list.rows.length === 0 ?
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center" data-testid="materials-empty">
            <p className="text-sm font-black text-deepBlue">{filtered ? 'لا توجد نتائج مطابقة' : 'لا توجد مواد بعد'}</p>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              {filtered ? 'جرّب كلمة بحث أخرى أو نوعًا آخر.' : 'تظهر هنا كل ورشة أو دورة أو مسار فور إنشائه.'}
            </p>
          </div>
        : list.rows.length > 0 ?
          <ul className={cn(view === 'grid' ? GRID : 'space-y-2', 'transition-opacity', list.status === 'loading' && 'opacity-60')} aria-busy={list.status === 'loading'} data-view={view} data-testid="materials-list">
            {list.rows.map((item) => (
              <MaterialListItem key={item.key} item={item} onOpen={openItem} view={view} nowMs={nowMs} />
            ))}
          </ul>
        : null}

        {lastPage > 1 ?
          <nav aria-label="التنقل بين الصفحات" className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => updateQuery({ page: page - 1 > 1 ? String(page - 1) : null })}
              disabled={page <= 1 || list.status === 'loading'}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
            >
              <ChevronRight className="size-4" aria-hidden />
              السابق
            </button>
            <span className="text-xs font-bold text-slate-600">
              صفحة <span dir="ltr">{formatEnglishCount(Math.min(page, lastPage))}</span> من <span dir="ltr">{formatEnglishCount(lastPage)}</span>
            </span>
            <button
              type="button"
              onClick={() => updateQuery({ page: String(page + 1) })}
              disabled={page >= lastPage || list.status === 'loading'}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
            >
              التالي
              <ChevronLeft className="size-4" aria-hidden />
            </button>
          </nav>
        : null}
      </div>

      {target ?
        <MaterialDetailDrawer
          key={`${target.type}:${target.id}`}
          target={target}
          initial={initialRow}
          fallbackPlatforms={meta?.platforms ?? []}
          fallbackAbilities={meta?.abilities ?? null}
          onClose={closeItem}
          onItemChange={replaceRow}
        />
      : null}
    </DashboardPageShell>
  )
}
