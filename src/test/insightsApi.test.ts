import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The insights API client: the filters become the query string the backend validates (from / to / tz / type / delivery_mode /
 * request_status), the drill-down keys ride along, and «تصدير CSV» asks GET /insights/quality/export for a blob with the same filters.
 */

const http = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))

import {
  downloadQualityInsightsCsv,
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
    expect(revokeUrl).toHaveBeenCalledWith('blob:csv')
  })
})
