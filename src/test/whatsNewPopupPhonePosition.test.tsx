import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Phones: the «ما الجديد» popup must not cover the floating-button row (the assistant launcher + fab-dock) nor overflow the
 * screen edge. It is inset from both sides and sits above the 4.25rem dock; sm+ keeps the bottom-right card.
 */
describe('WhatsNewPopup — phone position', () => {
  const source = readFileSync(path.resolve(__dirname, '../components/platform/WhatsNewPopup.tsx'), 'utf8')
  const classes = /className="(fixed [^"]*z-\[300\][^"]*)"/.exec(source)?.[1].split(/\s+/) ?? []

  it('is inset on both sides and lifted above the dock on phones', () => {
    expect(classes).toContain('inset-x-3')
    expect(classes).toContain('bottom-[calc(env(safe-area-inset-bottom,0px)+5rem)]')
    expect(classes).not.toContain('w-full')
    expect(classes).not.toContain('bottom-6')
  })

  it('keeps the desktop card unchanged from sm up', () => {
    for (const c of ['sm:inset-x-auto', 'sm:bottom-8', 'sm:right-8', 'sm:w-full', 'sm:max-w-sm']) expect(classes).toContain(c)
  })
})
