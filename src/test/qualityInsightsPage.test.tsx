import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { EXPORT_FAILED, InsightsExportError, normalizeQualitySummary, unknownSourceShare, type ItemRow, type QualityItemDetail, type QualitySummary } from '@/api/insightsApi'
import { BLOCK_MISSING } from '@/pages/insights/insightsFormat'

/**
 * «مؤشرات الجودة»: the period basis is stated, a null review time / rate is «—», a rejection reason the viewer may not read is
 * «غير متاح لك», «تصدير CSV» exports the chosen dataset with the current filters, and the per-program window shows «لا توجد تقييمات»
 * or the suppressed-question notice.
 */

const api = vi.hoisted(() => ({
  fetchQualityInsightsSummary: vi.fn(),
  fetchQualityInsightsRecords: vi.fn(),
  fetchQualityInsightsItem: vi.fn(),
  downloadQualityInsightsCsv: vi.fn(),
}))
vi.mock('@/api/insightsApi', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'x', role: 'quality_manager', timezone: 'Europe/Amsterdam' } }) }))
const toasts = vi.hoisted(() => ({ errorToast: vi.fn(), successToast: vi.fn() }))
vi.mock('@/lib/toast', async (orig) => ({ ...(await orig<object>()), ...toasts }))

import QualityInsightsPage from '@/pages/insights/QualityInsightsPage'

const SOURCES = ['whatsapp', 'instagram', 'telegram', 'linkedin', 'tiktok', 'public', 'unknown'].map((source) => ({
  source,
  label: source,
  registrations: 0,
  attendees: 0,
  attendance_rate: null,
}))

function summary(): QualitySummary {
  const stepLabels = ['مراجعة الجودة', 'البرامج', 'العمليات', 'المالية', 'التسويق', 'المراجعة النهائية', 'الاعتماد']
  return {
    range: { start_utc: null, end_utc: null },
    now: '2026-12-15T10:00:00Z',
    period_basis: { requests: 'submitted_at', decisions: 'decided_at', programs: 'meeting_starts_at' },
    pending: { first_review: { stage: 'step_1', step: 1, label: 'مراجعة الجودة', count: 2 }, final_review: { stage: 'step_6', step: 6, label: 'المراجعة النهائية', count: 0 } },
    workshop_requests: { applicable: true, total: 3, stages: [{ stage: 'step_1', label: 'مراجعة الجودة', count: 2 }, { stage: 'rejected', label: 'مرفوض', count: 1 }] },
    review_time: [
      { step: 1, label: 'مراجعة الجودة', decided: 2, measured: 2, avg_hours: 30, median_hours: 30 },
      { step: 6, label: 'المراجعة النهائية', decided: 0, measured: 0, avg_hours: null, median_hours: null },
    ],
    decisions: {
      quality: { approved: 1, rejected: 1 },
      by_step: stepLabels.map((label, i) => ({ step: i + 1, label, approved: i === 0 ? 1 : 0, rejected: i === 0 ? 1 : 0, acknowledged: 0, skipped: 0 })),
    },
    rejections: {
      total: 2,
      by_step: [],
      latest: [
        {
          workshop_request_id: 7, program_name: 'ورشة الجودة', step: 1, step_label: 'مراجعة الجودة', department_key: 'quality', status: 'rejected', status_label: 'رفض',
          entered_at: '2026-12-01T10:00:00Z', decided_at: '2026-12-02T16:00:00Z', duration_hours: 30, actor_name: 'مراجع', reason: 'خارج نطاق المركز',
          links: { workshop_request: { id: 7, path: '/dashboard/admin/workshop-requests/7' } }, can_open_request: true,
        },
        {
          workshop_request_id: 8, program_name: 'ورشة أخرى', step: 6, step_label: 'المراجعة النهائية', department_key: 'quality', status: 'rejected', status_label: 'رفض',
          entered_at: null, decided_at: '2026-12-03T10:00:00Z', duration_hours: null, actor_name: null, reason: null,
          links: { workshop_request: { id: 8, path: '/dashboard/admin/workshop-requests/8' } }, can_open_request: false,
        },
      ],
    },
    step_durations: [{ step: 1, label: 'مراجعة الجودة', measured: 2, avg_hours: 30, median_hours: 30 }, { step: 2, label: 'البرامج', measured: 0, avg_hours: null, median_hours: null }],
    cycle: { final_approvals: 0, avg_hours: null, median_hours: null },
    programs: { total: 2, executed: 1 },
    completeness: {
      attendance: { programs_executed: 1, with_attendance: 1, without_attendance: 0, rate: 1, registrations: 2, attendees: 1, attendance_rate: 0.5, meetings_started: 0, sheets_approved: 0, sheet_rate: null, programs_with_pending_sheets: 0 },
      evaluation: { programs_executed: 1, with_evaluation: 1, without_evaluation: 0, with_responses: 0, without_responses: 1, invitations_sent: 2, responses: 0, evaluators: 0, response_rate: 0, coverage_rate: 1 },
    },
    registrations: null,
    sources: [],
    definitions: {},
  }
}

