import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { AlertCircle, AlertTriangle, ArrowRight, CalendarClock, ExternalLink, EyeOff, Loader2 } from 'lucide-react'
import {
  fetchMaterialPreview,
  MATERIAL_TYPES,
  type MaterialPreview,
  type MaterialType,
  type PreviewScheduleSource,
} from '@/api/marketingMaterialsApi'
import { normalizeWorkshopRow } from '@/api/workshopsApi.public'
import type { LearningPath } from '@/api/learningPathsApi'
import type { Course } from '@/types'
import PublicSeo from '@/components/public/PublicSeo'
import PublicMobileEnrollBar from '@/components/public/detail/PublicMobileEnrollBar'
import CourseDetailView from '@/components/public/course-detail/CourseDetailView'
import WorkshopDetailView from '@/components/public/workshop-detail/WorkshopDetailView'
import { workshopPriceLabel } from '@/components/public/workshop-detail/workshopPrice'
import LearningPathDetailView, { type RenderPathEnrollAction } from '@/components/public/learning-path-detail/LearningPathDetailView'
import { deriveCourseDetail } from '@/utils/courseDetailDerived'
import { sanitizeCourseForDisplay, unwrapPublicCoursePayload } from '@/utils/publicCourseNormalize'
import type { PublicEnrollCta } from '@/utils/publicCourseDetailCta'
import { resolvePublicAssetUrl } from '@/utils/mediaUrl'
import { EMC_COURSE_COVER_PLACEHOLDER } from '@/utils/publicCourseDisplay'
import { workshopOpensProgramPage } from '@/utils/programLinks'
import { dateOnlyScheduleNote } from '@/utils/publicProgramSchedule'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'

export const PREVIEW_BANNER_TEXT = 'معاينة — هذه الصفحة غير منشورة ولا تقبل التسجيل'
export const PREVIEW_CTA_LABEL = 'التسجيل غير متاح في المعاينة'

const MATERIALS_PATH = '/dashboard/marketing/materials'

/** The disabled enroll action every preview shows (PublicDetailCtaButton renders a disabled CTA as plain text, never a link). */
const PREVIEW_CTA: PublicEnrollCta = { label: PREVIEW_CTA_LABEL, disabled: true, variant: 'muted' }

type Load = { status: 'loading' } | { status: 'ready'; preview: MaterialPreview } | { status: 'error'; code: number | null; message: string }

function parseTarget(type: string | undefined, id: string | undefined): { type: MaterialType; id: number } | null {
  if (!MATERIAL_TYPES.includes(type as MaterialType)) return null
  const n = Number(id)
  return Number.isInteger(n) && n > 0 && /^\d{1,10}$/.test(id ?? '') ? { type: type as MaterialType, id: n } : null
}

export const SCHEDULE_SOURCE_TITLE = 'مصدر الموعد'

/** The ONE neutral chip of a source: where the date comes from (a learning path's own dates read «من جدول المسار»). */
function scheduleSourceChip(s: PreviewScheduleSource, type: MaterialType): string {
  switch (s.source) {
    case 'approved_request':
      return 'من طلب الورشة المعتمد'
    case 'program':
      return type === 'path' && s.program_confirmed === null ? 'من جدول المسار' : 'من جدول البرنامج'
    case 'none':
      return 'لا يوجد موعد بعد'
  }
}

const WORKSHOP_REQUESTS_PATH = '/dashboard/admin/workshop-requests'

/**
 * «مصدر الموعد» — a staff strip right under the banner: not sticky (it scrolls away, so a phone screen is never pinned), not inside the
 * banner's live region, and outside the visitor layout. Where the date the preview draws comes from, the workshop request it was taken
 * from (a link only for a viewer who may open it: the server sends request_status to them alone), and the server's warning when the
 * program's date differs from that request.
 */
