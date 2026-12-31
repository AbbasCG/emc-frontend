import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Gauge, Minus, Plus, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import { useCookieConsentOptional } from '@/contexts/useCookieConsent'
import { isDashboardShellPath } from '@/layouts/dashboardLayoutConstants'

const MUTE_KEY = 'emc_assessment_spark_muted'
const STATE_KEY = 'emc_assessment_spark_widget_v1'
const SHOW_AFTER_MS = 9_000
const VISIBLE_MS = 9_000
const INTERVAL_MS = 50_000
const EDGE_MARGIN = 12
const TOP_RESERVE = 76 // never slide under the fixed public header

type WidgetState = { x: number | null; y: number | null; minimized: boolean }

function readWidgetState(): WidgetState {
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (!raw) return { x: null, y: null, minimized: false }
    const parsed = JSON.parse(raw) as Partial<WidgetState>
    return {
      x: typeof parsed.x === 'number' ? parsed.x : null,
      y: typeof parsed.y === 'number' ? parsed.y : null,
      minimized: parsed.minimized === true,
    }
  } catch {
    return { x: null, y: null, minimized: false }
  }
}

function writeWidgetState(state: WidgetState) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
}

/** env(safe-area-inset-bottom) in px, probed once per call (cheap, drag-time only). */
function safeAreaBottom(): number {
  try {
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)'
    document.body.appendChild(probe)
    const value = parseFloat(getComputedStyle(probe).paddingBottom) || 0
    probe.remove()
    return value
  } catch {
    return 0
  }
}

/**
 * The floating «اختبر مستواك» pill.
 *
 * - Draggable by touch/mouse (pointer events); on release it snaps to the
 *   nearest side edge. Position + minimized state persist in localStorage.
 * - Minimizes to an icon; while the cookie banner (or its preferences) is up
 *   it shrinks to the icon and lifts above the banner, then returns as the
 *   full capsule after the visitor chooses.
 * - Default anchor clears the mobile bottom nav and the mobile enroll bar,
 *   and dragging is clamped so it cannot rest over them or under the header.
 * - Never inside the dashboard shell (/dashboard, /ai, /calendar, /documents):
 *   the staff «مساعد» launcher owns that corner there and must not be crowded.
 */
