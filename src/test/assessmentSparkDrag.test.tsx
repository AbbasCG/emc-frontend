import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import AssessmentSparkWidget from '@/components/public/AssessmentSparkWidget'
import i18n from '@/i18n'
import { LanguageProvider } from '@/i18n/LanguageProvider'
import en from '@/i18n/locales/en.json'

/**
 * The «اختبر مستواك» pill is a link that can also be dragged. With a mouse, a browser sends the click to whichever element holds the
 * pointer capture: capturing on press made every mouse click land on the wrapper, so the link never opened. jsdom has no pointer
 * capture, so `mouseClick` below follows the browser's rule (the click goes to the capturing element).
 */
const STATE_KEY = 'emc_assessment_spark_widget_v1'
let captured: Element | null = null
const capture = (el: Element) => {
  captured = el
}

function press(type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', target: Element | Window, x: number, y: number, buttons = 1) {
  act(() => {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons, clientX: x, clientY: y }),
    )
  })
}

function mouseClick(target: Element) {
  fireEvent.click(captured ?? target)
  captured = null
}

function renderWidget() {
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/']}>
        <AssessmentSparkWidget />
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/ai-level" element={<p>level page</p>} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  return screen.getByRole('link', { name: en.assessmentSpark.ariaOpen })
}

const savedX = () => (JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as { x?: number }).x

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  captured = null
  await i18n.changeLanguage('en')
  Element.prototype.setPointerCapture = vi.fn(function (this: Element) {
    capture(this)
  })
})

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture')
})

describe('AssessmentSparkWidget: click and drag', () => {
  it('a mouse click opens the level page (even with a tiny hand tremor)', () => {
    const link = renderWidget()

    press('pointerdown', link, 100, 500)
    press('pointermove', link, 102, 501)
    press('pointerup', link, 102, 501, 0)
    mouseClick(link)

    expect(screen.getByText('level page')).toBeInTheDocument()
  })

  it('a drag moves the pill, snaps it to the edge, and its click does not open the page; the next click does', () => {
    vi.useFakeTimers()
    try {
      const link = renderWidget()

      press('pointerdown', link, 100, 500)
      press('pointermove', link, 700, 400)
      expect(captured).not.toBeNull()
      press('pointerup', captured!, 700, 400, 0)
      mouseClick(link)
      expect(screen.getByText('home')).toBeInTheDocument()
      expect(savedX()).toBe(window.innerWidth - 12) // the right edge (jsdom measures the pill as 0 wide)

      act(() => vi.advanceTimersByTime(1))
      press('pointerdown', link, 100, 500)
      press('pointerup', link, 100, 500, 0)
      mouseClick(link)
      expect(screen.getByText('level page')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a fast drag whose first move is already outside the pill still drags it', () => {
    const link = renderWidget()

    press('pointerdown', link, 100, 500)
    press('pointermove', window, 900, 300)
    press('pointerup', window, 900, 300, 0)

    expect(savedX()).toBe(window.innerWidth - 12)
  })

  it('a release outside before the threshold leaves nothing stuck to the pointer', () => {
    const link = renderWidget()

    press('pointerdown', link, 100, 500)
    press('pointerup', window, 103, 503, 0)
    press('pointermove', link, 600, 300, 0)

    expect(savedX()).toBeUndefined()
    expect(captured).toBeNull()
  })

  it('a lost release is noticed on the next move with no button held', () => {
    const link = renderWidget()

    press('pointerdown', link, 100, 500)
    press('pointermove', link, 600, 300, 0)
    press('pointermove', link, 700, 300, 1)

    expect(savedX()).toBeUndefined()
    expect(captured).toBeNull()
  })

  it('minimise and restore answer a mouse click', () => {
    renderWidget()

    const minimise = screen.getByRole('button', { name: en.assessmentSpark.minimize })
    press('pointerdown', minimise, 100, 500)
    press('pointerup', minimise, 100, 500, 0)
    mouseClick(minimise)

    const restore = screen.getByRole('button', { name: en.assessmentSpark.expand })
    mouseClick(restore)
    expect(screen.getByRole('button', { name: en.assessmentSpark.minimize })).toBeInTheDocument()
  })
})
