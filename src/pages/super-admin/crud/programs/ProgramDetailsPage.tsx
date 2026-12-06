import { useCallback, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { RefreshCw } from 'lucide-react'
import DashboardBreadcrumbs from '@/components/ui/DashboardBreadcrumbs'
import { AdminProgramNotFoundError, adminAttendanceAdapter, fetchAdminProgramOverview } from '@/api/programAdminApi'
import { useFetchRetained } from '@/hooks/useFetchRetained'
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import { SaPageRoot } from '@/pages/super-admin/crud/shared/SuperAdminPrimitives'
import ProgramSummaryHeader from '@/components/programs/details/ProgramSummaryHeader'
import ShareLinkCard from '@/components/programs/details/ShareLinkCard'
import ParticipantsSection from '@/components/programs/details/ParticipantsSection'
import AttendancePanel, { type AttendanceDrafts } from '@/components/programs/details/AttendancePanel'
import { RefreshFailedNotice } from '@/components/programs/details/detailsUi'
import { tablistKeyDown } from '@/components/programs/details/tablistKeys'
import { parseOccurrenceParam } from '@/components/programs/details/detailsFormat'
import EvaluationsSection from '@/components/programs/details/EvaluationsSection'
import NotificationsSection from '@/components/programs/details/NotificationsSection'

const TABS = [
  { key: 'participants', label: 'المشاركون' },
  { key: 'attendance', label: 'الحضور' },
  { key: 'evaluations', label: 'التقييمات' },
  { key: 'notifications', label: 'الإشعارات' },
] as const

type TabKey = (typeof TABS)[number]['key']

const NO_DRAFTS: AttendanceDrafts = {}

function asTab(v: string | null): TabKey {
  return TABS.some((t) => t.key === v) ? (v as TabKey) : 'participants'
}

const DASHBOARD_PATH = '/dashboard/programs-manager'

/** The programs manager dashboard URL (filters included) a dashboard link put in the router state; anything else is ignored. */
function dashboardBackTo(state: unknown): string | null {
  const v = state !== null && typeof state === 'object' ? (state as { backTo?: unknown }).backTo : undefined
  if (typeof v !== 'string') return null

  return v === DASHBOARD_PATH || v.startsWith(`${DASHBOARD_PATH}?`) ? v : null
}

/**
 * `/dashboard/admin/programs/:courseId`: everything about ONE workshop or course in one place: the schedule (Amsterdam time), the share
 * link, the numbers, the participants, the attendance sheets, the evaluation results and the mails sent.
 */
export default function ProgramDetailsPage() {
  const { courseId: rawId } = useParams<{ courseId: string }>()
  const courseId = Number(rawId)
  const validId = Number.isInteger(courseId) && courseId > 0
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const backTo = dashboardBackTo(location.state)
  const tab = asTab(params.get('tab'))
  // `?occurrence=` (a link from the legacy attendance screen) opens that meeting's sheet; an unknown id falls back to the usual first meeting
  const initialOccurrenceId = parseOccurrenceParam(params.get('occurrence'))

  const { data: overview, loading, error, refreshError, refetch } = useFetchRetained(() => (validId ? fetchAdminProgramOverview(courseId) : Promise.reject(new AdminProgramNotFoundError())), [courseId, validId])
  const adapter = useMemo(() => adminAttendanceAdapter(courseId), [courseId])
  const reload = useCallback(() => void refetch(), [refetch])

  // unsaved attendance choices live here, not in the attendance panel: leaving the «الحضور» tab must not throw them away (one set per program)
  const [draftStore, setDraftStore] = useState<{ courseId: number; drafts: AttendanceDrafts }>({ courseId, drafts: {} })
  const drafts = draftStore.courseId === courseId ? draftStore.drafts : NO_DRAFTS
  const setDrafts = useCallback<Dispatch<SetStateAction<AttendanceDrafts>>>(
    (update) =>
      setDraftStore((s) => {
        const base = s.courseId === courseId ? s.drafts : NO_DRAFTS

        return { courseId, drafts: typeof update === 'function' ? update(base) : update }
      }),
    [courseId],
  )

  // the router state (the dashboard back link) survives a tab change
  const selectTab = (key: TabKey) => setParams((p) => { const next = new URLSearchParams(p); next.set('tab', key); return next }, { replace: true, state: location.state })

  const backLink = (
    <Link to="/dashboard/admin/programs" className="inline-flex items-center rounded-xl bg-deepBlue px-4 py-2 text-[12px] font-black text-white transition hover:bg-customBlue">
      العودة إلى البرامج
    </Link>
  )

  if (!overview) {
    return (
      <SaPageRoot className="space-y-4">
        <DashboardBreadcrumbs items={[{ label: 'البرامج', href: '/dashboard/admin/programs' }, { label: 'التفاصيل' }]} />
        {loading ? (
          <LoadingPanel label="جارٍ تحميل تفاصيل البرنامج…" />
        ) : error instanceof AdminProgramNotFoundError ? (
          <div className="space-y-3">
            <EmptyPanel title="البرنامج غير موجود" subtitle="ربما حُذف أو أن الرابط غير صحيح." />
            {backLink}
          </div>
        ) : (
          <div className="space-y-3">
            <ErrorPanel title="تعذّر تحميل تفاصيل البرنامج" hint="تحقق من الاتصال وصلاحياتك ثم أعد المحاولة." />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={reload} className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2 text-[12px] font-black text-white">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                إعادة المحاولة
              </button>
              {backLink}
            </div>
          </div>
        )}
      </SaPageRoot>
    )
  }

  const occurrences = overview.schedule.occurrences
  const isCourse = overview.program.kind === 'course'

  return (
    <SaPageRoot className="space-y-5">
      <DashboardBreadcrumbs items={[{ label: 'البرامج', href: '/dashboard/admin/programs' }, { label: overview.program.title }]} />
      {backTo ? (
        <Link to={backTo} className="inline-flex items-center rounded-lg text-[12px] font-black text-customBlue hover:underline" data-testid="back-to-dashboard">
          العودة إلى لوحة إدارة البرامج
        </Link>
      ) : null}

      {refreshError != null ? <RefreshFailedNotice onRetry={reload} what="بيانات البرنامج" /> : null}
      <ProgramSummaryHeader overview={overview} />
      <ShareLinkCard overview={overview} />

      <section aria-label="أقسام البرنامج" className="space-y-4">
        <div role="tablist" aria-label="أقسام البرنامج" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:gap-2" data-testid="program-tabs">
          {TABS.map((t, i) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`program-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls="program-tabpanel"
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => selectTab(t.key)}
              onKeyDown={(e) => tablistKeyDown(e, i, TABS.length, (n) => selectTab(TABS[n].key), (n) => `program-tab-${TABS[n].key}`)}
              className={`h-10 shrink-0 rounded-xl px-4 text-[13px] font-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue ${
                tab === t.key ? 'bg-customBlue text-white shadow-sm' : 'border border-slate-200 bg-white text-deepBlue/70 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="program-tabpanel" aria-labelledby={`program-tab-${tab}`} className="rounded-2xl border border-white/60 bg-white/70 p-3 shadow-sm sm:p-5">
          {tab === 'participants' ? <ParticipantsSection courseId={courseId} occurrences={occurrences} /> : null}
          {tab === 'attendance' ? (
            <AttendancePanel
              adapter={adapter}
              occurrences={occurrences}
              uniqueAttended={isCourse ? overview.counts.confirmedUnique : null}
              canApprove
              isManager
              backHref="/dashboard/admin/programs"
              backLabel="العودة إلى البرامج"
              onChanged={reload}
              drafts={drafts}
              onDraftsChange={setDrafts}
              initialOccurrenceId={initialOccurrenceId}
            />
          ) : null}
          {tab === 'evaluations' ? <EvaluationsSection courseId={courseId} kind={overview.program.kind} /> : null}
          {tab === 'notifications' ? <NotificationsSection courseId={courseId} /> : null}
        </div>
      </section>
    </SaPageRoot>
  )
}
