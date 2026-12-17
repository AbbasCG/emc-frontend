import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/**
 * A text box that grows with its text, so a long audience, message or caption reads in full without a scroll inside the field:
 * only the window's body scrolls. `field-sizing: content` where the browser has it; elsewhere the height follows the text on every
 * value change and when the field's width changes (a narrower window wraps more lines). The class's `min-h-*` keeps a sensible
 * empty height.
 */

const fieldSizing = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content')

export default function AutoGrowTextarea({ className, value, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (fieldSizing || !el) return
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fit()
    })
    observer.observe(el)

    return () => observer.disconnect()
  }, [value])

  return <textarea ref={ref} value={value} className={cn('resize-none overflow-hidden [field-sizing:content]', className)} {...rest} />
}
