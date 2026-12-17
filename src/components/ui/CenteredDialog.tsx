import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { X } from 'lucide-react'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { GuardContext, hasNestedLayer, isTopModal, lockBodyScroll, registerOpenModal, type Guard, type GuardApi } from './modalGuard'
import { cn } from '@/lib/utils'

/**
 * The platform's ONE window shell for details and forms. Every "details" or "edit" window opens centered on the
 * screen through this component; nothing slides in from the screen edge any more (navigation drawers excepted).
 *
 *  - Desktop (640px and up): centered, as wide as its `size`, at most 94% of the viewport tall, the body scrolling
 *    inside it under a sticky header that always shows the close button.
 *  - Mobile (under 640px): almost the whole screen (a small margin keeps it readable as a window), one column,
 *    the body scrolling inside, the close button always in the header.
 *  - Keyboard: focus is trapped, Escape closes, and focus returns to the control that opened it.
 *  - The page behind does not scroll while it is open (a counted lock, so stacked windows restore it once).
 *  - Layers: windows stack (registerOpenModal); only the TOP one answers Escape, and a native <dialog>
 *    (ConfirmDialog) or anything marked `data-nested-overlay` (NestedLayer) owns Escape and clicks while it is open,
 *    so one key press or one click never closes two layers.
 *  - It never closes by accident: while a child reports that it is submitting (busy) every close path is ignored,
 *    and while a child reports unsaved input (dirty) a confirmation is asked first (useModalGuard).
 *  - Reduced motion: no scale / slide, an instant fade.
 *
 * `onClose` is the request to close; this component decides whether to honour it.
 */

const SIZES = {
  sm: 'sm:w-[min(92vw,28rem)]',
  md: 'sm:w-[min(92vw,40rem)]',
  lg: 'sm:w-[min(92vw,64rem)]',
  xl: 'sm:w-[min(92vw,85rem)]',
} as const

export type CenteredDialogSize = keyof typeof SIZES

const FIRST_FIELD =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface CenteredDialogProps {
  open: boolean
  /** A request to close (X, Escape, the backdrop, a footer «إلغاء»); refused while busy, confirmed first while dirty. */
  onClose: () => void
  /** The visible heading; it also names the dialog (aria-labelledby). */
  title: ReactNode
  /** A short label above the title (the kind of record: «مهمة تشغيل», «طلب مالي»). */
  eyebrow?: ReactNode
  subtitle?: ReactNode
  /** Shown at the header's start, before the title (an avatar or an icon tile). */
  leading?: ReactNode
  /** Shown under the title inside the sticky header (status pills, tabs, a quick status bar). */
  headerExtra?: ReactNode
  /** Extra header buttons, placed just before the close button. */
  headerActions?: ReactNode
  /** Width on screens 640px and up: sm 28rem, md 40rem, lg 64rem, xl 85rem (never wider than 92vw). */
  size?: CenteredDialogSize
  /** Force the busy state from the parent (a child can also set it with useModalGuard). */
  busy?: boolean
  /** Force the unsaved-input state from the parent. */
  dirty?: boolean
  /** Told whenever the window's combined state (its own props + every child guard) changes: a routed window uses it to hold browser Back while there is unsaved input. */
  onGuardChange?: (state: { busy: boolean; dirty: boolean }) => void
  dirtyTitle?: string
  dirtyMessage?: string
  /** Where focus goes when it closes; defaults to whatever was focused when it opened. */
  returnFocusTo?: HTMLElement | null | (() => HTMLElement | null)
  /** The footer, or a function of the window's own close request: a «إلغاء» there asks the same questions (busy / unsaved input) as X, Escape and the backdrop. */
  footer?: ReactNode | ((requestClose: () => void) => ReactNode)
  /** Test hook / analytics label for the panel. */
  testId?: string
  /** Extra classes for the body (for example `bg-white`, or `scrollbar-hide`). */
  bodyClassName?: string
  /** Makes the scrolling body a keyboard stop (Tab, or a click on its text) so the arrow / Page keys scroll it, which a window whose first field is a text box otherwise cannot do. */
  bodyFocusable?: boolean
  /** When this value changes (another record shown in the same window) the body scrolls back to its top. */
  scrollResetKey?: string | number
  /** false: the body does not scroll itself; its child lays itself out (a form with its own sticky footer). Default true. */
  scrollBody?: boolean
  /**
   * One height whatever the content (a window with tabs keeps its size when the tab changes): 94% of the viewport from the small
   * breakpoint up; the body scrolls inside and the header (title, close button) stays put. Mobile is almost full screen either way.
   */
  fixedHeight?: boolean
  /**
   * A short header on a phone (below 640px): tighter padding, the eyebrow hidden, the title on one truncated line (its full text in
   * `title` for a tooltip); unchanged from the small breakpoint up. For windows with a lot above the body (a card with tabs).
   */
  compactMobileHeader?: boolean
  /**
   * Centre the window between the content area's real edges, not the viewport's: from lg up the dashboard sidebar's width
   * (`--emc-sidebar-inset`, index.css) is left out on the right, and the window never grows wider than what remains. Responds to
   * the viewport width by CSS alone. Opt-in; other windows stay centred on the viewport.
   */
  centerInContent?: boolean
  /** Accessible name of the close button. */
  closeLabel?: string
  /** Where focus starts: the first control of the body (default) or the window itself (a read-only view). */
  initialFocus?: 'body' | 'panel'
  /** An element id that describes the dialog (aria-describedby). */
  describedBy?: string
  children: ReactNode
}

