import { useMemo } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Piece } from '@/api/marketingContentApi'
import { WEEKDAY_LABELS } from '@/utils/calendarGrid'
import { cn } from '@/lib/utils'
import { PlatformMark, StageChip } from '../ContentBits'
import { countLabel, NOUNS, viewerTimezone } from '../contentDisplay'
import PieceCard from './PieceCard'
import { groupByPlannedDay, monthTitle, pieceHref } from './plannerHelpers'

/**
 * The month view: each piece sits on the day(s) its active, unpublished-or-published versions are planned for (in the viewer's own
 * zone), with the marks of the platforms planned that day. Pieces with no planned date are listed under «غير مجدولة».
 */

function monthCells(month: string): { key: string; day: number; inMonth: boolean; isToday: boolean }[] {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const start = new Date(y, m - 1, 1 - first.getDay())
  const today = new Date()
  const cells = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    cells.push({
      key,
      day: d.getDate(),
      inMonth: d.getMonth() === m - 1,
      isToday: d.toDateString() === today.toDateString(),
    })
  }
  // Drop a trailing week that lies wholly in the next month.
  return cells.slice(35).every((c) => !c.inMonth) ? cells.slice(0, 35) : cells
}

export default function PlannerCalendar({
  month,
  planned,
  unscheduled,
  search,
  loading,
  onMonth,
}: {
  month: string
  /** Pieces planned in this month (planned_from / planned_to). */
  planned: Piece[]
  /** Pieces of the current filters with no planned date. */
  unscheduled: Piece[]
  search: string
  loading: boolean
  onMonth: (delta: number | 'today') => void
}) {
  const tz = viewerTimezone()
  const byDay = useMemo(() => groupByPlannedDay(planned, tz), [planned, tz])
  const cells = monthCells(month)
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))

  return (
    <div className="space-y-5">
      <section aria-labelledby="planner-month-title" aria-busy={loading || undefined} className="rounded-3xl bg-white p-4 ring-1 ring-ink-100 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="planner-month-title" className="text-lg font-black text-navy">{monthTitle(month)}</h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => onMonth('today')} className="min-h-[36px] rounded-xl bg-brand-50 px-3 text-xs font-black text-brand-600 emc-focus-ring">
              هذا الشهر
            </button>
            <button type="button" onClick={() => onMonth(-1)} aria-label="الشهر السابق" className="grid h-9 w-9 place-items-center rounded-xl ring-1 ring-ink-200 hover:bg-ink-50 emc-focus-ring">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => onMonth(1)} aria-label="الشهر التالي" className="grid h-9 w-9 place-items-center rounded-xl ring-1 ring-ink-200 hover:bg-ink-50 emc-focus-ring">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        <p className="mb-3 text-[12px] font-bold text-ink-400">المواعيد بتوقيت جهازك.</p>

        <div className="hidden grid-cols-7 gap-1.5 sm:grid" role="grid" aria-label={`مواعيد النشر في ${monthTitle(month)}`}>
          {/* Rows are `display: contents`, so the CSS grid lays out the cells while the grid → row → cell tree stays valid. */}
          <div role="row" className="contents">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} role="columnheader" className="py-1 text-center text-[11px] font-black text-ink-400">{w}</div>
            ))}
          </div>
          {weeks.map((week) => (
          <div key={week[0].key} role="row" className="contents">
          {week.map((c) => {
            const entries = byDay.get(c.key) ?? []

            return (
              <div
                key={c.key}
                role="gridcell"
                aria-label={`${c.day}${entries.length ? `: ${countLabel(entries.length, NOUNS.piece)}` : ''}`}
                className={cn('min-h-[6.5rem] rounded-xl p-1.5 ring-1', c.inMonth ? 'bg-white ring-ink-100' : 'bg-ink-50/60 ring-transparent', c.isToday && 'ring-2 ring-brand-600')}
              >
                <p className={cn('text-[11px] font-black', c.inMonth ? 'text-ink-500' : 'text-ink-300')}>{c.day}</p>
                <ul className="mt-1 space-y-1">
                  {entries.map(({ piece, platforms }) => (
                    <li key={piece.id}>
                      <Link
                        to={pieceHref(piece.id, search)}
                        state={{ fromPlanner: true }}
                        data-piece-link={piece.id}
                        className="block rounded-lg bg-ink-50 px-1.5 py-1 text-[11px] font-black leading-tight text-navy hover:bg-brand-50 emc-focus-ring"
                      >
                        <span className="line-clamp-2">{piece.title}</span>
                        <span className="mt-0.5 flex flex-wrap gap-0.5">
                          {platforms.map((p) => <PlatformMark key={p} platform={p} className="size-4 rounded-[4px]" />)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          </div>
          ))}
        </div>

        {/* Under 640px: the planned days as a list. */}
        <ol className="space-y-2 sm:hidden">
          {cells.filter((c) => c.inMonth && (byDay.get(c.key)?.length ?? 0) > 0).map((c) => (
            <li key={c.key} className="rounded-xl bg-ink-50 p-2.5">
              <p className="text-[12px] font-black text-ink-500">{c.day} {monthTitle(month)}</p>
              <ul className="mt-1.5 space-y-1.5">
                {(byDay.get(c.key) ?? []).map(({ piece, platforms }) => (
                  <li key={piece.id} className="flex flex-wrap items-center gap-1.5">
                    <Link to={pieceHref(piece.id, search)} state={{ fromPlanner: true }} data-piece-link={piece.id} className="text-[13px] font-black text-navy hover:underline emc-focus-ring">
                      {piece.title}
                    </Link>
                    <StageChip stage={piece.stage} label={piece.stage_label} />
                    {platforms.map((p) => <PlatformMark key={p} platform={p} />)}
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {!loading && byDay.size === 0 && <li className="text-center text-[13px] font-bold text-ink-400">لا نشر مخطّط في هذا الشهر.</li>}
        </ol>
      </section>

      <section aria-labelledby="planner-unscheduled" className="space-y-2.5">
        <h2 id="planner-unscheduled" className="text-base font-black text-navy">غير مجدولة <span className="text-ink-400">({unscheduled.length})</span></h2>
        {unscheduled.length === 0 ?
          <p className="rounded-xl border border-dashed border-ink-200 px-3 py-5 text-center text-[13px] font-bold text-ink-400">كل القطع المعروضة لها موعد نشر.</p>
        : <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {unscheduled.map((p) => (
              <li key={p.id}><PieceCard piece={p} search={search} showStage /></li>
            ))}
          </ul>
        }
      </section>
    </div>
  )
}
