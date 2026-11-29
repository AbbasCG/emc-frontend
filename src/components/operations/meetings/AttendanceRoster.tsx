import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'
import type { AttendanceCandidate, PoolComposition } from '@/api/meetingsApi'
import { PoolCompositionNote } from '@/components/operations/meetings/PoolCompositionNote'

type Props = {
  /** The people the SERVER allows at this meeting. The roster never widens this list. */
  candidates: AttendanceCandidate[]
  composition?: PoolComposition | null
  loading: boolean
  error?: string | null
  onRetry?: () => void
  /** Ids marked present. Kept by the parent: searching, filtering and paging never change it. */
  selected: number[]
  onChange: (ids: number[]) => void
  emptyText: string
}

type Filter = 'all' | 'present' | 'absent'

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'الكل' },
  { key: 'present', label: 'الحاضرون' },
  { key: 'absent', label: 'الغائبون' },
]

/**
 * What the search compares: Arabic letters in their plain form, so «احمد» finds «أحمد», without diacritics or tatweel, and Arabic-Indic
 * digits as ASCII, so «٤١» finds «41». Applied to both the query and the names.
 */
function plain(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
}

/**
 * How many rows a page holds: as many as the screen allows once the dialog's own header, tabs and footer are accounted for, so the
 * roster is a short page that fits the window rather than a long list that scrolls inside it.
 */
