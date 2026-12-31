import { Outlet, useLocation } from 'react-router'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import Footer from './Footer'
import Navbar from './Navbar'
import QuickJoinModal from './enrollment/QuickJoinModal'
import MobileBottomNav from './navigation/MobileBottomNav'
import { useLanguage } from '@/i18n/useLanguage'
import { isTranslatedPublicPath } from '@/utils/translatedPublicRoutes'

export default function Layout() {
  const { t } = useTranslation()
  // The shell (navbar, footer, bottom nav) follows the chosen language; the page inside follows it only when it is
  // translated. Any other page is Arabic text and stays rtl in every language.
  const { lang, dir } = useLanguage()
  const { pathname } = useLocation()
  const pageIsTranslated = isTranslatedPublicPath(pathname)
  return (
    <motion.div
      className="relative min-h-screen overflow-x-hidden bg-white font-sans text-deepBlue antialiased pb-16 sm:pb-0"
      dir={dir}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      {/* Ambient brand atmosphere subtle, fixed; sits beneath all content */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-b from-emcBg via-white to-white"
      />
      <div
        aria-hidden
        className="pointer-events-none fixed -top-32 right-[-12rem] -z-10 h-[34rem] w-[34rem] rounded-full bg-customBlue/[0.07] blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none fixed bottom-[-10rem] left-[-12rem] -z-10 h-[28rem] w-[28rem] rounded-full bg-customOrange/[0.06] blur-[110px]"
      />

      {/* Signature page-edge spine fixed on the inline-start edge, behind content */}
      <div
        aria-hidden
        className="emc-spine pointer-events-none fixed inset-y-0 -z-10 hidden w-1 md:block"
        style={{ insetInlineStart: 0 }}
      />

      <a
        href="#main-content"
        className="sr-only sr-only-focusable emc-focus-ring rounded-lg bg-deepBlue px-4 py-2 text-sm font-black text-white ring-2 ring-customOrange"
      >
        {t('layout.skipToContent')}
      </a>
      <Navbar />
      <main
        id="main-content"
        tabIndex={-1}
        dir={pageIsTranslated ? dir : 'rtl'}
        lang={pageIsTranslated ? lang : 'ar'}
        className="relative outline-none"
      >
        <Outlet />
      </main>
      <Footer />

      {/* Mobile-first bottom navigation bar */}
      <MobileBottomNav />

      {/* In-context join+enroll one host for every public enroll CTA; the modal
          body chunk loads only when a guest actually records an enroll intent. */}
      <QuickJoinModal />
    </motion.div>
  )
}
