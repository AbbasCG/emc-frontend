import type { KeyboardEvent } from 'react'

/**
 * Keyboard support for a horizontal tablist (WAI-ARIA tabs): the arrow keys move to the neighbouring tab (in the reading direction, so
 * "left" is the next tab in right-to-left), Home / End jump to the first / last. Pair it with `tabIndex={selected ? 0 : -1}` on every tab.
 */
export function tablistKeyDown(e: KeyboardEvent<HTMLElement>, index: number, count: number, activate: (next: number) => void, idOf: (next: number) => string) {
  if (count < 2) return
  const dirAttr = e.currentTarget.closest('[dir]')?.getAttribute('dir')
  const rtl = dirAttr ? dirAttr === 'rtl' : typeof window !== 'undefined' && window.getComputedStyle(e.currentTarget).direction === 'rtl'
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
  let next = -1
  if (e.key === forward) next = (index + 1) % count
  else if (e.key === backward) next = (index - 1 + count) % count
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = count - 1
  if (next < 0) return
  e.preventDefault()
  activate(next)
  document.getElementById(idOf(next))?.focus()
}
