import axios from 'axios'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  AlertCircle,
  Archive,
  CalendarClock,
  ClipboardCheck,
  File as FileIcon,
  FileImage,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Presentation,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import DashboardBreadcrumbs from '@/components/ui/DashboardBreadcrumbs'
import {
  bulkReviewSubmissions,
  fetchInstructorSubmissionsQueue,
  fetchSubmissionDetail,
  reviewInstructorSubmission,
  type ReviewPayload,
  type SubmissionsQueue,
} from '@/api/instructorApi'
import type { AssignmentAttachment, InstructorSubmission, SubmissionDetail } from '@/types/lms'
import { LmsStatusBadge } from '@/components/lms'
import SubmissionReviewDialog from '@/components/lms/submission-review/SubmissionReviewDialog'
import { InstructorEmptyState } from '@/components/instructor'
import toast from '@/lib/toast'
import { formatDateTime, formatRelativeDate } from '@/utils/dateTime'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import { fileFamily, isLateSubmission, scoreView, type FileFamily } from '@/utils/submissionReview'
import {
  QUEUE_STATUSES,
  STATUS_LABELS,
  applyFilters,
  hasActiveFilters,
  matchesSearch,
  parseFilters,
  statusCounts,
  type QueueFilters,
  type QueueStatus,
} from './submissionsFilters'

const ROUTE = '/dashboard/instructor/submissions'

function formatSubmittedAt(raw: string | null | undefined): string {
  if (!raw) return '—'
  const rel = formatRelativeDate(raw)
  if (rel.startsWith('اليوم') || rel.startsWith('أمس') || rel.startsWith('منذ')) return rel

  return formatDateTime(raw)
}

/** Arabic number agreement: نتيجة واحدة، نتيجتان، ٣-١٠ نتائج، ١١ فأكثر نتيجة. */
function resultCountText(n: number): string {
  if (n === 0) return 'لا نتائج'
  if (n === 1) return 'نتيجة واحدة'
  if (n === 2) return 'نتيجتان'

  return `${n} ${n <= 10 ? 'نتائج' : 'نتيجة'}`
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()

  return (name[0] ?? '?').toUpperCase()
}

const FAMILY_ICON: Record<FileFamily, typeof FileIcon> = {
  pdf: FileText, text: FileText, word: FileText, image: FileImage, sheet: FileSpreadsheet, slides: Presentation, archive: Archive, other: FileIcon,
}

/* ── Small cells (shared by the table and the phone cards) ─────────────────────────────────────── */

function Student({ row }: { row: InstructorSubmission }) {
  const avatar = resolvePublicAssetUrl(row.student_avatar ?? null)

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {avatar ?
        <img src={avatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-detail-line" />
      : <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-customBlue/10 text-[12px] font-black text-customBlue">{initials(row.student_name)}</div>}
      <div className="min-w-0">
        <p dir="auto" className="truncate text-[14px] font-black text-deepBlue">{row.student_name}</p>
        {row.student_email ? <p dir="ltr" className="truncate text-start text-[11px] font-semibold text-slate-500">{row.student_email}</p> : null}
      </div>
    </div>
  )
}

function Grade({ row }: { row: InstructorSubmission }) {
  const view = scoreView(row.score, row.max_score)
  if (view.state === 'ungraded') return <span className="text-[12px] font-bold text-slate-400">{view.text}</span>

  return (
    <bdi dir="ltr" data-grade-state={view.state} className={`inline-block whitespace-nowrap text-[14px] font-black tabular-nums ${view.state === 'zero' ? 'text-rose-600' : 'text-deepBlue'}`}>
      {view.text}
    </bdi>
  )
}

function Files({ row }: { row: InstructorSubmission }) {
  const atts: readonly AssignmentAttachment[] = row.attachments ?? []
  if (atts.length === 0) {
    return <span className="text-[12px] font-semibold text-slate-400">{row.file_url ? 'ملف' : row.body_preview?.trim() ? 'نص فقط' : 'بلا مرفق'}</span>
  }
  const shown = atts.slice(0, 2)

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((a) => {
        const Icon = FAMILY_ICON[fileFamily(a)]

        return (
          <span key={String(a.id)} title={a.name} className="inline-flex max-w-[9.5rem] items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">
            <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
            <span dir="auto" className="truncate">{a.name}</span>
          </span>
        )
      })}
      {atts.length > shown.length ? <span className="text-[11px] font-black tabular-nums text-slate-500">+{atts.length - shown.length}</span> : null}
    </div>
  )
}

