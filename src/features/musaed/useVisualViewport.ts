import { useSyncExternalStore } from 'react'

export interface VisualViewportBox {
  height: number
  offsetTop: number
}

let cached: VisualViewportBox | null = null

function getSnapshot(): VisualViewportBox | null {
  const vv = typeof window === 'undefined' ? null : window.visualViewport
  if (!vv) return null
  if (!cached || cached.height !== vv.height || cached.offsetTop !== vv.offsetTop) {
    cached = { height: vv.height, offsetTop: vv.offsetTop }
  }
  return cached
}

function subscribe(onChange: () => void): () => void {
  const vv = typeof window === 'undefined' ? null : window.visualViewport
  if (!vv) return () => {}
  vv.addEventListener('resize', onChange)
  vv.addEventListener('scroll', onChange)
  return () => {
    vv.removeEventListener('resize', onChange)
    vv.removeEventListener('scroll', onChange)
  }
}

const noopSubscribe = () => () => {}
const nullSnapshot = () => null

/**
 * The visible part of the layout viewport: it shrinks when the on-screen keyboard opens (iOS Safari does not shrink `dvh`
 * for the keyboard). `null` where the API is missing (jsdom, old browsers) or when `enabled` is false: callers then use
 * `100dvh`.
 */
export function useVisualViewport(enabled: boolean): VisualViewportBox | null {
  return useSyncExternalStore(enabled ? subscribe : noopSubscribe, enabled ? getSnapshot : nullSnapshot, nullSnapshot)
}