function ScheduleSourceStrip({ source, type }: { source: PreviewScheduleSource; type: MaterialType }) {
  return (
    <aside
      aria-label={SCHEDULE_SOURCE_TITLE}
      data-testid="preview-schedule-source"
      data-source={source.source}
      className="border-b border-amber-200 bg-amber-50/70 px-4 py-2 text-amber-900 sm:px-6"
    >
      <div className="mx-auto max-w-[88rem] space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-bold">
          <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="font-black">{SCHEDULE_SOURCE_TITLE}:</span>
          {source.label_ar ? <span data-testid="schedule-source-label">{source.label_ar}</span> : null}
          <span
            data-testid="schedule-source-chip"
            className="inline-flex items-center rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-black text-slate-700"
          >
            {scheduleSourceChip(source, type)}
          </span>
          {source.request_id && source.request_status !== null ?
            <Link
              to={`${WORKSHOP_REQUESTS_PATH}/${source.request_id}`}
              data-testid="schedule-source-request"
              className="inline-flex min-h-9 items-center rounded text-[12px] font-black text-deepBlue underline underline-offset-2 hover:text-customBlue focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
            >
              طلب الورشة <bdi>#{source.request_id}</bdi>
            </Link>
          : source.request_id ?
            <span data-testid="schedule-source-request-text" className="text-[12px] font-black">
              طلب الورشة <bdi>#{source.request_id}</bdi>
            </span>
          : null}
        </p>
        {source.differs_from_request && source.warning_ar ?
          <p
            role="note"
            data-testid="schedule-source-warning"
            className="flex items-start gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-[12px] font-black text-orange-900"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{source.warning_ar}</span>
          </p>
        : null}
      </div>
    </aside>
  )
}

