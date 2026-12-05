import { CalendarClock, CheckCircle2, Clock3, UserRound } from 'lucide-react'
import type { AdminProgramOverview } from '@/api/programAdminApi'
import { INVITATION_STATE_LABEL_AR } from '@/api/instructorInvitationApi'
import { SaGlassCard } from '@/pages/super-admin/crud/shared/SuperAdminPrimitives'
import { getCourseStatusLabel } from '@/utils/statusLabels'
import { formatInZone } from '@/utils/userTimezone'
import { Pill, StatTile } from './detailsUi'
import { NL_ZONE_NOTE, formatCount, formatPercent, meetingName, nlStamp } from './detailsFormat'

const INVITATION_LABELS: Record<string, string> = { ...INVITATION_STATE_LABEL_AR, accepted: 'قَبِل الدعوة', declined: 'رفض الدعوة', revoked: 'أُلغيت' }

function invitationTone(state: string): 'green' | 'amber' | 'rose' | 'slate' {
  if (state === 'completed' || state === 'accepted') return 'green'
  if (state === 'pending') return 'amber'
  if (state === 'expired' || state === 'cancelled' || state === 'declined' || state === 'revoked') return 'rose'

  return 'slate'
}

function statusTone(status: string): 'green' | 'amber' | 'slate' | 'rose' {
  if (status === 'published' || status === 'active') return 'green'
  if (status === 'draft') return 'amber'
  if (status === 'cancelled') return 'rose'

  return 'slate'
}

/** The top of the page: what the program is, who teaches it, when it meets (in Amsterdam time) and the numbers that matter. */
export default function ProgramSummaryHeader({ overview }: { overview: AdminProgramOverview }) {
  const { program, instructor, schedule, share, counts } = overview
  const registrationLabel = share.registrationStatusLabel ?? (program.registrationOpen ? 'التسجيل مفتوح' : 'التسجيل مغلق')

  return (
    <SaGlassCard className="p-4 sm:p-6" glow="blue">
      <div className="relative space-y-5 text-right">
        <div className="space-y-2">
          <h1 className="text-xl font-black leading-snug text-deepBlue sm:text-2xl">{program.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="blue">{program.kind === 'course' ? 'دورة' : 'ورشة'}</Pill>
            <Pill tone={statusTone(program.status)}>{getCourseStatusLabel(program.status)}</Pill>
            <Pill tone={program.registrationOpen ? 'green' : 'rose'}>{registrationLabel}</Pill>
            {program.isPaid ? <Pill tone="violet">مدفوعة</Pill> : <Pill>مجانية</Pill>}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <section aria-label="المدرّب" className="rounded-2xl border border-slate-200/80 bg-white/80 p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-black text-deepBlue/55">
              <UserRound className="h-3.5 w-3.5" aria-hidden />
              المدرّب
            </p>
            {instructor ? (
              <div className="mt-1.5 space-y-1.5">
                <p className="text-[14px] font-black text-deepBlue">{instructor.name}</p>
                {instructor.email ? (
                  <p dir="ltr" className="break-all text-right text-[11px] font-semibold text-deepBlue/50">
                    {instructor.email}
                  </p>
                ) : null}
                {instructor.invitation ? (
                  <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-deepBlue/60">
                    الدعوة:
                    <Pill tone={invitationTone(instructor.invitation.state)}>{INVITATION_LABELS[instructor.invitation.state] ?? instructor.invitation.state}</Pill>
                    {instructor.invitation.state === 'pending' && instructor.invitation.expiresAt ? <span>تنتهي {nlStamp(instructor.invitation.expiresAt)}</span> : null}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-[13px] font-bold text-amber-700">لم يُسنَد مدرّب بعد</p>
            )}
          </section>

          <section aria-label="الجدول" className="rounded-2xl border border-slate-200/80 bg-white/80 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[11px] font-black text-deepBlue/55">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                الجدول
                <span className="font-semibold text-deepBlue/45">· {schedule.timezoneLabel || NL_ZONE_NOTE}</span>
              </p>
              {schedule.confirmed ? (
                <Pill tone="green">
                  <CheckCircle2 className="h-3 w-3" aria-hidden />
                  مؤكَّد{schedule.confirmedAt ? ` · ${nlStamp(schedule.confirmedAt)}` : ''}
                </Pill>
              ) : (
                <Pill tone="amber">
                  <Clock3 className="h-3 w-3" aria-hidden />
                  لم يُؤكَّد بعد
                </Pill>
              )}
            </div>

            {schedule.occurrences.length === 0 ? (
              <p className="mt-2 text-[12px] font-semibold text-deepBlue/50">لا يوجد موعد محدّد بعد.</p>
            ) : (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="schedule-list">
                {schedule.occurrences.map((o) => {
                  const m = formatInZone(o.startsAtUtc, 'Europe/Amsterdam', o.endsAtUtc)

                  return (
                    <li key={o.id} className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                      {program.kind === 'course' || o.title ? <p className="text-[11px] font-black text-customBlue">{meetingName(o)}</p> : null}
                      {m ? (
                        <>
                          <p className="text-[13px] font-black text-deepBlue">
                            {m.dayName} {m.dateLabel}
                          </p>
                          <p className="font-mono text-[13px] font-bold tabular-nums text-deepBlue/75" dir="ltr">
                            {m.startLabel} – {m.endLabel ?? '—'}
                            {m.endsNextDay ? <span className="mr-1 font-sans text-[10px]"> (اليوم التالي)</span> : null}
                          </p>
                        </>
                      ) : (
                        <p className="text-[12px] font-semibold text-deepBlue/50">موعد غير صالح</p>
                      )}
                      {o.status === 'cancelled' ? <Pill tone="rose">ملغى</Pill> : null}
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="mt-2 text-[11px] font-bold text-deepBlue/50">كل الأوقات {NL_ZONE_NOTE}.</p>
          </section>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5" data-testid="program-numbers">
          <StatTile label="المسجّلون" value={formatCount(counts.registered)} tone="blue" />
          <StatTile label="بانتظار الدفع" value={formatCount(counts.pendingPayment)} tone="orange" />
          <StatTile label="حاولوا الانضمام" value={formatCount(counts.triedJoinUnique)} hint="مشارك واحد = محاولة واحدة" />
          <StatTile label="الحضور المؤكد" value={formatCount(counts.confirmedUnique)} tone="green" hint={program.kind === 'course' ? 'حضروا لقاءً واحدًا على الأقل' : undefined} />
          <StatTile label="نسبة الاستجابة للتقييم" value={formatPercent(counts.responseRate)} hint={`${formatCount(counts.evaluationResponses)} من ${formatCount(counts.evaluationInvited)}`} />
        </div>
      </div>
    </SaGlassCard>
  )
}
