import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'

/**
 * Reading round — the piece window's «المحتوى» tab in three titled sections (خطة النشر → بيانات البرنامج → النص الأساسي), the
 * piece's proposed publish date and the workshop's own date under different names, axes typed inside the program description shown
 * as a list (the separate axes field's state said calmly), formatted read-only text, and the header's grouped alerts. Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { resetWorkshopLinksCache } = await import('@/components/marketingContent/card/workshopLinks')
const { default: MarketingPlannerPage } = await import('@/pages/marketing/MarketingPlannerPage')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const page = (data: unknown[]) => ok(data, { current_page: 1, last_page: 1, total: data.length, per_page: 50, can: {} })

const DESCRIPTION = 'محاور الورشة:\n1-هل يمكن الوثوق بحدسنا؟\n2-لماذا لا تتذكر العملة نتائجها؟\n3-مفارقة الأبواب الثلاثة'

const piece = (over: Raw = {}): Raw => ({
  id: 3,
  public_ref: 'P-3',
  title: 'الإعلان الرئيسي — عندما تخدعنا الرياضيات',
  type: 'announcement',
  stage: 'writing',
  stage_label: 'كتابة',
  requires_design: true,
  lock_version: 1,
  campaign: { id: 2, title: 'عندما تخدعنا الرياضيات', linked_to_program: true },
  slot: 'announcement',
  proposed_publish_at: '2026-12-15T14:00:00Z',
  content_due_at: '2026-12-10T09:00:00Z',
  design_due_at: '2026-12-11T09:00:00Z',
  late: true,
  late_reasons: [
    { code: 'content_due', label: 'تجاوز موعد تسليم المحتوى' },
    { code: 'design_due', label: 'تجاوز موعد تسليم التصميم' },
  ],
  on_hold: false,
  on_hold_reasons: [],
  progress: { published: 0, total: 1 },
  audience: 'الطلاب والمعلمون',
  message: 'رسالة الإعلان',
  caption: 'مقدمة الكابشن.\n\n- النقطة الأولى\n- النقطة الثانية\n\nسجّل الآن: https://emc.example/w/1',
  cta: 'سجّل الآن',
  design_text: 'عندما تخدعنا الرياضيات',
  import_notes: { source: 'من عمود الملاحظات' },
  versions: [{ id: 30, platform: 'instagram', is_active: true, status: 'draft', lock_version: 1, publications: [], revisions: [] }],
  can: {},
  ...over,
})

const CAMPAIGN = {
  id: 2,
  title: 'عندما تخدعنا الرياضيات',
  item: { type: 'course', id: 9, title: 'عندما تخدعنا الرياضيات', kind: 'workshop' },
  program: {
    title: 'عندما تخدعنا الرياضيات - مفارقات تتحدى المنطق والحدس',
    starts_at: '2026-12-20T16:00:00Z',
    start_confirmed: true,
    duration_minutes: 120,
    is_free: true,
    trainer: 'أ.عاصم هيج',
    link_available: true,
    content: {
      description: { value: DESCRIPTION, source: 'program' },
      axes: { value: [] },
      audience: { value: '' },
      missing: ['axes', 'audience'],
    },
  },
  can: {},
}

function serve(p: Raw) {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/pieces') return page([p])
    if (url === '/marketing/content/pieces/3') return ok(p)
    if (url === '/marketing/content/campaigns/2') return ok(CAMPAIGN)
    if (url === '/marketing/content/campaigns') return page([])
    if (url.endsWith('/comments')) return ok([], { can_comment: false })

    return ok([])
  })
}

function renderCard() {
  return render(
    <MemoryRouter initialEntries={['/dashboard/marketing/planner/pieces/3']}>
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
  resetWorkshopLinksCache()
})

describe('piece window: reading', () => {
  it('the content tab reads in three titled sections, the piece\'s publish date apart from the workshop\'s own date', async () => {
    serve(piece())
    const { container } = renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    const form = await within(dialog).findByTestId('content-form')
    await within(form).findByTestId('card-program')

    const headings = within(form).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['خطة النشر', 'بيانات البرنامج', 'النص الأساسي'])

    // «خطة النشر»: this piece's proposed publish date, named as such; the slot; due dates read as facts (no planning rights).
    const plan = within(form).getByTestId('planning-facts')
    const proposed = within(plan).getByTestId('proposed-publish')
    expect(proposed).toHaveTextContent('موعد النشر المقترح لهذه القطعة')
    expect(proposed.textContent).toMatch(/مكة \| .+ هولندا/)
    expect(plan).toHaveTextContent('موقعها في خطة الورشة')
    expect(plan).toHaveTextContent('موعد تسليم المحتوى')
    expect(within(plan).getByText('ملاحظات الاستيراد (1)')).toBeInTheDocument()
    expect(within(plan).queryByRole('combobox')).toBeNull()

    // «بيانات البرنامج»: the workshop's OWN date under «موعد الورشة», the trainer, the link state.
    const program = within(form).getByTestId('card-program')
    const date = within(program).getByTestId('program-date')
    expect(date).toHaveTextContent('موعد الورشة')
    expect(date).toHaveTextContent('2026')
    expect(date).not.toHaveTextContent('النشر')
    expect(program).toHaveTextContent('أ.عاصم هيج')
    expect(program).toHaveTextContent('رابط البرنامج متاح')

    // The axes typed inside the description: a list under its own label; the separate axes field said calmly, audience still flagged.
    const facts = within(program).getByTestId('program-content-facts')
    const typed = within(facts).getByTestId('description-axes')
    expect(typed).toHaveTextContent('محاور الورشة (مكتوبة داخل الوصف)')
    expect(within(typed).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'هل يمكن الوثوق بحدسنا؟',
      'لماذا لا تتذكر العملة نتائجها؟',
      'مفارقة الأبواب الثلاثة',
    ])
    expect(within(facts).getByTestId('axes-from-description')).toHaveTextContent('حقل المحاور المستقل غير مسجّل؛ المعروض أعلاه مأخوذ من الوصف')
    const missing = within(facts).getAllByText('غير مسجّل في البرنامج ولا في طلب الورشة')
    expect(missing).toHaveLength(1)
    expect(missing[0].closest('div')).toHaveTextContent('الفئة المستهدفة')
    // The program-data warning sits in «بيانات البرنامج», with where to complete it — not under the piece's filled audience field.
    expect(missing[0].closest('dd')).toHaveTextContent('أكمل البيانات في سجل البرنامج قبل النشر.')
    expect(within(form).getByTestId('base-text')).not.toHaveTextContent('الفئة المستهدفة غير مسجّلة')
    expect(within(facts).getByText('الوصف').closest('div')).toHaveTextContent('من سجل البرنامج')
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('an EMPTY piece audience still gets the program-data note beside it', async () => {
    serve(piece({ audience: '' }))
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    const form = await within(dialog).findByTestId('content-form')
    await within(form).findByTestId('card-program')
    await waitFor(() => expect(within(form).getByTestId('base-text')).toHaveTextContent('الفئة المستهدفة غير مسجّلة'))
  })

  it('read-only: the texts keep their paragraphs, lists and links; no save bar, and the body keeps its bottom padding', async () => {
    serve(piece())
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    const form = await within(dialog).findByTestId('content-form')
    const base = within(form).getByTestId('base-text')
    expect(within(base).queryByRole('textbox')).toBeNull()
    expect(base).toHaveTextContent('للقراءة فقط')
    const caption = within(base).getByText('الكابشن').parentElement as HTMLElement
    const text = within(caption).getByTestId('readable-text')
    expect(text).toHaveClass('text-[15px]', 'text-navy')
    expect(within(text).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['النقطة الأولى', 'النقطة الثانية'])
    expect(within(text).getByRole('link', { name: 'https://emc.example/w/1' })).toHaveAttribute('href', 'https://emc.example/w/1')

    expect(within(dialog).queryByTestId('content-save-bar')).toBeNull()
    const scroller = form.closest('.overflow-y-auto') as HTMLElement
    expect(scroller.className).not.toMatch(/(^| )pb-0/)
  })

  it('an editor: the planning controls sit in «خطة النشر», the fields are 15px and grow, the save bar is there', async () => {
    serve(piece({ can: { editBase: true, editPlanning: true, changeRequiresDesign: true } }))
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    const form = await within(dialog).findByTestId('content-form')
    const plan = within(form).getByTestId('planning-facts')
    expect(within(plan).getByLabelText('نوع القطعة')).toHaveValue('announcement')
    expect(within(plan).getByLabelText('تحتاج تصميمًا')).toBeChecked()
    expect(within(plan).queryByText('موعد تسليم المحتوى')).toBeNull()

    const caption = within(form).getByLabelText('الكابشن')
    expect(caption).toHaveClass('text-[15px]', 'leading-[1.8]', 'overflow-hidden', 'resize-none')
    expect(within(form).getByLabelText('نص التصميم')).toHaveValue('عندما تخدعنا الرياضيات')
    expect(within(dialog).getByTestId('content-save-bar')).toBeInTheDocument()
    expect((form.closest('.overflow-y-auto') as HTMLElement)).toHaveClass('pb-0')

    // Only the changed field is sent.
    http.patch.mockResolvedValueOnce({ data: { success: true, data: piece({ caption: 'جديد', lock_version: 2 }) } })
    fireEvent.change(caption, { target: { value: 'جديد' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ المحتوى' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalled())
    expect(http.patch.mock.calls[0][1]).toEqual({ caption: 'جديد', lock_version: 1 })
  })

  it('the header groups the late reasons in one line and names the proposed date as the publish date', async () => {
    serve(piece({ versions: [] }))
    renderCard()
    const dialog = await screen.findByTestId('piece-dialog')
    await within(dialog).findByTestId('content-form')
    const reasons = within(dialog).getByTestId('piece-flag-reasons')
    expect(within(reasons).getAllByRole('listitem', { hidden: true })).toHaveLength(1)
    expect(reasons).toHaveTextContent('متأخر: تجاوز موعد تسليم المحتوى، وموعد تسليم التصميم')
    // Screen readers still hear every reason from the flag itself.
    expect(within(dialog).getByTestId('piece-status-line')).toHaveTextContent('متأخر: تجاوز موعد تسليم المحتوى، تجاوز موعد تسليم التصميم')
    expect(within(dialog).getByTestId('piece-status-line')).toHaveTextContent(/النشر المقترح: .*2026/)
  })
})
