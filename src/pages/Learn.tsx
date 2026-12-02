import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import PublicSeo from '@/components/public/PublicSeo'
import JourneyTimeline from '@/components/learn/JourneyTimeline'
import PlacementTest from '@/components/learn/PlacementTest'
import { OPEN_ENROLLMENT_LABEL } from '@/data/webSpec'
import { useLanguage } from '@/i18n/useLanguage'

export default function Learn() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) return
    const target = document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash])

  return (
    <main dir={dir} className="bg-white pb-24">
      <PublicSeo
        title={t('learnPage.seoTitle')}
        description={t('learnPage.seoDesc')}
        path="/learn"
      />

      <header className="border-b border-line bg-paper pt-28">
        <div className="mx-auto w-full max-w-6xl px-4 pb-14 text-start sm:px-6">
          <p className="emc-eyebrow">{t('learnPage.eyebrow')}</p>

          <h1 className="emc-title-arc mt-5 font-display text-3xl font-black leading-tight text-navy sm:text-4xl lg:text-[2.75rem]">
            {t('learnPage.title')}
          </h1>

          <p className="mt-6 max-w-2xl text-base font-semibold leading-8 text-ink-500">
            {t('learnPage.subtitle')}
          </p>

          <a
            href="#placement"
            className="emc-focus-ring mt-9 inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange text-base font-black text-white transition duration-250 ease-emc hover:brightness-[1.03] sm:w-auto sm:px-10"
          >
            {t('learnPage.cta')}
            <ArrowLeftIcon size={18} />
          </a>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <JourneyTimeline />

        <section className="mt-20 text-start">
          <div aria-hidden className="emc-tricolor" />

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-14">
            <h2 className="font-display text-2xl font-black leading-snug text-navy sm:text-3xl">
              {t('learnPage.entryTitle')}
            </h2>

            <div>
              <p className="text-sm font-semibold leading-8 text-ink-500">
                {t('learnPage.entryP1')}
              </p>
              <p className="mt-5 text-sm font-semibold leading-8 text-ink-500">
                {t('learnPage.entryP2')}
              </p>
            </div>
          </div>
        </section>

        <PlacementTest />

        <section className="mt-20 text-start">
          <div aria-hidden className="emc-hairline" />
          <p className="mt-9 max-w-3xl font-display text-xl font-black leading-relaxed text-navy sm:text-2xl">
            {t('learnPage.closingHeadline')}
          </p>
          <p className="mt-4 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
            {t('learnPage.closingNote', { status: OPEN_ENROLLMENT_LABEL })}
          </p>
        </section>
      </div>
    </main>
  )
}
