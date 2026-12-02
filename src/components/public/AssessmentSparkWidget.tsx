import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Gauge, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'

const MUTE_KEY = 'emc_assessment_spark_muted'
const SHOW_AFTER_MS = 9_000
const VISIBLE_MS = 9_000
const INTERVAL_MS = 50_000

export default function AssessmentSparkWidget() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const { pathname } = useLocation()
  const shouldReduce = useReducedMotion()
  const [hookIndex, setHookIndex] = useState<number | null>(null)
  const [muted, setMuted] = useState(() => {
    try {
      return sessionStorage.getItem(MUTE_KEY) === '1'
    } catch {
      return false
    }
  })
  const counter = useRef(-1)

  const rawHooks = t('assessmentSpark.hooks', { returnObjects: true })
  const hooks: string[] = Array.isArray(rawHooks) ? (rawHooks as string[]) : []
  const hooksCount = hooks.length || 1

  useEffect(() => {
    if (muted) return
    if (counter.current === -1) counter.current = 0
    let hideTimer: number | undefined
    const show = () => {
      counter.current = (counter.current + 1) % hooksCount
      setHookIndex(counter.current)
      hideTimer = window.setTimeout(() => setHookIndex(null), VISIBLE_MS)
    }
    const first = window.setTimeout(show, SHOW_AFTER_MS)
    const loop = window.setInterval(show, INTERVAL_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(loop)
      if (hideTimer) window.clearTimeout(hideTimer)
    }
  }, [muted, hooksCount])

  // Not on the assessment itself, the dashboards, or the volunteer wizard: its sticky «السابق / التالي» bar sits exactly where the
  // floating pill is on a phone, and the pill (z-50) would take the tap and leave the form.
  if (pathname.startsWith('/ai-level') || pathname.startsWith('/dashboard') || pathname.startsWith('/volunteer/apply')) return null

  function mute() {
    setHookIndex(null)
    setMuted(true)
    try {
      sessionStorage.setItem(MUTE_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      dir={dir}
      className="fixed bottom-[5.25rem] start-3.5 z-50 flex items-end gap-2.5 sm:bottom-6 sm:start-5 pointer-events-none"
    >
      {/* Floating high-contrast trigger pill/button — always above MobileBottomNav */}
      <Link
        to="/ai-level"
        aria-label={t('assessmentSpark.ariaOpen')}
        className="pointer-events-auto group relative inline-flex h-12 items-center gap-2 rounded-full border border-white/20 bg-deepBlue px-3.5 sm:px-4 text-white shadow-xl shadow-deepBlue/30 ring-2 ring-white/90 transition-all duration-200 hover:bg-customBlue hover:scale-[1.03] active:scale-[0.98]"
      >
        {!shouldReduce && !muted && (
          <span
            aria-hidden
            className="pointer-events-none absolute -inset-0.5 animate-ping rounded-full bg-customOrange/30"
            style={{ animationDuration: '3.2s' }}
          />
        )}
        <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-customOrange text-white shadow-xs">
          <Gauge size={16} aria-hidden className="transition-transform duration-300 group-hover:scale-110" />
        </span>
        <span className="relative whitespace-nowrap text-xs font-black tracking-tight">
          {t('assessmentSpark.buttonLabel')}
        </span>
      </Link>

      {/* High-contrast notification bubble */}
      <AnimatePresence>
        {hookIndex != null && hooks[hookIndex] && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className="pointer-events-auto relative max-w-[15.5rem] sm:max-w-xs rounded-2xl border border-white/15 bg-deepBlue p-4 pe-9 text-start text-white shadow-2xl shadow-deepBlue/35 ring-1 ring-customOrange/40"
          >
            <button
              type="button"
              onClick={mute}
              aria-label={t('assessmentSpark.ariaDismiss')}
              className="absolute end-2 top-2 rounded-lg p-1 text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <X size={14} />
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-customOrange/20 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
              <Sparkles size={11} aria-hidden />
              {t('assessmentSpark.badge')}
            </span>
            <Link to="/ai-level" className="mt-2 block group/link">
              <p className="text-[13px] font-bold leading-relaxed text-white/95 group-hover/link:text-amber-200 transition-colors">
                {hooks[hookIndex]}
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-black text-customOrange group-hover/link:text-white transition-colors">
                <span>{t('assessmentSpark.cta')}</span>
                <ArrowLeftIcon size={12} />
              </span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
