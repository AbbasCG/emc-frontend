
import { useTranslation } from 'react-i18next'
import PublicSeo from '@/components/public/PublicSeo'
import BusinessInquiryForm from '@/components/business/BusinessInquiryForm'
import { toLatinDigits } from '@/utils/publicDetailFormat'

/**
 * EMC-WEB-001 §10 — /business, the institutional surface.
 *
 * Three audiences (شركات · جامعات · جهات حكومية) as editorial rows, six institutional
 * products as short entries, one inquiry form, one promise line.
 *
 * Two laws shape what is NOT here:
 *   • §11 — no price appears anywhere on this page. Institutional scope is quoted after
 *     a conversation; a listed number would be an invented one.
 *   • §11 — nothing unapproved is displayed. The official institutional catalogue has not
 *     been handed over, so the six products render as neutral structural slots (see
 *     INSTITUTIONAL_PRODUCTS) instead of invented names and marketing lines.
 *
 * Design Language 2.0: hairlines, numbering and typography carry the page — no bordered
 * cards, no shadows. The single orange control is the form's submit (§1).
 */

/** §10 — the three approved audiences. */
const AUDIENCES = [
  { id: 'company' },
  { id: 'university' },
  { id: 'government' },
] as const

/**
 * The official institutional catalogue (names · نطاق · مخرجات) has NOT been approved yet.
 * Until it is handed over, these six entries stay deliberately neutral: a number and a
 * structural label, nothing more. Do not write marketing copy here — replace each slot
 * with its approved name and one-line description when the catalogue arrives, and never
 * add a price (§11: institutional pricing is quoted, never listed).
 */
const INSTITUTIONAL_PRODUCTS = [
  { id: 1 },
  { id: 2 },
  { id: 3 },
  { id: 4 },
  { id: 5 },
  { id: 6 },
] as const

export default function Business() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language
  const isRTL = language.startsWith('ar')

  return (
    <main dir={isRTL ? 'rtl' : 'ltr'} className="bg-white text-foreground">
      <PublicSeo
        title={t('business.seo.title')}
        description={t('business.seo.description')}
        path="/business"
      />

      {/* ── Editorial header sea family only, no blend with the fire family (§1) ── */}
      <header className="emc-depth pt-28">
        <div className={`mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6 ${isRTL ? 'text-right' : 'text-left'}`}>
          <p className="text-xs font-black tracking-[0.18em] text-ice">
            {t('business.hero.eyebrow')}
          </p>
          <h1 className="mt-4 font-display text-3xl font-black leading-[1.15] text-white sm:text-5xl">
            {t('business.hero.title')}
          </h1>
          <p className={`mt-5 max-w-2xl text-base font-semibold leading-9 text-ice sm:text-lg ${isRTL ? '' : 'ml-auto'}`}>
            {t('business.hero.description')}
          </p>
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        {/* ── 1. الجهات التي نعمل معها editorial rows ── */}
        <section aria-labelledby="business-audiences" className="pt-16 sm:pt-20">
          <h2
            id="business-audiences"
            className={`emc-title-arc font-display text-2xl font-black text-navy sm:text-3xl ${isRTL ? 'text-right' : 'text-left'}`}
          >
            {t('business.audiences.title')}
          </h2>

          <ul className="mt-10">
            {AUDIENCES.map((audience, index) => (
              <li key={audience.id} className="emc-row py-7 sm:py-8">
                <div className={`flex flex-col gap-2 pe-1 ps-4 sm:flex-row sm:items-baseline sm:gap-8 ${isRTL ? 'text-right' : 'text-left'}`}>
                  <span
                    aria-hidden
                    className="font-latin text-sm font-black tabular-nums text-customBlue sm:w-12"
                    dir="ltr"
                  >
                    {toLatinDigits(index + 1)}
                  </span>
                  <div className="sm:flex-1">
                    <h3 className="font-display text-xl font-black text-navy sm:text-2xl">
                      {t(`business.audiences.items.${audience.id}.title`)}
                    </h3>
                    <p className={`mt-3 max-w-2xl text-sm font-semibold leading-8 text-ink-500 sm:text-base ${isRTL ? '' : 'ml-auto'}`}>
                      {t(`business.audiences.items.${audience.id}.description`)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* ── 2. البرامج المؤسسية six short entries, no prices ── */}
        <section aria-labelledby="business-products" className="pt-16 sm:pt-20">
          <h2
            id="business-products"
            className={`emc-title-arc font-display text-2xl font-black text-navy sm:text-3xl ${isRTL ? 'text-right' : 'text-left'}`}
          >
            {t('business.products.title')}
          </h2>
          <p className={`mt-6 max-w-2xl text-sm font-semibold leading-8 text-ink-500 ${isRTL ? 'text-right' : 'text-left ml-auto'}`}>
            {t('business.products.description')}
          </p>

          <ul className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {INSTITUTIONAL_PRODUCTS.map((product) => (
              <li key={product.id} className={`border-t border-line py-6 ${isRTL ? 'text-right' : 'text-left'}`}>
                <span
                  aria-hidden
                  className="font-latin text-xs font-black tabular-nums text-customBlue"
                  dir="ltr"
                >
                  {toLatinDigits(product.id)}
                </span>
                <h3 className="mt-2 text-base font-black text-navy">
                  {t(`business.products.items.${product.id}`)}
                </h3>
                {/* Approved name + one-line description land here never invented copy */}
                <p className="mt-2 text-xs font-bold text-ink-400">
                  {t('business.products.pendingNote')}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <div aria-hidden className="emc-hairline mt-16 sm:mt-20" />

        {/* ── 3. طلب التواصل ── */}
        <section aria-labelledby="business-inquiry" className="py-16 sm:py-20">
          <div className={isRTL ? 'text-right' : 'text-left'}>
            <h2
              id="business-inquiry"
              className="emc-title-arc font-display text-2xl font-black text-navy sm:text-3xl"
            >
              {t('business.inquiry.title')}
            </h2>
            <p className={`mt-6 max-w-2xl text-sm font-semibold leading-8 text-ink-500 sm:text-base ${isRTL ? '' : 'ml-auto'}`}>
              {t('business.inquiry.description')}{' '}
              {t('business.inquiry.replyPromise')}.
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
