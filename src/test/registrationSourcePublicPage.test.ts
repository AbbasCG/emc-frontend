import { afterEach, describe, expect, it, vi } from 'vitest'
import { enteredOnProgramPage, sourceFromPublicPageVisit } from '@/utils/registrationSource'

function enteredAt(href: string) {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: href } as PerformanceEntry])
}

afterEach(() => vi.restoreAllMocks())

describe('a visit to the public page of a program', () => {
  it('a tab opened on the copied link (/workshops, /courses, an old Arabic slug) counts as entered on this program', () => {
    enteredAt('https://edumc.nl/workshops/orsh-alaksl')
    expect(enteredOnProgramPage(['orsh-alaksl'])).toBe(true)
    enteredAt(`https://edumc.nl/courses/${encodeURIComponent('ورشة-الإكسل')}?src=wa`)
    expect(enteredOnProgramPage(['ورشة-الإكسل', 'orsh-alaksl'])).toBe(true)
    enteredAt('https://edumc.nl/workshops')
    expect(enteredOnProgramPage(['orsh-alaksl'])).toBe(false)
    enteredAt('https://edumc.nl/workshops/other')
    expect(enteredOnProgramPage(['orsh-alaksl'])).toBe(false)
  })

  it('an explicit marker always counts; a plain visit only when entered there', () => {
    expect(sourceFromPublicPageVisit('?src=wa', false)).toBe('whatsapp')
    expect(sourceFromPublicPageVisit('?utm_source=whatsapp', false)).toBe('whatsapp')
    expect(sourceFromPublicPageVisit('?src=dashboard', false)).toBe('dashboard_suggestion')
    expect(sourceFromPublicPageVisit('', true)).toBe('share_link')
    expect(sourceFromPublicPageVisit('?payment=cancelled', false)).toBeNull()
    expect(sourceFromPublicPageVisit('', false)).toBeNull()
  })
})
