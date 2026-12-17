import { beforeEach, describe, expect, it, vi } from 'vitest'
import { axeCheck } from './axe'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import type { ItemRow, ProgramsSummary, RecordsPage, RegistrationRow } from '@/api/insightsApi'
import { BLOCK_MISSING, formatInstant } from '@/pages/insights/insightsFormat'

/**
 * «مؤشرات البرامج والمسارات»: the filters live in the URL and reach the API, a null rate reads «—» (never 0%), every number opens its
 * rows in a paginated window, and a row links to the program only when the server says the viewer may open it.
 */

const api = vi.hoisted(() => ({
  fetchProgramsInsightsSummary: vi.fn(),
  fetchProgramsInsightsRecords: vi.fn(),
}))
vi.mock('@/api/insightsApi', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'x', role: 'programs_manager', timezone: 'Asia/Riyadh' } }) }))

import ProgramsInsightsPage from '@/pages/insights/ProgramsInsightsPage'

const SOURCES = [
  ['whatsapp', 'واتساب'],
  ['instagram', 'إنستغرام'],
  ['telegram', 'تيليجرام'],
  ['linkedin', 'لينكدإن'],
  ['tiktok', 'تيك توك'],
  ['public', 'الرابط العام'],
  ['unknown', 'غير معروف'],
] as const

function summary(over: Partial<ProgramsSummary> = {}): ProgramsSummary {
  const zero = { total: 0, upcoming: 0, in_progress: 0, executed: 0, unscheduled: 0 }
  return {
    range: { start_utc: null, end_utc: null },
    now: '2026-12-15T10:00:00Z',
    programs: { total: 5, upcoming: 2, in_progress: 1, executed: 2, unscheduled: 0, by_type: { workshop: { ...zero, total: 3 }, course: { ...zero, total: 2 }, path: zero } },
    workshop_requests: {
      applicable: true,
      total: 4,
      stages: Array.from({ length: 7 }, (_, i) => ({ stage: `step_${i + 1}`, step: i + 1, label: `مرحلة ${i + 1}`, count: i === 0 ? 2 : 0 })),
      rejected: { stage: 'rejected', label: 'مرفوض', count: 1 },
      final_approved: { stage: 'final_approved', label: 'معتمد نهائيًا', count: 1 },
    },
    registrations: { registrations: 10, attendees: 0, attendance_rate: 0 },
    occupancy: { items_with_capacity: 0, capacity: 0, registrations: 0, occupancy_rate: null },
    sources: SOURCES.map(([source, label]) => ({
      source,
      label,
      registrations: source === 'tiktok' ? 4 : 0,
      attendees: source === 'tiktok' ? 1 : 0,
      attendance_rate: source === 'tiktok' ? 0.25 : null,
    })),
    definitions: { rates: 'النسب كسور بين 0 و1.' },
    ...over,
  }
}

function item(id: number, over: Partial<ItemRow> = {}): ItemRow {
  return {
    type: 'workshop',
    type_label: 'ورشة',
    id,
    slug: `w-${id}`,
    title: `ورشة ${id}`,
    state: 'upcoming',
    state_label: 'قادم',
    starts_at: '2026-12-20T15:00:00Z',
    ends_at: '2026-12-20T17:00:00Z',
    delivery_mode: 'remote',
    capacity: null,
    registrations: 0,
    attendees: 0,
    attendance_rate: null,
    occupancy_rate: null,
    workshop_request_id: 31,
    links: { program: { type: 'workshop', id, slug: `w-${id}`, details_path: `/dashboard/admin/programs/${id}` }, workshop_request: { id: 31, path: '/dashboard/admin/workshop-requests/31' } },
    can_open_program: true,
    can_open_request: false,
    ...over,
  }
}

function page(rows: ItemRow[], p: number, last: number, total: number): RecordsPage<ItemRow> {
  return { metric: 'programs', data: rows, pagination: { page: p, per_page: 20, total, last_page: last } }
}

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.search}</output>
}

/** The browser's «رجوع». */
function BackButton() {
  const navigate = useNavigate()
  return <button type="button" data-testid="history-back" onClick={() => navigate(-1)}>back</button>
}