/** The banner on top of every preview: what this page is, that nothing here registers, and the live page when there is one. */
function PreviewBanner({ preview }: { preview: MaterialPreview | null }) {
  return (
    <div
      role="status"
      data-testid="preview-banner"
      className="sticky top-0 z-40 border-b border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 shadow-sm sm:px-6"
    >
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-3">
        <p className="flex min-w-0 items-start gap-2 text-[14px] font-black">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            {PREVIEW_BANNER_TEXT}
            {preview?.registration.message ?
              <span className="block text-[12px] font-bold text-amber-800">{preview.registration.message}</span>
            : null}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {preview?.public_page_url ?
            <a
              href={preview.public_page_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              الصفحة المنشورة
            </a>
          : null}
          <Link
            to={MATERIALS_PATH}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
          >
            <ArrowRight className="size-3.5" aria-hidden="true" />
            مواد النشر والروابط
          </Link>
        </div>
      </div>
    </div>
  )
}

/** The disabled enroll button of the path page, in its own look. */
const pathPreviewAction: RenderPathEnrollAction = (_idle, _closed, className = '') => (
  <button
    type="button"
    disabled
    aria-disabled="true"
    data-testid="preview-enroll-disabled"
    className={`inline-flex items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3.5 text-center font-black text-white disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
  >
    {PREVIEW_CTA_LABEL}
  </button>
)

/** The body of the preview: the SAME presentational body the public page of its section renders, registration disabled. */
function PreviewBody({ preview }: { preview: MaterialPreview }) {
  const { t } = useTranslation()
  const { lang } = useLanguage()
  const { section, data } = preview

  const course = useMemo(() => {
    if (section === 'learning-paths') return null
    if (section === 'workshops') {
      const w = normalizeWorkshopRow(data)
      // a one-session workshop's public page IS the program page: same body as a course
      if (!w || !workshopOpensProgramPage(w)) return null
    }
    const raw = unwrapPublicCoursePayload({ data }) ?? (data as unknown as Course)
    return raw && typeof raw === 'object' ? sanitizeCourseForDisplay(raw as Course) : null
  }, [section, data])
  const derived = useMemo(() => (course ? deriveCourseDetail(course) : null), [course])
  const workshop = useMemo(() => (section === 'workshops' && !course ? normalizeWorkshopRow(data) : null), [section, course, data])

  if (section === 'learning-paths') {
    return <LearningPathDetailView path={data as unknown as LearningPath} renderEnrollAction={pathPreviewAction} />
  }

  if (course && derived) {
    // nothing drawable (no time, or a wall-clock time Amsterdam skips) but a date is known: visitor-style words from that date, never the
    // staff label (that stays in the strip above the page)
    const unsetNote = dateOnlyScheduleNote(preview.schedule_source?.displayed_date)
    return <CourseDetailView course={course} derived={derived} enrollCta={PREVIEW_CTA} scheduleUnsetNote={unsetNote} />
  }

  if (workshop) {
    const coverUrl = resolvePublicAssetUrl(workshop.cover_image ?? null) ?? EMC_COURSE_COVER_PLACEHOLDER
    const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-extrabold transition'
    return (
      <WorkshopDetailView
        workshop={workshop}
        coverUrl={coverUrl}
        isEnded={false}
        registrationOpen={false}
        seatsFull={false}
        renderCta={(size = 'lg') => (
          <span
            data-testid="preview-enroll-disabled"
            className={`${base} ${size === 'sm' ? 'px-5 py-2.5 text-sm' : 'px-7 py-3.5 text-sm'} cursor-not-allowed bg-slate-300 text-slate-500`}
          >
            {PREVIEW_CTA_LABEL}
          </span>
        )}
        mobileBar={
          <PublicMobileEnrollBar
            visible
            priceHint={workshopPriceLabel(workshop, t, lang)}
            actionLabel={PREVIEW_CTA_LABEL}
            disabled
            onAction={() => {}}
          />
        }
      />
    )
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center" role="alert">
      <p className="text-[14px] font-bold text-slate-600">تعذّر عرض بيانات هذه الصفحة.</p>
    </div>
  )
}

/**
 * «معاينة صفحة الزائر» (/dashboard/marketing/materials/:type/:id/preview): what a visitor would see on the public page of a workshop,
 * course or learning path — drafts and unpublished items too — with the latest saved cover. Read-only: nothing here publishes or
 * registers, the enroll actions are disabled, there is no meeting link, and the page is not indexed.
 */
export default function MarketingMaterialPreviewPage() {
  const params = useParams<{ type: string; id: string }>()
  const location = useLocation()
  const target = parseTarget(params.type, params.id)
  const targetKey = target ? `${target.type}:${target.id}` : null
  const [load, setLoad] = useState<Load>(() =>
    target ? { status: 'loading' } : { status: 'error', code: 404, message: 'العنصر غير موجود أو حُذف.' },
  )

  // a new item in the address: back to loading during render (react.dev "adjusting state when a prop changes"); the effect only fetches
  const [seenKey, setSeenKey] = useState(targetKey)
  if (seenKey !== targetKey) {
    setSeenKey(targetKey)
    setLoad(targetKey ? { status: 'loading' } : { status: 'error', code: 404, message: 'العنصر غير موجود أو حُذف.' })
  }

  useEffect(() => {
    if (!targetKey) return
    const [type, id] = targetKey.split(':')
    const controller = new AbortController()
    void fetchMaterialPreview(type as MaterialType, Number(id), controller.signal).then((res) => {
      if (controller.signal.aborted) return
      setLoad(res.ok ? { status: 'ready', preview: res.preview } : { status: 'error', code: res.status, message: res.message })
    })
    return () => controller.abort()
  }, [targetKey])

  const preview = load.status === 'ready' ? load.preview : null
  const title = (preview && typeof preview.data.title === 'string' && preview.data.title) || 'معاينة صفحة الزائر'

  return (
    <div dir="rtl" className="min-h-screen bg-detail-canvas" data-testid="material-preview-page">
      <PublicSeo title={`معاينة: ${title}`} path={location.pathname} noIndex />
      <PreviewBanner preview={preview} />
      {preview?.schedule_source ? <ScheduleSourceStrip source={preview.schedule_source} type={preview.type} /> : null}

      {load.status === 'loading' ?
        <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm font-bold text-slate-500" role="status">
          <Loader2 className="h-5 w-5 animate-spin text-customBlue" aria-hidden="true" />
          جارٍ تحميل المعاينة…
        </div>
      : load.status === 'error' ?
        <div className="mx-auto flex max-w-xl flex-col items-center gap-3 px-4 py-16 text-center" role="alert" data-testid="preview-error">
          <AlertCircle className={load.code === 403 ? 'h-10 w-10 text-amber-500' : 'h-10 w-10 text-red-500'} aria-hidden="true" />
          <p className="text-[15px] font-bold text-slate-700">{load.message}</p>
          <Link to={MATERIALS_PATH} className="inline-flex min-h-10 items-center rounded-2xl bg-customBlue px-6 py-2.5 text-[13px] font-black text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue">
            العودة إلى مواد النشر والروابط
          </Link>
        </div>
      : <PreviewBody preview={load.preview} />}
    </div>
  )
}
