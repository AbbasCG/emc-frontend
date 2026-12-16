import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronLeft } from 'lucide-react'
import type { AttentionItem, CampaignProgressRow, ScheduleDay, WorkloadRow } from '@/api/marketingOverviewApi'
import { STAGE_LABELS, type Platform } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { PlatformMark } from '../ContentBits'
import { meccaNlAt, meccaNlTime } from '../contentDisplay'
import {
  ATTENTION_LABELS,
  attentionTone,
  dayMonthLabel,
  indicatorHref,
  pieceCardHref,
  progressPercent,
  SCHEDULE_KIND_LABELS,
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

export function AttentionList({ items, base }: { items: AttentionItem[]; base: Base }) {
  if (items.length === 0) return <Empty>لا شيء يحتاج تدخلك الآن.</Empty>

  return (
    <ul className="divide-y divide-ink-100">
      {items.map((a, i) => {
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
          <li key={`${a.kind}-${a.pieceId ?? `c${a.campaignId ?? ''}`}-${a.at ?? ''}-${i}`}>
            {href ?
              <Link to={href} className="flex items-start gap-3 rounded-xl px-1 py-2.5 hover:bg-ink-50 emc-focus-ring">{body}</Link>
            : <div className="flex items-start gap-3 px-1 py-2.5">{body}</div>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * `resultsHref`: «نتائج الحملة» of a row (null = no link). Its own link beside the title link, never nested; closing the window comes
 * back here.
 */
export function CampaignProgressList({ rows, base, resultsHref }: { rows: CampaignProgressRow[]; base: Base; resultsHref?: (id: number) => string | null }) {
  if (rows.length === 0) return <Empty>لا حملات نشطة فيها قطع بعد.</Empty>

  return (
    <ul className="space-y-2.5">
      {rows.map((c) => {
        const pct = progressPercent(c.approved, c.total)
        const href = indicatorHref(c.filter ?? { campaign: c.id }, base)
        const inFlight = (['review', 'design', 'writing'] as const).filter((s) => (c.byStage[s] ?? 0) > 0).map((s) => `${STAGE_LABELS[s]}: ${c.byStage[s]}`)

        const lateHref = c.late > 0 ? indicatorHref({ ...(c.filter ?? { campaign: c.id }), overdue: 1 }, base) : null

        // One card, two links side by side (never nested): the title stretches over the card and opens the campaign's pieces; the
        // late count is its own link to only the late ones.
        return (
          <li key={c.id} className="relative rounded-xl p-3 ring-1 ring-ink-100 hover:bg-ink-50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand-600">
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
                className="relative z-10 mt-1.5 inline-flex rounded-md text-[12px] font-black text-brand-700 hover:underline emc-focus-ring"
              >
                نتائج الحملة
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function WeekSchedule({ days, base }: { days: ScheduleDay[]; base: Base }) {
  const total = days.reduce((n, d) => n + d.items.length, 0)

  return (
    <div className="space-y-2">
      {total === 0 && <Empty>لا نشر مجدول أو مقترح في هذا الأسبوع.</Empty>}
      <ol className={cn('grid gap-2 sm:grid-cols-2 xl:grid-cols-7', total === 0 && 'hidden')}>
        {days.map((d) => {
          const dayHref = d.items.length > 0 ? indicatorHref(d.filter, base) : null

          return (
            <li key={d.date} aria-current={d.isToday ? 'date' : undefined} className={cn('min-w-0 rounded-xl p-2.5 ring-1', d.isToday ? 'bg-brand-50 ring-brand-200' : 'bg-ink-50 ring-ink-100')}>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                {dayHref ?
                  <Link to={dayHref} className="rounded-md text-[13px] font-black text-navy hover:underline emc-focus-ring" aria-label={`${d.weekday} ${dayMonthLabel(d.date)}: فتح قطع اليوم في المخطط`}>
                    {d.weekday}
                  </Link>
                : <span className="text-[13px] font-black text-navy">{d.weekday}</span>}
                <span className="text-[11px] font-bold text-ink-500">{d.isToday ? 'اليوم · ' : ''}{dayMonthLabel(d.date)}</span>
              </div>
              {d.items.length === 0 ?
                <p className="text-[12px] font-bold text-ink-300">لا نشر</p>
              : <ul className="space-y-1.5">
                  {d.items.map((it) => (
                    <li key={`${it.kind}-${it.pieceId}-${it.versionId ?? 'p'}`}>
                      <Link to={pieceCardHref(it.pieceId)} className="block rounded-lg bg-white p-2 ring-1 ring-ink-100 hover:ring-brand-200 emc-focus-ring">
                        <span className="flex items-center justify-between gap-1">
                          <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-black', it.late ? 'bg-danger/10 text-danger' : it.kind === 'published' ? 'bg-brand-50 text-brand-700' : 'bg-ink-50 text-ink-500')}>
                            {it.late ? 'متأخر' : SCHEDULE_KIND_LABELS[it.kind]}
                          </span>
                          {it.platform && <PlatformMark platform={it.platform} />}
                        </span>
                        <span className="mt-1 block truncate text-[12px] font-black text-navy" title={it.title}>{it.title}</span>
                        {it.at && <span className="mt-0.5 block text-[11px] font-bold text-ink-500">{meccaNlTime(it.at)}</span>}
                        {it.campaignTitle && <span className="mt-0.5 block truncate text-[11px] font-bold text-ink-400">{it.campaignTitle}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              }
            </li>
          )
        })}
      </ol>
    </div>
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
