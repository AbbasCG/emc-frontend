import { useMemo } from 'react'
import { AlertCircle, Clock, Radio } from 'lucide-react'
import type { JoinCardItem } from '@/api/studentProgramJoinApi'
import { formatParticipantInstant, formatParticipantRange } from '@/utils/programTime'
import JoinNowControl from './JoinNowControl'
import { effectiveJoinItems, useJoinClock } from './joinClock'
import { blockedReason } from './joinCardUi'
import { useProgramJoinCards } from './programJoinContext'

const EMPTY: readonly JoinCardItem[] = []

/**
 * The sticky card at the top of the learner pages: every meeting of this account that is open or opens soon. An upcoming one says when
 * joining opens (in the participant's zone) with no button, turns into «انضم الآن» exactly at that moment without a reload, and leaves at
 * its end. Hidden when there is nothing to join.
 */
export default function ProgramJoinStickyCard() {
  const { cards, offsetMs, refresh } = useProgramJoinCards()
  const items = cards?.items ?? EMPTY
  const now = useJoinClock(items, offsetMs)
  const visible = useMemo(() => effectiveJoinItems(items, now), [items, now])
  const hint = cards?.timezoneHint ?? null

  if (visible.length === 0) return null
  const anyOpen = visible.some((i) => i.effectiveState === 'open')

  return (
    <section
      aria-label="لقاءاتك القادمة"
      className="sticky top-[4.5rem] z-20 max-h-[45vh] overflow-y-auto rounded-2xl bg-white/95 p-3 text-right shadow-[0_10px_30px_-14px_rgba(12,42,75,0.35)] ring-1 ring-customBlue/20 backdrop-blur sm:p-4"
      data-testid="join-sticky-card"
    >
      <p className={`mb-2 flex items-center gap-1.5 text-xs font-black ${anyOpen ? 'text-emerald-700' : 'text-customBlue'}`}>
        {anyOpen ? <Radio size={14} aria-hidden /> : <Clock size={14} aria-hidden />}
        {anyOpen ? 'لقاء مفتوح للانضمام الآن' : 'لقاء قريب'}
      </p>
      <ul className="divide-y divide-slate-100" aria-live="polite">
        {visible.map((item) => {
          const reason = blockedReason(item)
          const open = item.effectiveState === 'open'

          return (
            <li
              key={item.occurrence.id}
              className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              data-testid="join-sticky-row"
              data-state={open ? 'open' : 'upcoming'}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-deepBlue">{item.course.title}</p>
                {item.occurrence.title ? <p className="truncate text-xs font-bold text-slate-600">{item.occurrence.title}</p> : null}
                <p className="mt-0.5 text-xs font-semibold leading-6 text-slate-500">
                  {formatParticipantRange(item.occurrence.startsAt, item.occurrence.endsAt, hint)}
                </p>
              </div>
              <div className="shrink-0">
                {!open ?
                  <p className="flex items-start gap-1.5 text-xs font-black leading-6 text-amber-800" data-testid="join-sticky-opens">
                    <Clock size={14} className="mt-1 shrink-0" aria-hidden />
                    يفتح الانضمام في {formatParticipantInstant(item.occurrence.opensAt, hint)}
                  </p>
                : reason ?
                  <p className="flex items-start gap-1.5 text-xs font-bold leading-6 text-amber-900" data-testid="join-sticky-blocked">
                    <AlertCircle size={14} className="mt-1 shrink-0" aria-hidden />
                    {reason}
                  </p>
                : <JoinNowControl item={item} timezoneHint={hint} onStale={refresh} />}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
