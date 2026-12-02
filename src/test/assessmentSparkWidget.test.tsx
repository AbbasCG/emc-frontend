import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import AssessmentSparkWidget from '@/components/public/AssessmentSparkWidget'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import ar from '@/i18n/locales/ar.json'
import en from '@/i18n/locales/en.json'
import nl from '@/i18n/locales/nl.json'

/**
 * The floating «اختبر مستواك» pill: it must never sit over a flow's own bottom bar (the volunteer wizard's sticky previous/next
 * buttons), and its pulsing halo must not take taps meant for what is next to it.
 */
function renderAt(path: string) {
  return render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[path]}>
        <AssessmentSparkWidget />
      </MemoryRouter>
    </LanguageProvider>,
  )
}

beforeEach(() => {
  sessionStorage.clear()
})

describe('AssessmentSparkWidget', () => {
  it('is shown on a public page, and its pulse halo cannot be tapped', () => {
    const { container } = renderAt('/courses')

    expect(screen.getByRole('link', { name: en.assessmentSpark.ariaOpen })).toHaveAttribute('href', '/ai-level')
    const halo = container.querySelector('span.animate-ping')
    expect(halo).not.toBeNull()
    expect(halo).toHaveClass('pointer-events-none')
  })

  it.each(['/volunteer/apply', '/ai-level', '/ai-level/result', '/dashboard/student'])('is not shown on %s', (path) => {
    const { container } = renderAt(path)

    expect(container).toBeEmptyDOMElement()
  })
})

describe('home.card.seatsLeft (the seats line on the course card)', () => {
  it.each([
    ['ar', ar],
    ['en', en],
    ['nl', nl],
  ])('exists in %s and keeps the {{n}} placeholder', (_lang, locale) => {
    const text = (locale as { home: { card: { seatsLeft?: string } } }).home.card.seatsLeft

    expect(text).toBeTruthy()
    expect(text).toContain('{{n}}')
  })

  it('the Arabic line is the same wording the card showed before it was translated', () => {
    expect(ar.home.card.seatsLeft).toBe('متبقي {{n}} مقاعد في الدفعة القادمة')
  })
})
