import { createContext, useContext, useEffect } from 'react'

/**
 * Shared plumbing for CenteredModal: how a child reports "I am submitting" (busy) or "I hold unsaved input"
 * (dirty), and how the modal recognises that another layer owns the keyboard.
 */

export type Guard = { busy: boolean; dirty: boolean }
export type GuardApi = { set: (key: string, g: Partial<Guard>) => void; clear: (key: string) => void }

export const GuardContext = createContext<GuardApi | null>(null)

/**
 * Tell the surrounding modal this component is mid-submission (`busy`) or holds unsaved input (`dirty`). A
 * no-op outside a CenteredModal, so shared components can call it unconditionally.
 */
export function useModalGuard(key: string, state: Partial<Guard>) {
  const api = useContext(GuardContext)
  const { busy = false, dirty = false } = state

  useEffect(() => {
    api?.set(key, { busy, dirty })
  }, [api, key, busy, dirty])

  useEffect(() => () => api?.clear(key), [api, key])
}

/** Something else on screen owns the keyboard right now (an open native dialog or a nested overlay). */
export function hasNestedLayer(): boolean {
  if (typeof document === 'undefined') return false

  return document.querySelector('dialog[open]') !== null || document.querySelector('[data-nested-overlay]') !== null
}

const openModals: symbol[] = []

/**
 * Register an open CenteredModal. Dialogs can open over one another (a ticket's details, then its «تعديل النقاط»
 * form); only the TOP one may answer Escape, so one key press never closes two layers. Returns the unregister.
 */
export function registerOpenModal(id: symbol): () => void {
  openModals.push(id)

  return () => {
    const at = openModals.lastIndexOf(id)
    if (at >= 0) openModals.splice(at, 1)
  }
}

/** Is this modal the top-most open one? */
export const isTopModal = (id: symbol): boolean => openModals[openModals.length - 1] === id

let scrollLocks = 0
let savedOverflow = ''

/**
 * Lock page scrolling; returns the release function. Counted, so stacked locks restore the original value once. Each release
 * counts once: calling the same one twice must not release someone else's lock.
 */
export function lockBodyScroll(): () => void {
  if (scrollLocks++ === 0) {
    savedOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }

  let released = false
  return () => {
    if (released) return
    released = true
    if (--scrollLocks === 0) document.body.style.overflow = savedOverflow
  }
}
