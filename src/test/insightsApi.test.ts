import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError } from 'axios'

/**
 * The insights API client: the filters become the query string the backend validates (from / to / tz / type / delivery_mode /
 * request_status), the drill-down keys ride along, and «تصدير CSV» asks GET /insights/quality/export for a blob with the same filters.
 */

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))

import {
  downloadQualityInsightsCsv,
  EXPORT_FAILED,
  fetchQualityInsightsItem,
  filenameFrom,
  InsightsExportError,
  normalizeProgramsSummary,
  normalizeQualitySummary,
  fetchProgramsInsightsRecords,
  fetchProgramsInsightsSummary,
  fetchQualityInsightsSummary,
  insightsParams,
  type InsightsFilters,
} from '@/api/insightsApi'

const ALL: InsightsFilters = { from: '2026-12-01', to: '2026-12-31', type: 'workshop', deliveryMode: 'remote', requestStatus: 'rejected' }
const NONE: InsightsFilters = { from: null, to: null, type: null, deliveryMode: null, requestStatus: null }

beforeEach(() => {
  http.get.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('insightsParams', () => {
  it('sends only the filters that are set, with the viewer zone, under the backend names', () => {
    expect(insightsParams(ALL, 'Asia/Riyadh')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      tz: 'Asia/Riyadh',
      type: 'workshop',
      delivery_mode: 'remote',
      request_status: 'rejected',
    })
    expect(insightsParams(NONE, null)).toEqual({})
  })

  it('sends one program as `item` (the programs dashboard narrowing) only when set', () => {
    expect(insightsParams({ ...NONE, item: 'learning_path:7' }, 'UTC')).toEqual({ tz: 'UTC', item: 'learning_path:7' })
    expect(insightsParams({ ...NONE, item: null }, 'UTC')).toEqual({ tz: 'UTC' })
  })

  it('adds the drill-down keys', () => {
    expect(insightsParams(NONE, 'UTC', { metric: 'registrations', source: 'tiktok', attended: '1', page: '2' })).toEqual({
      tz: 'UTC',
      metric: 'registrations',
      source: 'tiktok',
      attended: '1',
      page: '2',
    })
  })
})

describe('requests', () => {
  it('the programs summary leaves request_status out; the quality summary sends it', async () => {
    http.get.mockResolvedValue({ data: { success: true, data: { programs: {} } } })
    await fetchProgramsInsightsSummary(ALL, 'Asia/Riyadh')
    expect(http.get).toHaveBeenLastCalledWith('/insights/programs/summary', expect.objectContaining({
      params: { from: '2026-12-01', to: '2026-12-31', tz: 'Asia/Riyadh', type: 'workshop', delivery_mode: 'remote' },
    }))

    await fetchQualityInsightsSummary(ALL, 'Asia/Riyadh')
    expect(http.get).toHaveBeenLastCalledWith('/insights/quality/summary', expect.objectContaining({
      params: expect.objectContaining({ request_status: 'rejected', delivery_mode: 'remote' }),
    }))
  })

  it('records carry metric, drill keys and page, and normalise the pagination', async () => {
    http.get.mockResolvedValue({ data: { success: true, data: { metric: 'programs', data: [{ id: 1 }], pagination: { page: 2, per_page: 20, total: 21, last_page: 2 } } } })
    const page = await fetchProgramsInsightsRecords(NONE, 'UTC', 'programs', { state: 'executed' }, 2)
    expect(http.get).toHaveBeenCalledWith('/insights/programs/records', expect.objectContaining({
      params: { tz: 'UTC', state: 'executed', metric: 'programs', page: '2' },
    }))
    expect(page.pagination).toEqual({ page: 2, per_page: 20, total: 21, last_page: 2 })
    expect(page.data).toHaveLength(1)
  })
})

describe('«تصدير CSV»', () => {
  it('downloads the export with the current filters, the dataset and format=csv, as a blob', async () => {
    const blob = new Blob(['﻿النوع'], { type: 'text/csv' })
    http.get.mockResolvedValue({ data: blob, headers: { 'content-disposition': 'attachment; filename=quality-insights-requests-20261215_101010.csv' } })
    const createUrl = vi.fn(() => 'blob:csv')
    const revokeUrl = vi.fn()
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.useFakeTimers()

    await downloadQualityInsightsCsv(ALL, 'Asia/Riyadh', 'requests')

    expect(http.get).toHaveBeenCalledWith('/insights/quality/export', expect.objectContaining({
      responseType: 'blob',
      params: {
        from: '2026-12-01',
        to: '2026-12-31',
        tz: 'Asia/Riyadh',
        type: 'workshop',
        delivery_mode: 'remote',
        request_status: 'rejected',
        dataset: 'requests',
        format: 'csv',
      },
    }))
    expect(createUrl).toHaveBeenCalledWith(blob)
    expect(click).toHaveBeenCalledTimes(1)
    // the URL outlives the click: revoked only after the download has taken it
    expect(revokeUrl).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revokeUrl).toHaveBeenCalledWith('blob:csv')
  })

  it('reads the file name safely: UTF-8 names decode, a malformed escape keeps the raw name, path characters are dropped', () => {
    expect(filenameFrom("attachment; filename*=UTF-8''%D9%85%D8%A4%D8%B4%D8%B1%D8%A7%D8%AA.csv", 'x.csv')).toBe('مؤشرات.csv')
    expect(filenameFrom('attachment; filename="report-%E0%A4%A.csv"', 'x.csv')).toBe('report-%E0%A4%A.csv')
    expect(filenameFrom('attachment; filename="../../etc/a.csv"', 'x.csv')).toBe('.._.._etc_a.csv')
    expect(filenameFrom(undefined, 'x.csv')).toBe('x.csv')
    expect(filenameFrom('attachment', 'x.csv')).toBe('x.csv')
  })

  it('a malformed file name does not abort the download', async () => {
    http.get.mockResolvedValue({ data: new Blob(['a']), headers: { 'content-disposition': 'attachment; filename="%E0%A4%A.csv"' } })
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await expect(downloadQualityInsightsCsv(NONE, 'UTC', 'programs')).resolves.toBeUndefined()
    expect(click).toHaveBeenCalledTimes(1)
  })

  const blobRefusal = (status: number, body: string) =>
    new AxiosError('x', String(status), undefined, undefined, {
      status,
      statusText: '',
      headers: {},
      config: {} as never,
      data: new Blob([body], { type: 'application/json' }),
    })

  it('a refusal answered as a blob shows the server Arabic message', async () => {
    http.get.mockRejectedValue(blobRefusal(422, JSON.stringify({ success: false, message: 'نطاق التصدير أكبر من المسموح (366 يومًا).' })))
    const err = await downloadQualityInsightsCsv(ALL, 'UTC', 'programs').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(InsightsExportError)
    expect((err as InsightsExportError).message).toBe('نطاق التصدير أكبر من المسموح (366 يومًا).')
    expect((err as InsightsExportError).status).toBe(422)
  })

  it('a field error in Arabic is used when there is no Arabic message', async () => {
    http.get.mockRejectedValue(blobRefusal(422, JSON.stringify({ message: 'The given data was invalid.', errors: { to: ['تاريخ النهاية قبل البداية.'] } })))
    const err = await downloadQualityInsightsCsv(ALL, 'UTC', 'programs').catch((e: unknown) => e)
    expect((err as InsightsExportError).message).toBe('تاريخ النهاية قبل البداية.')
  })

  it('an unreadable or English-only body, or no answer at all, falls back to the generic Arabic message', async () => {
    http.get.mockRejectedValueOnce(blobRefusal(500, '<html>oops</html>'))
    expect(((await downloadQualityInsightsCsv(ALL, 'UTC', 'programs').catch((e: unknown) => e)) as Error).message).toBe(EXPORT_FAILED)
    http.get.mockRejectedValueOnce(blobRefusal(403, JSON.stringify({ message: 'Forbidden' })))
    expect(((await downloadQualityInsightsCsv(ALL, 'UTC', 'programs').catch((e: unknown) => e)) as Error).message).toBe(EXPORT_FAILED)
    http.get.mockRejectedValueOnce(new AxiosError('Network Error'))
    expect(((await downloadQualityInsightsCsv(ALL, 'UTC', 'programs').catch((e: unknown) => e)) as Error).message).toBe(EXPORT_FAILED)
  })
})

