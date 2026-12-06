import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, AxiosHeaders } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/api/axios', () => ({ default: { get, post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

import ProgramsSuggestionImpact from '@/components/programs-manager/ProgramsSuggestionImpact'
import { normalizeSuggestionImpact } from '@/api/programsSuggestionsOverviewApi'

function row(id: number, n: number) {
  return {
    course: { id, title: `ورشة ${id}`, slug: `w-${id}` },
    starts_at: '2026-12-10T17:00:00Z',
    viewers: n,
    registered_via_suggestion: n - 1,
    pending_via_suggestion: 1,
    joined_after: n - 2,
    by_source: { dashboard_suggestion: n - 1, whatsapp: 2, share_link: 3, other: 0, unknown: 4 },
  }
}

function body(page: number, rows: unknown[]) {
  return {
    data: {
      items: rows,
      totals: { viewers: 40, registered_via_suggestion: 12, pending_via_suggestion: 3, joined_after: 9, by_source: { dashboard_suggestion: 12, whatsapp: 5, share_link: 7, other: 1, unknown: 20 } },
      pagination: { current_page: page, per_page: 10, total: 13, last_page: 2 },
    },
  }
}

beforeEach(() => {
  get.mockClear()
})

describe('«أثر اقتراحات الورش»', () => {
  it('shows totals over all workshops, a row per workshop with sources kept apart, and pages on the server', async () => {
    get.mockResolvedValueOnce({ data: body(1, [row(1, 5), row(2, 8)]) }).mockResolvedValueOnce({ data: body(2, [row(3, 6)]) })
    render(<ProgramsSuggestionImpact />)

    expect(await screen.findByTestId('impact-total-viewers')).toHaveTextContent('40')
    expect(screen.getByTestId('impact-total-registered')).toHaveTextContent('12')
    expect(screen.getByTestId('impact-total-pending')).toHaveTextContent('3')
    expect(screen.getByTestId('impact-total-joined')).toHaveTextContent('9')
    expect(screen.getByTestId('impact-total-sources').textContent).toContain('واتساب 5')
    expect(screen.getByTestId('impact-total-sources').textContent).toContain('غير معروف 20')
    const rows = screen.getAllByTestId('impact-row')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]!).getByText('اقتراح اللوحة:').parentElement).toHaveTextContent('اقتراح اللوحة: 4')
    expect(get).toHaveBeenCalledWith('/admin/programs-suggestions/overview', expect.objectContaining({ params: { per_page: 10 } }))

    fireEvent.click(screen.getByRole('button', { name: /التالي/ }))
    await waitFor(() => expect(screen.getAllByTestId('impact-row')).toHaveLength(1))
    expect(get).toHaveBeenLastCalledWith('/admin/programs-suggestions/overview', expect.objectContaining({ params: { per_page: 10, page: 2 } }))
    // totals are the server's, not a sum of the page on screen
    expect(screen.getByTestId('impact-total-viewers')).toHaveTextContent('40')
  })

  it('sends the period and goes back to page 1', async () => {
    get.mockResolvedValue({ data: body(1, [row(1, 5)]) })
    render(<ProgramsSuggestionImpact />)
    await screen.findByTestId('impact-total-viewers')
    fireEvent.change(screen.getByTestId('impact-from'), { target: { value: '2026-12-01' } })
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith('/admin/programs-suggestions/overview', expect.objectContaining({ params: { per_page: 10, from: '2026-12-01' } })),
    )
  })

  it('is hidden for a caller without access (403)', async () => {
    const headers = new AxiosHeaders()
    const forbidden = new AxiosError('fail', '403', { headers }, null, { status: 403, statusText: '', headers, config: { headers }, data: {} })
    get.mockImplementation(async () => {
      throw forbidden
    })
    const { container } = render(<ProgramsSuggestionImpact />)
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('normalizes defensively (bare body, meta pagination, junk counts)', () => {
    const n = normalizeSuggestionImpact({ items: [row(1, 3), { course: { id: 'x' } }], totals: { viewers: '7', joined_after: -2 }, meta: { current_page: 1, last_page: 1, total: 1 } })
    expect(n.rows).toHaveLength(1)
    expect(n.totals.viewers).toBe(7)
    expect(n.totals.joinedAfter).toBe(0)
    expect(n.pagination.lastPage).toBe(1)
  })

  it('shows «نقروا على الاقتراح» and the server definitions as «كيف تُحسب هذه الأرقام» when the server sends them', async () => {
    const b = body(1, [{ ...row(1, 5), engaged: 3 }])
    const withNew = {
      data: {
        ...b.data,
        totals: { ...b.data.totals, engaged: 17 },
        definitions: {
          // the live server prefixes its own label; an older wording may not
          dashboard_suggestion: 'اقتراح اللوحة: تسجيل بعد نقرة مسجّلة على بطاقة الاقتراح من الحساب نفسه خلال 7 أيام.',
          whatsapp: 'واتساب: التسجيلات عبر الرابط الموسوم فقط.',
          share_link: 'الرابط العادي، لأنه قد يُعاد نشره في أي قناة.',
        },
      },
    }
    get.mockResolvedValueOnce({ data: withNew })
    render(<ProgramsSuggestionImpact />)

    expect(await screen.findByTestId('impact-total-engaged')).toHaveTextContent('نقروا على الاقتراح')
    expect(screen.getByTestId('impact-total-engaged')).toHaveTextContent('17')
    expect(screen.getByRole('columnheader', { name: 'نقروا على الاقتراح' })).toBeInTheDocument()
    expect(screen.getByTestId('impact-row-engaged')).toHaveTextContent('3')
    const note = screen.getByTestId('impact-definitions')
    expect(within(note).getByRole('heading', { name: 'كيف تُحسب هذه الأرقام' })).toBeInTheDocument()
    // each label printed exactly once, whether or not the server text already starts with it
    expect(within(note).getByTestId('impact-definition-whatsapp').textContent).toBe('واتساب: التسجيلات عبر الرابط الموسوم فقط.')
    expect(within(note).getByTestId('impact-definition-dashboard_suggestion').textContent).toBe(
      'اقتراح اللوحة: تسجيل بعد نقرة مسجّلة على بطاقة الاقتراح من الحساب نفسه خلال 7 أيام.',
    )
    expect(within(note).getByTestId('impact-definition-share_link').textContent).toBe('رابط المشاركة: الرابط العادي، لأنه قد يُعاد نشره في أي قناة.')
    for (const label of ['اقتراح اللوحة', 'واتساب', 'رابط المشاركة']) {
      expect(note.textContent?.split(`${label}:`).length).toBe(2)
    }
  })

  it('an older server (no `engaged`, no `definitions`) shows neither', async () => {
    get.mockResolvedValueOnce({ data: body(1, [row(1, 5)]) })
    render(<ProgramsSuggestionImpact />)
    await screen.findByTestId('impact-total-viewers')
    expect(screen.queryByTestId('impact-total-engaged')).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'نقروا على الاقتراح' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('impact-definitions')).not.toBeInTheDocument()
    const n = normalizeSuggestionImpact({ items: [], totals: {}, definitions: { whatsapp: '  ', other: 'x' } })
    expect(n.totals.engaged).toBeNull()
    expect(n.definitions).toBeNull()
  })
})

