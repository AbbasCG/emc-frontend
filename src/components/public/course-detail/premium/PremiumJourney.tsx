import { motion } from 'framer-motion'
import { Award, BookOpen, CalendarDays, ClipboardCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { JourneyStep as JourneyStepData } from '@/utils/programJourneySteps'

const ICONS: Record<JourneyStepData['key'], typeof CalendarDays> = {
  before: CalendarDays,
  during: BookOpen,
  complete: ClipboardCheck,
  certificate: Award,
}

type Props = { steps: JourneyStepData[] }

/** «رحلة التعلم»: the steps come from buildJourneySteps (worded for a workshop, a course or a path). */
export default function PremiumJourney({ steps: input }: Props) {
  const { t, i18n } = useTranslation()
  // the steps are translated now: English and Dutch read left to right
  const dir = /^(en|nl)/iu.test(i18n?.language ?? '') ? 'ltr' : 'rtl'
  const title = t('programJourney.title')
  const steps = input.map((step, index) => ({
    ...step,
    number: index + 1,
    icon: ICONS[step.key],
    isOrange: step.tone === 'orange',
  }))

  return (
    <section aria-label={title} dir={dir} data-testid="program-journey">
      <h2 className="mb-4 flex items-center gap-2.5 font-display text-sm font-black tracking-tight text-deepBlue">
        <span className="h-4 w-1 rounded-full bg-customBlue" aria-hidden />
        {title}
      </h2>

      {/* Desktop: horizontal 4-step */}
      <div className={cn('hidden sm:grid sm:gap-3', steps.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4')}>
        {steps.map((step, i) => (
          <motion.div
            key={step.key}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.07, duration: 0.36, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative flex flex-col items-center text-center"
          >
            {/* Connector line between steps */}
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className="pointer-events-none absolute top-6 left-0 block h-px w-full translate-x-[calc(-50%+1.5rem)] bg-gradient-to-l from-transparent via-customBlue/22 to-transparent"
              />
            )}

            {/* Numbered icon circle */}
            <div
              className={cn(
                'relative z-10 flex h-12 w-12 items-center justify-center rounded-full border',
                step.isOrange
                  ? 'border-customOrange/25 bg-customOrange/[0.10] text-ember'
                  : 'border-customBlue/25 bg-customBlue/[0.10] text-customBlue',
              )}
            >
              <step.icon className="h-5 w-5" />
              <span
                className={cn(
                  'absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full font-latin text-[9px] font-black tabular-nums text-white',
                  step.isOrange ? 'bg-customOrange' : 'bg-customBlue',
                )}
              >
                {step.number}
              </span>
            </div>

            <p className="mt-3 text-[12.5px] font-black text-deepBlue">{step.phase}</p>
            <p className="mt-1 px-1 text-[10.5px] leading-[1.6] text-muted-500">{step.desc}</p>
          </motion.div>
        ))}
      </div>

      {/* Mobile: vertical compact list */}
      <div className="flex flex-col gap-2.5 sm:hidden">
        {steps.map((step) => (
          <div
            key={step.key}
            className={cn(
              'flex items-start gap-3 rounded-xl border p-3',
              step.isOrange
                ? 'border-customOrange/14 bg-gradient-to-l from-customOrange/[0.06] to-white'
                : 'border-customBlue/14 bg-gradient-to-l from-customBlue/[0.06] to-white',
            )}
          >
            <div
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-latin text-xs font-black tabular-nums',
                step.isOrange
                  ? 'border-customOrange/30 bg-white text-customOrange'
                  : 'border-customBlue/30 bg-white text-customBlue',
              )}
            >
              {step.number}
            </div>
            <div className="text-right">
              <p className="text-xs font-black text-deepBlue">{step.phase}</p>
              <p className="mt-0.5 text-[11px] leading-[1.6] text-muted-500">{step.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