function renderAt(url: string, before: string[] = []) {
  return render(
    <MemoryRouter initialEntries={[...before, url]} initialIndex={before.length}>
      <Routes>
        <Route path="/dashboard/programs/insights" element={<><ProgramsInsightsPage /><LocationProbe /><BackButton /></>} />
        <Route path="/dashboard" element={<p data-testid="previous-page">لوحة</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  api.fetchProgramsInsightsSummary.mockReset().mockResolvedValue(summary())
  api.fetchProgramsInsightsRecords.mockReset()
})

describe('filters', () => {
  it('reads the filters from the URL and sends them with the viewer zone', async () => {
    renderAt('/dashboard/programs/insights?from=2026-12-01&to=2026-12-31&type=course&delivery_mode=hybrid')
    await screen.findByTestId('pi-programs')
    expect(api.fetchProgramsInsightsSummary).toHaveBeenCalledWith(
      { from: '2026-12-01', to: '2026-12-31', type: 'course', deliveryMode: 'hybrid', requestStatus: null },
      'Asia/Riyadh',
    )
  })

  it('a filter chip writes the URL and reloads with it', async () => {
    renderAt('/dashboard/programs/insights')
    await screen.findByTestId('pi-programs')
    fireEvent.click(within(screen.getByTestId('filter-mode')).getByRole('button', { name: 'عن بُعد' }))
    fireEvent.click(within(screen.getByTestId('filter-type')).getByRole('button', { name: 'مسارات' }))
    await waitFor(() =>
      expect(api.fetchProgramsInsightsSummary).toHaveBeenLastCalledWith(
        { from: null, to: null, type: 'path', deliveryMode: 'remote', requestStatus: null },
        'Asia/Riyadh',
      ),
    )
    expect(screen.getByTestId('location').textContent).toContain('delivery_mode=remote')
    expect(screen.getByTestId('location').textContent).toContain('type=path')
  })
})

describe('one program (?item=, the «نتائج الحملة» cross-check)', () => {
  it('limits every call to that program, in the zone the link brought, and names it in a removable chip', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(12, { title: 'ورشة تجريبية' })], 1, 1, 1))
    renderAt('/dashboard/programs/insights?item=workshop:12&from=2026-12-01&to=2026-12-15&tz=Europe%2FAmsterdam')

    await waitFor(() =>
      expect(api.fetchProgramsInsightsSummary).toHaveBeenCalledWith(
        { from: '2026-12-01', to: '2026-12-15', type: null, deliveryMode: null, requestStatus: null, item: 'course:12' },
        'Europe/Amsterdam',
      ),
    )
    // the name comes from that program's own row (no period, one row)
    expect(api.fetchProgramsInsightsRecords).toHaveBeenCalledWith(
      { from: null, to: null, type: null, deliveryMode: null, requestStatus: null, item: 'course:12' },
      'Europe/Amsterdam',
      'programs',
      { per_page: '1' },
      1,
    )
    const chip = await screen.findByTestId('filter-item')
    await waitFor(() => expect(chip).toHaveTextContent('برنامج محدد: ورشة تجريبية'))
    expect(chip).toHaveTextContent('عدا طلبات الورش')
    expect(screen.getByTestId('zone-note')).toHaveTextContent('هولندا')

    // a drill-down keeps the narrowing
    api.fetchProgramsInsightsRecords.mockResolvedValue({ metric: 'registrations', data: [], pagination: { page: 1, per_page: 20, total: 0, last_page: 1 } })
    fireEvent.click(await screen.findByTestId('tile-registrations'))
    await waitFor(() =>
      expect(api.fetchProgramsInsightsRecords).toHaveBeenLastCalledWith(
        expect.objectContaining({ item: 'course:12', from: '2026-12-01' }),
        'Europe/Amsterdam',
        'registrations',
        {},
        1,
      ),
    )
  })

  it('without a known title the chip names the id; removing it reloads every program and keeps the other filters', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([], 1, 1, 0))
    renderAt('/dashboard/programs/insights?item=learning_path:7&type=path')
    const chip = await screen.findByTestId('filter-item')
    await waitFor(() => expect(chip).toHaveTextContent('برنامج محدد: المسار رقم 7'))

    fireEvent.click(within(chip).getByRole('button', { name: 'إزالة التحديد: برنامج محدد: المسار رقم 7' }))
    await waitFor(() => expect(screen.queryByTestId('filter-item')).not.toBeInTheDocument())
    expect(api.fetchProgramsInsightsSummary).toHaveBeenLastCalledWith(
      { from: null, to: null, type: 'path', deliveryMode: null, requestStatus: null },
      'Asia/Riyadh',
    )
    expect(screen.getByTestId('location').textContent).toBe('?type=path')
  })

  it('a title row of another program (a stale answer, another id or kind) is never shown as this one; the id is', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(99, { title: 'برنامج آخر' })], 1, 1, 1))
    const { unmount } = renderAt('/dashboard/programs/insights?item=course:12')
    const chip = await screen.findByTestId('filter-item')
    await waitFor(() => expect(api.fetchProgramsInsightsRecords).toHaveBeenCalled())
    await screen.findByTestId('pi-programs')
    expect(chip).toHaveTextContent('برنامج محدد: البرنامج رقم 12')
    expect(chip).not.toHaveTextContent('برنامج آخر')
    unmount()

    // same id, wrong kind: a workshop row is not the learning path 12
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(12, { title: 'ورشة بنفس الرقم' })], 1, 1, 1))
    renderAt('/dashboard/programs/insights?item=path:12')
    const pathChip = await screen.findByTestId('filter-item')
    await screen.findByTestId('pi-programs')
    expect(pathChip).toHaveTextContent('برنامج محدد: المسار رقم 12')
  })

  it('a learning path row names the path chip; an 18-digit id is read like the server reads it', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(7, { type: 'path', type_label: 'مسار', title: 'مسار تجريبي' })], 1, 1, 1))
    const { unmount } = renderAt('/dashboard/programs/insights?item=learning_path:7')
    const chip = await screen.findByTestId('filter-item')
    await waitFor(() => expect(chip).toHaveTextContent('برنامج محدد: مسار تجريبي'))
    unmount()

    api.fetchProgramsInsightsRecords.mockResolvedValue(page([], 1, 1, 0))
    renderAt('/dashboard/programs/insights?item=course:123456789012345678')
    await waitFor(() =>
      expect(api.fetchProgramsInsightsSummary).toHaveBeenLastCalledWith(expect.objectContaining({ item: 'course:123456789012345678' }), 'Asia/Riyadh'),
    )
  })

  it('the page with the program chip has no WCAG A/AA violations', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(12, { title: 'ورشة تجريبية' })], 1, 1, 1))
    const { container } = renderAt('/dashboard/programs/insights?item=workshop:12')
    const chip = await screen.findByTestId('filter-item')
    await waitFor(() => expect(chip).toHaveTextContent('ورشة تجريبية'))
    await screen.findByTestId('pi-programs')
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('an unreadable item or zone is ignored (every program, the viewer zone)', async () => {
    renderAt('/dashboard/programs/insights?item=quiz:3&tz=Mars%2FBase')
    await screen.findByTestId('pi-programs')
    expect(screen.queryByTestId('filter-item')).not.toBeInTheDocument()
    expect(api.fetchProgramsInsightsSummary).toHaveBeenCalledWith(
      { from: null, to: null, type: null, deliveryMode: null, requestStatus: null },
      'Asia/Riyadh',
    )
    expect(api.fetchProgramsInsightsRecords).not.toHaveBeenCalled()
  })
})

