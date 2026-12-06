import { centerCardShownKey, sessionFlag, setSessionFlag } from './programJoinContext'

/**
 * Which meetings the center card has already dealt with in this sign-in session (shown, or joined from any surface), and whether the
 * card is currently open. Backed by sessionStorage (cleared on sign-out) plus memory for a browser without storage; components read it
 * through `useSyncExternalStore`, so marking a meeting from anywhere (a join on the share page, the sticky card…) is seen at once.
 */

const memory = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
let openFor: string | null = null

function emit(): void {
  version += 1
  for (const l of listeners) l()
}

export function subscribeJoinCardShown(listener: () => void): () => void {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

export function joinCardShownVersion(): number {
  return version
}

export function isCenterCardShown(userId: number | string, occurrenceId: number): boolean {
  const key = centerCardShownKey(userId, occurrenceId)

  return memory.has(key) || sessionFlag(key)
}

/** The center card must not open (again) for these meetings: they were shown, or the account has just joined them. */
export function markCenterCardShown(userId: number | string, occurrenceIds: readonly number[]): void {
  let changed = false
  for (const id of occurrenceIds) {
    const key = centerCardShownKey(userId, id)
    if (memory.has(key)) continue
    memory.add(key)
    setSessionFlag(key)
    changed = true
  }
  if (changed) emit()
}

export function openCenterCard(userId: number | string): void {
  if (openFor === String(userId)) return
  openFor = String(userId)
  emit()
}

export function closeCenterCard(): void {
  if (openFor === null) return
  openFor = null
  emit()
}

export function isCenterCardOpen(userId: number | string): boolean {
  return openFor === String(userId)
}

/** Tests only: forget everything held in memory. */
export function resetJoinCardShownStore(): void {
  memory.clear()
  openFor = null
  emit()
}
