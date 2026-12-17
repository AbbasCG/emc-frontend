import { describe, it, expect, vi, beforeEach } from 'vitest'
import apiClient from '@/api/axios'
import {
  fetchMyAwards,
  fetchMyPointsSummary,
  fetchPointRecipients,
  fetchPointsLeaderboard,
  fetchPointsPolicy,
} from '@/api/volunteerPointsApi'

/**
 * The impact-points page loads its four personal reads together. On a refusal (403 PAGE_ACCESS_DENIED) the page shows ONE
 * permission message, so these four calls must not raise the global error toast (one per request) themselves. Management calls
 * keep the normal toast.
 */

vi.mock('@/api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

const mockedApi = vi.mocked(apiClient, true)

beforeEach(() => {
  vi.clearAllMocks()
  mockedApi.get.mockResolvedValue({ data: { success: true, data: { data: [], levels: [] } } })
})

describe('impact-points page reads', () => {
  it.each([
    ['summary', fetchMyPointsSummary],
    ['my-awards', fetchMyAwards],
    ['leaderboard', fetchPointsLeaderboard],
    ['policy', fetchPointsPolicy],
  ] as const)('GET %s skips the global error toast', async (endpoint, call) => {
    await call()
    expect(mockedApi.get).toHaveBeenCalledWith(`/operations/volunteer-points/${endpoint}`, { skipErrorToast: true })
  })

  it('a management call keeps the normal error handling', async () => {
    await fetchPointRecipients()
    expect(mockedApi.get).toHaveBeenCalledWith('/operations/volunteer-points/recipients')
  })
})
