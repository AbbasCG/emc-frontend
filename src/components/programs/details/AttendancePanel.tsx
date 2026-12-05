import { useState } from 'react'
import type { AdminOccurrence, AttendanceAdapter } from '@/api/programAdminApi'
import { formatInZone } from '@/utils/userTimezone'
import AttendanceSheet from './AttendanceSheet'
import { Pill } from './detailsUi'
import { NL_ZONE_NOTE, formatCount, meetingName } from './detailsFormat'

/** The meeting to open first: the next one that has not ended, otherwise the last one. */
function defaultOccurrence(list: AdminOccurrence[]): number | null {
  if (list.length === 0) return null
  const now = Date.now()
  const upcoming = list.find((o) => o.status !== 'cancelled' && Date.parse(o.endsAtUtc) >= now)

  return (upcoming ?? list[list.length - 1]).id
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
}

/**
 * «الحضور»: a meeting picker (only when there are several meetings, with the counts of each) above ONE shared attendance sheet. A course also
 * shows how many distinct people attended at least one meeting. Used by the admin details page and by the instructor's course attendance page.
 */
export default function AttendancePanel({ adapter, occurrences, uniqueAttended, canApprove, readOnly, isManager, backHref, backLabel, onChanged }: AttendancePanelProps) {
  const [selected, setSelected] = useState<number | null>(() => defaultOccurrence(occurrences))
  const current = occurrences.find((o) => o.id === selected) ?? occurrences[0] ?? null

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
                    onClick={() => setSelected(o.id)}
                    className={`w-full rounded-2xl border px-3 py-2.5 text-right transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue ${
                      active ? 'border-customBlue bg-sky-50 ring-2 ring-customBlue/20' : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-black text-deepBlue">{meetingName(o)}</span>
                      {o.status === 'cancelled' ? <Pill tone="rose">ملغى</Pill> : o.sheetStatus === 'approved' ? <Pill tone="green">معتمد</Pill> : <Pill tone="amber">مسودة</Pill>}
                    </span>
                    {m ? (
                      <span className="mt-0.5 block text-[11px] font-semibold text-deepBlue/60">
                        {m.dayName} {m.dateLabel} · <span className="font-mono tabular-nums">{m.startLabel}</span>
                      </span>
                    ) : null}
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-bold text-deepBlue/70">
                      <span>مسجّلون {formatCount(o.counts.registered)}</span>
                      <span>حاولوا {formatCount(o.counts.triedJoin)}</span>
                      <span>حضور مؤكد {formatCount(o.counts.confirmed)}</span>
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
      />
    </div>
  )
}