describe('«أثر اقتراحات الورش» driven by the dashboard filters (PMD-1)', () => {
  it('hides its own period inputs, sends the dashboard period + zone + instructor, and goes back to page 1 when they change', async () => {
    get.mockResolvedValue({ data: body(1, [row(1, 5)]) })
    const { rerender } = render(<ProgramsSuggestionImpact external={{ from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh', instructorId: 7 }} />)
    await screen.findByTestId('impact-total-viewers')
    expect(screen.queryByTestId('impact-from')).toBeNull()
    expect(get).toHaveBeenLastCalledWith('/admin/programs-suggestions/overview', expect.objectContaining({ params: { per_page: 10, from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh', instructor_id: 7 } }))

    fireEvent.click(screen.getByRole('button', { name: /التالي/ }))
    await waitFor(() => expect(get).toHaveBeenLastCalledWith('/admin/programs-suggestions/overview', expect.objectContaining({ params: expect.objectContaining({ page: 2 }) })))

    rerender(<ProgramsSuggestionImpact external={{ from: '2026-11-01', to: '2026-11-30', tz: 'Asia/Riyadh', instructorId: null }} />)
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith('/admin/programs-suggestions/overview', expect.objectContaining({ params: { per_page: 10, from: '2026-11-01', to: '2026-11-30', tz: 'Asia/Riyadh' } })),
    )
  })
})

describe('«أثر اقتراحات الورش» compact (dashboard)', () => {
  it('shows the first 5 workshops with «عرض المزيد», and the definitions closed', async () => {
    const rows = Array.from({ length: 8 }, (_, i) => row(i + 1, 5))
    get.mockResolvedValue({ data: { data: { ...body(1, rows).data, definitions: { whatsapp: 'واتساب: رابط مُعلَّم' } } } })
    render(<ProgramsSuggestionImpact compact external={{ from: null, to: null, tz: 'Asia/Riyadh', instructorId: null }} />)
    await screen.findByTestId('impact-total-viewers')
    expect(screen.getAllByTestId('impact-card')).toHaveLength(5)
    expect(screen.getAllByTestId('impact-row')).toHaveLength(5)
    const more = screen.getByTestId('impact-more')
    expect(more).toHaveTextContent('عرض المزيد (3)')
    fireEvent.click(more)
    expect(screen.getAllByTestId('impact-card')).toHaveLength(8)
    expect(more).toHaveTextContent('عرض أقل')
    const defs = screen.getByTestId('impact-definitions')
    expect(defs.tagName).toBe('DETAILS')
    expect(defs).not.toHaveAttribute('open')
  })

  it('the standalone section keeps every row and no «عرض المزيد»', async () => {
    get.mockResolvedValue({ data: body(1, Array.from({ length: 8 }, (_, i) => row(i + 1, 5))) })
    render(<ProgramsSuggestionImpact />)
    await screen.findByTestId('impact-total-viewers')
    expect(screen.getAllByTestId('impact-card')).toHaveLength(8)
    expect(screen.queryByTestId('impact-more')).toBeNull()
  })
})