describe('defensive reading of summaries and items', () => {
  it('missing blocks become null and missing lists [] (programs)', () => {
    const s = normalizeProgramsSummary({ workshop_requests: { total: 2 }, registrations: 'x' })
    expect(s.programs).toBeNull()
    expect(s.registrations).toBeNull()
    expect(s.occupancy).toBeNull()
    expect(s.sources).toEqual([])
    expect(s.definitions).toEqual({})
    expect(s.workshop_requests).toMatchObject({ total: 2, applicable: true, stages: [], rejected: null, final_approved: null })
    expect(normalizeProgramsSummary(null).programs).toBeNull()
  })

  it('missing blocks become null and missing lists [] (quality)', () => {
    const s = normalizeQualitySummary({ decisions: { quality: { approved: 1, rejected: 0 } }, rejections: { total: 3 }, completeness: { attendance: null } })
    expect(s.pending).toBeNull()
    expect(s.review_time).toEqual([])
    expect(s.step_durations).toEqual([])
    expect(s.decisions).toEqual({ quality: { approved: 1, rejected: 0 }, by_step: [] })
    expect(s.rejections).toEqual({ total: 3, by_step: [], latest: [] })
    expect(s.completeness).toEqual({ attendance: null, evaluation: null })
    expect(s.cycle).toBeNull()
  })

  it('an item without its blocks still reads; one without `item` fails with an Arabic message', async () => {
    http.get.mockResolvedValueOnce({ data: { success: true, data: { item: { id: 3, title: 'ورشة' }, evaluation: { responses: 0 } } } })
    const d = await fetchQualityInsightsItem('workshop', 3)
    expect(d.item).toMatchObject({ id: 3, links: {} })
    expect(d.attendance).toBeNull()
    expect(d.registrations).toBeNull()
    expect(d.evaluation).toEqual({ responses: 0, per_question: [], legacy: null })

    http.get.mockResolvedValueOnce({ data: { success: true, data: {} } })
    await expect(fetchQualityInsightsItem('workshop', 3)).rejects.toThrow('تعذّر قراءة تفاصيل هذا البرنامج. أعد المحاولة.')
  })
})