function executedRow(): ItemRow {
  return {
    type: 'workshop', type_label: 'ورشة', id: 12, slug: 'w', title: 'ورشة منفذة', state: 'executed', state_label: 'منفَّذ',
    starts_at: '2026-12-05T15:00:00Z', ends_at: '2026-12-05T17:00:00Z', delivery_mode: 'remote', capacity: 20, registrations: 2, attendees: 1,
    attendance_rate: 0.5, occupancy_rate: 0.1, workshop_request_id: null,
    links: { program: { type: 'workshop', id: 12, slug: 'w', details_path: '/dashboard/admin/programs/12' }, workshop_request: null },
    can_open_program: false, can_open_request: false,
  }
}

function detail(evaluation: Partial<QualityItemDetail['evaluation']> = {}): QualityItemDetail {
  return {
    item: executedRow(),
    workshop_request: null,
    registrations: { registrations: 2, attendees: 1, attendance_rate: 0.5, sources: SOURCES },
    occupancy: { capacity: 20, occupied: 2, occupancy_rate: 0.1 },
    attendance: { registrations: 2, attendees: 1, attendance_rate: 0.5, meetings_started: 1, sheets_approved: 0, sheets_pending: 0 },
    evaluation: { invitations_sent: 2, responses: 0, evaluators: 0, response_rate: 0, average_rating: null, per_question: [], legacy: { count: 0, average_rating: null }, ...evaluation },
  }
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard/quality/insights" element={<QualityInsightsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  api.fetchQualityInsightsSummary.mockReset().mockResolvedValue(summary())
  api.fetchQualityInsightsRecords.mockReset()
  api.fetchQualityInsightsItem.mockReset()
  api.downloadQualityInsightsCsv.mockReset().mockResolvedValue(undefined)
  toasts.errorToast.mockReset()
})

describe('summary', () => {
  it('sends the request status filter, states the period basis and shows null times as «—»', async () => {
    renderAt('/dashboard/quality/insights?request_status=rejected&type=workshop')
    await screen.findByTestId('qi-review-time')
    expect(api.fetchQualityInsightsSummary).toHaveBeenCalledWith(
      { from: null, to: null, type: 'workshop', deliveryMode: null, requestStatus: 'rejected' },
      'Europe/Amsterdam',
    )
    expect(screen.getByTestId('qi-review-time')).toHaveTextContent('تاريخ القرار')
    expect(screen.getByTestId('zone-note')).toHaveTextContent('تاريخ تقديم الطلب')
    expect(screen.getByTestId('review-avg-1')).toHaveTextContent('30.0 ساعة (1.3 يوم)')
    expect(screen.getByTestId('review-avg-6')).toHaveTextContent('—')
    expect(screen.getByTestId('tile-cycle-avg-value')).toHaveTextContent('—')
    expect(screen.getByTestId('tile-sheet-rate-value')).toHaveTextContent('—')
    expect(screen.getByTestId('tile-response-rate-value')).toHaveTextContent('0.0%')
    // only steps with measured decisions are listed
    expect(screen.getByTestId('duration-1')).toBeInTheDocument()
    expect(screen.queryByTestId('duration-2')).not.toBeInTheDocument()
  })

  it('the latest rejections show the reason, or «غير متاح لك» when the server sends none; the request links only when it may be opened', async () => {
    renderAt('/dashboard/quality/insights')
    await screen.findByTestId('latest-rejections')
    expect(screen.getByTestId('rejection-reason-7')).toHaveTextContent('خارج نطاق المركز')
    expect(screen.getByTestId('rejection-reason-8')).toHaveTextContent('غير متاح لك')
    expect(screen.getByTestId('rejection-link-7')).toHaveAttribute('href', '/dashboard/admin/workshop-requests/7')
    expect(screen.queryByTestId('rejection-link-8')).not.toBeInTheDocument()
  })

  it('a pending tile opens the requests waiting at that review', async () => {
    api.fetchQualityInsightsRecords.mockResolvedValue({ metric: 'pending', data: [], pagination: { page: 1, per_page: 20, total: 0, last_page: 1 } })
    renderAt('/dashboard/quality/insights?delivery_mode=in_person')
    fireEvent.click(await screen.findByTestId('tile-pending-first'))
    await waitFor(() =>
      expect(api.fetchQualityInsightsRecords).toHaveBeenLastCalledWith(expect.objectContaining({ deliveryMode: 'in_person' }), 'Europe/Amsterdam', 'pending', { step: '1' }, 1),
    )
    expect(await within(screen.getByTestId('records-dialog')).findByText('بانتظار المراجعة الأولى')).toBeInTheDocument()
  })
})

