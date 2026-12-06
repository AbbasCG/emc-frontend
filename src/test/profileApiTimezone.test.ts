import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import { saveProfileTimezone } from '@/api/profileApi'

vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), put: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() } }))
const put = apiClient.put as unknown as ReturnType<typeof vi.fn>

beforeEach(() => put.mockReset())

describe('saveProfileTimezone', () => {
  it('PUTs the zone to /profile/timezone and reads the enveloped answer', async () => {
    put.mockResolvedValueOnce({ data: { success: true, data: { timezone: 'Asia/Riyadh', timezone_confirmed_at: '2026-12-05T10:00:00Z' } } })
    const r = await saveProfileTimezone('Asia/Riyadh')
    expect(put).toHaveBeenCalledWith('/profile/timezone', { timezone: 'Asia/Riyadh' }, expect.objectContaining({ skipErrorToast: true }))
    expect(r).toEqual({ timezone: 'Asia/Riyadh', timezone_confirmed_at: '2026-12-05T10:00:00Z' })
  })

  it('accepts a bare answer and falls back to what was sent', async () => {
    put.mockResolvedValueOnce({ data: { timezone: 'Africa/Cairo', timezone_confirmed_at: null } })
    expect(await saveProfileTimezone('Africa/Cairo')).toEqual({ timezone: 'Africa/Cairo', timezone_confirmed_at: null })
    put.mockResolvedValueOnce({ data: {} })
    expect(await saveProfileTimezone('UTC')).toEqual({ timezone: 'UTC', timezone_confirmed_at: null })
  })

  it('lets a server refusal through for the caller to show', async () => {
    const err = Object.assign(new Error('x'), { response: { status: 422 } })
    put.mockRejectedValueOnce(err)
    await expect(saveProfileTimezone('Mars/Olympus')).rejects.toBe(err)
  })
})
