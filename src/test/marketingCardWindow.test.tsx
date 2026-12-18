import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'

/**
 * Design round — the content card window: the design's status line (stage chip with «معلّقة» / «متأخر» beside it, the date, the
 * platforms, «منشور X من N»), the step strip فكرة → … → منشور with arrows, the main text fields' names, and ONE height for the
 * four tabs (the body scrolls, the close button stays). Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { STEP_LABELS } = await import('@/components/marketingContent/card/cardModel')
const { default: MarketingPlannerPage } = await import('@/pages/marketing/MarketingPlannerPage')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const page = (data: unknown[]) => ok(data, { current_page: 1, last_page: 1, total: data.length, per_page: 50, can: {} })

const PIECE = {
  id: 7,
  public_ref: 'D04-1',
  title: 'كاروسيل تجريبي',
  type: 'carousel',
  stage: 'review',
  stage_label: 'مراجعة',
  requires_design: true,
  lock_version: 1,
  campaign: { id: 3, title: 'حملة تجريبية' },
  on_hold: true,
  on_hold_reasons: [{ code: 'no_link', label: 'ينقصها رابط البرنامج' }],
  late: true,
  late_reasons: [
    { code: 'content_due', label: 'تجاوز موعد تسليم المحتوى' },
    { code: 'design_due', label: 'تجاوز موعد تسليم التصميم' },
  ],
  progress: { published: 1, total: 4 },
  audience: 'جمهور تجريبي',
  message: 'رسالة',
  caption: 'كابشن',
  cta: 'سجّل',
  versions: [
    { id: 70, platform: 'instagram', is_active: true, status: 'approved', lock_version: 1, planned_publish_at: '2026-12-20T15:00:00Z', publications: [], revisions: [] },
    { id: 71, platform: 'linkedin', is_active: true, status: 'draft', lock_version: 1, publications: [], revisions: [] },
    { id: 72, platform: 'tiktok', is_active: false, status: 'draft', lock_version: 1, publications: [], revisions: [] },
  ],
  can: { editBase: true },
}

function serve() {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/pieces') return page([PIECE])
    if (url === '/marketing/content/pieces/7') return ok(PIECE)
    if (url === '/marketing/content/campaigns') return page([])

    return ok([])
  })
}

function renderCard(tab = '') {
  return render(
    <MemoryRouter initialEntries={[`/dashboard/marketing/planner/pieces/7${tab}`]}>
      <Routes>
        <Route path="/dashboard/marketing/planner" element={<MarketingPlannerPage />} />
        <Route path="/dashboard/marketing/planner/pieces/:id" element={<MarketingPlannerPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  Element.prototype.scrollIntoView ??= function () {}
})

beforeEach(() => {
  vi.clearAllMocks()
  resetMembersCache()
  serve()
})

describe('card window', () => {
  it('the status line and the step strip follow the design', async () => {
    const { container } = renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    await within(dialog).findByRole('heading', { name: 'كاروسيل تجريبي' })
    expect(within(dialog).getByText('كاروسيل · الحملة: حملة تجريبية', { exact: false })).toBeInTheDocument()

    const line = within(dialog).getByTestId('piece-status-line')
    expect(line).toHaveTextContent('معلّقة')
    expect(line).toHaveTextContent('متأخر')
    expect(line).toHaveTextContent(/النشر: .*2026/)
    const platforms = within(line).getByRole('group', { name: 'المنصات' })
    expect(within(platforms).getByRole('img', { name: 'إنستغرام' })).toBeInTheDocument()
    expect(within(platforms).getByRole('img', { name: 'تيك توك (غير مفعّلة)' })).toBeInTheDocument()
    expect(line).toHaveTextContent('D04-1')
    // Similar alerts grouped: one line per kind.
    const reasons = within(dialog).getByTestId('piece-flag-reasons')
    expect(reasons).toHaveTextContent('معلّقة: ينقصها رابط البرنامج')
    expect(reasons).toHaveTextContent('متأخر: تجاوز موعد تسليم المحتوى، وموعد تسليم التصميم')
    expect(within(reasons).getAllByRole('listitem', { hidden: true })).toHaveLength(2)

    const strip = within(dialog).getByRole('list', { name: 'مراحل البطاقة' })
    const steps = within(strip).getAllByRole('listitem')
    expect(steps.map((li) => li.textContent?.replace(/\s*\(.*\)$/, ''))).toEqual(['فكرة', 'كتابة', 'تصميم', 'مراجعة', 'معتمد', 'مجدول', 'منشور'])
    expect(Object.values(STEP_LABELS)).toEqual(['فكرة', 'كتابة', 'تصميم', 'مراجعة', 'معتمد', 'مجدول', 'منشور'])
    expect(steps[3]).toHaveAttribute('aria-current', 'step')
    expect(steps[3]).toHaveTextContent('(المرحلة الحالية)')
    // One arrow between consecutive steps, hidden from screen readers.
    expect(strip.querySelectorAll('svg.lucide-chevron-left')).toHaveLength(6)

    // The versions tab shows the active platforms' count; its name stays the label.
    expect(within(dialog).getByRole('tab', { name: 'نسخ المنصات' })).toHaveTextContent('نسخ المنصات2')
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('one fixed height for the four tabs; the close button stays in the header', async () => {
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    await within(dialog).findByRole('heading', { name: 'كاروسيل تجريبي' })
    const heightClasses = () => dialog.className.split(' ').filter((c) => c.startsWith('sm:h-') || c.startsWith('h-['))
    const first = heightClasses()
    expect(dialog).toHaveAttribute('data-fixed-height', 'true')
    expect(first).toContain('sm:h-[94dvh]')
    // Mobile: almost the whole screen.
    expect(first).toContain('h-[calc(100dvh-1rem)]')

    for (const name of ['نسخ المنصات', 'التصميم والتسليم', 'المراجعة', 'المحتوى']) {
      fireEvent.click(within(dialog).getByRole('tab', { name }))
      await within(dialog).findByRole('tab', { name, selected: true })
      expect(heightClasses()).toEqual(first)
      const close = within(dialog).getByRole('button', { name: 'إغلاق النافذة' })
      expect(close.closest('header')).not.toBeNull()
    }
  })

  it('every tab opens at its top (the body is the only scroller)', async () => {
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    const form = await within(dialog).findByTestId('content-form')
    const scroller = form.closest('.overflow-y-auto') as HTMLElement
    let top = 0
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => { top = v } })
    for (const name of ['نسخ المنصات', 'المراجعة', 'المحتوى']) {
      top = 480
      fireEvent.click(within(dialog).getByRole('tab', { name }))
      await within(dialog).findByRole('tab', { name, selected: true })
      expect(top).toBe(0)
    }
  })

  it('phone: the facts above the tabs are capped; the save bar never hides the field being edited', async () => {
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    await within(dialog).findByRole('heading', { name: 'كاروسيل تجريبي' })
    const meta = within(dialog).getByTestId('piece-header-meta')
    expect(meta).toHaveClass('max-h-[22dvh]', 'overflow-y-auto', 'sm:max-h-none')
    // The status line sits inside the capped block; the stage strip has its own row under it (with a top rule), then the tabs,
    // both outside the cap and always visible.
    expect(meta).toContainElement(within(dialog).getByTestId('piece-status-line'))
    const stageRow = within(dialog).getByTestId('piece-stage-row')
    expect(stageRow).toContainElement(within(dialog).getByTestId('piece-stepper'))
    expect(stageRow).toHaveClass('border-t', 'pt-2.5')
    expect(meta).not.toContainElement(stageRow)
    expect(meta).not.toContainElement(within(dialog).getByRole('tablist', { name: 'أقسام القطعة' }))
    expect(stageRow.compareDocumentPosition(within(dialog).getByRole('tablist', { name: 'أقسام القطعة' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(dialog).getByTestId('piece-flag-reasons')).toHaveClass('hidden', 'sm:flex')

    // scroll-padding-bottom on the scroller itself (covers buttons and pickers, not only text fields).
    const form = await within(dialog).findByTestId('content-form')
    const scroller = form.closest('.overflow-y-auto') as HTMLElement
    expect(scroller).toHaveClass('scroll-pb-[5.5rem]')
    // After a Tab the focused text box is brought in whole (the browser only scrolls to its caret).
    const caption = within(form).getAllByRole('textbox')[0]
    const into = vi.fn()
    caption.scrollIntoView = into
    caption.focus()
    fireEvent.keyUp(caption, { key: 'Tab' })
    expect(into).toHaveBeenCalledWith({ block: 'nearest' })
    expect(within(dialog).getByTestId('content-save-bar')).toHaveClass('sticky', 'bottom-0', 'z-10')

    // A short header on a phone: one truncated title line, no eyebrow, single-row status line, step strip and tabs.
    const header = dialog.querySelector('header')!
    expect(header).toHaveAttribute('data-compact-mobile', 'true')
    expect(within(header).getByRole('heading', { name: 'كاروسيل تجريبي' })).toHaveClass('truncate', 'text-base')
    expect(within(header).getByText('كاروسيل · الحملة: حملة تجريبية', { exact: false })).toHaveClass('hidden', 'sm:block')
    expect(within(dialog).getByTestId('piece-status-line')).toHaveClass('overflow-x-auto', 'whitespace-nowrap')
    expect(within(dialog).getByRole('tablist', { name: 'أقسام القطعة' })).toHaveClass('overflow-x-auto')
    expect(within(dialog).getByRole('tablist', { name: 'أقسام القطعة' }).className).not.toMatch(/(^| )flex-wrap/)
  })

  it('the main text fields carry the design\'s names', async () => {
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    await waitFor(() => expect(within(dialog).getByLabelText('الجمهور المستهدف')).toHaveValue('جمهور تجريبي'))
    expect(within(dialog).getByLabelText('الرسالة')).toHaveValue('رسالة')
    expect(within(dialog).getByLabelText('الكابشن')).toHaveValue('كابشن')
    expect(within(dialog).getByLabelText('الدعوة إلى الإجراء (CTA)')).toHaveValue('سجّل')
  })
})
