
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, HelpCircle } from 'lucide-react'
import SectionHeader from '@/components/sections/SectionHeader'
import { siteContact } from '@/data/publicPages'
import { cn } from '@/lib/utils'

export function ContactFaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0)
  const { t, i18n } = useTranslation()

  const FAQ_ITEMS = [
    {
      q: t('contactFaq.items.registration.question'),
      a: t('contactFaq.items.registration.answer'),
    },
    {
      q: t('contactFaq.items.contact.question'),
      a: t('contactFaq.items.contact.answer', {
        email: siteContact.email,
        supportEmail: siteContact.supportEmail,
      }),
    },
    {
      q: t('contactFaq.items.workshop.question'),
      a: t('contactFaq.items.workshop.answer'),
    },
    {
      q: t('contactFaq.items.refund.question'),
      a: (
        <>
          {t('contactFaq.items.refund.beforeLink')}{' '}
          <Link to="/refund-policy" className="font-bold text-customBlue hover:underline">
            {t('contactFaq.links.refundPolicy')}
          </Link>{' '}
          {t('contactFaq.items.refund.afterLink', {
            email: siteContact.email,
          })}
        </>
      ),
    },
    {
      q: t('contactFaq.items.certificate.question'),
      a: t('contactFaq.items.certificate.answer', {
        email: siteContact.email,
      }),
    },
    {
      q: t('contactFaq.items.privacy.question'),
      a: (
        <>
          {t('contactFaq.items.privacy.beforeLink')}{' '}
          <Link to="/privacy" className="font-bold text-customBlue hover:underline">
            {t('contactFaq.links.privacyPolicy')}
          </Link>{' '}
          {t('contactFaq.items.privacy.middleLink')}{' '}
          <Link to="/cookies" className="font-bold text-customBlue hover:underline">
            {t('contactFaq.links.cookiesPolicy')}
          </Link>
          {t('contactFaq.items.privacy.afterLink')}
        </>
      ),
    },
    {
      q: t('contactFaq.items.complaint.question'),
      a: (
        <>
          {t('contactFaq.items.complaint.beforeLink')}{' '}
          <Link to="/complaints" className="font-bold text-customBlue hover:underline">
            {t('contactFaq.links.complaints')}
          </Link>{' '}
          {t('contactFaq.items.complaint.afterLink', {
            email: siteContact.email,
            supportEmail: siteContact.supportEmail,
          })}
        </>
      ),
    },
    {
      q: t('contactFaq.items.mobile.question'),
      a: (
        <>
          {t('contactFaq.items.mobile.beforeLink')}{' '}
          <Link to="/accessibility" className="font-bold text-customBlue hover:underline">
            {t('contactFaq.links.accessibility')}
          </Link>
          {t('contactFaq.items.mobile.afterLink')}
        </>
      ),
    },
  ] as const

  return (
    <section
      id="faq"
      dir={i18n.dir()}
      className="scroll-mt-28 px-4 pb-20 sm:px-6 lg:px-8"
    >
      <div className="mx-auto max-w-7xl">
        <SectionHeader
          title={t('contactFaq.title')}
          description={t('contactFaq.description')}
        />

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, index) => {
            const open = openIndex === index

            return (
              <motion.div
                key={index}
                layout
                className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm ring-1 ring-slate-100"
              >
                <button
                  type="button"
                  id={`faq-btn-${index}`}
                  aria-expanded={open}
                  aria-controls={`faq-panel-${index}`}
                  onClick={() => setOpenIndex(open ? null : index)}
                  className="flex w-full items-start justify-between gap-4 px-5 py-4 text-start transition hover:bg-slate-50/80 sm:px-6 sm:py-5"
                >
                  <span className="flex min-w-0 items-start gap-3">
                    <HelpCircle
                      className="mt-0.5 h-5 w-5 shrink-0 text-customOrange"
                      aria-hidden
                    />
                    <span className="text-[15px] font-black leading-relaxed text-deepBlue">
                      {item.q}
                    </span>
                  </span>

                  <ChevronDown
                    className={cn(
                      'mt-1 h-5 w-5 shrink-0 text-slate-400 transition-transform duration-300',
                      open && 'rotate-180 text-customBlue',
                    )}
                    aria-hidden
                  />
                </button>

                <AnimatePresence initial={false}>
                  {open ? (
                    <motion.div
                      id={`faq-panel-${index}`}
                      role="region"
                      aria-labelledby={`faq-btn-${index}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
                    >
                      <div className="border-t border-slate-100 px-5 pb-5 pt-1 text-start sm:px-6 sm:pb-6">
                        <div className="text-sm font-medium leading-8 text-slate-600">
                          {item.a}
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </motion.div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
