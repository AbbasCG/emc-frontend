import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { RefreshCw } from 'lucide-react'
import DashboardBreadcrumbs from '@/components/ui/DashboardBreadcrumbs'
import { ProgramAttendanceError, WORKSHOP_RESTRICTED_AR, fetchInstructorProgramMeetings, instructorAttendanceAdapter, toAttendanceError } from '@/api/programAdminApi'
import { useFetchRetained } from '@/hooks/useFetchRetained'
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import AttendancePanel from '@/components/programs/details/AttendancePanel'
import { AttendanceDeniedPanel } from '@/components/programs/details/AttendanceSheet'
import { RefreshFailedNotice } from '@/components/programs/details/detailsUi'
import { parseOccurrenceParam } from '@/components/programs/details/detailsFormat'

const BACK_HREF = '/dashboard/instructor/courses'
const BACK_LABEL = 'العودة إلى دوراتي'

/**
 * `/dashboard/instructor/programs/:courseId/attendance`: the attendance sheets of a multi-meeting COURSE, for the instructor assigned to it.
 * The same sheet component as the admin details page, bound to the instructor endpoints. A workshop's instructor, or another course's
 * instructor, is refused by the server; the page says so plainly instead of showing an empty sheet.
 */
export default function InstructorProgramAttendancePage() {
  const { courseId: rawId } = useParams<{ courseId: string }>()
  const courseId = Number(rawId)
  const validId = Number.isInteger(courseId) && courseId > 0
  const { data, loading, error, refreshError, refetch } = useFetchRetained(() => (validId ? fetchInstructorProgramMeetings(courseId) : Promise.reject(new Error('invalid course id'))), [courseId, validId])
  const adapter = useMemo(() => instructorAttendanceAdapter(courseId), [courseId])
  // a link from the legacy screen opens the very meeting it is about (an unknown id falls back to the usual first meeting)
  const [params] = useSearchParams()
  const initialOccurrenceId = parseOccurrenceParam(params.get('occurrence'))

  // the server says it either as a 403 or as `attendance_restricted: true` on a 200: both end in the same notice, with no controls
  const failure = error != null ? toAttendanceError(error) : data?.attendanceRestricted ? new ProgramAttendanceError(WORKSHOP_RESTRICTED_AR, 'WORKSHOP_ATTENDANCE_RESTRICTED', 403) : null
  const denied = failure !== null && (failure.code === 'WORKSHOP_ATTENDANCE_RESTRICTED' || failure.code === 'FORBIDDEN')

  return (
    <div className="space-y-4 pb-24 text-right" dir="rtl">
      <DashboardBreadcrumbs items={[{ label: 'دوراتي', href: BACK_HREF }, { label: 'حضور الدورة' }]} />
      <header className="space-y-1">
        <h1 className="text-xl font-black text-deepBlue sm:text-2xl">{data?.courseTitle ?? 'حضور الدورة'}</h1>
        <p className="text-[12px] font-semibold text-deepBlue/60">اختر اللقاء، ثم حدّد «حاضر» أو «غائب» لكل مشارك. قبل بدء اللقاء يُحفظ الكشف كمسودة، وبعد بدئه «حفظ الكشف» يؤكّده. أوقات اللقاءات بتوقيت هولندا.</p>
        {validId && data && !data.attendanceRestricted && data.occurrences.length === 0 ? (
          <Link to={`/dashboard/instructor/attendance?course_id=${courseId}`} className="inline-block text-[12px] font-black text-customBlue underline">
            فتح كشف الجلسات التقليدي لهذه الدورة
          </Link>
        ) : null}
      </header>

      {!validId ? (
        <EmptyPanel title="رابط غير صحيح" subtitle="رقم الدورة غير صالح." />
      ) : loading && !data ? (
        <LoadingPanel label="جارٍ تحميل لقاءات الدورة…" />
      ) : denied && failure ? (
        <AttendanceDeniedPanel error={failure} backHref={BACK_HREF} backLabel={BACK_LABEL} />
      ) : failure || !data ? (
        <div className="space-y-3">
          <ErrorPanel title="تعذّر تحميل لقاءات الدورة" hint={failure?.message ?? 'حاول مرة أخرى.'} />
          <button type="button" onClick={() => void refetch()} className="inline-flex items-center gap-2 rounded-xl bg-customBlue px-4 py-2 text-[12px] font-black text-white">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <>
          {refreshError != null ? <RefreshFailedNotice onRetry={() => void refetch()} what="لقاءات الدورة" /> : null}
          <AttendancePanel
            adapter={adapter}
            occurrences={data.occurrences}
            uniqueAttended={data.uniqueAttended}
            canApprove
            isManager={false}
            backHref={BACK_HREF}
            backLabel={BACK_LABEL}
            onChanged={() => void refetch()}
            initialOccurrenceId={initialOccurrenceId}
          />
        </>
      )}
    </div>
  )
}
