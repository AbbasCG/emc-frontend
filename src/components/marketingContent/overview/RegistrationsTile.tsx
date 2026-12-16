import { Link } from 'react-router'
import { Users } from 'lucide-react'
import type { OverviewRegistrations } from '@/api/marketingOverviewApi'
import { PLATFORM_LABELS, type Platform } from '@/api/marketingContentApi'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'
import { cn } from '@/lib/utils'
import { registrationSplit } from './overviewModel'

/**
 * «التسجيلات من روابط المنصات»: ONE indicator tile of «نظرة عامة» (the detail by platform and by campaign lives in «نتائج الحملات»).
 * The number is the registrations that came through a platform's registration link; the line under it adds what came through the
 * public program link or from an unknown source. `href` opens «نتائج الحملات» (null: the viewer may not open it, the tile is plain).
 * Unavailable → one quiet sentence, never numbers.
 */

const REGISTRATIONS_PENDING = 'تُربط بعد اكتمال مرحلة الروابط والتقارير'
const REGISTRATIONS_NONE = 'لا حملة مرتبطة ببرنامج في هذا النطاق.'

const TITLE = 'التسجيلات من روابط المنصات'

export default function RegistrationsTile({
  registrations: reg,
  href,
  platform = null,
  className,
}: {
  registrations: OverviewRegistrations
  href: string | null
  /** The overview's platform filter: the number is that platform's link only, and the public / unknown sources are not measured. */
  platform?: Platform | null
  className?: string
}) {
  const shell = cn('block min-h-[124px] rounded-2xl bg-white p-4 ring-1 ring-ink-100', className)
  const head = (
    <span className="flex items-center justify-between gap-2">
      <span className="text-[13px] font-black text-ink-500">{TITLE}</span>
      <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Users size={16} /></span>
    </span>
  )

  if (!reg.available) {
    return (
      <div className={cn(shell, 'bg-ink-50')} role="note" aria-label={TITLE} data-testid="overview-registrations">
        {head}
        <span className="mt-2 block text-[12px] font-bold text-ink-500">
          {reg.reason === 'links_phase_pending' || reg.reason === null ? REGISTRATIONS_PENDING : (reg.note ?? REGISTRATIONS_NONE)}
        </span>
      </div>
    )
  }

  const { platforms, others } = registrationSplit(reg)
  const sub =
    platform ? `من رابط ${PLATFORM_LABELS[platform]} فقط`
    : others > 0 ? `+ ${formatEnglishCount(others)} من الرابط العام وغير معروف` : 'لا تسجيلات من الرابط العام أو من مصدر غير معروف'
  const body = (
    <>
      {head}
      <span className="mt-2 block font-latin text-3xl font-black leading-none text-navy" dir="ltr">{formatEnglishCount(platforms)}</span>
      <span className="mt-2 block text-[12px] font-bold text-ink-500">{sub}</span>
    </>
  )

  return href ?
      <Link to={href} aria-label={`${TITLE}: ${platforms} — ${sub}. فتح نتائج الحملات`} className={cn(shell, 'transition hover:shadow-emc-xs hover:ring-brand-200 emc-focus-ring')} data-testid="overview-registrations">
        {body}
      </Link>
    : <div className={shell} data-testid="overview-registrations">{body}</div>
}
