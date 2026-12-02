import { useTranslation } from 'react-i18next'
import PublicSeo from '@/components/public/PublicSeo'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import FellowshipStages from '@/components/fellowship/FellowshipStages'
import FellowshipApplicationForm from '@/components/fellowship/FellowshipApplicationForm'
import { useLanguage } from '@/i18n/useLanguage'
import { toLatinDigits } from '@/utils/publicDetailFormat'

type Specialisation = { id: string; name: string }

const FIRST_COHORT_SPECIALISATIONS: Specialisation[] = []

function FirstCohortSpecialisations({ title }: { title: string }) {
  if (FIRST_COHORT_SPECIALISATIONS.length === 0) return null

  return (
    <section className="mt-20 text-start">
      <h2 className="font-display text-2xl font-black text-navy sm:text-3xl">
        {title}
      </h2>
      <ul className="mt-8 border-t border-line">
        {FIRST_COHORT_SPECIALISATIONS.map((item) => (
          <li key={item.id} className="emc-row px-1 py-6">
            <p className="font-display text-lg font-black leading-snug text-navy">{item.name}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

type FoundingPrice = { amount: number; currencyLabel: string }
const FOUNDING_PRICE = null as FoundingPrice | null

export default function Fellowship() {
  const { t } = useTranslation()
  const { dir } = useLanguage()

  const acceptedGroups = [
    { key: 'graduates', title: t('fellowshipPage.groups.graduates.title'), note: t('fellowshipPage.groups.graduates.note') },
    { key: 'engineers', title: t('fellowshipPage.groups.engineers.title') },
    { key: 'researchers', title: t('fellowshipPage.groups.researchers.title') },
  ]

  return (
    <main dir={dir} className="bg-white pb-24">
      <PublicSeo
        title={t('fellowshipPage.seoTitle')}
        description={t('fellowshipPage.seoDesc')}
        path="/fellowship"
      />

      <header className="emc-dawn pt-28">
        <div className="mx-auto w-full max-w-5xl px-4 pb-16 text-start sm:px-6">
          <p className="text-xs font-black tracking-[0.18em] text-ice">{t('fellowshipPage.eyebrow')}</p>

          <h1 className="mt-5 font-display text-3xl font-black leading-tight text-white sm:text-4xl lg:text-[2.75rem]">
            {t('fellowshipPage.title')}
          </h1>

          <p className="mt-6 max-w-2xl text-base font-semibold leading-8 text-ice">
            {t('fellowshipPage.subtitle', { weeks: toLatinDigits(16) })}
          </p>

          <a
            href="#fellowship-apply"
            className="emc-focus-ring mt-9 inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange text-base font-black text-white transition duration-250 ease-emc hover:brightness-[1.03] sm:w-auto sm:px-10"
          >
            {t('fellowshipPage.applyCta')}
            <ArrowLeftIcon size={18} />
          </a>
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
        <section className="pt-16 text-start">
          <div aria-hidden className="emc-tricolor" />

          <h2 className="mt-8 font-display text-2xl font-black text-navy sm:text-3xl">{t('fellowshipPage.diffTitle')}</h2>

          <p className="mt-5 max-w-3xl font-display text-xl font-black leading-relaxed text-navy sm:text-2xl">
            {t('fellowshipPage.diffLead')}
          </p>

          <FellowshipStages />
        </section>

        <section className="mt-20 text-start">
          <div aria-hidden className="emc-hairline" />

          <h2 className="mt-9 font-display text-2xl font-black text-navy sm:text-3xl">{t('fellowshipPage.whoTitle')}</h2>

          <p className="mt-4 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
            {t('fellowshipPage.whoIntro')}
          </p>

          <ul className="mt-8 border-t border-line">
            {acceptedGroups.map((group) => (
              <li key={group.key} className="emc-row px-1 py-6">
                <p className="font-display text-lg font-black leading-snug text-navy">
                  {group.title}
                </p>
                {group.note ?
                  <p className="mt-2 text-sm font-bold text-ocean">{group.note}</p>
                : null}
              </li>
            ))}
          </ul>

          <p className="mt-8 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
            {t('fellowshipPage.commitmentPrefix')}{' '}
            <span className="font-black text-navy">
              {t('fellowshipPage.commitmentHours', { hours: toLatinDigits('12–15') })}
            </span>
            .
          </p>
        </section>

        <FirstCohortSpecialisations title={t('fellowshipPage.cohortSpecsTitle')} />

        <section className="mt-20 text-start">
          <div aria-hidden className="emc-hairline" />

          <h2 className="mt-9 font-display text-2xl font-black text-navy sm:text-3xl">{t('fellowshipPage.demoDayTitle')}</h2>

          <p className="mt-5 max-w-3xl text-sm font-semibold leading-8 text-ink-500">
            {t('fellowshipPage.demoDayP1')}
          </p>

          <p className="mt-5 max-w-3xl text-sm font-semibold leading-8 text-ink-500">
            {t('fellowshipPage.demoDayP2')}
          </p>
        </section>

        <section className="mt-20 text-start">
          <div aria-hidden className="emc-hairline" />

          <p className="mt-9 text-xs font-black tracking-[0.18em] text-ocean">{t('fellowshipPage.ethicsEyebrow')}</p>

          <p className="mt-4 max-w-3xl font-display text-xl font-black leading-relaxed text-navy sm:text-2xl">
            {t('fellowshipPage.ethicsStatement')}
          </p>

          <div aria-hidden className="emc-rule-orange" />
        </section>

        {FOUNDING_PRICE ?
          <section className="mt-20 text-start">
            <div aria-hidden className="emc-hairline" />
            <h2 className="mt-9 text-sm font-black text-ink-400">{t('fellowshipPage.foundingPriceTitle')}</h2>
            <p className="emc-stat-num mt-3 text-3xl sm:text-4xl">
              {`${toLatinDigits(FOUNDING_PRICE.amount)} ${FOUNDING_PRICE.currencyLabel}`}
            </p>
            <p className="mt-3 text-sm font-semibold text-ink-500">{t('fellowshipPage.sponsoredSeatsNote')}</p>
          </section>
        : null}

        <section id="fellowship-apply" className="mt-20 scroll-mt-28 text-start">
          <div aria-hidden className="emc-hairline" />

          <h2 className="mt-9 font-display text-2xl font-black text-navy sm:text-3xl">{t('fellowshipPage.applyTitle')}</h2>

          <p className="mt-4 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
            {t('fellowshipPage.applyDesc')}
          </p>

          <FellowshipApplicationForm />
        </section>
      </div>
    </main>
  )
}
