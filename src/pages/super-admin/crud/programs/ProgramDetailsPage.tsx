import { useCallback, useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { RefreshCw } from 'lucide-react'
import DashboardBreadcrumbs from '@/components/ui/DashboardBreadcrumbs'
import { AdminProgramNotFoundError, adminAttendanceAdapter, fetchAdminProgramOverview } from '@/api/programAdminApi'
import { useFetch } from '@/hooks/useFetch'
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import { SaPageRoot } from '@/pages/super-admin/crud/shared/SuperAdminPrimitives'
import ProgramSummaryHeader from '@/components/programs/details/ProgramSummaryHeader'
import ShareLinkCard from '@/components/programs/details/ShareLinkCard'
import ParticipantsSection from '@/components/programs/details/ParticipantsSection'
import AttendancePanel from '@/components/programs/details/AttendancePanel'
import EvaluationsSection from '@/components/programs/details/EvaluationsSection'
import NotificationsSection from '@/components/programs/details/NotificationsSection'

const TABS = [
  { key: 'participants', label: 'المشاركون' },
  { key: 'attendance', label: 'الحضور' },
  { key: 'evaluations', label: 'التقييمات' },
  { key: 'notifications', label: 'الإشعارات' },
] as const

type TabKey = (typeof TABS)[number]['key']

function asTab(v: string | null): TabKey {
  return TABS.some((t) => t.key === v) ? (v as TabKey) : 'participants'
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
  const tab = asTab(params.get('tab'))

  const { data: overview, loading, error, refetch } = useFetch(() => (validId ? fetchAdminProgramOverview(courseId) : Promise.reject(new AdminProgramNotFoundError())), [courseId, validId])
  const adapter = useMemo(() => adminAttendanceAdapter(courseId), [courseId])
  const reload = useCallback(() => void refetch(), [refetch])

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

      <ProgramSummaryHeader overview={overview} />
      <ShareLinkCard overview={overview} />

      <section aria-label="أقسام البرنامج" className="space-y-4">
        <div role="tablist" aria-label="أقسام البرنامج" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:gap-2" data-testid="program-tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`program-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls="program-tabpanel"
              onClick={() => setParams((p) => { const next = new URLSearchParams(p); next.set('tab', t.key); return next }, { replace: true })}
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
            />
          ) : null}
          {tab === 'evaluations' ? <EvaluationsSection courseId={courseId} /> : null}
          {tab === 'notifications' ? <NotificationsSection courseId={courseId} /> : null}
        </div>
      </section>
    </SaPageRoot>
  )
}
