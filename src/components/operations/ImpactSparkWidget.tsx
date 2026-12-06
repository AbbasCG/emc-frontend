import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Sparkles, X } from 'lucide-react'
import { usePageAccess } from '@/contexts/PageAccessContext'
import { useMediaQuery } from '@/hooks/useMediaQuery'

/**
 * «ومضة الأثر» — أيقونة عائمة تُخرج كل فترة جملة خاطفة من سياسة التقدير
 * والمكافآت (نقاط أثر EMC)، وتقود بنقرة إلى صفحة النقاط. الهدف: تذكير الفريق
 * والمتطوعين باستمرار أن كل مساهمة تُحسب — دون إزعاج: الومضة تظهر ثوانٍ ثم
 * تنسحب، ويمكن كتمها للجلسة كاملة.
 */

const SPARKS = [
  // ── من سياسة التقدير والمكافآت ──
  'كل مساهمة تُحسب، وكل أثر يُقدَّر.',
  '1,000 نقطة أثر = 10 يورو رصيداً تعليمياً داخل EMC.',
  'سنة كاملة من العطاء = عضوية سديم VIP مجاناً.',
  'المدة تثبت الاستمرارية، والأداء يثبت الاستحقاق.',
  'حضورك لاجتماع اليوم يضيف 50 نقطة إلى رصيدك.',
  'أفضل متطوع في الإدارة يكسب 1,000 نقطة كل شهر.',
  'متطوع الشهر على مستوى المركز: 2,000 نقطة.',
  'فكرتك إذا نفّذتها قد تساوي حتى 1,000 نقطة.',
  'إدارة معسكر ناجح = 1,000 نقطة دفعة واحدة.',
  'رائد أثر EMC ليس الأطول بقاءً، بل الأعمق أثراً.',
  'نقاطك التراكمية لا تنقص عند الاستبدال — سجل أثرك محفوظ.',
  'رحلتك هنا: مساهمة، فتقدير، فتعلم، فخبرة، ففرصة.',
  // ── مكتبة العطاء وترك الأثر ──
  'العلم يزكو بالإنفاق — علّم غيرك ما تعلمته اليوم.',
  'جدّد نيتك: العمل نفسه، والأجر يتضاعف بالنية.',
  'أثرك الحقيقي ما يبقى بعد انصرافك من الاجتماع.',
  'من دلّ على خير فله مثل أجر فاعله.',
  'ساعة صادقة في خدمة متعلم خير من شهر بلا أثر.',
  'الأيادي التي تبني غيرها لا تُنسى.',
  'خيركم من تعلم العلم وعلمه.',
  'ازرع اليوم مهارة في زميل، تحصد غداً فريقاً كاملاً.',
  'العطاء لا ينقص الرصيد — يضاعفه في ميزان آخر.',
  'المتطوع القوي يصنع متطوعين أقوى.',
  'لا تحقرن من المعروف شيئاً — ولو مهمة صغيرة أتقنتها.',
  'التعليم صدقة جارية: كل من ينتفع بعلمك فأنت شريك في أجره.',
  'ابدأ بنية، واستمر بإتقان، واختم بأثر.',
] as const

const MUTE_KEY = 'emc_impact_spark_muted'
const SHOW_AFTER_MS = 6_000     // أول ومضة بعد استقرار الصفحة
const VISIBLE_MS = 8_000        // مدة بقاء الومضة
const INTERVAL_MS = 45_000      // بين الومضات

