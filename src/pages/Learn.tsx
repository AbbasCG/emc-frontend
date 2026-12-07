
import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'

import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import PublicSeo from '@/components/public/PublicSeo'
import JourneyTimeline from '@/components/learn/JourneyTimeline'
import PlacementTest from '@/components/learn/PlacementTest'
import { OPEN_ENROLLMENT_LABEL } from '@/data/webSpec'

/**
 * /learn — EMC-WEB-001 §4, the orientation page.
 *
 * The single question this page answers is "where do I start?", and it answers it
 * twice: once as a map (the five stations, L0 to L4) and once as an instrument
 * (five questions that name one station for you). Everything else is removed.
 *
 * §1 — ONE primary decision on the screen: identify your starting point.
 */
export default function Learn() {
  const { hash } = useLocation()
  const { t, i18n } = useTranslation()

  const translate = (key: string) =>
    t(key, { lng: i18n.language })

  const isRTL = i18n.language.startsWith('ar')
  const textDir = isRTL ? 'rtl' : 'ltr'
  const textAlign = isRTL ? 'text-right' : 'text-left'

  // Anchor landings (/learn#camps from the placement result, /learn#placement
  // from the header). `ScrollToTop` resets the window on every pathname change,
  // so the fragment has to be honoured here, once this page has mounted.
  useEffect(() => {
    if (!hash) return

    const target = document.getElementById(hash.slice(1))

    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [hash])

  return (
    <main dir={textDir} className="bg-white pb-24">
      <PublicSeo
        title={translate('learn.seoTitle')}
        description={translate('learn.seoDescription')}
        path="/learn"
      />

      {/* Editorial header */}
      <header className="border-b border-line bg-paper pt-28">
        <div
          className={`mx-auto w-full max-w-6xl px-4 pb-14 sm:px-6 ${textAlign}`}
        >
          <p className="emc-eyebrow">
            {translate('learn.eyebrow')}
          </p>

          <h1 className="emc-title-arc mt-5 font-display text-3xl font-black leading-tight text-navy sm:text-4xl lg:text-[2.75rem]">
            {translate('learn.title')}
          </h1>

          <p className="mt-6 max-w-2xl text-base font-semibold leading-8 text-ink-500">
            {translate('learn.description')}
          </p>

          <a
            href="#placement"
            className="emc-focus-ring mt-9 inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange text-base font-black text-white transition duration-250 ease-emc hover:brightness-[1.03] sm:w-auto sm:px-10"
          >
            {translate('learn.startButton')}
            <ArrowLeftIcon
              size={18}
              className={isRTL ? '' : 'rotate-180'}
            />
          </a>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* The five learning stations */}
        <JourneyTimeline />

        {/* Entering at your own level */}
        <section className={`mt-20 ${textAlign}`}>
          <div aria-hidden className="emc-tricolor" />

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-14">
            <h2 className="font-display text-2xl font-black leading-snug text-navy sm:text-3xl">
              {translate('learn.independent.title')}
            </h2>

            <div>
              <p className="text-sm font-semibold leading-8 text-ink-500">
                {translate('learn.independent.paragraph1')}
              </p>

              <p className="mt-5 text-sm font-semibold leading-8 text-ink-500">
                {translate('learn.independent.paragraph2')}
              </p>
            </div>
          </div>
        </section>

        {/* Placement test */}
        <PlacementTest />

        {/* Closing line */}
        <section className={`mt-20 ${textAlign}`}>
          <div aria-hidden className="emc-hairline" />

          <p className="mt-9 max-w-3xl font-display text-xl font-black leading-relaxed text-navy sm:text-2xl">
            {translate('learn.closing.statement')}
          </p>

          <p className="mt-4 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
            {t('learn.closing.enrollmentStatus', {
              label: OPEN_ENROLLMENT_LABEL,
              lng: i18n.language,
            })}
          </p>
        </section>
      </div>
    </main>
  )
}
