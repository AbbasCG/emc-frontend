import { beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import { fetchAllInstructors, fetchInstructors } from '@/api/instructorsApi'

/** fetchAllInstructors: every page of GET /api/instructors, an unpaginated older body, and a later page that fails (partial). */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn() } }))
const get = vi.mocked(apiClient.get)

const page = (ids: number[], last?: number) => ({
  data: { data: ids.map((id) => ({ id, name: `م${id}`, slug: `s${id}` })), ...(last != null ? { meta: { last_page: last } } : {}) },
})

beforeEach(() => get.mockReset())

describe('fetchAllInstructors', () => {
  it('reads all three pages when last_page is 3', async () => {
    get.mockResolvedValueOnce(page([1, 2], 3)).mockResolvedValueOnce(page([3], 3)).mockResolvedValueOnce(page([4], 3))
    const r = await fetchAllInstructors()
    expect(r).toEqual({ rows: expect.any(Array), partial: false })
    expect(r.rows.map((x) => x.id)).toEqual([1, 2, 3, 4])
    expect(get).toHaveBeenCalledTimes(3)
    expect(get).toHaveBeenLastCalledWith('/instructors', { params: { per_page: 100, page: 3 } })
  })

  it('stops after one request on an unpaginated body', async () => {
    get.mockResolvedValueOnce(page([1, 2, 3]))
    const r = await fetchAllInstructors()
    expect(r.rows).toHaveLength(3)
    expect(r.partial).toBe(false)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('returns page 1 with partial: true when page 2 rejects', async () => {
    get.mockResolvedValueOnce(page([1, 2], 3)).mockRejectedValueOnce(new Error('503'))
    const r = await fetchAllInstructors()
    expect(r).toMatchObject({ partial: true })
    expect(r.rows.map((x) => x.id)).toEqual([1, 2])
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('rejects when page 1 fails', async () => {
    get.mockRejectedValueOnce(new Error('500'))
    await expect(fetchAllInstructors()).rejects.toThrow('500')
  })

  it('counts the page cap as partial', async () => {
    let n = 0
    get.mockImplementation(async () => page([++n], 50))
    const r = await fetchAllInstructors()
    expect(get).toHaveBeenCalledTimes(20)
    expect(r.partial).toBe(true)
    expect(r.rows).toHaveLength(20)
  })
})

describe('fetchInstructors', () => {
  it('asks for the page size it is given (the home row asks for 8), 100 by default', async () => {
    get.mockResolvedValue(page([1]))
    await fetchInstructors(8)
    expect(get).toHaveBeenLastCalledWith('/instructors', { params: { per_page: 8 } })
    await fetchInstructors()
    expect(get).toHaveBeenLastCalledWith('/instructors', { params: { per_page: 100 } })
  })
})
