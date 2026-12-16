import { Link } from 'react-router'
import { Users } from 'lucide-react'
import type { OverviewRegistrations, RegistrationsCampaign, RegistrationsPeriod } from '@/api/marketingOverviewApi'
import type { Tally } from '@/api/marketingResultsApi'
import { formatRate } from '@/components/marketing/materialFormat'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'
import { cn } from '@/lib/utils'
import { campaignResultsHref } from '../results/resultsModel'
import { countLabel, NOUNS } from '../contentDisplay'

/**
 * The registrations block of «نظرة عامة»: registrations, attendance and attendance rate by platform for the overview's campaigns (the
 * same metrics core as Programs and Quality). Every campaign number opens «نتائج الحملة» with exactly the scope it was counted in (the
 * server's `results.query`, plus the overview's platform narrowing, highlighted there); the overall numbers open it too when a single
 * campaign is counted. Each campaign row is ONE link (one tab stop). Unavailable → one quiet sentence.
 */

const REGISTRATIONS_PENDING = 'تُربط بعد اكتمال مرحلة الروابط والتقارير'
const REGISTRATIONS_NONE = 'لا حملة مرتبطة ببرنامج في هذا النطاق، فلا تسجيلات تُعرض.'

/** Opening «نتائج الحملة» from the overview: closing the window comes back here (one step back). */
const FROM_OVERVIEW = { fromPlanner: true }

function Numbers({ t, href, label }: { t: Tally; href: string | null; label: string }) {
  const body = (
    <>
      <span className="font-latin text-lg font-black text-navy" dir="ltr">{formatEnglishCount(t.registrations)}</span>
      <span className="text-[12px] font-bold text-ink-500">مسجل</span>
      <span className="text-ink-300" aria-hidden="true">·</span>
      <span className="font-latin text-[13px] font-black text-navy" dir="ltr">{formatEnglishCount(t.attendees)}</span>
      <span className="text-[12px] font-bold text-ink-500">حاضر</span>
      <span className="text-ink-300" aria-hidden="true">·</span>
      <span className="font-latin text-[13px] font-black text-brand-700" dir="ltr">{formatRate(t.attendanceRate)}</span>
    </>
  )
  const cls = 'inline-flex flex-wrap items-baseline gap-x-1.5 rounded-lg'

  return href ?
      <Link to={href} state={FROM_OVERVIEW} aria-label={tallyLabel(label, t)} className={cn(cls, 'px-1 hover:bg-brand-50 emc-focus-ring')}>
        {body}
      </Link>
    : <span className={cls}>{body}</span>
}

function campaignHref(c: RegistrationsCampaign, platform: string | null): string {
  return campaignResultsHref(c.campaignId, '', { ...c.resultsQuery, platform })
}

const tallyLabel = (label: string, t: Tally) => `${label}: ${t.registrations} مسجل، ${t.attendees} حاضر. فتح نتائج الحملة`

export default function RegistrationsBlock({
  registrations: reg,
  onPeriod,
  className,
}: {
  registrations: OverviewRegistrations
  onPeriod: (period: RegistrationsPeriod) => void
  className?: string
}) {
  const shell = cn('col-span-2 rounded-2xl ring-1 ring-ink-100', className)

  if (!reg.available) {
    return (
      <div className={cn(shell, 'flex flex-wrap items-center gap-3 bg-ink-50 px-4 py-3')} role="note" aria-label="التسجيلات من روابط المنصات">
        <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-white text-ink-400 ring-1 ring-ink-100"><Users size={16} /></span>
        <span className="text-[13px] font-black text-ink-500">التسجيلات والحضور من روابط المنصات</span>
        <span className="text-[12px] font-bold text-ink-400">
          {reg.reason === 'links_phase_pending' || reg.reason === null ? REGISTRATIONS_PENDING : (reg.note ?? REGISTRATIONS_NONE)}
        </span>
      </div>
    )
  }

  const single = reg.campaigns.length === 1 ? reg.campaigns[0] : null
  // a platform narrowing answers that platform's row only: always show it; otherwise only the buckets with registrations (and the public page)
  const sources = reg.platform ? reg.bySource : reg.bySource.filter((s) => s.registrations > 0 || s.source === 'public')

  return (
    <section className={cn(shell, 'bg-white p-4')} aria-labelledby="overview-registrations-title" data-testid="overview-registrations">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Users size={16} /></span>
          <h2 id="overview-registrations-title" className="text-[13px] font-black text-ink-500">التسجيلات والحضور من روابط المنصات</h2>
        </span>
        <div role="group" aria-label="فترة التسجيلات" className="flex rounded-xl bg-ink-50 p-0.5 ring-1 ring-ink-100">
          {(['all', 'week'] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={reg.period === p}
              onClick={() => onPeriod(p)}
              className={cn('min-h-[32px] rounded-lg px-3 text-[12px] font-black emc-focus-ring', reg.period === p ? 'bg-white text-navy shadow-emc-xs' : 'text-ink-500 hover:text-navy')}
            >
              {p === 'all' ? 'كل الفترة' : 'الأسبوع المختار'}
            </button>
          ))}
        </div>
      </header>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Numbers t={reg.totals} href={single ? campaignHref(single, reg.platform) : null} label="كل الحملات" />
        <span className="text-[12px] font-bold text-ink-400">
          {countLabel(reg.programsCounted, NOUNS.program)} في {countLabel(reg.campaignsCounted, NOUNS.campaign, 'acc')}
          {reg.platform ? ' · منصة واحدة' : ''}
        </span>
      </div>

      {sources.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="حسب المصدر">
          {sources.map((s) => (
            <li key={s.source} className="rounded-full bg-ink-50 px-2.5 py-1 text-[12px] font-bold text-ink-600 ring-1 ring-ink-100" data-testid={`overview-source-${s.source}`}>
              {s.label}: <span className="font-latin font-black text-navy" dir="ltr">{formatEnglishCount(s.registrations)}</span>
            </li>
          ))}
        </ul>
      )}

      {reg.campaigns.length > 0 && (
        <ul className="mt-3 divide-y divide-ink-100 rounded-xl ring-1 ring-ink-100">
          {reg.campaigns.map((c) => (
            <li key={c.campaignId} data-testid={`overview-registrations-campaign-${c.campaignId}`}>
              {/* the whole row is one link (one tab stop): the title and the numbers open the same results */}
              <Link
                to={campaignHref(c, reg.platform)}
                state={FROM_OVERVIEW}
                aria-label={tallyLabel(c.title, c.totals)}
                className="group flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-brand-50 emc-focus-ring"
              >
                <span className="min-w-0">
                  <span className="text-[13px] font-black text-navy group-hover:underline">{c.title}</span>
                  {c.program?.title && c.program.title.trim() !== c.title.trim() && <span className="ms-2 text-[12px] font-bold text-ink-400">· {c.program.title}</span>}
                </span>
                <Numbers t={c.totals} href={null} label={c.title} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {reg.campaigns.length > 1 && <p className="mt-2 text-[12px] font-bold text-ink-400">افتح حملة لترى أرقامها حسب المنصة. البرنامج المشترك بين حملتين يُحسب مرة واحدة في الإجمالي.</p>}
    </section>
  )
}
