import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'

/**
 * Design round — «مخطط المحتوى» filters and board: four primary filters (campaign and owner with a typed search, platform with
 * badge + name, stage), the secondary ones behind «مزيد من الفلاتر», everything read from and written to the URL (incl. the new
 * `late_reason`); the board is ONE sideways-scrolling row; the whole card opens the piece (Enter / Space too) while the drag
 * handle and «الخطوة التالية» keep their own action; a card shows its date. Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const api = await import('@/api/marketingContentApi')
const q = await import('@/components/marketingContent/planner/plannerQuery')
const helpers = await import('@/components/marketingContent/planner/plannerHelpers')
const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { default: MarketingPlannerPage } = await import('@/pages/marketing/MarketingPlannerPage')
const { default: FilterSelect } = await import('@/components/marketingContent/planner/FilterSelect')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const page = (data: unknown[], can: Raw = {}) => ok(data, { current_page: 1, last_page: 1, total: data.length, per_page: 50, can })

const rawPiece = (over: Raw = {}): Raw => ({
  id: 7,
  title: 'إعلان تجريبي',
  type: 'post',
  stage: 'writing',
  requires_design: false,
  lock_version: 1,
  campaign: { id: 3, title: 'حملة أولى' },
  versions: [{ id: 70, platform: 'instagram', is_active: true, status: 'draft', lock_version: 1, planned_publish_at: '2026-12-20T15:00:00Z' }],
  can: { move: { design: true, review: true } },
  ...over,
})

const CAMPAIGNS = [
  { id: 3, title: 'حملة أولى', status: 'active', program: { title: 'ورشة أ', starts_at: '2026-12-20T15:00:00Z' } },
  { id: 4, title: 'حملة ثانية', status: 'active', program: null },
]

function serve(pieces: Raw[] = [rawPiece()]) {
  http.get.mockImplementation((url: string, cfg?: { params?: Raw }) => {
    if (url === '/marketing/content/pieces') return page(pieces)
    if (url === '/marketing/content/campaigns') {
      if (cfg?.params?.search) return page([{ id: 9, title: 'حوكمة البيانات', status: 'active', program: null }])

      return page(CAMPAIGNS)
    }
    if (url === '/marketing/content/members') return ok([{ id: 11, name: 'روان' }, { id: 12, name: 'سامر' }])
    if (url === '/marketing/content/pieces/7') return ok(rawPiece())

    return ok([])
  })
}

function Loc() {
  const loc = useLocation()

  return <output data-testid="loc">{loc.pathname + loc.search}</output>
}

function renderPlanner(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/marketing/planner" element={<MarketingPlannerPage />} />
        <Route path="/dashboard/marketing/planner/pieces/:id" element={<MarketingPlannerPage />} />
      </Routes>
      <Loc />
    </MemoryRouter>,
  )
}

const loc = () => screen.getByTestId('loc').textContent ?? ''
const lastPiecesParams = () => {
  const calls = http.get.mock.calls.filter((c) => c[0] === '/marketing/content/pieces')

  return (calls.at(-1)?.[1] as { params: Raw }).params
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

describe('late_reason in the planner URL', () => {
  it('parses, serializes and sends late_reason; garbage is dropped; it counts as an overview filter with its own chip', async () => {
    const s = q.parsePlannerParams(new URLSearchParams('late_reason=design_due&platform=tiktok'))
    expect(s.lateReason).toBe('design_due')
    expect(q.plannerSearch(s)).toContain('late_reason=design_due')
    expect(q.toPieceFilters(s).late_reason).toBe('design_due')
    expect(api.pieceQuery({ late_reason: 'publish_due' }).late_reason).toBe('publish_due')
    expect(q.parsePlannerParams(new URLSearchParams('late_reason=nonsense')).lateReason).toBeNull()
    expect(q.overviewFilterCount(s)).toBe(1)

    renderPlanner('/dashboard/marketing/planner?late_reason=design_due')
    await waitFor(() => expect(lastPiecesParams()).toMatchObject({ late_reason: 'design_due' }))
    const chip = await screen.findByRole('button', { name: 'إزالة التصفية: التصميم متأخر' })
    fireEvent.click(chip)
    await waitFor(() => expect(loc()).not.toContain('late_reason'))
  })
})

describe('planner filters', () => {
  it('four primary filters; معلّقة / متأخرة / إظهار الملغاة behind «مزيد من الفلاتر», opened by itself when one is on', async () => {
    const { container, unmount } = renderPlanner('/dashboard/marketing/planner')
    const form = await screen.findByRole('search', { name: 'تصفية القطع' })
    for (const name of [/^الحملة/, /^المنصة/, /^مسؤول المحتوى/]) expect(within(form).getByRole('button', { name })).toBeInTheDocument()
    expect(within(form).getByLabelText('المرحلة')).toBeInTheDocument()

    const more = within(form).getByRole('button', { name: /مزيد من الفلاتر/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(within(form).getByLabelText('معلّقة')).not.toBeVisible()
    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    fireEvent.change(within(form).getByLabelText('متأخرة'), { target: { value: '1' } })
    await waitFor(() => expect(loc()).toContain('late=1'))
    expect(within(form).getByLabelText('إظهار الملغاة')).toBeInTheDocument()
    expect(await axeCheck(container)).toHaveNoViolations()
    unmount()

    renderPlanner('/dashboard/marketing/planner?on_hold=1&cancelled=1')
    const again = await screen.findByRole('button', { name: /مزيد من الفلاتر \(2\)/ })
    expect(again).toHaveAttribute('aria-expanded', 'true')
    expect((screen.getByLabelText('معلّقة') as HTMLSelectElement).value).toBe('1')
  })

  it('campaign: typed search asks the server and picking writes ?campaign=', async () => {
    renderPlanner('/dashboard/marketing/planner')
    fireEvent.click(await screen.findByRole('button', { name: /^الحملة/ }))
    const search = screen.getByRole('combobox', { name: 'بحث في الحملة' })
    expect(search).toHaveFocus()
    const list = screen.getByRole('listbox', { name: 'الحملة' })
    // The program's name and date as a second line, so two campaigns with the same title can be told apart.
    expect(within(list).getByRole('option', { name: /حملة أولى.*ورشة أ/ })).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'حوك' } })
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns', expect.objectContaining({ params: { search: 'حوك', per_page: 50 } })), { timeout: 2000 })
    const found = await within(list).findByRole('option', { name: /حوكمة البيانات/ })
    fireEvent.click(found)
    await waitFor(() => expect(loc()).toContain('campaign=9'))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('button', { name: /^الحملة/ })).toHaveTextContent('حوكمة البيانات')
    await waitFor(() => expect(lastPiecesParams()).toMatchObject({ campaign: 9 }))
  })

  it('owner: typed search filters the list; arrows + Enter pick; Escape closes back on the button', async () => {
    renderPlanner('/dashboard/marketing/planner')
    const button = await screen.findByRole('button', { name: /^مسؤول المحتوى/ })
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/members', expect.anything()))
    fireEvent.click(button)
    const search = screen.getByRole('combobox', { name: 'بحث في مسؤول المحتوى' })
    fireEvent.change(search, { target: { value: 'سام' } })
    const list = screen.getByRole('listbox', { name: 'مسؤول المحتوى' })
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(1))
    expect(search).toHaveAttribute('aria-activedescendant', within(list).getByRole('option', { name: 'سامر' }).id)
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => expect(loc()).toContain('owner=12'))

    fireEvent.click(screen.getByRole('button', { name: /^مسؤول المحتوى/ }))
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'بحث في مسؤول المحتوى' }), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('button', { name: /^مسؤول المحتوى/ })).toHaveFocus()
  })

  it('platform: each option is the official logo AND the name; the URL drives the selection', async () => {
    renderPlanner('/dashboard/marketing/planner?platform=tiktok')
    const button = await screen.findByRole('button', { name: /^المنصة/ })
    // the logo is decorative beside the written name (no second announcement)
    expect(button.querySelector('[data-platform="tiktok"]')).toHaveAttribute('aria-hidden', 'true')
    expect(button).toHaveTextContent('تيك توك')
    fireEvent.click(button)
    const list = screen.getByRole('listbox', { name: 'المنصة' })
    const ig = within(list).getByRole('option', { name: 'إنستغرام' })
    expect(ig.querySelector('[data-platform="instagram"] svg')).not.toBeNull()
    expect(within(list).getByRole('option', { name: 'تيك توك' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(within(list).getByRole('option', { name: 'كل المنصات' }))
    await waitFor(() => expect(loc()).not.toContain('platform='))
  })
})

describe('planner board', () => {
  it('all stages in ONE scrollable row that the keyboard can reach', async () => {
    const { container } = renderPlanner('/dashboard/marketing/planner')
    const board = await screen.findByTestId('planner-board')
    expect(board).toHaveAttribute('data-layout', 'row')
    expect(board).toHaveAttribute('tabindex', '0')
    expect(board.className).toContain('overflow-x-auto')
    const columns = board.querySelectorAll(':scope > section')
    expect(columns.length).toBe(api.FLOW_STAGES.length)
    expect((columns[0] as HTMLElement).style.flex).toContain('16rem')
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('the whole card opens the piece (also Enter / Space); the handle and «الخطوة التالية» keep their own action; the date shows', async () => {
    renderPlanner('/dashboard/marketing/planner')
    const board = await screen.findByTestId('planner-board')
    const card = await within(board).findByRole('article')
    const link = within(card).getByRole('link', { name: 'إعلان تجريبي' })
    // The title link is stretched over the whole card (a pseudo-element covering the article).
    expect(link.className).toContain('after:absolute')
    expect(link.className).toContain('after:inset-0')
    expect(card.className).toContain('relative')
    expect(within(card).getByTestId('piece-card-date')).toHaveTextContent(/^النشر: .*2026/)

    const handle = within(card).getByRole('button', { name: 'اسحب «إعلان تجريبي» إلى مرحلة أخرى' })
    expect(handle.parentElement?.className).toContain('z-10')
    fireEvent.click(handle)
    expect(loc()).toBe('/dashboard/marketing/planner')
    const next = within(card).getByRole('button', { name: /^الخطوة التالية/ })
    expect(next.className).toContain('z-10')
    // The stretched link never starts a browser URL drag; the handle shows the grab cursor; flags and badges sit above the link.
    expect(link).toHaveAttribute('draggable', 'false')
    expect(handle).toHaveClass('cursor-grab', 'active:cursor-grabbing')
    expect(within(card).getByRole('group', { name: 'المنصات' })).toHaveClass('relative', 'z-10')

    fireEvent.keyDown(link, { key: ' ' })
    await waitFor(() => expect(loc()).toBe('/dashboard/marketing/planner/pieces/7'))
  })

  it('cardDate: planned publish, else proposed, else the due date of the step the piece is in, else none', () => {
    const p = (over: Raw) => api.normalizePiece(rawPiece(over))
    const dues = { versions: [], design_due_at: '2026-12-19T10:00:00Z', content_due_at: '2026-12-18T10:00:00Z' }
    expect(helpers.cardDate(p({}))).toEqual({ label: 'النشر', iso: '2026-12-20T15:00:00Z' })
    expect(helpers.cardDate(p({ versions: [], proposed_publish_at: '2026-12-22T10:00:00Z' }))).toEqual({ label: 'مقترح', iso: '2026-12-22T10:00:00Z' })
    expect(helpers.cardDate(p({ ...dues, stage: 'writing' }))).toEqual({ label: 'تسليم', iso: '2026-12-18T10:00:00Z' })
    expect(helpers.cardDate(p({ ...dues, stage: 'design', requires_design: true }))).toEqual({ label: 'تسليم', iso: '2026-12-19T10:00:00Z' })
    // Past those steps an old due date is not shown.
    for (const stage of ['review', 'approved', 'scheduled', 'published', 'cancelled']) expect(helpers.cardDate(p({ ...dues, stage })), stage).toBeNull()
    expect(helpers.cardDate(p({ versions: [] }))).toBeNull()
  })
})

describe('FilterSelect (review fixes)', () => {
  const OPTIONS = [
    { value: '1', label: 'مؤسسة الرؤية' },
    { value: '2', label: 'شؤون الطلاب' },
    { value: '3', label: 'هيئة البيانات' },
  ]

  it('the popup opens from its start edge, never wider than the screen; the list is tall enough for six platforms', () => {
    render(<FilterSelect label="المنصة" allLabel="كل المنصات" value={null} options={OPTIONS} onChange={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: /^المنصة/ }))
    const popup = screen.getByTestId('filter-select-popup')
    expect(popup).toHaveClass('start-0', 'max-w-[calc(100vw-1rem)]')
    expect(popup.className).not.toContain('inset-x-0')
    expect(screen.getByRole('listbox', { name: 'المنصة' })).toHaveClass('max-h-[min(22rem,60dvh)]')
  })

  it('low on a phone screen the popup opens upward and its list is capped to the room it has', () => {
    const rect = (top: number, height: number, left = 10, width = 300) =>
      ({ top, bottom: top + height, height, left, right: left + width, width, x: left, y: top, toJSON: () => ({}) }) as DOMRect
    const original = Element.prototype.getBoundingClientRect
    const height = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.getAttribute('aria-haspopup') === 'listbox') return rect(700, 40)
      if (this.getAttribute('data-testid') === 'filter-select-popup') return rect(744, 800)
      if (this.getAttribute('role') === 'listbox') return rect(790, 740)

      return original.call(this)
    }
    try {
      render(<FilterSelect label="الحملة" allLabel="كل الحملات" value={null} options={OPTIONS} searchable onChange={() => undefined} />)
      fireEvent.click(screen.getByRole('button', { name: /^الحملة/ }))
      const popup = screen.getByTestId('filter-select-popup')
      expect(popup.style.bottom).toBe('100%')
      expect(popup.style.top).toBe('auto')
      // Room above = 700 - 8; the search row (800 - 740 = 60) stays, the list gets the rest.
      expect(screen.getByRole('listbox').style.maxHeight).toBe('632px')
    } finally {
      Element.prototype.getBoundingClientRect = original
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
    }
  })

  it('search folds ؤ / ئ / hamza forms; the highlight stays inside a shrinking list; closing clears the search', () => {
    const onSearch = vi.fn()
    const onChange = vi.fn()
    render(
      <div>
        <FilterSelect label="الحملة" allLabel="كل الحملات" value={null} options={OPTIONS} searchable onSearch={onSearch} onChange={onChange} />
        <p>خارج</p>
      </div>,
    )
    fireEvent.click(screen.getByRole('button', { name: /^الحملة/ }))
    const search = screen.getByRole('combobox', { name: 'بحث في الحملة' })
    // Highlight the last row (index 3 with «كل الحملات»), then narrow the list to one row: Enter still picks a real option.
    for (let i = 0; i < 3; i++) fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.change(search, { target: { value: 'شوون' } })
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['شؤون الطلاب'])
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('2')

    fireEvent.click(screen.getByRole('button', { name: /^الحملة/ }))
    fireEvent.change(screen.getByRole('combobox', { name: 'بحث في الحملة' }), { target: { value: 'هييه' } })
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['هيئة البيانات'])
    onSearch.mockClear()
    fireEvent.mouseDown(screen.getByText('خارج'))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onSearch).toHaveBeenCalledWith('')
  })
})
