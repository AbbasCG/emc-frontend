const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex="0"]'

function isShown(el: HTMLElement): boolean {
  return !el.closest('.hidden, [hidden], [aria-hidden="true"]')
}

/**
 * Moves focus to the first visible control of the field `name` (its wrapper carries `data-field`) and brings it to the
 * middle of the screen. Returns false while the field is not rendered yet (e.g. the step is still animating in).
 */
export function focusField(name: string): boolean {
  if (typeof document === 'undefined' || !/^[\w-]+$/.test(name)) return false
  const field = document.querySelector<HTMLElement>(`[data-field="${name}"]`)
  // A key with no control of its own (the whole upload on a 413, an unknown server key) is focused through the error
  // summary that lists it, at once instead of after the retries run out.
  const summary = field ? null : document.querySelector<HTMLElement>(`[data-summary-keys~="${name}"]`)
  const root = field ?? summary
  if (!root) return false

  const target = summary ?? [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].find(isShown) ?? root
  const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (target === root && !root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
  root.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })

  return true
}

/**
 * Focuses the field once its step has rendered: the step card animates out and in, so the field may appear a few
 * frames later. Tries every 60 ms for up to ~1.5 s, then gives up (`onMissing` lets the caller fall back, e.g. to the
 * error summary). Returns a cancel function.
 */
export function focusFieldWhenReady(name: string, onMissing?: () => void, attempts = 25): () => void {
  let cancelled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const tryNow = (left: number) => {
    if (cancelled) return
    if (focusField(name)) return
    if (left <= 0) {
      onMissing?.()
      return
    }
    timer = setTimeout(() => tryNow(left - 1), 60)
  }
  tryNow(attempts)

  return () => {
    cancelled = true
    if (timer) clearTimeout(timer)
  }
}
