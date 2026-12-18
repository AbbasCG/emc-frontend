import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, CheckCircle2, Clock3, UserX } from 'lucide-react'
import type { OverviewFilter, OverviewIndicators as Indicators } from '@/api/marketingOverviewApi'
import type { Platform } from '@/api/marketingContentApi'
import { PlatformMark } from '../ContentBits'
import { cn } from '@/lib/utils'
import { countLabel, type CountForms } from '../contentDisplay'
import { indicatorHref, partsLabel, rateLabel } from './overviewModel'
import RegistrationsTile from './RegistrationsTile'

/**
 * The indicator row of «نظرة عامة», the manager's first screen: waiting for review, overdue (with its reasons), unassigned content
 * (each a real link to the planner filtered to exactly the counted pieces), the on-time publishing rate (with its bar) and ONE
 * registrations tile (the platform links' registrations). Both measures open «نتائج الحملات» (`resultsHref`, inside the overview's
 * campaign / platform) where the viewer may open it; the registrations tile is a plain sentence while `available: false`.
 */

type Base = { campaign?: number | null; platform?: Platform | null }

const DAYS: CountForms = { one: 'يوم', two: 'يومان', twoAcc: 'يومين', few: 'أيام', many: 'يومًا', masculine: true }

function Tile({ title, value, sub, href, icon, tone = 'neutral', label, extra, className, bar, opens = 'فتح القطع في المخطط' }: { title: string; value: ReactNode; sub?: ReactNode; href: string | null; icon: ReactNode; tone?: 'neutral' | 'danger' | 'brand'; label: string; extra?: ReactNode; className?: string; bar?: number | null; opens?: string }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-black text-ink-500">{title}</span>
        <span aria-hidden="true" className={cn('inline-flex h-8 w-8 items-center justify-center rounded-xl', tone === 'danger' ? 'bg-danger/10 text-danger' : tone === 'brand' ? 'bg-brand-50 text-brand-600' : 'bg-ink-50 text-ink-500')}>
          {icon}
        </span>
      </span>
      <span className={cn('mt-2 block font-latin text-3xl font-black leading-none', tone === 'danger' ? 'text-danger' : 'text-navy')}>{value}</span>
      {typeof bar === 'number' && (
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
          <span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.round(Math.min(1, Math.max(0, bar)) * 100)}%` }} />
        </span>
      )}
      {sub && <span className="mt-2 block text-[12px] font-bold leading-relaxed text-ink-600">{sub}</span>}
    </>
  )
  const cls = cn('block min-h-[124px] rounded-2xl bg-white p-4 ring-1 ring-ink-100', className)
  const name = `${label}${typeof sub === 'string' && sub ? ` — ${sub}` : ''}. ${opens}`

  // A second number of its own (e.g. «بانتظار مراجعتك») sits under the main link, never inside it.
  if (extra) {
    return (
      <div className={cls}>
        {href ?
          <Link to={href} aria-label={name} className="block rounded-xl emc-focus-ring">{body}</Link>
        : body}
        <div className="mt-2 border-t border-ink-100 pt-2">{extra}</div>
      </div>
    )
  }

  return href ?
      <Link to={href} aria-label={name} className={cn(cls, 'transition hover:ring-brand-200 hover:shadow-emc-xs emc-focus-ring')}>
        {body}
      </Link>
    : <div className={cls}>{body}</div>
}

function MaybeLink({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  if (!href) return <div>{children}</div>

  return (
    <Link to={href} aria-label={label} className="block rounded-xl emc-focus-ring">
      {children}
    </Link>
  )
}

/** «بانتظار مراجعتك»: what this viewer may review, its own number and its own link (reviewer_queue=mine). */
function MineLink({ mine, href }: { mine: { count: number }; href: string | null }) {
  const body = (
    <>
      <span className="text-[12px] font-black text-ink-500">بانتظار مراجعتك</span>
      <span className="font-latin text-lg font-black text-brand-700">{mine.count}</span>
    </>
  )
  const cls = 'flex items-center justify-between gap-2 rounded-lg'

  return href ?
      <Link to={href} aria-label={`بانتظار مراجعتك: ${mine.count}. فتح القطع في المخطط`} className={cn(cls, 'hover:bg-brand-50 emc-focus-ring')}>{body}</Link>
    : <div className={cls}>{body}</div>
}

function SubLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) return <span>{children}</span>

  return (
    // A 36px tap target, the text itself unchanged.
    <Link to={href} className="inline-flex min-h-[36px] items-center rounded-md text-brand-700 underline-offset-2 hover:underline emc-focus-ring">
      {children}
    </Link>
  )
}

export default function OverviewIndicators({ indicators, base, resultsHref = null }: { indicators: Indicators; base: Base; resultsHref?: string | null }) {
  const href = (f: OverviewFilter | null) => indicatorHref(f, base)
  const { awaitingReview: review, overdue, unassigned, onTime, registrations } = indicators
  const overdueParts = partsLabel([
    ['المحتوى', overdue.byReason.content],
    ['التصميم', overdue.byReason.design],
    ['النشر', overdue.byReason.publish],
    ['الموعد المقترح', overdue.byReason.proposed],
  ])

  return (
    // The row fits the tiles shown: 5 with the team block (the last one full width on mobile), 4 without it (2 × 2 on mobile).
    <section aria-label="المؤشرات" className={cn('grid grid-cols-2 gap-3', unassigned ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
      <Tile
        title="بانتظار المراجعة"
        value={review.count}
        label={`بانتظار المراجعة: ${review.count}`}
        href={href(review.filter)}
        icon={<Clock3 size={16} />}
        tone="brand"
        sub={partsLabel([['نسخ بانتظار المراجعة', review.versions], ['منها يُنشر اليوم', review.publishingToday]]) || 'لا شيء بانتظار المراجعة'}
        extra={review.mine && <MineLink mine={review.mine} href={href(review.mine.filter)} />}
      />
      <Tile
        title="متأخرة"
        value={overdue.count}
        label={`متأخرة: ${overdue.count}`}
        href={href(overdue.filter)}
        icon={<AlertTriangle size={16} />}
        tone={overdue.count > 0 ? 'danger' : 'neutral'}
        sub={overdueParts || 'لا تأخير'}
      />
      {unassigned && (
        <div className="min-h-[124px] rounded-2xl bg-white p-4 ring-1 ring-ink-100">
          <MaybeLink href={href(unassigned.filter)} label={`محتوى غير مُسند: ${unassigned.count}. فتح القطع في المخطط`}>
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-black text-ink-500">محتوى غير مُسند</span>
              <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent-50 text-accent-900"><UserX size={16} /></span>
            </span>
            <span className="mt-2 block font-latin text-3xl font-black leading-none text-navy">{unassigned.count}</span>
          </MaybeLink>
          <ul className="mt-1 text-[12px] font-bold text-ink-600">
            {unassigned.contentOwner.count > 0 && <li><SubLink href={href(unassigned.contentOwner.filter)}>بلا مسؤول محتوى: {unassigned.contentOwner.count}</SubLink></li>}
            {unassigned.designer.count > 0 && <li><SubLink href={href(unassigned.designer.filter)}>بلا مصمم: {unassigned.designer.count}</SubLink></li>}
            {unassigned.platformOwner.count > 0 && (
              <li>
                <SubLink href={href(unassigned.platformOwner.filter)}>
                  منصات بلا مسؤول: {unassigned.platformOwner.count}
                </SubLink>
                {unassigned.platformOwner.platforms.length > 0 && (
                  <span className="ms-1 inline-flex flex-wrap gap-0.5 align-middle">
                    {unassigned.platformOwner.platforms.map((p) => <PlatformMark key={p} platform={p} className="size-4 rounded-[4px]" />)}
                  </span>
                )}
              </li>
            )}
            {unassigned.count === 0 && <li className="mt-1">كل القطع المفتوحة مُسندة</li>}
          </ul>
        </div>
      )}
      <Tile
        title="نسبة النشر في موعده"
        value={rateLabel(onTime.rate)}
        label={`نسبة النشر في موعده: ${rateLabel(onTime.rate)}`}
        href={resultsHref}
        opens="فتح نتائج الحملات"
        icon={<CheckCircle2 size={16} />}
        sub={onTime.published > 0 ? `في موعده: ${onTime.onTime} من ${onTime.published} · آخر ${countLabel(onTime.windowDays, DAYS, 'acc')}` : `لا نشر في آخر ${countLabel(onTime.windowDays, DAYS, 'acc')}`}
        bar={onTime.rate}
      />
      <RegistrationsTile registrations={registrations} href={resultsHref} platform={base.platform} className={unassigned ? 'col-span-2 lg:col-span-1' : undefined} />
    </section>
  )
}
