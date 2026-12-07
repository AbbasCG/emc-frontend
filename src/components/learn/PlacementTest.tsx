
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import {
  trackFunnelEvent,
  type FunnelEventProps,
} from '@/lib/funnelEvents'
import {
  questions,
  recommend,
  type PlacementAnswers,
  type PlacementResult,
} from '@/data/placement'
import { toLatinDigits } from '@/utils/publicDetailFormat'

const trackPlacement = trackFunnelEvent as (
  name: string,
  props?: FunnelEventProps,
) => void

function sendResultByEmail(
  _email: string,
  _result: PlacementResult,
): void {
  // Intentionally not wired until an approved endpoint exists.
}

export default function PlacementTest() {
  const { t, i18n } = useTranslation()

  const isRTL = i18n.language.startsWith('ar')
  const textAlign = isRTL ? 'text-right' : 'text-left'

  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<PlacementAnswers>({})
  const [result, setResult] = useState<PlacementResult | null>(null)
  const [email, setEmail] = useState('')

  const question = questions[step]
  const total = questions.length
  const isLastQuestion = step === total - 1
  const currentAnswer = answers[question.id]

  const questionKey = `learn.placement.questions.${question.id}`

  function handleSelect(value: string) {
    if (Object.keys(answers).length === 0) {
      trackPlacement('placement_test_start')
    }

    setAnswers({ ...answers, [question.id]: value })
  }

  function handleNext() {
    if (!currentAnswer) return

    if (!isLastQuestion) {
      setStep(step + 1)
      return
    }

    const outcome = recommend(answers)
    setResult(outcome)

    trackPlacement('placement_test_complete', {
      recommended_level: outcome.level,
      recommended_product: outcome.cta.href,
    })
  }

  function handleBack() {
    if (step > 0) setStep(step - 1)
  }

  function handleRestart() {
    setAnswers({})
    setResult(null)
    setStep(0)
    setEmail('')
  }

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!result) return

    sendResultByEmail(email, result)
  }

  return (
    <section
      id="placement"
      dir={isRTL ? 'rtl' : 'ltr'}
      className={`mt-16 scroll-mt-28 ${textAlign}`}
    >
      <h2 className="font-display text-2xl font-black text-navy sm:text-3xl">
        {t('learn.placement.heading')}
      </h2>

      <p className="mt-3 max-w-2xl text-sm font-semibold leading-8 text-ink-500">
        {t('learn.placement.description')}
      </p>

      <div aria-hidden className="emc-hairline mt-8" />

      {result === null ? (
        <div className="mt-8 max-w-2xl">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-xs font-black text-ocean">
              {t('learn.placement.progress', {
                current: toLatinDigits(step + 1),
                total: toLatinDigits(total),
              })}
            </p>

            <p className="text-xs font-bold text-ink-400">
              {t(`${questionKey}.name`)}
            </p>
          </div>

          <div
            aria-hidden
            className="mt-3 h-0.5 w-full bg-line"
          >
            <div
              className="h-0.5 bg-ocean transition-all duration-250 ease-emc"
              style={{
                width: `${((step + 1) / total) * 100}%`,
              }}
            />
          </div>

          <fieldset className="mt-7">
            <legend className="font-display text-lg font-black leading-snug text-navy">
              {t(`${questionKey}.title`)}
            </legend>

            <div className="mt-5 grid gap-3">
              {question.options.map((option) => {
                const id = `placement-${question.id}-${option.value}`
                const checked = currentAnswer === option.value

                return (
                  <label
                    key={option.value}
                    htmlFor={id}
                    className={[
                      'flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 text-sm font-bold transition duration-250 ease-emc',
                      checked
                        ? 'border-customBlue bg-brand-50 text-navy'
                        : 'border-line bg-white text-ink-500 hover:border-ice hover:bg-paper',
                    ].join(' ')}
                  >
                    <input
                      id={id}
                      type="radio"
                      name={`placement-${question.id}`}
                      value={option.value}
                      checked={checked}
                      onChange={() => handleSelect(option.value)}
                      className="emc-focus-ring h-4 w-4 shrink-0 accent-customBlue"
                    />

                    <span>
                      {t(`${questionKey}.options.${option.value}`)}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleNext}
              disabled={!currentAnswer}
              className="emc-focus-ring inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy px-8 text-sm font-black text-white transition duration-250 ease-emc hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              {isLastQuestion
                ? t('learn.placement.showResult')
                : t('learn.placement.next')}

              <ArrowLeftIcon
                size={16}
                className={isRTL ? '' : 'rotate-180'}
              />
            </button>

            {step > 0 && (
              <button
                type="button"
                onClick={handleBack}
                className="emc-focus-ring inline-flex h-12 w-full items-center justify-center rounded-xl border border-line px-8 text-sm font-black text-ink-500 transition duration-250 ease-emc hover:border-ice hover:text-navy sm:w-auto"
              >
                {t('learn.placement.previous')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-8 max-w-2xl" role="status" aria-live="polite">
          <p className="font-latin text-[11px] font-black tracking-[0.18em] text-ocean">
            {toLatinDigits(result.level)}
          </p>

          <h3 className="mt-2 font-display text-2xl font-black leading-snug text-navy">
            {t(`learn.placement.results.${result.level}.title`)}
          </h3>

          <p className="mt-3 text-sm font-semibold leading-8 text-ink-500">
            {t(`learn.placement.results.${result.level}.reason`)}
          </p>

          <Link
            to={result.cta.href}
            className="emc-focus-ring mt-7 inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-customOrange text-base font-black text-white transition duration-250 ease-emc hover:brightness-[1.03] sm:w-auto sm:px-10"
          >
            {t(`learn.placement.results.${result.level}.cta`)}

            <ArrowLeftIcon
              size={18}
              className={isRTL ? '' : 'rotate-180'}
            />
          </Link>

          <div className="mt-6">
            <button
              type="button"
              onClick={handleRestart}
              className="emc-cta-line emc-focus-ring text-sm"
            >
              {t('learn.placement.restart')}

              <ArrowLeftIcon
                size={14}
                className={isRTL ? '' : 'rotate-180'}
              />
            </button>
          </div>

          <div aria-hidden className="emc-hairline mt-10" />

          <form onSubmit={handleEmailSubmit} className="mt-8">
            <label
              htmlFor="placement-email"
              className="block text-sm font-black text-navy"
            >
              {t('learn.placement.email.heading')}
            </label>

            <p className="mt-1 text-xs font-bold text-ink-400">
              {t('learn.placement.email.description')}
            </p>

            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input
                id="placement-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                dir="ltr"
                className="emc-focus-ring h-12 w-full rounded-xl border border-line bg-white px-4 text-left text-sm font-bold text-navy outline-none transition duration-250 ease-emc placeholder:font-semibold placeholder:text-ink-300 focus:border-customBlue sm:max-w-sm"
              />

              <button
                type="submit"
                disabled={email.trim() === ''}
                className="emc-focus-ring inline-flex h-12 shrink-0 items-center justify-center rounded-xl border border-navy px-6 text-sm font-black text-navy transition duration-250 ease-emc hover:bg-navy hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t('learn.placement.email.submit')}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
