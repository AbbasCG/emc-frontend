import type { CenteredDialogSize } from './CenteredDialog'

const ORDER = ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', 'full', 'screen'] as const

/**
 * Old side panels were sized with Tailwind `max-w-*` classes (`widthClassName="max-w-xl sm:max-w-2xl"`). This maps the
 * widest of those to the nearest CenteredDialog size, so their callers keep working unchanged:
 * up to md → sm, lg..2xl → md, 3xl..4xl → lg, 5xl and wider → xl.
 */
export function sizeFromWidthClass(widthClassName: string | undefined, fallback: CenteredDialogSize = 'md'): CenteredDialogSize {
  if (!widthClassName) return fallback
  let widest = -1
  for (const m of widthClassName.matchAll(/max-w-(\w+|\[[^\]]+\])/g)) {
    const token = m[1] ?? ''
    const at = token.startsWith('[') ? ORDER.indexOf('full') : ORDER.indexOf(token as (typeof ORDER)[number])
    if (at > widest) widest = at
  }
  if (widest < 0) return fallback
  if (widest <= ORDER.indexOf('md')) return 'sm'
  if (widest <= ORDER.indexOf('2xl')) return 'md'
  if (widest <= ORDER.indexOf('4xl')) return 'lg'

  return 'xl'
}