function StatusCell({ row }: { row: InstructorSubmission }) {
  const late = isLateSubmission(row.due_date, row.submitted_at)

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <LmsStatusBadge status={row.status} kind="submission" />
      {late ?
        <span data-testid="row-late" className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-1 text-[11px] font-black text-rose-700 ring-1 ring-rose-100">
          <CalendarClock className="h-3 w-3" aria-hidden />
          متأخر
        </span>
      : null}
    </div>
  )
}

export default function InstructorSubmissionsPage() {
  const { submissionId: submissionIdParam } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => parseFilters(searchParams), [searchParams])

  const [queue, setQueue] = useState<SubmissionsQueue | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  const [search, setSearch] = useState(filters.q)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)

  const [openId, setOpenId] = useState<number | null>(null)
  const [navIds, setNavIds] = useState<number[]>([])
  const [detail, setDetail] = useState<SubmissionDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailFailed, setDetailFailed] = useState(false)
  const [detailAttempt, setDetailAttempt] = useState(0)
  // A submission has a button in the table AND one in the phone card list (only one of them is on screen): both are kept.
  const rowEls = useRef(new Map<number, Set<HTMLElement>>())
  const rowButton = useCallback((id: number): HTMLElement | null => {
    const all = [...(rowEls.current.get(id) ?? [])].filter((el) => el.isConnected)

    return all.find((el) => el.offsetParent !== null) ?? all[0] ?? null
  }, [])

  const rows = useMemo(() => queue?.rows ?? [], [queue])

  /* ── URL ⇄ filters ─────────────────────────────────────────────────────────────────────────── */
  const writeFilters = useCallback(
    (next: QueueFilters) => {
      setSearchParams((prev) => applyFilters(prev, next), { replace: true })
    },
    [setSearchParams],
  )

  const [seenQ, setSeenQ] = useState(filters.q)
  if (filters.q !== seenQ) {
    setSeenQ(filters.q)
    setSearch(filters.q)
  }

  // The search box is typed locally and reaches the URL a moment later (so each keystroke does not rewrite it).
  const filtersRef = useRef(filters)
  useEffect(() => {
    filtersRef.current = filters
  })
  useEffect(() => {
    if (search === filtersRef.current.q) return
    const t = window.setTimeout(() => writeFilters({ ...filtersRef.current, q: search }), 250)

    return () => window.clearTimeout(t)
  }, [search, writeFilters])

  /* ── The queue (one scope: the course in the URL, or all of the instructor's) ─────────────── */
  const courseId = filters.courseId
  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    void (async () => {
      try {
        const q = await fetchInstructorSubmissionsQueue({ course_id: courseId }, controller.signal)
        if (alive) {
          setQueue(q)
          setLoadError(null)
        }
      } catch (err) {
        if (!alive || axios.isCancel(err)) return
        setLoadError('تعذّر تحميل التسليمات. تحقق من اتصال الخادم.')
        setQueue(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()

    return () => {
      alive = false
      controller.abort()
    }
  }, [courseId, reload])

  // Re-arm the loading state during render when the scope changes (react.dev "adjusting state when a prop changes").
  const [seenScope, setSeenScope] = useState({ courseId, reload })
  if (seenScope.courseId !== courseId || seenScope.reload !== reload) {
    setSeenScope({ courseId, reload })
    setLoading(true)
    setLoadError(null)
  }

  /* ── What the list shows ───────────────────────────────────────────────────────────────────── */
  const submitted = useMemo(() => rows.filter((r) => r.status !== 'not_submitted'), [rows])

  const assignmentOptions = useMemo(() => {
    const map = new Map<number, string>()
    for (const r of submitted) if (r.assignment_id != null && r.assignment_title) map.set(r.assignment_id, r.assignment_title)

    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ar'))
  }, [submitted])

  const courseOptions = useMemo(() => {
    const map = new Map<number, string>()
    for (const r of submitted) if (r.course_id != null && r.course_name) map.set(r.course_id, r.course_name)

    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ar'))
  }, [submitted])

  // Rows of the chosen assignment and search, BEFORE the status chip: the chips' numbers add up to the results.
  const scopeRows = useMemo(
    () => submitted.filter((r) => (filters.assignmentId == null || r.assignment_id === filters.assignmentId) && matchesSearch(r, filters.q)),
    [submitted, filters.assignmentId, filters.q],
  )
  const counts = useMemo(() => statusCounts(scopeRows), [scopeRows])
  const visible = useMemo(() => (filters.status ? scopeRows.filter((r) => r.status === filters.status) : scopeRows), [scopeRows, filters.status])

  const courseName = courseId != null ? (rows.find((r) => r.course_id === courseId)?.course_name ?? null) : null

  /* ── The open submission ───────────────────────────────────────────────────────────────────── */
  const rowById = useCallback((id: number) => rows.find((r) => r.id === id) ?? null, [rows])

  // Open on the row's own data during render, then swap in the full record when it arrives.
  const [seenOpen, setSeenOpen] = useState<number | null>(null)
  if (openId !== seenOpen) {
    setSeenOpen(openId)
    const snap = openId != null ? rowById(openId) : null
    setDetail(snap ? { ...snap, body_text: snap.body_preview ?? null } : null)
    setDetailLoading(openId != null)
    setDetailFailed(false)
  }

  useEffect(() => {
    if (openId == null) return
    let alive = true
    void (async () => {
      try {
        const full = await fetchSubmissionDetail(openId)
        if (alive) {
          setDetail(full)
          setDetailFailed(false)
        }
      } catch (err) {
        if (import.meta.env.DEV) console.error('[submissions] detail load failed:', err)
        if (alive) {
          setDetailFailed(true)
          toast.error('تعذّر تحميل تفاصيل التسليم.')
        }
      } finally {
        if (alive) setDetailLoading(false)
      }
    })()

    return () => {
      alive = false
    }
  }, [openId, detailAttempt])

  const openFromList = useCallback(
    (row: InstructorSubmission) => {
      if (row.status === 'not_submitted') return
      setNavIds(visible.filter((r) => r.status !== 'not_submitted').map((r) => r.id))
      setOpenId(row.id)
    },
    [visible],
  )

  // A link to one submission (`/…/:submissionId` or `?submission=`) opens it once the queue is in (decided during render, once per
  // link); the marker is then removed from the URL while every filter stays.
  const targetRaw = submissionIdParam ?? searchParams.get('submission')
  const [consumedTarget, setConsumedTarget] = useState<string | null>(null)
  if (!targetRaw && consumedTarget !== null) setConsumedTarget(null)
  if (targetRaw && queue && consumedTarget !== targetRaw) {
    setConsumedTarget(targetRaw)
    const id = Number(targetRaw)
    const row = Number.isFinite(id) ? queue.rows.find((r) => r.id === id) : null
    if (row && row.status !== 'not_submitted') {
      setNavIds(queue.rows.filter((r) => r.status !== 'not_submitted').map((r) => r.id))
      setOpenId(id)
    } else {
      toast.error('تعذّر العثور على هذا التسليم ضمن الدورة أو النطاق المعروض.')
    }
  }
  useEffect(() => {
    if (!targetRaw || !queue) return
    if (submissionIdParam) {
      navigate(`${ROUTE}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`, { replace: true })
    } else {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        next.delete('submission')

        return next
      }, { replace: true })
    }
  }, [targetRaw, queue, submissionIdParam, navigate, searchParams, setSearchParams])

  const position = useMemo(() => {
    if (openId == null) return null
    const i = navIds.indexOf(openId)

    return i < 0 ? null : { index: i + 1, total: navIds.length }
  }, [openId, navIds])
  const prevId = position && position.index > 1 ? (navIds[position.index - 2] ?? null) : null
  const nextId = position && position.index < position.total ? (navIds[position.index] ?? null) : null

  async function handleSave(payload: ReviewPayload) {
    if (!detail) throw new Error('no submission')
    const updated = await reviewInstructorSubmission(detail.id, payload)
    setDetail(updated)
    setQueue((q) => (q ? { ...q, rows: q.rows.map((r) => (r.id === updated.id ? { ...r, ...updated, due_date: updated.due_date ?? r.due_date } : r)) } : q))
    toast.success('تم حفظ التقييم بنجاح.')
  }

  /* ── Bulk review (unchanged behaviour) ─────────────────────────────────────────────────────── */
  const visibleIds = useMemo(() => new Set(visible.map((r) => r.id)), [visible])
  const chosen = useMemo(() => [...selected].filter((id) => visibleIds.has(id)), [selected, visibleIds])

  function toggleSelected(id: number) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)

      return next
    })
  }

  async function handleBulkReview(status: 'graded' | 'needs_revision') {
    if (chosen.length === 0 || bulkBusy) return
    setBulkBusy(true)
    try {
      const res = await bulkReviewSubmissions({ submission_ids: chosen, status })
      toast.success(`تم تحديث ${res.updated_count} تسليم${res.skipped_count ? `، وتخطي ${res.skipped_count}` : ''}.`)
      setSelected(new Set())
      setReload((n) => n + 1)
    } catch {
      toast.error('تعذّر تنفيذ المراجعة الجماعية.')
    } finally {
      setBulkBusy(false)
    }
  }

  function clearFilters() {
    setSearch('')
    writeFilters({ ...filters, assignmentId: null, status: null, q: '' })
  }

  const registerRow = (id: number) => (el: HTMLElement | null) => {
    if (!el) return
    const set = rowEls.current.get(id) ?? new Set<HTMLElement>()
    set.add(el)
    rowEls.current.set(id, set)
  }

  const selectCls =
    'h-11 rounded-xl border border-detail-line bg-white px-3 text-[13px] font-bold text-deepBlue outline-none transition focus:border-customBlue focus:ring-2 focus:ring-customBlue/20'

  const actionLabel = (row: InstructorSubmission) => (row.status === 'pending_review' || row.status === 'resubmitted' ? 'مراجعة' : 'عرض')

  return (
    <div className="space-y-4 pb-16" dir="rtl">
      <DashboardBreadcrumbs items={[{ label: 'دوراتي', href: '/dashboard/instructor/courses' }, { label: 'التسليمات' }]} />

      {/* Compact header: title, scope and actions in one row */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-detail-line bg-white px-4 py-3 shadow-[0_1px_2px_rgba(12,42,75,0.04)] sm:px-5">
        <div className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-customBlue/10 text-customBlue sm:grid">
          <ClipboardCheck className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-[20px] font-black leading-tight text-deepBlue">التسليمات</h1>
          <p className="text-[12px] font-semibold leading-5 text-slate-500">
            راجع الإجابات وسجّل الدرجة
            {courseId != null ?
              <>
                {' · '}
                <span data-testid="course-scope" className="font-black text-deepBlue">{courseName ?? `الدورة رقم ${courseId}`}</span>
              </>
            : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/dashboard/instructor/assignments/dashboard" className="inline-flex h-10 items-center rounded-xl border border-detail-line bg-white px-3.5 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30">
            لوحة الواجبات
          </Link>
          <button type="button" onClick={() => setReload((n) => n + 1)} disabled={loading} aria-label="تحديث" className="grid h-10 w-10 place-items-center rounded-xl border border-detail-line bg-white text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
          </button>
        </div>
      </header>

      {loadError ?
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-[13px] font-bold text-amber-800 ring-1 ring-amber-100">
          <AlertCircle className="h-4 w-4" aria-hidden />
          <span className="flex-1">{loadError}</span>
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-9 rounded-lg bg-white px-3 text-[12px] font-black text-amber-800 ring-1 ring-amber-200">إعادة المحاولة</button>
        </div>
      : null}

      {queue?.truncated ?
        <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-[12px] font-bold text-amber-800 ring-1 ring-amber-100">
          عُرضت أحدث {rows.length} تسليم من أصل {queue.total}. ضيّق النطاق بالدورة أو الواجب لرؤية الباقي.
        </p>
      : null}

      {/* One filter bar: search, scope, and the status counters (they are filters) */}
      {!loading && submitted.length > 0 ?
        <section aria-label="البحث والفلاتر" className="space-y-3 rounded-2xl border border-detail-line bg-white p-3 shadow-[0_1px_2px_rgba(12,42,75,0.04)] sm:p-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="search"
                aria-label="بحث في التسليمات"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث باسم الطالب أو الواجب…"
                className="h-11 w-full rounded-xl border border-detail-line bg-slate-50 pr-10 pl-4 text-[13px] font-semibold text-deepBlue outline-none transition placeholder:font-medium placeholder:text-slate-400 focus:border-customBlue focus:bg-white focus:ring-2 focus:ring-customBlue/20"
              />
            </div>
            {assignmentOptions.length > 1 ?
              <select
                aria-label="الواجب"
                value={filters.assignmentId ?? 'all'}
                onChange={(e) => writeFilters({ ...filters, assignmentId: e.target.value === 'all' ? null : Number(e.target.value) })}
                className={`${selectCls} lg:max-w-[16rem]`}
              >
                <option value="all">كل الواجبات</option>
                {assignmentOptions.map(([id, title]) => (
                  <option key={id} value={id}>{title}</option>
                ))}
              </select>
            : null}
            {courseId == null && courseOptions.length > 1 ?
              <select aria-label="الدورة" value="all" onChange={(e) => e.target.value !== 'all' && writeFilters({ ...filters, courseId: Number(e.target.value), assignmentId: null })} className={`${selectCls} lg:max-w-[14rem]`}>
                <option value="all">كل الدورات</option>
                {courseOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            : null}
            {courseId != null ?
              <button type="button" onClick={() => writeFilters({ ...filters, courseId: null, assignmentId: null })} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-detail-line bg-white px-3.5 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/30 lg:h-11">
                عرض كل الدورات
              </button>
            : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: null, label: 'الكل', count: counts.all },
                ...QUEUE_STATUSES.map((s) => ({ key: s as QueueStatus | null, label: STATUS_LABELS[s], count: counts[s] })),
              ] as { key: QueueStatus | null; label: string; count: number }[]
            ).map((chip) => {
              const active = filters.status === chip.key

              return (
                <button
                  key={chip.key ?? 'all'}
                  type="button"
                  aria-pressed={active}
                  data-testid={`chip-${chip.key ?? 'all'}`}
                  onClick={() => writeFilters({ ...filters, status: chip.key })}
                  className={`inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-[12px] font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 ${
                    active ? 'border-customBlue bg-customBlue text-white' : 'border-detail-line bg-white text-deepBlue hover:border-customBlue/40'
                  }`}
                >
                  {chip.label}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-black tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>{chip.count}</span>
                </button>
              )
            })}
            <p aria-live="polite" data-testid="result-count" className="mr-auto text-[12px] font-bold text-slate-500">
              {resultCountText(visible.length)}
            </p>
            {hasActiveFilters(filters) ?
              <button type="button" data-testid="clear-filters" onClick={clearFilters} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-detail-line bg-white px-3.5 text-[12px] font-black text-rose-700 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300">
                <X className="h-3.5 w-3.5" aria-hidden />
                مسح الفلاتر
              </button>
            : null}
          </div>
        </section>
      : null}

      {/* Results */}
      {loading ?
        <div className="space-y-2" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-[4.5rem] animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      : loadError ? null
      : submitted.length === 0 ?
        <InstructorEmptyState icon={FileSearch} title="لا توجد تسليمات للمراجعة" description="عند تسليم الطلاب للواجبات ستظهر هنا في قائمة الانتظار" />
      : visible.length === 0 ?
        <div className="rounded-2xl border border-dashed border-detail-line bg-white px-6 py-10 text-center">
          <p className="text-[15px] font-black text-deepBlue">لا توجد نتائج</p>
          <p className="mt-1 text-[13px] font-semibold text-slate-500">لا يوجد تسليم يطابق البحث أو الفلاتر الحالية.</p>
          <button type="button" onClick={clearFilters} className="mt-4 h-10 rounded-xl bg-customBlue px-5 text-[12px] font-black text-white transition hover:brightness-95">مسح الفلاتر</button>
        </div>
      : (
        <div className="overflow-hidden rounded-2xl border border-detail-line bg-white shadow-[0_1px_2px_rgba(12,42,75,0.04)]">
          {chosen.length > 0 ?
            <div className="flex flex-wrap items-center gap-2 border-b border-detail-line bg-customBlue/[0.04] px-4 py-2.5">
              <span className="text-[12px] font-black text-deepBlue">{chosen.length} محدد</span>
              <button type="button" disabled={bulkBusy} onClick={() => void handleBulkReview('graded')} className="h-9 rounded-lg bg-emerald-600 px-3 text-[11px] font-black text-white transition hover:bg-emerald-700 disabled:opacity-40">
                تحديد كمُراجَع (مراجعة جماعية)
              </button>
              <button type="button" disabled={bulkBusy} onClick={() => void handleBulkReview('needs_revision')} className="h-9 rounded-lg border border-amber-200 bg-amber-50 px-3 text-[11px] font-black text-amber-700 transition hover:bg-amber-100 disabled:opacity-40">
                طلب إعادة تسليم (جماعي)
              </button>
              <button type="button" onClick={() => setSelected(new Set())} className="mr-auto h-9 rounded-lg border border-detail-line px-3 text-[11px] font-black text-deepBlue/60 transition hover:bg-slate-50">إلغاء التحديد</button>
            </div>
          : null}

          {/* Desktop / tablet: a table, no horizontal scroll */}
          <table className="hidden w-full table-fixed text-right xl:table" data-testid="submissions-table">
            <thead>
              <tr className="border-b border-detail-line bg-slate-50 text-[11px] font-black text-slate-500">
                <th className="w-12 px-3 py-3"><span className="sr-only">تحديد</span></th>
                <th className="w-[22%] px-3 py-3">الطالب</th>
                <th className="w-[20%] px-3 py-3">الواجب</th>
                <th className="w-[16%] px-3 py-3">الحالة</th>
                <th className="w-[11%] px-3 py-3">الدرجة</th>
                <th className="w-[17%] px-3 py-3">المرفقات</th>
                <th className="w-[11%] px-3 py-3">التسليم</th>
                <th className="w-24 px-3 py-3"><span className="sr-only">إجراء</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((row) => (
                <tr key={row.id} data-testid={`row-${row.id}`} className={`align-middle transition-colors hover:bg-customBlue/[0.03] ${openId === row.id ? 'bg-customBlue/[0.06]' : ''}`}>
                  <td className="px-3 py-3">
                    <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleSelected(row.id)} aria-label={`تحديد تسليم ${row.student_name}`} className="h-4 w-4 rounded border-slate-300" />
                  </td>
                  <td className="px-3 py-3"><Student row={row} /></td>
                  <td className="px-3 py-3">
                    <p dir="auto" className="line-clamp-2 text-[13px] font-black text-deepBlue">{row.assignment_title || '—'}</p>
                    {courseId == null && row.course_name ? <p dir="auto" className="mt-0.5 truncate text-[11px] font-semibold text-slate-500">{row.course_name}</p> : null}
                  </td>
                  <td className="px-3 py-3"><StatusCell row={row} /></td>
                  <td className="px-3 py-3"><Grade row={row} /></td>
                  <td className="px-3 py-3"><Files row={row} /></td>
                  <td className="px-3 py-3 text-[12px] font-semibold text-slate-500">{formatSubmittedAt(row.submitted_at)}</td>
                  <td className="px-3 py-3">
                    <button type="button" ref={registerRow(row.id)} onClick={() => openFromList(row)} className="h-10 rounded-xl bg-customBlue px-4 text-[12px] font-black text-white transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40">
                      {actionLabel(row)}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Phone: one compact card per submission */}
          <ul className="divide-y divide-slate-100 xl:hidden" data-testid="submissions-cards">
            {visible.map((row) => (
              <li key={row.id} className={`space-y-3 p-4 ${openId === row.id ? 'bg-customBlue/[0.06]' : ''}`}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleSelected(row.id)} aria-label={`تحديد تسليم ${row.student_name}`} className="mt-3 h-4 w-4 shrink-0 rounded border-slate-300" />
                  <div className="min-w-0 flex-1"><Student row={row} /></div>
                </div>
                <p dir="auto" className="text-[13px] font-black text-deepBlue">{row.assignment_title || '—'}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <StatusCell row={row} />
                  <Grade row={row} />
                </div>
                <Files row={row} />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12px] font-semibold text-slate-500">{formatSubmittedAt(row.submitted_at)}</span>
                  <button type="button" ref={registerRow(row.id)} onClick={() => openFromList(row)} className="h-11 rounded-xl bg-customBlue px-6 text-[13px] font-black text-white transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40">
                    {actionLabel(row)}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {detail ?
        <SubmissionReviewDialog
          submission={detail}
          detailLoading={detailLoading}
          detailFailed={detailFailed}
          onRetryDetail={() => {
            setDetailFailed(false)
            setDetailLoading(true)
            setDetailAttempt((n) => n + 1)
          }}
          position={position}
          prevId={prevId}
          nextId={nextId}
          onOpenOther={setOpenId}
          onSave={handleSave}
          onClose={() => {
            const closing = openId
            setOpenId(null)
            setNavIds([])
            // The window is gone after the next paint: put focus back on the row's button (also when a «discard changes» prompt was in between).
            window.setTimeout(() => {
              if (closing != null) rowButton(closing)?.focus()
            }, 60)
          }}
          returnFocusTo={() => (openId != null ? rowButton(openId) : null)}
        />
      : null}
    </div>
  )
}
