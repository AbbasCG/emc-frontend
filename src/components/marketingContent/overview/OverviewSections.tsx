import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { BarChart3, ChevronDown, ChevronLeft, ChevronUp, Clock3 } from 'lucide-react'
import type { AttentionItem, AttentionSummary, CampaignProgressRow, ScheduleDay, WorkloadRow } from '@/api/marketingOverviewApi'
import { STAGE_LABELS, type Platform } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { PlatformMark, StageChip } from '../ContentBits'
import { countLabel, meccaNlAt, meccaNlTime, NOUNS } from '../contentDisplay'
import {
  ATTENTION_LABELS,
  attentionTone,
  dayMonthLabel,
  indicatorHref,
  OVERVIEW_LIST_STEP,
  pieceCardHref,
  progressPercent,
  SCHEDULE_KIND_LABELS,
  scheduleLines,
  type ScheduleRow,
  WORK_ROLE_LABELS,
} from './overviewModel'

/**
 * The lists of «نظرة عامة»: what needs the manager («يحتاج تدخلك»), campaign progress, this week's publishing schedule by day
 * (Mecca | Netherlands) and the workload per person. Every row opens the planner filtered with the server's `filter` for it (or the
 * piece's card), so the numbers here and the pieces there are the same set.
 */

type Base = { campaign?: number | null; platform?: Platform | null }