export function CenteredDialog({
  open,
  onClose,
  title,
  eyebrow,
  subtitle,
  leading,
  headerExtra,
  headerActions,
  size = 'lg',
  busy = false,
  dirty = false,
  onGuardChange,
  dirtyTitle = 'تجاهل التغييرات؟',
  dirtyMessage = 'لديك إدخال لم يُحفظ. إن أغلقت النافذة الآن سيضيع.',
  returnFocusTo,
  footer,
  testId,
  bodyClassName,
  bodyFocusable,
  scrollResetKey,
  scrollBody = true,
  fixedHeight = false,
  compactMobileHeader = false,
  centerInContent = false,
  closeLabel = 'إغلاق النافذة',
  initialFocus = 'body',
  describedBy,
  children,
}: CenteredDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const reduce = useReducedMotion()
  const [guards, setGuards] = useState<Record<string, Guard>>({})
  const [confirming, setConfirming] = useState(false)
  const openerRef = useRef<HTMLElement | null>(null)
  const stackId = useRef(Symbol('centered-dialog'))
  const bodyRef = useRef<HTMLDivElement>(null)

  // Open windows stack: only the top-most one answers Escape (the registration is made before the key listener below).
  useEffect(() => {
    if (!open) return

    return registerOpenModal(stackId.current)
  }, [open])

  const api = useMemo<GuardApi>(
    () => ({
      set: (key, g) => setGuards((cur) => ((cur[key]?.busy ?? false) === (g.busy ?? false) && (cur[key]?.dirty ?? false) === (g.dirty ?? false) ? cur : { ...cur, [key]: { busy: g.busy ?? false, dirty: g.dirty ?? false } })),
      clear: (key) =>
        setGuards((cur) => {
          if (!(key in cur)) return cur
          const { [key]: _gone, ...rest } = cur
          void _gone

          return rest
        }),
    }),
    [],
  )

  const isBusy = busy || Object.values(guards).some((g) => g.busy)
  const isDirty = dirty || Object.values(guards).some((g) => g.dirty)
  const onGuardChangeRef = useRef(onGuardChange)
  useEffect(() => {
    onGuardChangeRef.current = onGuardChange
  })
  useEffect(() => {
    onGuardChangeRef.current?.({ busy: isBusy, dirty: isDirty })
  }, [isBusy, isDirty])

  // Remember what opened the window (before focus moves into it).
  useEffect(() => {
    if (open) openerRef.current = (document.activeElement as HTMLElement | null) ?? null
  }, [open])

  const requestClose = useCallback(() => {
    if (isBusy) return
    if (isDirty) {
      setConfirming(true)

      return
    }
    onClose()
  }, [isBusy, isDirty, onClose])

  useFocusTrap(panelRef, { active: open })

  // Where focus starts: the first field of the BODY (the trap alone would pick the header's close button), or the
  // window itself for a read-only view. A body that already took focus itself (autoFocus) keeps it. Declared after
  // the trap so it runs after it.
  const initialFocusRef = useRef(initialFocus)
  useEffect(() => {
    if (!open) return
    const body = bodyRef.current
    if (!body || body.contains(document.activeElement)) return
    const first = initialFocusRef.current === 'body' ? body.querySelector<HTMLElement>(FIRST_FIELD) : null
    ;(first ?? panelRef.current)?.focus()
  }, [open])

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [scrollResetKey])

  // Escape: ignored while a nested layer owns it or another window sits above this one, otherwise a request to close.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (hasNestedLayer() || !isTopModal(stackId.current)) return
      e.preventDefault()
      requestClose()
    }
    document.addEventListener('keydown', onKey)

    return () => document.removeEventListener('keydown', onKey)
  }, [open, requestClose])

  useEffect(() => {
    if (!open) return

    return lockBodyScroll()
  }, [open])

  // Declared after the focus trap so its cleanup runs last and wins: focus goes to the opening control.
  const returnRef = useRef(returnFocusTo)
  useEffect(() => {
    returnRef.current = returnFocusTo
  })
  useEffect(() => {
    if (!open) return

    return () => {
      const want = typeof returnRef.current === 'function' ? returnRef.current() : returnRef.current
      const target = want && want.isConnected ? want : openerRef.current
      if (target && target.isConnected) target.focus?.()
    }
  }, [open])

  // A backdrop press closes only when the press STARTED and ENDED on the backdrop (a text selection that
  // drifts onto it must not), only for the top window, and only when nothing else would be lost.
  const pressStart = useRef(false)

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open ?
        <GuardContext.Provider value={api} key="centered-dialog">
          <motion.div
            className="fixed inset-0 z-modal-overlay bg-deepBlue/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.12 }}
            aria-hidden="true"
          />
          <div
            className={cn(
              'fixed inset-0 z-modal-content flex items-center justify-center p-2 sm:p-6',
              centerInContent && 'lg:pr-[calc(var(--emc-sidebar-inset,0px)+1.5rem)]',
            )}
            dir="rtl"
            onMouseDown={(e) => {
              pressStart.current = e.target === e.currentTarget
            }}
            onMouseUp={(e) => {
              if (pressStart.current && e.target === e.currentTarget && !isBusy && !isDirty && !hasNestedLayer() && isTopModal(stackId.current)) onClose()
              pressStart.current = false
            }}
          >
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={describedBy}
              aria-busy={isBusy || undefined}
              data-testid={testId}
              data-size={size}
              data-fixed-height={fixedHeight || undefined}
              data-centered-dialog=""
              tabIndex={-1}
              initial={reduce ? false : { opacity: 0, scale: 0.985, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, scale: 0.985, y: 6 }}
              transition={{ duration: reduce ? 0 : 0.14, ease: [0.22, 0.61, 0.36, 1] }}
              className={cn(
                // `isolate`: the sticky header / footer layers stay clipped by the rounded corners (Chromium can paint a composited
                // child past an `overflow-hidden` radius on a transformed parent); they also take the panel's radius themselves.
                'isolate flex w-full flex-col overflow-hidden border border-deepBlue/10 bg-white shadow-[0_28px_90px_-20px_rgba(15,23,42,0.45)] outline-none',
                // Mobile: almost the whole screen. From the small breakpoint up: a centered card sized by its content.
                'h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] rounded-2xl sm:h-auto sm:max-h-[94dvh] sm:rounded-3xl',
                SIZES[size],
                // A body that lays itself out (its own scroll area and sticky footer) needs a definite height to fill.
                (!scrollBody || fixedHeight) && 'sm:h-[94dvh]',
                centerInContent && 'max-w-full',
              )}
            >
              <header
                className={cn(
                  'sticky top-0 z-10 flex flex-none items-start gap-3 rounded-t-[inherit] border-b border-deepBlue/[0.08] bg-white px-4 sm:px-6 sm:py-4',
                  compactMobileHeader ? 'pb-0 pt-2.5' : 'py-3.5',
                )}
                data-compact-mobile={compactMobileHeader || undefined}
              >
                {leading ? <div className="flex-none">{leading}</div> : null}
                <div className="min-w-0 flex-1 text-right">
                  {eyebrow ? <p className={cn('text-[11px] font-black text-deepBlue/50', compactMobileHeader && 'hidden sm:block')}>{eyebrow}</p> : null}
                  <h2
                    id={titleId}
                    title={compactMobileHeader && typeof title === 'string' ? title : undefined}
                    className={cn(
                      'font-black leading-snug text-deepBlue sm:text-xl',
                      compactMobileHeader ? 'truncate text-base sm:whitespace-normal sm:break-words' : 'break-words text-lg',
                      eyebrow ? (compactMobileHeader ? 'sm:mt-0.5' : 'mt-0.5') : null,
                    )}
                  >
                    {title}
                  </h2>
                  {subtitle ? <p className="mt-0.5 text-[12px] font-semibold text-deepBlue/55">{subtitle}</p> : null}
                  {headerExtra ? <div className={compactMobileHeader ? 'mt-1.5 sm:mt-2' : 'mt-2'}>{headerExtra}</div> : null}
                </div>
                {headerActions ? <div className="flex flex-none items-center gap-2">{headerActions}</div> : null}
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={isBusy}
                  aria-label={closeLabel}
                  className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-deepBlue/10 text-deepBlue/70 transition hover:border-customBlue/40 hover:bg-customBlue/[0.06] hover:text-customBlue focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-40 sm:h-9 sm:w-9"
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </header>

              <div
                ref={bodyRef}
                {...(bodyFocusable ? { tabIndex: 0, role: 'region', 'aria-labelledby': titleId } : {})}
                className={cn(
                  'min-h-0 flex-1 bg-slate-50 px-4 py-4 sm:px-6 sm:py-5',
                  scrollBody ? 'overflow-y-auto overscroll-contain' : 'flex flex-col overflow-hidden',
                  bodyFocusable && 'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-customBlue/50',
                  bodyClassName,
                )}
              >
                {children}
              </div>

              {footer ? <footer className="flex-none rounded-b-[inherit] border-t border-deepBlue/[0.08] bg-white px-4 py-3 sm:px-6">{typeof footer === 'function' ? footer(requestClose) : footer}</footer> : null}
            </motion.div>
          </div>

          <ConfirmDialog
            open={confirming}
            title={dirtyTitle}
            description={dirtyMessage}
            confirmLabel="تجاهل وإغلاق"
            cancelLabel="متابعة التحرير"
            variant="danger"
            onConfirm={() => {
              setConfirming(false)
              onClose()
            }}
            onCancel={() => setConfirming(false)}
          />
        </GuardContext.Provider>
      : null}
    </AnimatePresence>,
    document.body,
  )
}

export default CenteredDialog
