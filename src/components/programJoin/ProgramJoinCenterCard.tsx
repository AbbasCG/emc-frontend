import { useCallback, useEffect, useId, useMemo, useRef, useSyncExternalStore } from 'react'
import { AlertCircle, Clock, Radio } from 'lucide-react'
import type { JoinCardItem } from '@/api/studentProgramJoinApi'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { formatParticipantRange } from '@/utils/programTime'
import JoinNowControl from './JoinNowControl'
import { effectiveJoinItems, useJoinClock } from './joinClock'
import { blockedReason } from './joinCardUi'
import {
  closeCenterCard,
  isCenterCardOpen,
  isCenterCardShown,
  joinCardShownVersion,
  markCenterCardShown,
  openCenterCard,
  subscribeJoinCardShown,
} from './joinCardShownStore'
import { useProgramJoinCards } from './programJoinContext'

const EMPTY: readonly JoinCardItem[] = []

/**
 * The center card: once per meeting per sign-in session (sessionStorage, cleared on sign-out), as soon as a meeting of this account is
 * open for joining, also when one opens while the dashboard is already open. Several open meetings = one card with a row each.
 * An accessible dialog: focus moves in and is kept there, Escape or «لاحقًا» closes it, focus goes back to where it was.
 */
export default function ProgramJoinCenterCard({ userId }: { userId: number | string }) {
  const { cards, offsetMs, refresh } = useProgramJoinCards()
  const items = cards?.items ?? EMPTY
  const now = useJoinClock(items, offsetMs)
  const open = useMemo(() => effectiveJoinItems(items, now).filter((i) => i.effectiveState === 'open'), [items, now])

  useSyncExternalStore(subscribeJoinCardShown, joinCardShownVersion)

  // a meeting that is open, joinable (not blocked) and never dealt with in this session (shown, or joined elsewhere) opens the card,
  // once. A blocked meeting (no link yet, email not verified) neither opens it nor uses up its one popup: once the block clears it
  // becomes eligible and pops up then. It may still appear as an extra row in a card opened for another meeting.
  useEffect(() => {
    const unseen = open.filter((i) => i.blocked === null && !isCenterCardShown(userId, i.occurrence.id))
    if (unseen.length === 0) return
    markCenterCardShown(userId, unseen.map((i) => i.occurrence.id))
    openCenterCard(userId)
  }, [open, userId])

  const shown = isCenterCardOpen(userId) && open.length > 0
  const close = useCallback(() => closeCenterCard(), [])
  const panelRef = useRef<HTMLDivElement>(null)
  useFocusTrap(panelRef, { active: shown, onEscape: close })
  const titleId = useId()
  const hint = cards?.timezoneHint ?? null

  if (!shown) return null
  const single = open.length === 1 ? open[0] : null

  return (
    <div
      className="fixed inset-0 z-modal-overlay flex items-center justify-center bg-deepBlue/55 p-4 pb-[calc(var(--emc-fab-dock,0px)+1rem)] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      data-testid="join-center-overlay"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        dir="rtl"
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-5 text-right shadow-2xl ring-1 ring-slate-200 focus:outline-none sm:p-7"
        data-testid="join-center-card"
      >
        <p className="flex items-center gap-1.5 text-xs font-black text-emerald-700">
          <Radio size={15} aria-hidden />
          الانضمام مفتوح الآن
        </p>
        <h2 id={titleId} className="mt-2 text-lg font-black leading-8 text-deepBlue">
          {single ? single.course.title : `لديك ${open.length} لقاءات يمكنك الانضمام إليها الآن`}
        </h2>

        <ul className="mt-4 space-y-3">
          {open.map((item) => {
            const reason = blockedReason(item)
            const when = formatParticipantRange(item.occurrence.startsAt, item.occurrence.endsAt, hint)

            return (
              <li key={item.occurrence.id} className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200" data-testid="join-center-row">
                {!single ? <p className="text-sm font-black text-deepBlue">{item.course.title}</p> : null}
                {item.occurrence.title ? <p className="mt-0.5 text-sm font-bold text-slate-700">{item.occurrence.title}</p> : null}
                {when ?
                  <p className="mt-1 flex items-start gap-1.5 text-xs font-semibold leading-6 text-slate-600" data-testid="join-center-time">
                    <Clock size={14} className="mt-1 shrink-0" aria-hidden />
                    {when}
                  </p>
                : null}
                <div className="mt-3">
                  {reason ?
                    <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-bold leading-6 text-amber-900 ring-1 ring-amber-100" data-testid="join-center-blocked">
                      <AlertCircle size={14} className="mt-1 shrink-0" aria-hidden />
                      {reason}
                    </p>
                  : <JoinNowControl item={item} timezoneHint={hint} onStale={refresh} onJoined={(opened) => (opened ? close() : undefined)} />}
                </div>
              </li>
            )
          })}
        </ul>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={close}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-black text-deepBlue transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
            data-testid="join-center-later"
          >
            لاحقًا
          </button>
        </div>
      </div>
    </div>
  )
}
