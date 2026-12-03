import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { AxiosError, type AxiosResponse } from 'axios'
import type { OpsTask } from '@/types/operations'
import type { MyWorkspace } from '@/api/myWorkspaceApi'

const mocks = vi.hoisted(() => ({ fetchMyWorkspace: vi.fn(), toastError: vi.fn(), user: { id: 7, name: 'سلمى' } as { id: number; name: string } | null }))
vi.mock('@/api/myWorkspaceApi', () => ({ fetchMyWorkspace: mocks.fetchMyWorkspace }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, isLoading: false }) }))
vi.mock('@/lib/toast', () => ({ default: { error: mocks.toastError, success: vi.fn() } }))

import { useMyWorkspace } from '@/hooks/useMyWorkspace'

const task = (over: Partial<OpsTask> = {}): OpsTask => ({
  id: 1, title: 'مهمة', department_id: '1', status: 'planning', priority: 'medium', acceptance_status: 'accepted', ...over,
})
const snapshot = (tasks: OpsTask[]): MyWorkspace => ({
  includesTickets: false, tasks, tickets: [], tasksTotal: tasks.length, ticketsTotal: 0, truncated: false, tasksTruncated: false, ticketsTruncated: false,
})
const httpFailure = (status: number, data: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', undefined, undefined, { status, data, statusText: '', headers: {}, config: {} } as AxiosResponse)
const deferred = <T,>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })

  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  // no queued or persistent rejection may leak from one test into the next
  mocks.fetchMyWorkspace.mockReset()
  mocks.user = { id: 7, name: 'سلمى' }
})