export default function AssessmentSparkWidget() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const { pathname } = useLocation()
  const shouldReduce = useReducedMotion()
  const cookieConsent = useCookieConsentOptional()
  const cookieSurfaceOpen = Boolean(cookieConsent?.bannerVisible || cookieConsent?.preferencesOpen)

  const [hookIndex, setHookIndex] = useState<number | null>(null)
  const [muted, setMuted] = useState(() => {
    try {
      return sessionStorage.getItem(MUTE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [widget, setWidget] = useState<WidgetState>(readWidgetState)
  const [dragging, setDragging] = useState(false)
  const [bannerHeight, setBannerHeight] = useState(0)
  const counter = useRef(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    width: number
    height: number
    moved: boolean
  } | null>(null)
  const suppressClickRef = useRef(false)
  /** Removes the window listeners of the press in progress. */
  const releasePressRef = useRef<(() => void) | null>(null)
  useEffect(() => () => releasePressRef.current?.(), [])

  const minimized = widget.minimized || cookieSurfaceOpen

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

  // Measure the cookie banner so the shrunken icon can lift clear of it.
  useEffect(() => {
    if (!cookieSurfaceOpen) return
    const banner = document.getElementById('emc-cookie-banner')
    if (!banner) return
    const measure = () => setBannerHeight(banner.getBoundingClientRect().height)
    const frame = window.requestAnimationFrame(measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(frame)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(banner)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [cookieSurfaceOpen])

  // Keep a saved position inside the viewport when the window changes size.
  useEffect(() => {
    function onResize() {
      setWidget((prev) => {
        if (prev.x == null || prev.y == null) return prev
        const rect = rootRef.current?.getBoundingClientRect()
        const width = rect?.width ?? 48
        const height = rect?.height ?? 48
        const clamped = clampPosition(prev.x, prev.y, width, height)
        return clamped.x === prev.x && clamped.y === prev.y ? prev : { ...prev, ...clamped }
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  function clampPosition(x: number, y: number, width: number, height: number) {
    // Below lg the bottom band belongs to the mobile nav / enroll bar.
    const bottomReserve = (window.innerWidth < 1024 ? 92 : 16) + safeAreaBottom()
    return {
      x: Math.min(Math.max(x, EDGE_MARGIN), Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN)),
      y: Math.min(
        Math.max(y, TOP_RESERVE),
        Math.max(TOP_RESERVE, window.innerHeight - height - bottomReserve),
      ),
    }
  }

  // Not on the assessment itself, the volunteer wizard (its sticky «السابق / التالي»
  // bar sits where the pill rests on a phone), or anywhere in the dashboard shell,
  // where the staff assistant launcher owns the floating corner.
  if (
    pathname.startsWith('/ai-level') ||
    pathname.startsWith('/volunteer/apply') ||
    isDashboardShellPath(pathname)
  ) {
    return null
  }

  function mute() {
    setHookIndex(null)
    setMuted(true)
    try {
      sessionStorage.setItem(MUTE_KEY, '1')
    } catch {
      /* ignore */
    }
  }

  function setMinimized(next: boolean) {
    setWidget((prev) => {
      const updated = { ...prev, minimized: next }
      writeWidgetState(updated)
      return updated
    })
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    // The main button / first finger only: a right click can end without a pointerup.
    if (!e.isPrimary || e.button !== 0) return
    if ((e.target as HTMLElement).closest('[data-no-drag]')) return
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    }
    // The press is followed on the window, NOT captured yet: capturing here would send a plain mouse click to this
    // wrapper instead of the link. The window also sees a fast drag, or a release, that has already left the pill.
    releasePressRef.current?.()
    window.addEventListener('pointermove', moveDrag)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    releasePressRef.current = () => {
      window.removeEventListener('pointermove', moveDrag)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
      releasePressRef.current = null
    }
  }

  function moveDrag(e: PointerEvent) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    // The button was released where no pointerup reached the page: never keep following a free mouse.
    if (e.buttons === 0) {
      endDrag(e)
      return
    }
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) < 6) return
    if (!drag.moved) {
      drag.moved = true
      setDragging(true)
      // A real drag: from here the pointer belongs to the pill.
      try {
        rootRef.current?.setPointerCapture(e.pointerId)
      } catch {
        /* the pointer is already gone; the window listeners still end the drag */
      }
    }
    const next = clampPosition(drag.originX + dx, drag.originY + dy, drag.width, drag.height)
    setWidget((prev) => ({ ...prev, x: next.x, y: next.y }))
  }

  function endDrag(e: PointerEvent) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null
    releasePressRef.current?.()
    setDragging(false)
    if (!drag.moved) return
    suppressClickRef.current = true
    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 0)
    // Snap to the nearest side edge, keep the height, remember it.
    setWidget((prev) => {
      if (prev.x == null || prev.y == null) return prev
      const snappedX =
        prev.x + drag.width / 2 < window.innerWidth / 2
          ? EDGE_MARGIN
          : Math.max(EDGE_MARGIN, window.innerWidth - drag.width - EDGE_MARGIN)
      const updated = { ...prev, x: snappedX }
      writeWidgetState(updated)
      return updated
    })
  }

  const hasPosition = widget.x != null && widget.y != null
  // While the cookie surface is up, lift a bottom-resting pill above the banner.
  const liftedY =
    hasPosition && cookieSurfaceOpen && bannerHeight > 0
      ? Math.min(widget.y as number, Math.max(TOP_RESERVE, window.innerHeight - bannerHeight - 60))
      : widget.y
  const snappedSide: 'left' | 'right' = hasPosition
    ? (widget.x as number) + 24 < window.innerWidth / 2
      ? 'left'
      : 'right'
    : dir === 'rtl'
      ? 'right'
      : 'left'

  return (
    <div
      ref={rootRef}
      dir={dir}
      onPointerDown={onPointerDown}
      onClickCapture={(e) => {
        if (suppressClickRef.current) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      style={
        hasPosition
          ? { left: widget.x as number, top: liftedY as number }
          : cookieSurfaceOpen && bannerHeight > 0
            ? { bottom: bannerHeight + EDGE_MARGIN }
            : undefined
      }
      className={[
        'fixed z-50 flex touch-none select-none items-end',
        dragging ? 'cursor-grabbing' : 'cursor-grab',
        !dragging && !shouldReduce ? 'transition-[left,top,bottom] duration-300 ease-emc-out' : '',
        hasPosition
          ? ''
          : 'bottom-[calc(env(safe-area-inset-bottom,0px)+5.75rem)] start-3.5 lg:bottom-6 lg:start-5',
      ].join(' ')}
    >
      <div className="relative flex items-center">
        <Link
          to="/ai-level"
          draggable={false}
          aria-label={t('assessmentSpark.ariaOpen')}
          title={t('assessmentSpark.dragHint')}
          className={[
            'group relative inline-flex h-12 items-center justify-center rounded-full border border-white/20 bg-deepBlue text-white shadow-xl shadow-deepBlue/30 ring-2 ring-white/90 transition-colors duration-200 hover:bg-customBlue',
            minimized ? 'w-12 px-0' : 'gap-2 px-3.5 sm:px-4',
          ].join(' ')}
        >
          {!shouldReduce && !muted && !minimized && (
            <span
              aria-hidden
              className="pointer-events-none absolute -inset-0.5 animate-ping rounded-full bg-customOrange/30"
              style={{ animationDuration: '3.2s' }}
            />
          )}
          <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-customOrange text-white shadow-xs">
            <Gauge size={16} aria-hidden className="transition-transform duration-300 group-hover:scale-110" />
          </span>
          {!minimized && (
            <span className="relative whitespace-nowrap text-xs font-black tracking-tight">
              {t('assessmentSpark.buttonLabel')}
            </span>
          )}
        </Link>

        {minimized && !cookieSurfaceOpen ? (
          <button
            type="button"
            data-no-drag
            onClick={() => setMinimized(false)}
            aria-label={t('assessmentSpark.expand')}
            className="absolute -top-1.5 end-[-0.375rem] grid h-5 w-5 place-items-center rounded-full bg-customOrange text-white ring-2 ring-white transition hover:bg-ember"
          >
            <Plus size={12} strokeWidth={3} aria-hidden />
          </button>
        ) : null}
        {!minimized ? (
          <button
            type="button"
            data-no-drag
            onClick={() => setMinimized(true)}
            aria-label={t('assessmentSpark.minimize')}
            className="absolute -top-1.5 end-[-0.375rem] grid h-5 w-5 place-items-center rounded-full bg-white text-deepBlue ring-1 ring-line transition hover:text-customBlue"
          >
            <Minus size={12} strokeWidth={3} aria-hidden />
          </button>
        ) : null}
      </div>

      {/* High-contrast notification bubble, above the pill; hidden while
          minimized, dragging, or the cookie surface is up. */}
      <AnimatePresence>
        {!minimized && !dragging && hookIndex != null && hooks[hookIndex] && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className={[
              'absolute bottom-full mb-2.5 w-[15.5rem] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-white/15 bg-deepBlue p-4 pe-9 text-start text-white shadow-2xl shadow-deepBlue/35 ring-1 ring-customOrange/40 sm:w-80',
              snappedSide === 'right' ? 'end-0' : 'start-0',
            ].join(' ')}
          >
            <button
              type="button"
              data-no-drag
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
            <Link to="/ai-level" draggable={false} className="mt-2 block group/link">
              <p className="text-[13px] font-bold leading-relaxed text-white/95 group-hover/link:text-amber-200 transition-colors">
                {hooks[hookIndex]}
              </p>
              <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-black text-customOrange group-hover/link:text-white transition-colors">
                <span>{t('assessmentSpark.cta')}</span>
                <ArrowLeftIcon size={12} className={dir === 'ltr' ? 'rotate-180' : undefined} />
              </span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
