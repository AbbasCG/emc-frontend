import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { MessageSquarePlus, SendHorizontal, X } from 'lucide-react'
import { lockBodyScroll } from '@/components/ui/modalGuard'
import { MusaedMark } from './MusaedMark'
import { MusaedMessage, MusaedTypingIndicator, SyntheticBadge } from './MusaedMessage'
import { MUSAED_CONFIG } from './musaedConfig'
import { sectionLabel, suggestedQuestions } from './sections'
import type { MusaedSectionKey } from './types'
import type { MusaedChat } from './useMusaedChat'
import { useVisualViewport } from './useVisualViewport'

const EMC_OUT = [0.16, 1, 0.3, 1] as const
const EMC_IN = [0.4, 0, 1, 1] as const
const SHADOW_FLAT = '0 12px 24px -16px rgba(6,24,44,0), 0 2px 4px -2px rgba(6,24,44,0)'
const SHADOW_RAISED = '0 40px 90px -32px rgba(6,24,44,0.34), 0 6px 16px -4px rgba(6,24,44,0.08)'
const FOCUSABLE = 'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/** Opening: a short slide from the left with depth (perspective, rotateY, scale, translateZ, growing shadow). Closing: the
 *  reverse, quicker. Reduced motion: opacity only. */
function panelMotion(reduced: boolean) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.15 } },
      exit: { opacity: 0, transition: { duration: 0.1 } },
      style: {},
    }
  }
  return {
    initial: { opacity: 0, x: -56, rotateY: 14, scale: 0.96, z: -80, boxShadow: SHADOW_FLAT },
    animate: { opacity: 1, x: 0, rotateY: 0, scale: 1, z: 0, boxShadow: SHADOW_RAISED, transition: { duration: 0.34, ease: EMC_OUT } },
    exit: { opacity: 0, x: -40, rotateY: 10, scale: 0.97, z: -60, boxShadow: SHADOW_FLAT, transition: { duration: 0.2, ease: EMC_IN } },
    style: { transformPerspective: 1200, transformOrigin: 'left center' },
  }
}

/**
 * The «مساعد» side panel, on the LEFT. Desktop (lg+): a non-modal 400px card below the header — the page stays usable
 * beside it. Mobile: a modal sheet with a backdrop and a focus trap, sized to the visual viewport so the field stays above
 * the on-screen keyboard, with safe-area insets. Escape closes in both; the caller returns focus to the launcher.
 */