describe('numbers', () => {
  it('a null rate reads «—», a zero rate 0.0%, and the 7 sources are listed with TikTok, public and unknown', async () => {
    renderAt('/dashboard/programs/insights')
    await screen.findByTestId('pi-sources')
    expect(screen.getByTestId('tile-attendance-rate-value')).toHaveTextContent('0.0%')
    expect(screen.getByTestId('source-unknown-rate')).toHaveTextContent('—')
    expect(screen.getByTestId('source-unknown-rate')).not.toHaveTextContent('0')
    expect(screen.getByTestId('source-tiktok-rate')).toHaveTextContent('25.0%')
    for (const [, label] of SOURCES) expect(within(screen.getByTestId('sources-table')).getByText(label)).toBeInTheDocument()
    // no capacity anywhere: the occupancy card says so instead of a 0%
    expect(within(screen.getByTestId('pi-occupancy')).getByText('لا توجد برامج بسعة معتمدة ضمن الفلاتر')).toBeInTheDocument()
  })

  it('workshop requests do not apply to a course / path filter', async () => {
    api.fetchProgramsInsightsSummary.mockResolvedValue(summary({ workshop_requests: { ...summary().workshop_requests!, applicable: false } }))
    renderAt('/dashboard/programs/insights?type=course')
    expect(await screen.findByText('طلبات الورش لا تنطبق على فلتر الدورات أو المسارات')).toBeInTheDocument()
  })

  it('a 403 shows the no-access state, without a retry', async () => {
    api.fetchProgramsInsightsSummary.mockRejectedValue(Object.assign(new Error('403'), { isAxiosError: true, response: { status: 403 } }))
    renderAt('/dashboard/programs/insights')
    expect(await screen.findByText('لا تملك صلاحية العرض')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /إعادة المحاولة/ })).not.toBeInTheDocument()
  })
})

