import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { ScheduleLine, ScheduleWhen } from '@/utils/publicProgramSchedule'

type Props = { line: ScheduleLine; className?: string }

function Dot() {
  return <span aria-hidden className="me-1.5 text-white/45">·</span>
}

function When({ when, zoneLabel }: { when: ScheduleWhen; zoneLabel?: string }) {
  const { t } = useTranslation()

  return (
    <>
      <span>{when.day} {when.date}</span>
      {/* each «·» travels with what follows it, so a wrapped row never ends on a bare separator */}
      <span className="whitespace-nowrap">
        <Dot />
        <span dir="ltr" className="font-latin tabular-nums">{when.time}</span>
      </span>
      {when.endsNextDay && <span className="text-ice/80">{t('courseDetailsPage.scheduleLine.endsNextDay')}</span>}
      {zoneLabel && (
        <span className="whitespace-nowrap">
          <Dot />
          <bdi className="text-ice/85">{zoneLabel}</bdi>
        </span>
      )}
    </>
  )
}

/**
 * «متى؟» under the title of a public program page, before the enroll button: the confirmed meeting (workshop), the first and last day
 * plus the next meeting (course), the next live meeting (recorded content with live meetings), or the path's own dates. «الموعد لم يُحدد
 * بعد» when nothing is confirmed; nothing at all when there is no date to give (self-paced course or path, older API).
 */
export default function ProgramScheduleLine({ line, className }: Props) {
  const { t } = useTranslation()
  if (line.state === 'hidden' || line.state === 'selfPaced') return null

  return (
    <div
      data-testid="program-schedule-line"
      data-state={line.state}
      role="group"
      aria-label={t('courseDetailsPage.scheduleLine.label')}
      className={cn(
        'flex w-fit max-w-full items-start gap-2.5 rounded-xl border border-white/22 bg-white/[0.12] px-3.5 py-2.5 text-[13.5px] font-bold leading-[1.7] text-white backdrop-blur-md sm:text-sm',
        className,
      )}
    >
      <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-sand" aria-hidden />
      <div className="min-w-0 space-y-0.5">
        {line.state === 'unset' && <p>{line.note || t('courseDetailsPage.scheduleLine.unset')}</p>}

        {line.state === 'meeting' && (
          <>
            <p className="flex flex-wrap items-center gap-x-1.5"><When when={line.when} zoneLabel={line.zoneLabel} /></p>
            {line.reference && (
              <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] font-semibold text-ice/80">
                <span>{t('courseDetailsPage.scheduleLine.reference')}:</span>
                <When when={line.reference} />
              </p>
            )}
          </>
        )}

        {line.state === 'range' && (
          <>
            <p className="flex flex-wrap items-center gap-x-1.5">
              <span>{t('courseDetailsPage.scheduleLine.fromTo', { from: line.fromDate, to: line.toDate })}</span>
              <span className="whitespace-nowrap">
                <Dot />
                <bdi className="text-ice/85">{line.zoneLabel}</bdi>
              </span>
            </p>
            {line.next && (
              <p className="flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-ice/95">
                <span className="text-sand">{t('courseDetailsPage.scheduleLine.next')}:</span>
                <When when={line.next} />
              </p>
            )}
            {line.nextReference && (
              <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] font-semibold text-ice/80">
                <span>{t('courseDetailsPage.scheduleLine.reference')}:</span>
                <When when={line.nextReference} />
              </p>
            )}
          </>
        )}

        {line.state === 'liveNext' && (
          <>
            <p className="flex flex-wrap items-center gap-x-1.5">
              <span className="text-sand">{t(`courseDetailsPage.scheduleLine.${line.inProgress ? 'liveNow' : 'liveNext'}`)}:</span>
              <When when={line.when} zoneLabel={line.zoneLabel} />
            </p>
            {line.reference && (
              <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] font-semibold text-ice/80">
                <span>{t('courseDetailsPage.scheduleLine.reference')}:</span>
                <When when={line.reference} />
              </p>
            )}
          </>
        )}

        {line.state === 'livePeriod' && (
          <p className="flex flex-wrap items-center gap-x-1.5">
            <span className="text-sand">{t('courseDetailsPage.scheduleLine.liveLabel')}:</span>
            <span>{t('courseDetailsPage.scheduleLine.fromTo', { from: line.fromDate, to: line.toDate })}</span>
            <span className="whitespace-nowrap">
              <Dot />
              <bdi className="text-ice/85">{line.zoneLabel}</bdi>
            </span>
          </p>
        )}

        {line.state === 'liveEnded' && <p>{t('courseDetailsPage.scheduleLine.liveEnded')}</p>}
        {line.state === 'liveUnset' && <p>{line.note || t('courseDetailsPage.scheduleLine.liveUnset')}</p>}

        {line.state === 'dates' && (
          <p>
            {line.toDate
              ? t('courseDetailsPage.scheduleLine.fromTo', { from: line.fromDate, to: line.toDate })
              : t('courseDetailsPage.scheduleLine.starts', { date: line.fromDate })}
          </p>
        )}
      </div>
    </div>
  )
}