export function Panel({ title, count, action, children, id }: { title: string; count?: number | string; action?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="flex items-center gap-2 text-base font-black text-navy">
          {title}
          {count !== undefined && <span className="rounded-full bg-ink-50 px-2 py-0.5 font-latin text-[12px] font-black text-ink-500 ring-1 ring-ink-100">{count}</span>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-ink-200 px-3 py-6 text-center text-[13px] font-bold text-ink-400">{children}</p>
}

const TONE_DOT = { danger: 'bg-danger', warn: 'bg-accent-500', info: 'bg-brand-600' } as const

/**
 * The first `first` rows, then «عرض المزيد» reveals `step` more in place (the list the server sent is already complete; nothing is
 * fetched), and «عرض أقل» folds it back once it was opened. Rows carry `data-more-row={index}` so the newly shown row (or, after
 * folding, the «عرض المزيد» button) takes the focus the removed button had.
 */
function useShowMore<T>(items: T[], { first = OVERVIEW_LIST_STEP, step = OVERVIEW_LIST_STEP }: { first?: number; step?: number } = {}) {
  const [count, setCount] = useState(first)
  const listRef = useRef<HTMLElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const focusRow = useRef<number | 'more' | null>(null)
  const shown = items.slice(0, count)
  const left = Math.max(0, items.length - shown.length)

  useEffect(() => {
    const i = focusRow.current
    if (i === null) return
    focusRow.current = null
    if (i === 'more') {
      moreRef.current?.focus()

      return
    }
    const row = listRef.current?.querySelector<HTMLElement>(`[data-more-row="${i}"]`)
    const target = row?.querySelector<HTMLElement>('a[href], button') ?? row
    if (target && target === row) row.tabIndex = -1
    target?.focus()
  }, [count])

  return {
    shown,
    left,
    listRef,
    moreRef,
    canLess: count > first && items.length > first,
    more: () => {
      if (count + step >= items.length) focusRow.current = shown.length
      setCount((n) => n + step)
    },
    less: () => {
      focusRow.current = 'more'
      setCount(first)
    },
  }
}

function ShowMore({ left, onMore, onLess, canLess, moreRef, label }: { left: number; onMore: () => void; onLess: () => void; canLess: boolean; moreRef: RefObject<HTMLButtonElement | null>; label: string }) {
  if (left <= 0 && !canLess) return null
  const cls = 'inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-3 text-[13px] font-black text-navy ring-1 ring-ink-100 hover:bg-brand-50 emc-focus-ring'

  return (
    <div className="mt-2 flex gap-2">
      {left > 0 && (
        <button ref={moreRef} type="button" onClick={onMore} aria-label={`عرض المزيد من ${label}: ${left} متبقية`} className={cls}>
          عرض المزيد
          <span className="font-latin text-[12px] text-ink-500">(+{left})</span>
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
      {canLess && (
        <button type="button" onClick={onLess} aria-label={`عرض أقل من ${label}`} className={cls}>
          عرض أقل
          <ChevronUp size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export function AttentionList({ items, base }: { items: AttentionItem[]; base: Base }) {
  const { shown, left, more, less, canLess, listRef, moreRef } = useShowMore(items)
  if (items.length === 0) return <Empty>لا شيء يحتاج تدخلك الآن.</Empty>

  return (
    <>
      <ul ref={listRef as RefObject<HTMLUListElement>} className="divide-y divide-ink-100" data-testid="overview-attention">
        {shown.map((a, i) => {
          const href = a.pieceId ? pieceCardHref(a.pieceId) : indicatorHref(a.filter, base)
          const when = a.at ? meccaNlAt(a.at) : ''
          const body = (
            <>
              <span aria-hidden="true" className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', TONE_DOT[attentionTone(a.kind)])} />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-black text-ink-500">{a.label || ATTENTION_LABELS[a.kind]}</span>
                <span className="mt-0.5 block truncate text-sm font-black text-navy">{a.title}</span>
                <span className="mt-0.5 block text-[12px] font-bold text-ink-400">
                  {[a.detail, when, a.campaignTitle && a.campaignTitle !== a.title ? a.campaignTitle : null].filter(Boolean).join(' · ')}
                </span>
                {a.platforms.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1">{a.platforms.map((p) => <PlatformMark key={p} platform={p} />)}</span>
                )}
              </span>
              {href && <ChevronLeft size={16} aria-hidden="true" className="mt-1 shrink-0 text-ink-300" />}
            </>
          )

          return (
            // A late piece can appear once per late reason, each with its own time: kind + piece + time (+ position) keeps keys unique.
            <li key={`${a.kind}-${a.pieceId ?? `c${a.campaignId ?? ''}`}-${a.at ?? ''}-${i}`} data-more-row={i}>
              {href ?
                <Link to={href} className="flex items-start gap-3 rounded-xl px-1 py-2.5 hover:bg-ink-50 emc-focus-ring">{body}</Link>
              : <div className="flex items-start gap-3 px-1 py-2.5">{body}</div>}
            </li>
          )
        })}
      </ul>
      <ShowMore left={left} onMore={more} onLess={less} canLess={canLess} moreRef={moreRef} label="ما يحتاج تدخلك" />
    </>
  )
}

/**
 * «عرض الكل» of «يحتاج تدخلك», per kind: each kind's real total (the list above is capped) opens the planner filtered to exactly those
 * pieces (the server's `filter`, which already carries the overview's campaign / platform narrowing).
 */
export function AttentionKindLinks({ summary, base }: { summary: AttentionSummary; base: Base }) {
  const kinds = summary.kinds
    .map((k) => ({
      ...k,
      href: indicatorHref(k.filter, base),
      // Held campaigns are worded by campaigns; the link still opens (and counts) their pieces.
      text: k.kind === 'campaign_on_hold' && k.campaigns !== null ? `حملات معلّقة: ${countLabel(k.campaigns, NOUNS.campaign)}` : k.label || ATTENTION_LABELS[k.kind],
      countText: k.kind === 'campaign_on_hold' && k.campaigns !== null ? countLabel(k.count, NOUNS.piece) : String(k.count),
    }))
    .filter((k) => k.href)
  if (kinds.length === 0) return null

  return (
    <nav aria-label="عرض الكل حسب النوع" className="mt-3 border-t border-ink-100 pt-3">
      <p className="mb-1.5 text-[12px] font-black text-ink-500">عرض الكل حسب النوع</p>
      <ul className="flex flex-wrap gap-1.5">
        {kinds.map((k) => (
          <li key={k.kind}>
            <Link
              to={k.href as string}
              aria-label={`عرض الكل: ${k.text} (${k.countText}) في المخطط`}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-ink-50 px-3 text-[12px] font-black text-navy ring-1 ring-ink-100 hover:bg-brand-50 emc-focus-ring"
            >
              <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', TONE_DOT[attentionTone(k.kind)])} />
              {k.text}
              <span className="text-ink-500">{k.countText}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/**
 * `resultsHref`: «نتائج الحملة» of a row (null = no link). Its own link beside the title link, never nested; closing the window comes
 * back here.
 */
export function CampaignProgressList({ rows, base, resultsHref }: { rows: CampaignProgressRow[]; base: Base; resultsHref?: (id: number) => string | null }) {
  const { shown, left, more, less, canLess, listRef, moreRef } = useShowMore(rows)
  if (rows.length === 0) return <Empty>لا حملات نشطة فيها قطع بعد.</Empty>

  return (
    <>
      <ul ref={listRef as RefObject<HTMLUListElement>} className="space-y-2.5" data-testid="overview-campaigns">
        {shown.map((c, i) => {
          const pct = progressPercent(c.approved, c.total)
          const href = indicatorHref(c.filter ?? { campaign: c.id }, base)
          const inFlight = (['review', 'design', 'writing'] as const).filter((s) => (c.byStage[s] ?? 0) > 0).map((s) => `${STAGE_LABELS[s]}: ${c.byStage[s]}`)

          const lateHref = c.late > 0 ? indicatorHref({ ...(c.filter ?? { campaign: c.id }), overdue: 1 }, base) : null

          // One card, two links side by side (never nested): the title stretches over the card and opens the campaign's pieces; the
          // late count is its own link to only the late ones.
          return (
            <li key={c.id} data-more-row={i} className="relative rounded-xl p-3 ring-1 ring-ink-100 hover:bg-ink-50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand-600">
              <span className="flex flex-wrap items-start justify-between gap-2">
                <Link to={href ?? '#'} className="min-w-0 text-sm font-black text-navy outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']">
                  {c.title}
                </Link>
                {c.onHold ?
                  <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-black text-accent-900 ring-1 ring-accent-200">معلّقة</span>
                : lateHref && (
                    <Link to={lateHref} aria-label={`المتأخرة في ${c.title}: ${c.late}. فتح القطع المتأخرة`} className="relative z-10 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-black text-danger hover:bg-danger/20 emc-focus-ring">
                      متأخرة: {c.late}
                    </Link>
                  )
                }
              </span>
              {c.onHold && c.onHoldReasons.length > 0 && <span className="mt-1 block text-[12px] font-bold text-accent-900">{c.onHoldReasons.join('؛ ')}</span>}
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
              </span>
              <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[12px] font-bold text-ink-500">
                <span>{c.total > 0 ? `القطع المعتمدة: ${c.approved} من ${c.total}` : 'لا قطع بعد'}</span>
                {c.program?.startsAt && <span>{meccaNlAt(c.program.startsAt)}{c.program.startConfirmed ? '' : ' (غير معتمد)'}</span>}
              </span>
              {inFlight.length > 0 && <span className="mt-0.5 block text-[12px] font-bold text-ink-400">{inFlight.join(' · ')}</span>}
              {resultsHref?.(c.id) && (
                <Link
                  to={resultsHref(c.id) as string}
                  state={{ fromPlanner: true }}
                  aria-label={`نتائج الحملة: ${c.title}`}
                  className="relative z-10 mt-1.5 inline-flex items-center gap-1 rounded-md text-[12px] font-black text-brand-700 hover:underline emc-focus-ring"
                >
                  <BarChart3 size={14} strokeWidth={1.8} aria-hidden="true" />
                  نتائج الحملة
                </Link>
              )}
            </li>
          )
        })}
      </ul>
      <ShowMore left={left} onMore={more} onLess={less} canLess={canLess} moreRef={moreRef} label="تقدم الحملات" />
    </>
  )
}

/**
 * «جدول النشر هذا الأسبوع»: one line per piece and day (its platforms together), in publishing order across the week (Sunday →
 * Saturday, then by time). The first 5 lines show, «عرض المزيد» reveals the rest of the same answer in place (so the week, the
 * campaign and the platform stay as they are) and «عرض أقل» folds it back. Only the days with a shown line appear; today is marked.
 */
export function WeekSchedule({ days, base }: { days: ScheduleDay[]; base: Base }) {
  const lines = scheduleLines(days)
  const { shown, left, more, less, canLess, listRef, moreRef } = useShowMore(lines, { step: Number.POSITIVE_INFINITY })
  if (lines.length === 0) return <Empty>لا نشر مجدول أو مقترح في هذا الأسبوع.</Empty>

  // The shown lines back under their days (the order is already by day, then time).
  const groups: { day: ScheduleDay; rows: { row: ScheduleRow; index: number }[] }[] = []
  shown.forEach((l, index) => {
    const last = groups[groups.length - 1]
    if (last && last.day.date === l.day.date) last.rows.push({ row: l.row, index })
    else groups.push({ day: l.day, rows: [{ row: l.row, index }] })
  })

  return (
    <>
      <ol ref={listRef as RefObject<HTMLOListElement>} className="divide-y divide-ink-100" data-testid="overview-week">
        {groups.map(({ day: d, rows }) => {
          const dayHref = indicatorHref(d.filter, base)

          return (
            <li key={d.date} aria-current={d.isToday ? 'date' : undefined} className={cn('flex gap-3 px-1 py-3', d.isToday && 'rounded-xl bg-brand-50/60')}>
              <div className="w-20 shrink-0 leading-tight sm:w-24">
                {dayHref ?
                  <Link to={dayHref} className="rounded-md text-[13px] font-black text-navy hover:underline emc-focus-ring" aria-label={`${d.weekday} ${dayMonthLabel(d.date)}: فتح قطع اليوم في المخطط`}>
                    {d.weekday}
                  </Link>
                : <span className="text-[13px] font-black text-navy">{d.weekday}</span>}
                <span className="mt-0.5 block text-[12px] font-bold text-ink-500">{dayMonthLabel(d.date)}</span>
                {d.isToday && <span className="mt-1 inline-flex rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-black text-brand-800">اليوم</span>}
              </div>
              <ul className="min-w-0 flex-1 space-y-1.5">
                {rows.map(({ row, index }) => (
                  <li key={row.pieceId} data-more-row={index}>
                    <Link to={pieceCardHref(row.pieceId)} className="block rounded-xl bg-white p-2.5 ring-1 ring-ink-100 hover:ring-brand-200 emc-focus-ring">
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0 text-[13px] font-black leading-snug text-navy">{row.title}</span>
                        {row.late ?
                          <span className="shrink-0 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-black text-danger ring-1 ring-danger/25">متأخر</span>
                        : row.stage ?
                          <StageChip stage={row.stage} className="shrink-0" />
                        : <span className="shrink-0 rounded-full bg-ink-50 px-2 py-0.5 text-[11px] font-black text-ink-500 ring-1 ring-ink-100">{SCHEDULE_KIND_LABELS[row.kind]}</span>}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-ink-500">
                          <Clock3 size={13} aria-hidden="true" className="shrink-0" />
                          <span className="truncate">{[row.at ? meccaNlTime(row.at) : null, row.campaignTitle].filter(Boolean).join(' · ')}</span>
                        </span>
                        {row.platforms.length > 0 && (
                          <span className="flex flex-wrap gap-1">{row.platforms.map((p) => <PlatformMark key={p} platform={p} />)}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ol>
      <ShowMore left={left} onMore={more} onLess={less} canLess={canLess} moreRef={moreRef} label="جدول النشر" />
    </>
  )
}

export function WorkloadList({ rows, base }: { rows: WorkloadRow[]; base: Base }) {
  if (rows.length === 0) return <Empty>لا قطع مفتوحة مُسندة لأحد الآن.</Empty>

  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {rows.map((w) => {
        const href = indicatorHref(w.filter ?? { assignee_id: w.user.id }, base)

        const lateHref = w.late > 0 ? indicatorHref({ ...(w.filter ?? { assignee_id: w.user.id }), overdue: 1 }, base) : null

        return (
          <li key={w.user.id} className="relative flex items-center gap-3 rounded-xl p-3 ring-1 ring-ink-100 hover:bg-ink-50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand-600">
            <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-black text-white">{w.user.name.trim().charAt(0) || '؟'}</span>
            <span className="min-w-0 flex-1">
              <Link
                to={href ?? '#'}
                aria-label={`${w.user.name}: القطع المفتوحة ${w.open}. فتح قطعه في المخطط`}
                className="block truncate text-sm font-black text-navy outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']"
              >
                {w.user.name}
              </Link>
              <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-bold text-ink-500">
                {w.roles.map((r) => <span key={r} className="rounded-full bg-ink-50 px-1.5 py-0.5 ring-1 ring-ink-100">{WORK_ROLE_LABELS[r]}</span>)}
                {w.platforms.map((p) => <PlatformMark key={p} platform={p} />)}
              </span>
            </span>
            <span className="shrink-0 text-end text-[12px] font-bold text-ink-500">
              <span className="block">مفتوحة: <span className="font-latin font-black text-navy">{w.open}</span></span>
              {lateHref && (
                <Link to={lateHref} aria-label={`المتأخرة عند ${w.user.name}: ${w.late}. فتح القطع المتأخرة`} className="relative z-10 block rounded-md text-danger hover:underline emc-focus-ring">
                  متأخرة: <span className="font-latin font-black">{w.late}</span>
                </Link>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