describe('«تصدير CSV»', () => {
  it('exports the chosen dataset with the current filters', async () => {
    renderAt('/dashboard/quality/insights?from=2026-12-01&to=2026-12-31&request_status=in_progress')
    await screen.findByTestId('qi-pending')
    fireEvent.change(screen.getByTestId('export-dataset'), { target: { value: 'requests' } })
    fireEvent.click(screen.getByRole('button', { name: /تصدير CSV/ }))
    await waitFor(() =>
      expect(api.downloadQualityInsightsCsv).toHaveBeenCalledWith(
        { from: '2026-12-01', to: '2026-12-31', type: null, deliveryMode: null, requestStatus: 'in_progress' },
        'Europe/Amsterdam',
        'requests',
      ),
    )
  })

  it('says so when the export fails', async () => {
    api.downloadQualityInsightsCsv.mockRejectedValue(new Error('boom'))
    renderAt('/dashboard/quality/insights')
    await screen.findByTestId('qi-pending')
    fireEvent.click(screen.getByTestId('export-csv'))
    await waitFor(() => expect(toasts.errorToast).toHaveBeenCalledWith(EXPORT_FAILED))
  })

  it('shows the server Arabic message of a refused export', async () => {
    api.downloadQualityInsightsCsv.mockRejectedValue(new InsightsExportError('نطاق التصدير أكبر من المسموح (366 يومًا).', 422))
    renderAt('/dashboard/quality/insights')
    await screen.findByTestId('qi-pending')
    fireEvent.click(screen.getByTestId('export-csv'))
    await waitFor(() => expect(toasts.errorToast).toHaveBeenCalledWith('نطاق التصدير أكبر من المسموح (366 يومًا).'))
  })
})

describe('registrations and attendance by source (design round)', () => {
  const MARKETING = [
    ['whatsapp', 'واتساب', 52, 30], ['instagram', 'إنستغرام', 40, 20], ['telegram', 'تيليجرام', 0, 0], ['linkedin', 'لينكدإن', 29, 18],
    ['tiktok', 'تيك توك', 10, 4], ['facebook', 'فيسبوك', 5, 2], ['public', 'الرابط العام', 21, 9], ['unknown', 'غير معروف', 43, 10],
  ] as const
  const sources = MARKETING.map(([source, label, registrations, attendees]) => ({ source, label, registrations, attendees, attendance_rate: registrations ? attendees / registrations : null }))

  it('totals, «تسجيلات بلا مصدر» with its share, and the 8 buckets with the marketing labels', async () => {
    api.fetchQualityInsightsSummary.mockResolvedValue({ ...summary(), registrations: { registrations: 200, attendees: 93, attendance_rate: 0.465 }, sources })
    renderAt('/dashboard/quality/insights')
    const panel = await screen.findByTestId('qi-sources')
    expect(within(panel).getByTestId('tile-source-registrations-value')).toHaveTextContent('200')
    expect(within(panel).getByTestId('tile-source-attendees-value')).toHaveTextContent('93')
    expect(within(panel).getByTestId('tile-source-unknown-value')).toHaveTextContent('43')
    expect(within(panel).getByTestId('tile-source-unknown')).toHaveTextContent('21.5%')
    const table = within(panel).getByTestId('qi-sources-table')
    // the platform logo beside the name is decorative (aria-hidden; LinkedIn's mark is the letters «in»): read the spoken text
    const spoken = (h: HTMLElement) => {
      const c = h.cloneNode(true) as HTMLElement
      c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove())

      return c.textContent
    }
    expect(within(table).getAllByRole('rowheader').map(spoken)).toEqual(MARKETING.map(([, label]) => label))
    expect(within(table).getByRole('rowheader', { name: 'لينكدإن' })).toBeInTheDocument()
    expect(within(table).getByTestId('source-linkedin-rate')).toHaveTextContent('62.1%')
    // Every program of the period, not only campaign-linked ones: said once, so a different total from «نتائج الحملات» is expected.
    expect(within(panel).getByTestId('qi-sources-scope')).toHaveTextContent('لا البرامج المرتبطة بحملات فقط')
    // The marketing module's percent format (no trailing «.0»).
    expect(within(table).getByTestId('source-telegram-rate')).toHaveTextContent('—')
    expect(within(panel).getByTestId('tile-source-rate-value')).toHaveTextContent('46.5%')
  })

  it('an older server without the blocks shows no panel; the normalizer reads them', async () => {
    renderAt('/dashboard/quality/insights')
    await screen.findByTestId('qi-review-time')
    expect(screen.queryByTestId('qi-sources')).toBeNull()

    const n = normalizeQualitySummary({ registrations: { registrations: 4, attendees: 2, attendance_rate: 0.5 }, sources: [{ source: 'unknown', label: 'غير معروف', registrations: 1, attendees: 0, attendance_rate: 0 }] })
    expect(n.registrations).toEqual({ registrations: 4, attendees: 2, attendance_rate: 0.5 })
    expect(unknownSourceShare(n)).toEqual({ count: 1, share: 0.25 })
    expect(normalizeQualitySummary({}).sources).toEqual([])
    expect(normalizeQualitySummary({ sources: [{ source: 'public', label: '', registrations: 1, attendees: 1, attendance_rate: 1 }] }).sources[0].label).toBe('الرابط العام')
    expect(normalizeQualitySummary({}).registrations).toBeNull()
  })
})

