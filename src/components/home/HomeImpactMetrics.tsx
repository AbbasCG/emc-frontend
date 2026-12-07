import { Fragment, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { Check } from 'lucide-react'

// أرقام معتمدة (V3) — لا تُعرض أي أرقام أخرى على الواجهات العامّة.
const metrics = [
  { raw: 20000, suffix: '+', key: 'beneficiaries' },
  { raw: 17000, suffix: '+', key: 'campParticipants' },
  { raw: 65, suffix: '+', key: 'countries' },
  { raw: null, suffix: '', key: 'programs' },
] as const

function Counter({ target, suffix }: { target: number; suffix: string }) {
  const [val, setVal] = useState(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const id = requestAnimationFrame(() => setVal(target))
      return () => cancelAnimationFrame(id)
    }

    const start = performance.now()
    const dur = 1400

    const id = setInterval(() => {
      const t = Math.min((performance.now() - start) / dur, 1)
      setVal(Math.round((1 - (1 - t) ** 3) * target))

      if (t >= 1) clearInterval(id)
    }, 20)

    return () => clearInterval(id)
  }, [target])

  return (
    <span className="tabular-nums" dir="ltr">
      {suffix}{val.toLocaleString('en-US')}
    </span>
  )
}

// Design Language 2.0 — one typographic line-up with large serif numbers.
export default function HomeImpactMetrics() {
  const { t, i18n } = useTranslation()
  const isRTL = i18n.dir() === 'rtl'

  return (
    <section
      dir={isRTL ? 'rtl' : 'ltr'}
      className="emc-dawn relative overflow-hidden px-4 py-20 sm:px-6 lg:px-10 lg:py-24"
    >
      {/* Subtle grid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-emc-grid bg-grid-32 opacity-[0.05]"
      />

      {/* Glows */}
      <div
        aria-hidden
        className={`pointer-events-none absolute -top-20 h-[28rem] w-[28rem] rounded-full bg-customBlue/[0.08] blur-[100px] ${
          isRTL ? '-right-40' : '-left-40'
        }`}
      />

      <div
        aria-hidden
        className={`animate-slow-pulse pointer-events-none absolute -bottom-32 h-[22rem] w-[22rem] rounded-full bg-customOrange/[0.07] blur-[100px] ${
          isRTL ? '-left-32' : '-right-32'
        }`}
      />

      <div className="relative mx-auto max-w-[1540px]">
        <div className="grid grid-cols-2 gap-x-4 gap-y-12 sm:flex sm:items-stretch sm:justify-between sm:gap-0">
          {metrics.map((m, i) => (
            <Fragment key={m.key}>
              {i > 0 && (
                <div
                  aria-hidden
                  className="hidden w-px self-stretch bg-white/15 sm:block"
                />
              )}

              <motion.div
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: 0.5,
                  delay: i * 0.08,
                  ease: [0.25, 0.46, 0.45, 0.94],
                }}
                className="text-center sm:flex-1 sm:px-6"
              >
                <p className="emc-stat-num font-display text-5xl text-white sm:text-6xl">
                  {m.raw !== null ? (
                    <Counter target={m.raw} suffix={m.suffix} />
                  ) : (
                    <Check
                      className="mx-auto h-[0.9em] w-[0.9em]"
                      strokeWidth={2.5}
                      aria-hidden
                    />
                  )}
                </p>

                <p className="mt-4 text-sm font-black text-ice sm:text-base">
                  {t(`homeImpactMetrics.metrics.${m.key}.label`)}
                </p>

                <p className="mt-1 text-xs font-semibold text-white/45">
                  {t(`homeImpactMetrics.metrics.${m.key}.sub`)}
                </p>
              </motion.div>
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  )
}