
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { toLatinDigits } from '@/utils/publicDetailFormat'

/**
 * EMC-WEB-001 §4 — the five stations of the EMC journey, L0 to L4.
 */

const CAMPS_ENQUIRY_HREF = '/contact'

type Station = {
  id: string
  anchor?: string
  ctaHref: string
}

const levels: Station[] = [
  {
    id: 'L0',
    ctaHref: '/workshops',
  },
  {
    id: 'L1',
    anchor: 'camps',
    ctaHref: CAMPS_ENQUIRY_HREF,
  },
  {
    id: 'L2',
    ctaHref: '/courses',
  },
  {
    id: 'L3',
    ctaHref: '/learning-paths',
  },
  {
    id: 'L4',
    ctaHref: '/fellowship',
  },
]

export default function JourneyTimeline() {
  const { t, i18n } = useTranslation()

  const translate = (key: string) =>
    t(key, { lng: i18n.language })

  const isRTL = i18n.language.startsWith('ar')
  const textAlign = isRTL ? 'text-right' : 'text-left'

  return (
    <section
      aria-labelledby="journey-heading"
      className={`mt-16 ${textAlign}`}
    >
      <h2
        id="journey-heading"
        className="font-display text-2xl font-black text-navy sm:text-3xl"
      >
        {translate('learn.timeline.heading')}
      </h2>

      <p className="mt-3 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
        {translate('learn.timeline.description')}
      </p>

      <div aria-hidden className="emc-hairline mt-8" />

      <ol className="relative mt-10 lg:grid lg:grid-cols-5 lg:gap-0">
        {levels.map((station, index) => {
          const isLast = index === levels.length - 1
          const stationTranslation = `learn.timeline.stations.${station.id}`

          return (
            <li
              key={station.id}
              id={station.anchor}
              className={`relative scroll-mt-28 pb-10 ps-12 lg:pb-0 lg:pt-12 ${
                isRTL
                  ? 'text-right lg:pe-8 lg:ps-0'
                  : 'text-left lg:ps-8 lg:pe-0'
              }`}
            >
              {!isLast && (
                <span
                  aria-hidden
                  className="absolute bottom-0 start-[11px] top-7 w-0.5 bg-ocean/30 lg:-end-3 lg:bottom-auto lg:start-7 lg:top-[11px] lg:h-0.5 lg:w-auto"
                />
              )}

              <span
                aria-hidden
                className={[
                  'absolute start-0 top-0 flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-black tabular-nums',
                  isLast
                    ? 'border-customOrange bg-customOrange text-white'
                    : 'border-ocean bg-white text-ocean',
                ].join(' ')}
              >
                {toLatinDigits(index)}
              </span>

              <p className="font-latin text-[11px] font-black tracking-[0.18em] text-ocean">
                {station.id}
              </p>

              <h3 className="mt-1 font-display text-xl font-black leading-snug text-navy">
                {translate(`${stationTranslation}.name`)}
              </h3>

              <p className="mt-2 text-sm font-semibold leading-7 text-ink-500">
                {translate(`${stationTranslation}.sentence`)}
              </p>

              <p className="mt-2 text-xs font-bold leading-6 text-ink-400">
                {translate('learn.timeline.audienceLabel')} {translate(`${stationTranslation}.who`)}
              </p>

              <Link
                to={station.ctaHref}
                className="emc-cta-line emc-focus-ring mt-4 text-sm"
              >
                {translate(`${stationTranslation}.cta`)}
                <ArrowLeftIcon
                  size={14}
                  className={isRTL ? '' : 'rotate-180'}
                />
              </Link>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