function useRowsPerPage(): number {
  const [height, setHeight] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight))
  useEffect(() => {
    const onResize = () => {
      // A phone's on-screen keyboard shrinks the window while the search box is being typed in: that must not reshuffle the pages.
      if (document.activeElement instanceof HTMLInputElement) return
      setHeight(window.innerHeight)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return Math.min(10, Math.max(4, Math.floor((height - 540) / 52)))
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-3 py-1.5">
      <dt className="text-[11px] font-bold text-muted-500">{label}</dt>
      <dd className={`text-lg font-black leading-6 ${tone}`}>{value}</dd>
    </div>
  )
}

/**
 * The attendance roll call. Everyone the server allows is one row: a name, a checkbox, and a clear look for who is marked present.
 * Totals sit on top and always describe the WHOLE meeting; the line under the search says how many rows the search or filter matched.
 * Search and filters look through every participant (not only the current page), pages are short, and the marks live in the parent so
 * nothing is lost when the list is searched, filtered or paged.
 */
export function AttendanceRoster({ candidates, composition, loading, error, onRetry, selected, onChange, emptyText }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(0)
  const perPage = useRowsPerPage()
  const listRef = useRef<HTMLDivElement>(null)

  const chosen = useMemo(() => new Set(selected), [selected])
  const presentCount = candidates.filter((c) => chosen.has(c.id)).length
  const absentCount = candidates.length - presentCount

  const matches = useMemo(() => {
    const q = plain(query.trim())
    return candidates.filter((c) => {
      if (filter === 'present' && !chosen.has(c.id)) return false
      if (filter === 'absent' && chosen.has(c.id)) return false
      if (q === '') return true
      return [c.name, c.department, c.role_title].some((v) => plain(v).includes(q))
    })
  }, [candidates, chosen, filter, query])

  const pageCount = Math.max(1, Math.ceil(matches.length / perPage))
  const current = Math.min(page, pageCount - 1)
  const rows = matches.slice(current * perPage, current * perPage + perPage)
  const rowIds = rows.map((c) => c.id)
  const searching = query.trim() !== ''
  const narrowed = searching || filter !== 'all'

  /** In a Present / Absent view a toggled row leaves the list; keep the keyboard where it was instead of dropping it on the page. */
  function keepFocus() {
    if (filter !== 'all') requestAnimationFrame(() => listRef.current?.focus())
  }

  /** Moves to another page; when the pressed pager button is about to be disabled (first / last page) focus stays in the roster. */
  function goTo(next: number) {
    setPage(next)
    if (next <= 0 || next >= pageCount - 1) requestAnimationFrame(() => listRef.current?.focus())
  }

  function toggle(id: number) {
    onChange(chosen.has(id) ? selected.filter((s) => s !== id) : [...selected, id])
    keepFocus()
  }

  function markPage(present: boolean) {
    onChange(present ? Array.from(new Set([...selected, ...rowIds])) : selected.filter((id) => !rowIds.includes(id)))
    keepFocus()
  }

  if (loading) {
    return (
      <div aria-busy="true" aria-label="جارٍ تحميل المشاركين" className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
        <span className="inline-flex items-center gap-2">
          <AlertTriangle size={14} aria-hidden="true" />
          {error}
        </span>
        {onRetry && (
          <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-rose-700 ring-1 ring-rose-200">
            <RefreshCw size={12} aria-hidden="true" />
            إعادة المحاولة
          </button>
        )}
      </div>
    )
  }

  if (candidates.length === 0) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl bg-paper px-4 py-3 text-xs font-bold text-muted-500">{emptyText}</p>
        <PoolCompositionNote composition={composition} subject="هذا الاجتماع" purpose="لتسجيل الحضور" />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-3 gap-2" aria-label="إجمالي الاجتماع">
        <Stat label="إجمالي المشاركين" value={candidates.length} tone="text-navy" />
        <Stat label="الحاضرون المحددون" value={presentCount} tone="text-emerald-600" />
        <Stat label="الغائبون" value={absentCount} tone="text-rose-600" />
      </dl>

      <PoolCompositionNote composition={composition} subject="هذا الاجتماع" purpose="لتسجيل الحضور" />

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[12rem] flex-1">
          <span className="sr-only">ابحث عن مشارك</span>
          <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-400" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            placeholder="ابحث عن مشارك…"
            className="w-full rounded-xl border border-line bg-white py-2 ps-9 pe-3 text-sm font-semibold text-navy outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
          />
        </label>
        <div role="group" aria-label="تصفية حسب الحضور" className="inline-flex rounded-xl border border-line bg-white p-0.5">
          {FILTERS.map(({ key, label }) => {
            const count = key === 'all' ? candidates.length : key === 'present' ? presentCount : absentCount
            const on = filter === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setFilter(key)
                  setPage(0)
                }}
                className={`rounded-[10px] px-3 py-2 text-xs font-black transition focus-visible sm:py-1.5:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${on ? 'bg-brand-500 text-white' : 'text-muted-600 hover:bg-slate-50'}`}
              >
                {label} <span className={on ? 'text-white/80' : 'text-muted-400'}>{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p data-testid="roster-range" className="text-[11px] font-bold text-muted-500" aria-live="polite">
          {matches.length === 0
            ? 'لا نتائج مطابقة.'
            : narrowed
              ? `${matches.length} نتيجة من أصل ${candidates.length} مشاركًا · الصفوف ${current * perPage + 1}–${current * perPage + rows.length}`
              : `الصفوف ${current * perPage + 1}–${current * perPage + rows.length} من ${candidates.length}`}
        </p>
        {pageCount > 1 && (
          <nav aria-label="صفحات المشاركين" className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="الصفحة السابقة"
              onClick={() => goTo(current - 1)}
              disabled={current === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-2 text-[11px] sm:px-2.5 sm:py-1 font-black text-navy transition hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight size={13} aria-hidden="true" />
              السابق
            </button>
            <span className="min-w-[5.5rem] text-center text-[11px] font-black text-navy">
              صفحة {current + 1} من {pageCount}
            </span>
            <button
              type="button"
              aria-label="الصفحة التالية"
              onClick={() => goTo(current + 1)}
              disabled={current >= pageCount - 1}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-2 text-[11px] sm:px-2.5 sm:py-1 font-black text-navy transition hover:bg-slate-50 disabled:opacity-40"
            >
              التالي
              <ChevronLeft size={13} aria-hidden="true" />
            </button>
          </nav>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => markPage(true)}
          disabled={rows.length === 0}
          className="rounded-lg border border-line px-3 py-2 text-[11px] font-black text-navy transition hover:bg-slate-50 disabled:opacity-40 sm:px-2.5 sm:py-1"
        >
          تحديد هذه الصفحة
        </button>
        <button
          type="button"
          onClick={() => markPage(false)}
          disabled={rows.length === 0}
          className="rounded-lg border border-line px-3 py-2 text-[11px] font-black text-navy transition hover:bg-slate-50 disabled:opacity-40 sm:px-2.5 sm:py-1"
        >
          إلغاء تحديد هذه الصفحة
        </button>
      </div>

      <div ref={listRef} tabIndex={-1} className="outline-none">
        {rows.length === 0 ? (
          <p className="rounded-2xl bg-paper px-4 py-3 text-xs font-bold text-muted-500">
            {searching
              ? 'لا نتائج مطابقة للبحث في هذا العرض.'
              : filter === 'present'
                ? 'لم يُحدَّد أي حاضر بعد.'
                : 'كل المشاركين محدَّدون حاضرين.'}
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white" aria-label="قائمة المشاركين">
            {rows.map((c) => {
              const on = chosen.has(c.id)
              const joined = c.status === 'joined' || c.status === 'attended'
              return (
                <li key={c.id}>
                  <label
                    className={`flex min-h-[3rem] cursor-pointer items-center gap-3 px-3.5 py-1.5 transition hover:bg-paper focus-within:bg-paper ${on ? 'bg-emerald-50/60' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(c.id)}
                      className="h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words text-sm font-bold leading-5 text-navy">{c.name}</span>
                      {(c.role_title || c.department) && (
                        <span className="block truncate text-[11px] font-semibold text-muted-500">{[c.role_title, c.department].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                    {joined && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700 ring-1 ring-emerald-200">
                        <Check size={10} aria-hidden="true" />
                        {c.status === 'attended' ? 'سُجّل حاضرًا' : 'انضم بنفسه'}
                      </span>
                    )}
                    <span className={`w-12 shrink-0 text-end text-[11px] font-black ${on ? 'text-emerald-700' : 'text-rose-600'}`} aria-hidden="true">
                      {on ? 'حاضر' : 'غائب'}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <p className="rounded-2xl bg-paper px-3.5 py-2 text-[11px] font-bold leading-6 text-muted-600">
        عند رفع التقرير سيُسجَّل{' '}
        <strong data-testid="attendance-count" className="text-navy">
          الحاضرون {presentCount} من {candidates.length} · الغائبون {absentCount}
        </strong>
        . من انضم بنفسه محدَّد مسبقًا، وغير المحدَّد يُسجَّل غائبًا.
      </p>
    </div>
  )
}
