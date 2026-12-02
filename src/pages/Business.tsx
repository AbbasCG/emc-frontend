import { useTranslation } from 'react-i18next'
import PublicSeo from '@/components/public/PublicSeo'
import BusinessInquiryForm from '@/components/business/BusinessInquiryForm'
import { useLanguage } from '@/i18n/useLanguage'
import { toLatinDigits } from '@/utils/publicDetailFormat'

const AUDIENCE_KEYS = ['company', 'university', 'government'] as const

export default function Business() {
  const { t } = useTranslation()
  const { dir } = useLanguage()

  const audiences = AUDIENCE_KEYS.map((id) => ({
    id,
    title: t(`businessPage.audiences.${id}.title`),
    body: t(`businessPage.audiences.${id}.body`),
  }))

  const rawSlots = t('businessPage.productSlots', { returnObjects: true })
  const productSlots: string[] = Array.isArray(rawSlots) ? (rawSlots as string[]) : []

  return (
    <main dir={dir} className="bg-white text-foreground">
      <PublicSeo
        title={t('businessPage.seoTitle')}
        description={t('businessPage.seoDesc')}
        path="/business"
      />

      <header className="emc-depth pt-28">
        <div className="mx-auto w-full max-w-5xl px-4 pb-16 text-start sm:px-6">
          <p className="text-xs font-black tracking-[0.18em] text-ice">{t('businessPage.eyebrow')}</p>
          <h1 className="mt-4 font-display text-3xl font-black leading-[1.15] text-white sm:text-5xl">
            {t('businessPage.title')}
          </h1>
          <p className="mt-5 max-w-2xl text-base font-semibold leading-9 text-ice sm:text-lg">
            {t('businessPage.subtitle')}
          </p>
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <section aria-labelledby="business-audiences" className="pt-16 sm:pt-20">
          <h2
            id="business-audiences"
            className="emc-title-arc text-start font-display text-2xl font-black text-navy sm:text-3xl"
          >
            {t('businessPage.audiencesTitle')}
          </h2>

          <ul className="mt-10">
            {audiences.map((audience, index) => (
              <li key={audience.id} className="emc-row py-7 sm:py-8">
                <div className="flex flex-col gap-2 pe-1 ps-4 text-start sm:flex-row sm:items-baseline sm:gap-8">
                  <span
                    aria-hidden
                    className="font-latin text-sm font-black tabular-nums text-customBlue sm:w-12"
                    dir="ltr"
                  >
                    {toLatinDigits(index + 1)}
                  </span>
                  <div className="sm:flex-1">
                    <h3 className="font-display text-xl font-black text-navy sm:text-2xl">
                      {audience.title}
                    </h3>
                    <p className="mt-3 max-w-2xl text-sm font-semibold leading-8 text-ink-500 sm:text-base">
                      {audience.body}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="business-products" className="pt-16 sm:pt-20">
          <h2
            id="business-products"
            className="emc-title-arc text-start font-display text-2xl font-black text-navy sm:text-3xl"
          >
            {t('businessPage.productsTitle')}
          </h2>
          <p className="mt-6 max-w-2xl text-start text-sm font-semibold leading-8 text-ink-500">
            {t('businessPage.productsIntro')}
          </p>

          <ul className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {productSlots.map((slot, idx) => (
              <li key={idx + 1} className="border-t border-line py-6 text-start">
                <span
                  aria-hidden
                  className="font-latin text-xs font-black tabular-nums text-customBlue"
                  dir="ltr"
                >
                  {toLatinDigits(idx + 1)}
                </span>
                <h3 className="mt-2 text-base font-black text-navy">{slot}</h3>
                <p className="mt-2 text-xs font-bold text-ink-400">{t('businessPage.cataloguePendingNote')}</p>
              </li>
            ))}
          </ul>
        </section>

        <div aria-hidden className="emc-hairline mt-16 sm:mt-20" />

        <section aria-labelledby="business-inquiry" className="py-16 sm:py-20">
          <div className="text-start">
            <h2
              id="business-inquiry"
              className="emc-title-arc font-display text-2xl font-black text-navy sm:text-3xl"
            >
              {t('businessPage.inquiryTitle')}
            </h2>
            <p className="mt-6 max-w-2xl text-sm font-semibold leading-8 text-ink-500 sm:text-base">
              {t('businessPage.inquiryIntro')}
            </p>
          </div>

          <div className="mt-10 max-w-xl">
            <BusinessInquiryForm />
          </div>
        </section>
      </div>
    </main>
  )
}