describe('drill-down', () => {
  it('a number opens its rows with the same filters, and the window paginates', async () => {
    api.fetchProgramsInsightsRecords.mockImplementation((_f, _tz, _metric, _params, p: number) =>
      Promise.resolve(p === 1 ? page([item(1), item(2)], 1, 2, 3) : page([item(3)], 2, 2, 3)),
    )
    renderAt('/dashboard/programs/insights?delivery_mode=remote')
    fireEvent.click(await screen.findByTestId('tile-programs-upcoming'))

    const dialog = await screen.findByTestId('records-dialog')
    expect(await within(dialog).findByText('ورشة 1')).toBeInTheDocument()
    expect(api.fetchProgramsInsightsRecords).toHaveBeenLastCalledWith(
      expect.objectContaining({ deliveryMode: 'remote' }), 'Asia/Riyadh', 'programs', { state: 'upcoming' }, 1,
    )
    expect(within(dialog).getByTestId('records-page-info')).toHaveTextContent('صفحة 1 من 2 · 3 سجل')
    expect(screen.getByTestId('location').textContent).toContain('drill=programs')

    fireEvent.click(within(dialog).getByTestId('records-next'))
    expect(await within(screen.getByTestId('records-dialog')).findByText('ورشة 3')).toBeInTheDocument()
    expect(api.fetchProgramsInsightsRecords).toHaveBeenLastCalledWith(expect.anything(), 'Asia/Riyadh', 'programs', { state: 'upcoming' }, 2)
    expect(screen.getByTestId('records-next')).toBeDisabled()
  })

  it('a source count opens the registrations of that source (attendees only for the attendance column)', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue({ metric: 'registrations', data: [], pagination: { page: 1, per_page: 20, total: 0, last_page: 1 } })
    renderAt('/dashboard/programs/insights')
    fireEvent.click(await screen.findByTestId('source-tiktok-attendees'))
    await waitFor(() =>
      expect(api.fetchProgramsInsightsRecords).toHaveBeenLastCalledWith(expect.anything(), 'Asia/Riyadh', 'registrations', { source: 'tiktok', attended: '1' }, 1),
    )
    expect(await screen.findByText('لا توجد سجلات لهذا المؤشر')).toBeInTheDocument()
  })

  it('links to the program / the request only when can_open_* is true', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(1), item(2, { can_open_program: false, can_open_request: false })], 1, 1, 2))
    renderAt('/dashboard/programs/insights?drill=programs')
    const dialog = await screen.findByTestId('records-dialog')
    const link = await within(dialog).findByTestId('program-link-workshop-1')
    expect(link.tagName).toBe('A')
    expect(link).toHaveAttribute('href', '/dashboard/admin/programs/1')
    expect(within(dialog).queryByTestId('program-link-workshop-2')).not.toBeInTheDocument()
    expect(within(dialog).getByTestId('program-link-workshop-2-text')).toHaveTextContent('ورشة 2')
    // can_open_request false: the request number is plain text
    expect(within(dialog).queryByRole('link', { name: '#31' })).not.toBeInTheDocument()
  })
})

