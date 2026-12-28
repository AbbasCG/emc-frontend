import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'

const REASON_KEYS = ['depth', 'mentors', 'lms', 'certs'] as const

/**
 * The Why EMC reasons as an embedded block. HomeEcosystemBento renders this
 * inside the same section as the LMS/platform capabilities, so the homepage
 * has one merged LMS + Why EMC passage instead of two adjacent sections.
 */
export default function HomeWhyBand() {
  const { t } = useTranslation()

  const reasons = REASON_KEYS.map((key) => ({
    key,
    title: t(`home.whyBand.reasons.${key}.title`),
    sub: t(`home.whyBand.reasons.${key}.sub`),
  }))

  return (
    <div className="mt-14 border-t border-white/10 pt-10">
      <h3 className="text-start font-display text-2xl font-black text-white sm:text-3xl">
        {t('home.whyBand.title')}
      </h3>

      <div className="mt-8 grid lg:grid-cols-4">
        {reasons.map((reason, index) => (
          <motion.div
            key={reason.key}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.5, delay: index * 0.08, ease: [0.22, 0.61, 0.36, 1] }}
            className={`py-6 text-start lg:py-2 ${
              index > 0
                ? 'border-t border-white/10 lg:border-s lg:border-t-0 lg:border-white/15 lg:ps-8'
                : ''
            } ${index < reasons.length - 1 ? 'lg:pe-8' : ''}`}
          >
            <h4 className="font-display text-xl font-black leading-snug text-white sm:text-2xl">
              {reason.title}
            </h4>
            <p className="mt-3 text-sm font-semibold leading-7 text-ice/75">{reason.sub}</p>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
