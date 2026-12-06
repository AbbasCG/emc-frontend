import { useCallback, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { AdminOccurrence, AttendanceAdapter } from '@/api/programAdminApi'
import { formatInZone } from '@/utils/userTimezone'
import AttendanceSheet, { type AttendanceDraft } from './AttendanceSheet'
import { Pill } from './detailsUi'
import { NL_ZONE_NOTE, formatCount, meetingName } from './detailsFormat'

/**
 * The meeting to open first: the one a link asked for (`?occurrence=`) when it is one of these meetings, otherwise the next one that has
 * not ended, otherwise the last one.
 */
function defaultOccurrence(list: AdminOccurrence[], requested?: number | null): number | null {
  if (list.length === 0) return null
  if (requested != null && list.some((o) => o.id === requested)) return requested
  const now = Date.now()
  const upcoming = list.find((o) => o.status !== 'cancelled' && Date.parse(o.endsAtUtc) >= now)

  return (upcoming ?? list[list.length - 1]).id
}

/** Unsaved choices of every meeting, by meeting id. */
export type AttendanceDrafts = Record<number, AttendanceDraft>

const NO_DRAFT: AttendanceDraft = {}

function hasPending(draft: AttendanceDraft | undefined): boolean {
  return draft !== undefined && Object.values(draft).some((v) => v !== '')
}

export type AttendancePanelProps = {
  adapter: AttendanceAdapter
  occurrences: AdminOccurrence[]
  /** Distinct participants confirmed in at least one meeting (a course). */
  uniqueAttended?: number | null
  canApprove: boolean
  readOnly?: boolean
  isManager?: boolean
  backHref?: string
  backLabel?: string
  onChanged?: () => void
  /**
   * The unsaved choices of all meetings, owned by the page so they also survive leaving this panel (another tab). Without them the panel
   * keeps its own: they still survive switching from one meeting to another.
   */
  drafts?: AttendanceDrafts
  onDraftsChange?: Dispatch<SetStateAction<AttendanceDrafts>>
  /** The meeting to open first (from a link's `?occurrence=`); ignored when it is not one of `occurrences`. */
  initialOccurrenceId?: number | null
}

/**
 * «الحضور»: a meeting picker (only when there are several meetings, with the counts of each; it keeps `?occurrence=`) above ONE shared
 * attendance card grid. A workshop has one meeting and no picker. A course also
 * shows how many distinct people attended at least one meeting. Used by the admin details page and by the instructor's course attendance page.
 */
export default function AttendancePanel({ adapter, occurrences, uniqueAttended, canApprove, readOnly, isManager, backHref, backLabel, onChanged, drafts: draftsProp, onDraftsChange, initialOccurrenceId }: AttendancePanelProps) {
  const [selected, setSelected] = useState<number | null>(() => defaultOccurrence(occurrences, initialOccurrenceId))
  const current = occurrences.find((o) => o.id === selected) ?? occurrences[0] ?? null
  // keep the picked meeting in the address (`?occurrence=`), so a reload or a shared link reopens it; other params stay as they are
  const pickMeeting = useCallback((id: number) => {
    setSelected(id)
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    url.searchParams.set('occurrence', String(id))
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }, [])
  const [ownDrafts, setOwnDrafts] = useState<AttendanceDrafts>({})
  const drafts = draftsProp ?? ownDrafts
  const setDrafts = onDraftsChange ?? setOwnDrafts
  const currentId = current?.id ?? null
  const setCurrentDraft = useCallback<Dispatch<SetStateAction<AttendanceDraft>>>(
    (update) => {
      if (currentId === null) return
      setDrafts((all) => ({ ...all, [currentId]: typeof update === 'function' ? update(all[currentId] ?? NO_DRAFT) : update }))
    },
    [currentId, setDrafts],
  )

  if (!current) {
    return <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-[13px] font-bold text-deepBlue/55">لا يوجد لقاء محدّد بعد، فلا كشف حضور.</p>
  }

  const several = occurrences.length > 1

  return (
    <div className="space-y-4" data-testid="attendance-panel">
      {several ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-black text-deepBlue/70">اختر اللقاء</p>
            {uniqueAttended != null ? (
              <Pill tone="green" >
                حضروا لقاءً واحدًا على الأقل: <span className="font-mono tabular-nums">{formatCount(uniqueAttended)}</span>
              </Pill>
            ) : null}
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="لقاءات الدورة">
            {occurrences.map((o) => {
              const m = formatInZone(o.startsAtUtc, 'Europe/Amsterdam', o.endsAtUtc)
              const active = o.id === current.id

              return (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => pickMeeting(o.id)}
                    className={`w-full rounded-2xl border px-3 py-2.5 text-right transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue ${
                      active ? 'border-customBlue bg-sky-50 ring-2 ring-customBlue/20' : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-black text-deepBlue">{meetingName(o)}</span>
                      {o.status === 'cancelled' ? <Pill tone="rose">ملغى</Pill> : o.sheetStatus === 'approved' ? <Pill tone="green">محفوظ ومؤكد</Pill> : <Pill tone="amber">غير مؤكد</Pill>}
                    </span>
                    {hasPending(drafts[o.id]) ? <span className="mt-1 block text-[11px] font-black text-amber-700" data-testid={`pending-${o.id}`}>تغييرات غير محفوظة</span> : null}
                    {m ? (
                      <span className="mt-0.5 block text-[11px] font-semibold text-deepBlue/60">
                        {m.dayName} {m.dateLabel} · <span className="font-mono tabular-nums">{m.startLabel}</span>
                      </span>
                    ) : null}
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-bold text-deepBlue/70">
                      <span>مسجّلون {formatCount(o.counts.registered)}</span>
                      <span>حاولوا {formatCount(o.counts.triedJoin)}</span>
                      <span>حاضرون {formatCount(o.counts.confirmed)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="text-[11px] font-semibold text-deepBlue/50">مواعيد اللقاءات {NL_ZONE_NOTE}.</p>
        </div>
      ) : null}

      <AttendanceSheet
        key={current.id}
        adapter={adapter}
        occurrence={current}
        canApprove={canApprove}
        readOnly={readOnly}
        isManager={isManager}
        backHref={backHref}
        backLabel={backLabel}
        onChanged={onChanged}
        draft={drafts[current.id] ?? NO_DRAFT}
        onDraftChange={setCurrentDraft}
      />
    </div>
  )
}
