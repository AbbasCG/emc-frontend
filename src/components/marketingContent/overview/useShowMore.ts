import { useEffect, useRef, useState } from 'react'
import { OVERVIEW_LIST_STEP } from './overviewModel'

/**
 * «عرض المزيد» / «عرض أقل» for a list the server already sent whole (nothing is fetched): the first `first` rows, then «عرض المزيد»
 * reveals `step` more in place, and «عرض أقل» folds it back once it was opened. Rows carry `data-more-row={index}` so the newly shown
 * row (its first link or button, or the row itself) — or, after folding, the «عرض المزيد» button — takes the focus the removed button
 * had. Used by the overview's lists and the results comparison table; the buttons are `ShowMoreButtons`.
 */
export function useShowMore<T>(items: T[], { first = OVERVIEW_LIST_STEP, step = OVERVIEW_LIST_STEP }: { first?: number; step?: number } = {}) {
  const [count, setCount] = useState(first)
  const listRef = useRef<HTMLElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const focusRow = useRef<number | 'more' | null>(null)
  const shown = items.slice(0, count)
  const left = Math.max(0, items.length - shown.length)

  useEffect(() => {
    const i = focusRow.current
    if (i === null) return
    focusRow.current = null
    if (i === 'more') {
      moreRef.current?.focus()

      return
    }
    const row = listRef.current?.querySelector<HTMLElement>(`[data-more-row="${i}"]`)
    const target = row?.querySelector<HTMLElement>('a[href], button') ?? row
    if (target && target === row) row.tabIndex = -1
    target?.focus()
  }, [count])

  return {
    shown,
    left,
    listRef,
    moreRef,
    canLess: count > first && items.length > first,
    more: () => {
      if (count + step >= items.length) focusRow.current = shown.length
      setCount((n) => n + step)
    },
    less: () => {
      focusRow.current = 'more'
      setCount(first)
    },
  }
}