describe('a summary with omitted blocks', () => {
  it('renders an empty state per missing block instead of crashing', async () => {
    api.fetchQualityInsightsSummary.mockResolvedValue({
      ...summary(),
      pending: null,
      workshop_requests: null,
      review_time: [],
      decisions: null,
      rejections: null,
      step_durations: [],
      cycle: null,
      completeness: null,
    } satisfies QualitySummary)
    renderAt('/dashboard/quality/insights')
    for (const id of ['qi-pending', 'qi-review-time', 'qi-decisions', 'qi-rejections', 'qi-cycle', 'qi-stages', 'qi-attendance', 'qi-evaluation']) {
      expect(within(await screen.findByTestId(id)).getByText(BLOCK_MISSING)).toBeInTheDocument()
    }
  })
})

describe('per-program window', () => {
  it('opens from an executed program row and says «لا توجد تقييمات» when there are no responses', async () => {
    api.fetchQualityInsightsRecords.mockResolvedValue({ metric: 'executed_programs', data: [executedRow()], pagination: { page: 1, per_page: 20, total: 1, last_page: 1 } })
    api.fetchQualityInsightsItem.mockResolvedValue(detail())
    renderAt('/dashboard/quality/insights')
    fireEvent.click(await screen.findByTestId('tile-executed'))
    const records = await screen.findByTestId('records-dialog')
    // can_open_program false: the title is plain text
    expect(within(records).queryByTestId('program-link-workshop-12')).not.toBeInTheDocument()
    fireEvent.click(await within(records).findByTestId('item-details-workshop-12'))

    const win = await screen.findByTestId('quality-item-dialog')
    expect(api.fetchQualityInsightsItem).toHaveBeenCalledWith('workshop', 12)
    expect(await within(win).findByText('لا توجد تقييمات')).toBeInTheDocument()
    expect(within(win).getByTestId('item-evaluators')).toHaveTextContent('0')
    expect(within(win).getByText('لا يوجد طلب ورشة مرتبط بهذا البرنامج.')).toBeInTheDocument()
    expect(within(win).getByTestId('item-sources-table')).toBeInTheDocument()
  })

  it('shows the evaluators and hides a suppressed question behind its notice', async () => {
    api.fetchQualityInsightsItem.mockResolvedValue(detail({
      responses: 2,
      evaluators: 2,
      response_rate: 1,
      average_rating: 4.5,
      per_question: [
        { key: 'overall', label_ar: 'التقييم العام', type: 'rating', answered: 2, avg: 4.5 },
        { key: 'recommend', label_ar: 'هل توصي بها؟', type: 'boolean', suppressed: true },
      ],
    }))
    renderAt('/dashboard/quality/insights?item=workshop:12')
    const win = await screen.findByTestId('quality-item-dialog')
    expect(await within(win).findByTestId('question-overall')).toHaveTextContent('4.50 من 5')
    expect(within(win).getByTestId('question-recommend')).toHaveTextContent('عدد الردود أقل من الحد المسموح لعرضه')
    expect(within(win).getByTestId('item-evaluators')).toHaveTextContent('2')
    expect(within(win).queryByText('لا توجد تقييمات')).not.toBeInTheDocument()
  })
})