export default function ImpactSparkWidget() {
  const { pathname } = useLocation()
  // The button is a shortcut to the page, so it follows the same backend
  // page-access manifest as the sidebar link: shown only to users who may
  // actually open /dashboard/operations/impact-points, never a link the route
  // guard would bounce.
  const { canAccessKey } = usePageAccess()
  const canOpenPage = canAccessKey('operations.impact_points')
  const shouldReduce = useReducedMotion()
  const [sparkIndex, setSparkIndex] = useState<number | null>(null)
  const [muted, setMuted] = useState(() => {
    try {
      return sessionStorage.getItem(MUTE_KEY) === '1'
    } catch {
      return false
    }
  })
  const counter = useRef(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  // Phone (< sm): the bubble never pops by itself (it would cover the page and the assistant button); it opens only on a tap on the
  // spark button, upward, and closes on the next tap or a tap outside. sm+ keeps the timed sparks.
  const autoSparks = useMediaQuery('(min-width: 640px)', true)

  // دورة الومضات: تظهر، تبقى ثوانيَ، تنسحب — ما لم تُكتم.
  useEffect(() => {
    if (muted || !canOpenPage || !autoSparks) return
    // بذرة عشوائية داخل الأثر لا أثناء render (قاعدة نقاء المكوّنات).
    if (counter.current === -1) counter.current = Math.floor(Math.random() * SPARKS.length)
    let hideTimer: number | undefined
    const show = () => {
      counter.current = (counter.current + 1) % SPARKS.length
      setSparkIndex(counter.current)
      hideTimer = window.setTimeout(() => setSparkIndex(null), VISIBLE_MS)
    }
    const first = window.setTimeout(show, SHOW_AFTER_MS)
    const loop = window.setInterval(show, INTERVAL_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(loop)
      if (hideTimer) window.clearTimeout(hideTimer)
    }
  }, [muted, canOpenPage, autoSparks])

  // Phone: the tapped bubble closes on a tap anywhere outside the widget.
  const tapOpen = !autoSparks && sparkIndex != null
  useEffect(() => {
    if (!tapOpen) return
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) setSparkIndex(null)
    }
    document.addEventListener('pointerdown', onDown)

    return () => document.removeEventListener('pointerdown', onDown)
  }, [tapOpen])
  // crossing the sm line closes whatever bubble is open (adjusted during render, not in an effect)
  const [sparkMode, setSparkMode] = useState(autoSparks)
  if (sparkMode !== autoSparks) {
    setSparkMode(autoSparks)
    setSparkIndex(null)
  }

  if (!canOpenPage) return null

  // على صفحة النقاط نفسها لا معنى للومضة.
  if (pathname.startsWith('/dashboard/operations/impact-points')) return null

  /** Phone: the spark button toggles the bubble instead of navigating (the bubble's own text links to the page). */
  function onSparkTap(e: MouseEvent<HTMLAnchorElement>) {
    if (autoSparks) return
    e.preventDefault()
    if (sparkIndex != null) {
      setSparkIndex(null)
      return
    }
    if (counter.current === -1) counter.current = Math.floor(Math.random() * SPARKS.length)
    counter.current = (counter.current + 1) % SPARKS.length
    setSparkIndex(counter.current)
  }

  function mute() {
    setSparkIndex(null)
    // on a phone the X only closes the tapped bubble: nothing pops by itself there, so there is nothing to mute
    if (!autoSparks) return
    setMuted(true)
    try {
      sessionStorage.setItem(MUTE_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  return (
    <div ref={rootRef} dir="rtl" className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+0.625rem)] start-3 z-40 flex items-end gap-3 sm:bottom-5 sm:start-5">
      {/* الزر العائم */}
      <Link
        to="/dashboard/operations/impact-points"
        aria-label="نقاط أثر EMC — كل مساهمة تُحسب"
        aria-expanded={autoSparks ? undefined : sparkIndex != null}
        onClick={onSparkTap}
        className="group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-customOrange text-white transition-colors hover:bg-ember"
      >
        {!shouldReduce && !muted && (
          <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-customOrange/30" style={{ animationDuration: '3s' }} />
        )}
        <Sparkles size={20} aria-hidden className="relative transition-transform duration-300 group-hover:scale-110" />
      </Link>

      {/* الومضة */}
      <AnimatePresence>
        {sparkIndex != null && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
            data-testid="impact-spark-bubble"
            className="absolute bottom-[calc(100%+0.5rem)] start-0 w-max max-w-[min(16rem,calc(100vw-6.5rem))] rounded-2xl rounded-es-md border border-line bg-white p-3.5 pe-8 shadow-lg ring-1 ring-deepBlue/[0.04] sm:relative sm:bottom-auto sm:start-auto sm:w-auto sm:max-w-xs sm:shadow-none"
          >
            <button
              type="button"
              onClick={mute}
              aria-label={autoSparks ? 'إخفاء ومضات الأثر لهذه الجلسة' : 'إغلاق'}
              className="absolute end-2 top-2 rounded-lg p-1 text-ink-300 transition hover:text-ink-500"
            >
              <X size={13} />
            </button>
            <p className="text-[10px] font-black tracking-[0.14em] text-customOrange">نقاط أثر EMC</p>
            <Link to="/dashboard/operations/impact-points" className="mt-1 block">
              <p className="text-[13px] font-bold leading-6 text-deepBlue transition-colors hover:text-customBlue">
                {SPARKS[sparkIndex]}
              </p>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