export function MusaedPanel({
  id,
  isDesktop,
  chat,
  section,
  onClose,
}: {
  id: string
  isDesktop: boolean
  chat: MusaedChat
  section: MusaedSectionKey
  onClose: () => void
}) {
  const reduced = useReducedMotion() ?? false
  const titleId = useId()
  const fieldId = useId()
  const hintId = useId()
  const suggestionsId = useId()
  const panelRef = useRef<HTMLElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState('')
  const viewport = useVisualViewport(!isDesktop)
  const motionProps = panelMotion(reduced)
  const { entries, status, busy } = chat
  const lastEntry = entries[entries.length - 1]

  // opening focuses the message field
  useEffect(() => {
    fieldRef.current?.focus({ preventScroll: true })
  }, [])

  // mobile is modal: the page behind does not scroll (shared counted lock, restored on close and on unmount)
  useEffect(() => {
    if (isDesktop) return
    return lockBodyScroll()
  }, [isDesktop])

  // Escape / Tab reaching the document while open (focus fell to <body>, e.g. after a clicked button unmounted).
  // Escape closes when focus is in the panel or on <body> — never while another dialog holds focus or is modal above us.
  // Mobile is modal: Tab also comes back into the panel from wherever focus fell.
  useEffect(() => {
    function otherModalOpen(panel: HTMLElement): boolean {
      return Array.from(document.querySelectorAll('[aria-modal="true"]')).some((el) => el !== panel)
    }
    function onDocumentKeyDown(e: KeyboardEvent) {
      const panel = panelRef.current
      if (!panel || e.defaultPrevented) return
      const active = document.activeElement
      const inPanel = panel.contains(active)
      const onBody = active == null || active === document.body
      if (e.key === 'Escape') {
        if (inPanel || ((onBody || !isDesktop) && !otherModalOpen(panel))) {
          e.preventDefault()
          onClose()
        }
      } else if (e.key === 'Tab' && !isDesktop && !inPanel && !otherModalOpen(panel)) {
        e.preventDefault()
        const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE)
        const target = e.shiftKey ? focusables[focusables.length - 1] : focusables[0]
        ;(target ?? panel).focus()
      }
    }
    document.addEventListener('keydown', onDocumentKeyDown)
    return () => document.removeEventListener('keydown', onDocumentKeyDown)
  }, [isDesktop, onClose])

  // keep the newest message in view
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' })
    else el.scrollTop = el.scrollHeight
  }, [entries.length, status, reduced])

  function resizeField() {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }

  function ask(text: string) {
    if (chat.send(text)) {
      setDraft('')
      requestAnimationFrame(resizeField)
    }
    fieldRef.current?.focus({ preventScroll: true })
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    ask(draft)
  }

  function onFieldKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      ask(draft)
    }
  }

  function onPanelKeyDown(e: ReactKeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || isDesktop || !panelRef.current) return
    // mobile focus trap: Tab / Shift+Tab cycle inside the panel
    const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === panelRef.current || !panelRef.current.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  /** «إعادة المحاولة» unmounts its own button: focus goes back to the field instead of falling to <body>. */
  function retryAndFocus(errorId: string) {
    chat.retry(errorId)
    fieldRef.current?.focus({ preventScroll: true })
  }

  function startOver() {
    chat.reset()
    setDraft('')
    fieldRef.current?.focus({ preventScroll: true })
  }

  const mobileBox = !isDesktop && viewport ? { top: viewport.offsetTop, height: viewport.height } : undefined
  const questions = suggestedQuestions(section)

  return (
    <>
      {!isDesktop && (
        <motion.div
          aria-hidden
          data-testid="musaed-backdrop"
          className="fixed inset-0 z-popover bg-detail-ink/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: reduced ? 0.12 : 0.24 } }}
          exit={{ opacity: 0, transition: { duration: reduced ? 0.08 : 0.18 } }}
          onClick={onClose}
        />
      )}
      <motion.section
        ref={panelRef}
        id={id}
        role="dialog"
        // focusable itself, so a click on plain text keeps focus inside the panel and Escape still reaches it
        tabIndex={-1}
        aria-modal={isDesktop ? undefined : true}
        aria-labelledby={titleId}
        dir="rtl"
        data-testid="musaed-panel"
        data-motion={reduced ? 'reduced' : 'full'}
        data-layout={isDesktop ? 'desktop' : 'mobile'}
        onKeyDown={onPanelKeyDown}
        initial={motionProps.initial}
        animate={motionProps.animate}
        exit={motionProps.exit}
        style={{ ...motionProps.style, ...mobileBox }}
        className={[
          'fixed left-0 z-popover flex flex-col overflow-hidden bg-paper font-sans text-ink-500 outline-none',
          // mobile: full height (visual viewport when known), flush left, safe-area aware
          'top-0 h-[100dvh] w-[min(100vw,26rem)] border-s border-line pl-[env(safe-area-inset-left,0px)] sm:rounded-s-3xl',
          // desktop: a 400px card below the header, page usable beside it
          'lg:bottom-3 lg:left-3 lg:top-[calc(4rem+0.75rem)] lg:h-auto lg:w-[400px] lg:rounded-3xl lg:border lg:pl-0',
        ].join(' ')}
      >
        <header className="flex items-start gap-3 border-b border-line bg-white/80 px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+0.875rem)] lg:pt-3.5">
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ocean via-navy to-night shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_6px_14px_-6px_rgba(6,24,44,0.45)]"
          >
            <MusaedMark className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-lg font-bold leading-7 text-navy">
              {MUSAED_CONFIG.title}
            </h2>
            <p className="truncate text-xs leading-5 text-ink-400">
              {MUSAED_CONFIG.panel.sectionPrefix} {sectionLabel(section)}
            </p>
          </div>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={startOver}
              aria-label={MUSAED_CONFIG.panel.newConversationLabel}
              title={MUSAED_CONFIG.panel.newConversationLabel}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-400 transition hover:bg-paper2 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40"
            >
              <MessageSquarePlus aria-hidden className="h-[18px] w-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={MUSAED_CONFIG.launcher.closeLabel}
            title={MUSAED_CONFIG.panel.closeLabel}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-400 transition hover:bg-paper2 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40"
          >
            <X aria-hidden className="h-[18px] w-[18px]" />
          </button>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {entries.length === 0 && (
            <div className="space-y-4">
              <div data-testid="musaed-welcome" className="rounded-3xl border border-line bg-white p-4 shadow-emc-sm">
                <p className="font-display text-base font-bold leading-7 text-navy">{MUSAED_CONFIG.welcomeTitle}</p>
                <p className="mt-1 text-sm leading-7 text-ink-500">{MUSAED_CONFIG.description}</p>
                <div className="mt-3 flex flex-col items-start gap-1.5 rounded-2xl border border-accent-100 bg-accent-50/60 p-3 text-xs leading-6 text-ink-500">
                  <SyntheticBadge />
                  <span>{MUSAED_CONFIG.welcomeNotice}</span>
                </div>
              </div>

              <section aria-labelledby={suggestionsId} data-testid="musaed-suggestions" data-section={section}>
                <h3 id={suggestionsId} className="mb-2 text-xs font-semibold text-ink-400">
                  {MUSAED_CONFIG.panel.suggestionsTitle}
                </h3>
                <ul className="space-y-2">
                  {questions.map((q) => (
                    <li key={q}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => ask(q)}
                        className="w-full rounded-2xl border border-line bg-white px-3.5 py-2.5 text-start text-sm leading-6 text-navy shadow-emc-xs transition duration-200 ease-emc-out hover:border-customBlue/40 hover:bg-primary-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {q}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}

          <div role="log" aria-live="polite" aria-label={MUSAED_CONFIG.panel.logLabel} data-testid="musaed-log">
            {(entries.length > 0 || status === 'waiting') && (
              <ul className="space-y-3">
                {entries.map((entry) => (
                  <MusaedMessage
                    key={entry.id}
                    entry={entry}
                    retryable={entry === lastEntry}
                    pending={status === 'sending' && entry === lastEntry && entry.role === 'user'}
                    reducedMotion={reduced}
                    canAct={!busy}
                    onRetry={retryAndFocus}
                    onAsk={ask}
                  />
                ))}
                {status === 'waiting' && <MusaedTypingIndicator reducedMotion={reduced} />}
              </ul>
            )}
          </div>
        </div>

        <form
          onSubmit={onSubmit}
          className="border-t border-line bg-white px-3 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] lg:pb-3"
        >
          <label htmlFor={fieldId} className="sr-only">
            {MUSAED_CONFIG.composer.label}
          </label>
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-paper px-1.5 py-1.5 transition focus-within:border-customBlue/50 focus-within:ring-4 focus-within:ring-customBlue/10">
            <textarea
              ref={fieldRef}
              id={fieldId}
              rows={1}
              value={draft}
              // locked (not disabled) while a question is in flight, so focus and the phone keyboard stay put
              readOnly={busy}
              aria-disabled={busy || undefined}
              aria-describedby={hintId}
              placeholder={MUSAED_CONFIG.composer.placeholder}
              onChange={(e) => {
                setDraft(e.target.value)
                resizeField()
              }}
              onKeyDown={onFieldKeyDown}
              className="max-h-40 min-h-[2.5rem] flex-1 resize-none bg-transparent px-2 py-2 text-base leading-6 text-ink-600 placeholder:text-ink-400 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={busy || draft.trim() === ''}
              aria-label={MUSAED_CONFIG.composer.sendLabel}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_4px_10px_-4px_rgba(6,24,44,0.5)] transition duration-200 ease-emc-out hover:bg-ocean focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 active:shadow-[inset_0_2px_4px_rgba(6,24,44,0.4)] disabled:cursor-not-allowed disabled:bg-ink-200 disabled:shadow-none"
            >
              <SendHorizontal aria-hidden className="h-[18px] w-[18px] -scale-x-100" />
            </button>
          </div>
          <p id={hintId} className="mt-1.5 hidden px-1 text-xs leading-5 text-ink-400 sm:block">
            <kbd dir="ltr" className="font-latin">Enter</kbd> {MUSAED_CONFIG.composer.hintSend}{' '}
            <kbd dir="ltr" className="font-latin">Shift + Enter</kbd> {MUSAED_CONFIG.composer.hintNewline}
          </p>
        </form>
      </motion.section>
    </>
  )
}