describe('useMyWorkspace', () => {
  it('an older read still in flight does not overwrite a change made after it started', async () => {
    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task({ status: 'planning' })]))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.data).not.toBeNull())

    const slow = deferred<MyWorkspace>()
    mocks.fetchMyWorkspace.mockReturnValueOnce(slow.promise)
    let read!: Promise<boolean>
    act(() => { read = result.current.refresh() })

    act(() => result.current.patchTask(1, { status: 'in_progress' }))
    expect(result.current.data?.tasks[0].status).toBe('in_progress')

    // the old answer arrives (it was produced before the change): it is ignored
    await act(async () => {
      slow.resolve(snapshot([task({ status: 'planning' })]))
      await read
    })
    expect(result.current.data?.tasks[0].status).toBe('in_progress')
    expect(result.current.loading).toBe(false)

    // the confirming read that follows is the truth again
    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task({ status: 'in_progress' })]))
    await act(async () => { await result.current.refresh() })
    expect(result.current.data?.tasks[0].status).toBe('in_progress')
  })

  it('a change made before the FIRST answer does not cancel that answer', async () => {
    const first = deferred<MyWorkspace>()
    mocks.fetchMyWorkspace.mockReturnValueOnce(first.promise)
    const { result } = renderHook(() => useMyWorkspace())

    act(() => result.current.patchTask(1, { status: 'in_progress' }))
    await act(async () => { first.resolve(snapshot([task()])) })

    expect(result.current.data?.tasks).toHaveLength(1)
    expect(result.current.loading).toBe(false)
  })

  it('a failed first load offers a retry (error, no data)', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(new Error('network'))
    const { result } = renderHook(() => useMyWorkspace())

    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.data).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('a failed first load exposes why it failed and raises no toast (the page card is the voice)', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, { success: false, message: 'The requested endpoint does not exist.' }))
    const { result } = renderHook(() => useMyWorkspace())

    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.failure).toEqual({ kind: 'unavailable', status: 404, code: null })
    expect(result.current.data).toBeNull()
    expect(mocks.toastError).not.toHaveBeenCalled()

    // a retry that succeeds clears the failure and brings the data
    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task()]))
    await act(async () => { await result.current.reload() })
    expect(result.current.error).toBe(false)
    expect(result.current.failure).toBeNull()
    expect(result.current.data?.tasks).toHaveLength(1)
  })

  it.each([
    ['no response', () => new AxiosError('Network Error', 'ERR_NETWORK'), { kind: 'network', status: null, code: 'ERR_NETWORK' }],
    ['no response, no axios code', () => new AxiosError('Network Error'), { kind: 'network', status: null, code: null }],
    ['a timeout (ECONNABORTED)', () => new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED'), { kind: 'timeout', status: null, code: 'ECONNABORTED' }],
    ['a timeout (ETIMEDOUT)', () => new AxiosError('timed out', 'ETIMEDOUT'), { kind: 'timeout', status: null, code: 'ETIMEDOUT' }],
    ['401', () => httpFailure(401, { message: 'Unauthenticated.' }), { kind: 'unauthenticated', status: 401, code: null }],
    ['403 with a code', () => httpFailure(403, { code: 'NO_ACCESS' }), { kind: 'forbidden', status: 403, code: 'NO_ACCESS' }],
    ['500', () => httpFailure(500, '<html>oops</html>'), { kind: 'unavailable', status: 500, code: null }],
    ['an unsafe code is dropped', () => httpFailure(502, { code: '<script>alert(1)</script>' }), { kind: 'unavailable', status: 502, code: null }],
    ['422', () => httpFailure(422, {}), { kind: 'unknown', status: 422, code: null }],
    ['not an HTTP error', () => new Error('boom'), { kind: 'unknown', status: null, code: null }],
  ])('classifies a failed first load: %s', async (_name, make, expected) => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(make())
    const { result } = renderHook(() => useMyWorkspace())

    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.failure).toEqual(expected)
  })

  it('failed quiet reads before any data raise no toast either, and the error stays', async () => {
    mocks.fetchMyWorkspace.mockRejectedValue(httpFailure(404, {}))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.error).toBe(true))

    for (let i = 0; i < 3; i++) await act(async () => { await result.current.refresh() })
    expect(mocks.toastError).not.toHaveBeenCalled()
    expect(result.current.error).toBe(true)
    expect(result.current.data).toBeNull()
  })

  it('a quiet refresh that succeeds while the error card is up clears it and brings the data', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, {}))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.error).toBe(true))

    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task()]))
    await act(async () => { await result.current.refresh() })
    expect(result.current.error).toBe(false)
    expect(result.current.failure).toBeNull()
    expect(result.current.data?.tasks).toHaveLength(1)
  })

  it('a visible retry keeps the error and the failure up until it answers', async () => {
    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, {}))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.error).toBe(true))

    const retry = deferred<MyWorkspace>()
    mocks.fetchMyWorkspace.mockReturnValueOnce(retry.promise)
    let read!: Promise<boolean>
    act(() => { read = result.current.reload() })
    expect(result.current.loading).toBe(true)
    expect(result.current.error).toBe(true)
    expect(result.current.failure?.status).toBe(404)

    await act(async () => { retry.resolve(snapshot([task()])); await read })
    expect(result.current.error).toBe(false)
    expect(result.current.failure).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('a good older visible read is applied when a newer quiet read failed and there is no data yet', async () => {
    const first = deferred<MyWorkspace>()
    mocks.fetchMyWorkspace.mockReturnValueOnce(first.promise)
    const { result } = renderHook(() => useMyWorkspace())

    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(502, {}))
    await act(async () => { await result.current.refresh() })
    expect(result.current.error).toBe(true)

    await act(async () => { first.resolve(snapshot([task()])); await first.promise })
    expect(result.current.data?.tasks).toHaveLength(1)
    expect(result.current.error).toBe(false)
    expect(result.current.failure).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('an older read never overwrites data a newer read already applied', async () => {
    const first = deferred<MyWorkspace>()
    mocks.fetchMyWorkspace.mockReturnValueOnce(first.promise)
    const { result } = renderHook(() => useMyWorkspace())

    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task({ status: 'in_progress' })]))
    await act(async () => { await result.current.refresh() })
    await act(async () => { first.resolve(snapshot([task({ status: 'planning' })])); await first.promise })

    expect(result.current.data?.tasks[0].status).toBe('in_progress')
  })

  it('with no signed-in user nothing is loaded, nothing fails and the spinner is not left up', async () => {
    mocks.user = null
    const { result } = renderHook(() => useMyWorkspace())

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mocks.fetchMyWorkspace).not.toHaveBeenCalled()
    expect(result.current.data).toBeNull()
    expect(result.current.error).toBe(false)
    expect(result.current.failure).toBeNull()
  })

  it('a failed quiet refresh with data keeps the data and sets no failure', async () => {
    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task()]))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.data).not.toBeNull())

    mocks.fetchMyWorkspace.mockRejectedValueOnce(httpFailure(404, {}))
    await act(async () => { await result.current.refresh() })
    expect(result.current.failure).toBeNull()
    expect(result.current.error).toBe(false)
    expect(result.current.data?.tasks).toHaveLength(1)
  })

  it('a failed visible reload keeps the data on screen and raises no error screen', async () => {
    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task()]))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.data).not.toBeNull())

    mocks.fetchMyWorkspace.mockRejectedValueOnce(new Error('network'))
    await act(async () => { await result.current.reload() })

    expect(result.current.error).toBe(false)
    expect(result.current.data?.tasks).toHaveLength(1)
    expect(result.current.loading).toBe(false)
    expect(mocks.toastError).toHaveBeenCalledWith('تعذر تحميل مساحة العمل')
  })

  it('failed quiet reads toast once until a read succeeds', async () => {
    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task()]))
    const { result } = renderHook(() => useMyWorkspace())
    await waitFor(() => expect(result.current.data).not.toBeNull())

    mocks.fetchMyWorkspace.mockRejectedValue(new Error('network'))
    for (let i = 0; i < 3; i++) await act(async () => { await result.current.refresh() })
    expect(mocks.toastError).toHaveBeenCalledTimes(1)
    expect(mocks.toastError).toHaveBeenCalledWith('تعذر تحديث القائمة')
    expect(result.current.error).toBe(false)
    expect(result.current.data?.tasks).toHaveLength(1)

    mocks.fetchMyWorkspace.mockResolvedValueOnce(snapshot([task()]))
    await act(async () => { await result.current.refresh() })
    mocks.fetchMyWorkspace.mockRejectedValue(new Error('network'))
    await act(async () => { await result.current.refresh() })
    expect(mocks.toastError).toHaveBeenCalledTimes(2)
  })
})