describe('day-only dates', () => {
  function registration(id: number, registeredAt: string | null): RegistrationRow {
    return {
      row_id: id,
      row_kind: 'registration',
      item: { type: 'workshop', id: 1, slug: 'w-1', title: 'ورشة 1' },
      source: 'tiktok',
      source_label: 'تيك توك',
      attended: false,
      registered_at: registeredAt,
      links: { program: { type: 'workshop', id: 1, slug: 'w-1', details_path: null } },
      can_open_program: false,
    }
  }

  it('the registrations window shows registered_at ("2026-12-15") as that date only: no time, no zone shift', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue({
      metric: 'registrations',
      data: [registration(7, '2026-12-15'), registration(8, '2026-12-01'), registration(9, null)],
      pagination: { page: 1, per_page: 20, total: 3, last_page: 1 },
    })
    renderAt('/dashboard/programs/insights?drill=registrations')
    const cell = await screen.findByTestId('registration-day-7')
    expect(cell.textContent).toBe('15 ديسمبر 2026')
    expect(cell.textContent).not.toMatch(/\d:\d/)
    // the first of a month stays the first (a UTC-midnight reading would slide to 30 November west of UTC)
    expect(screen.getByTestId('registration-day-8').textContent).toBe('1 ديسمبر 2026')
    expect(screen.getByTestId('registration-day-9').textContent).toBe('—')
  })

  it('a day-only value never gains a time in any zone, while a full timestamp keeps its time in the viewer zone', () => {
    expect(formatInstant('2026-12-01', 'America/Los_Angeles')).toBe('1 ديسمبر 2026')
    expect(formatInstant('2026-12-15', 'Pacific/Kiritimati')).toBe('15 ديسمبر 2026')
    expect(formatInstant('2026-12-15T22:30:00Z', 'Asia/Riyadh')).toBe('16 ديسمبر 2026، 01:30')
    expect(formatInstant('2026-02-30', 'Asia/Riyadh')).toBe('—')
  })
})

describe('history: a window closes the way it opened', () => {
  it('opened by a click: closing returns to the entry it came from, so «رجوع» then leaves the page instead of reopening it', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(1)], 1, 1, 1))
    renderAt('/dashboard/programs/insights?type=workshop', ['/dashboard'])
    fireEvent.click(await screen.findByTestId('tile-programs-total'))
    await screen.findByTestId('records-dialog')
    expect(screen.getByTestId('location').textContent).toContain('drill=programs')

    fireEvent.click(within(screen.getByTestId('records-dialog')).getByRole('button', { name: 'إغلاق النافذة' }))
    await waitFor(() => expect(screen.queryByTestId('records-dialog')).toBeNull())
    expect(screen.getByTestId('location').textContent).toBe('?type=workshop')

    fireEvent.click(screen.getByTestId('history-back'))
    expect(await screen.findByTestId('previous-page')).toBeInTheDocument()
  })

  it('«رجوع» while the window is open closes it', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(1)], 1, 1, 1))
    renderAt('/dashboard/programs/insights', ['/dashboard'])
    fireEvent.click(await screen.findByTestId('tile-programs-total'))
    await screen.findByTestId('records-dialog')
    fireEvent.click(screen.getByTestId('history-back'))
    await waitFor(() => expect(screen.queryByTestId('records-dialog')).toBeNull())
    expect(screen.getByTestId('location').textContent).toBe('')
  })

  it('opened by the URL itself (a shared link): closing stays on the page', async () => {
    api.fetchProgramsInsightsRecords.mockResolvedValue(page([item(1)], 1, 1, 1))
    renderAt('/dashboard/programs/insights?drill=programs', ['/dashboard'])
    const dialog = await screen.findByTestId('records-dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق النافذة' }))
    await waitFor(() => expect(screen.queryByTestId('records-dialog')).toBeNull())
    expect(screen.getByTestId('programs-insights-page')).toBeInTheDocument()
    expect(screen.getByTestId('location').textContent).toBe('')
  })
})

describe('a summary with omitted blocks', () => {
  it('renders an empty state per missing block instead of crashing', async () => {
    api.fetchProgramsInsightsSummary.mockResolvedValue(
      summary({ programs: null, workshop_requests: null, registrations: null, occupancy: null, sources: [], definitions: {} }),
    )
    renderAt('/dashboard/programs/insights')
    for (const id of ['pi-programs', 'pi-requests', 'pi-registrations', 'pi-occupancy']) {
      expect(within(await screen.findByTestId(id)).getByText(BLOCK_MISSING)).toBeInTheDocument()
    }
  })
})
