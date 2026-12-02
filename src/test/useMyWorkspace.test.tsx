import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { OpsTask } from '@/types/operations'
import type { MyWorkspace } from '@/api/myWorkspaceApi'

const mocks = vi.hoisted(() => ({ fetchMyWorkspace: vi.fn(), toastError: vi.fn() }))
vi.mock('@/api/myWorkspaceApi', () => ({ fetchMyWorkspace: mocks.fetchMyWorkspace }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, name: 'سلمى' }, isLoading: false }) }))
vi.mock('@/lib/toast', () => ({ default: { error: mocks.toastError, success: vi.fn() } }))

import { useMyWorkspace } from '@/hooks/useMyWorkspace'

const task = (over: Partial<OpsTask> = {}): OpsTask => ({
  id: 1, title: 'مهمة', department_id: '1', status: 'planning', priority: 'medium', acceptance_status: 'accepted', ...over,
})
const snapshot = (tasks: OpsTask[]): MyWorkspace => ({
  includesTickets: false, tasks, tickets: [], tasksTotal: tasks.length, ticketsTotal: 0, truncated: false, tasksTruncated: false, ticketsTruncated: false,
})
const deferred = <T,>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })

  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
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
