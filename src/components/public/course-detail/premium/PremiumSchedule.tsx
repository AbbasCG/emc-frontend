import type { Course } from '@/types'
import type { CourseDetailDerived } from '@/utils/courseDetailDerived'
import { formatPublicText, formatStudyTime } from '@/utils/publicDetailFormat'
import { sessionFormatLabelAr } from '@/utils/courseDuration'
import { safeTrimUnknown } from '@/utils/publicCourseNormalize'
import { scheduleRows, type ScheduleLine } from '@/utils/publicProgramSchedule'
import { useTranslation } from 'react-i18next'

type Props = {
  course: Course
  derived: CourseDetailDerived
  /** The line shown under the title. When the API sends the confirmed schedule, this card shows the very same date, time and zone. */
  scheduleLine?: ScheduleLine
}

export default function PremiumSchedule({ course, derived, scheduleLine }: Props) {
  const { t } = useTranslation()
  const x = course as Record<string, unknown>
  const rows: { label: string; value: string; link?: boolean; key?: string }[] = []
  const confirmedRows = scheduleLine ? scheduleRows(scheduleLine, t) : []
  // With a schedule from the API the free-text days/time (Amsterdam wall clock, possibly stale) would be a second, different time; a
  // self-paced course («التعلّم حسب وقتك») has no fixed time for them to state.
  const scheduleOwnsTime = confirmedRows.length > 0

  const studyDays = safeTrimUnknown(course.study_days ?? x.study_days)
  const studyTime = safeTrimUnknown(course.study_time ?? x.study_time)
  const sessionFmt = safeTrimUnknown(course.session_format ?? x.session_format)
  const dept = safeTrimUnknown(course.department?.name ?? course.department_name ?? x.department_name)
  const track = safeTrimUnknown(course.track_title ?? course.track?.title ?? x.track_title)
  const tracksCount = safeTrimUnknown(x.tracks_count ?? x.tracks)

  for (const r of confirmedRows) rows.push({ key: `schedule-${r.key}`, label: r.label, value: r.value })
  if (derived.hoursLabel) rows.push({ label: 'ساعات التدريب', value: formatPublicText(derived.hoursLabel) })
  if (studyDays && !scheduleOwnsTime) rows.push({ label: 'أيام الدراسة', value: formatPublicText(studyDays) })
  if (studyTime && !scheduleOwnsTime) rows.push({ label: 'وقت الدراسة', value: formatStudyTime(studyTime) })
  if (sessionFmt) rows.push({ label: 'صيغة الجلسات', value: sessionFormatLabelAr(sessionFmt) })
  if (derived.programAr) rows.push({ label: 'نوع البرنامج', value: derived.programAr })
  if (dept) rows.push({ label: 'القسم', value: dept })
  if (track) rows.push({ label: 'المسار', value: track })
  if (tracksCount && derived.itemType === 'program') {
    rows.push({ label: 'المسارات', value: formatPublicText(tracksCount) })
  }
  // meeting links are only visible to enrolled students/staff — not shown on public detail page
  if (derived.completionHint) {
    rows.push({ label: 'معايير الإكمال', value: derived.completionHint.split('\n')[0] ?? derived.completionHint })
  }

  if (rows.length === 0) return null

  return (
    <section aria-label="الجدول" dir="rtl" className="rounded-2xl border border-line bg-white p-3.5 sm:p-4">
      <h2 className="mb-3.5 flex items-center gap-2.5 font-display text-sm font-black tracking-tight text-deepBlue">
        <span className="h-4 w-1 rounded-full bg-customOrange" aria-hidden />
        الجدول والتفاصيل
      </h2>
      <ol className="relative space-y-0 border-r-2 border-customBlue/18 pr-3.5">
        {rows.map((row, i) => (
          <li key={row.key ?? row.label} data-testid={row.key} className="relative pb-2.5 last:pb-0">
            <span
              className="absolute -right-[calc(0.4rem+4px)] top-1.5 h-2 w-2 rounded-full bg-customBlue ring-2 ring-white"
              aria-hidden
            />
            {i < rows.length - 1 ?
              <span className="absolute -right-px top-3 h-[calc(100%-0.25rem)] border-r border-dashed border-customBlue/12" aria-hidden />
            : null}
            <p className="text-[9px] font-black uppercase tracking-[0.1em] text-muted-400">{row.label}</p>
            {row.link ?
              <a href={row.value} className="mt-0.5 block truncate text-[12px] font-bold text-customBlue underline-offset-4 transition-colors hover:text-deepBlue hover:underline" dir="ltr" target="_blank" rel="noreferrer">
                {row.value}
              </a>
            : <p className="mt-0.5 text-[12px] font-black tabular-nums text-deepBlue">
                {/* the schedule rows carry the visitor's language (en/nl too): isolate them so the RTL card keeps their order */}
                {row.key ? <bdi>{row.value}</bdi> : row.value}
              </p>}
          </li>
        ))}
      </ol>
    </section>
  )
}
