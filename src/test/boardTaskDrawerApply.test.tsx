import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

/**
 * The board drawer (useBoardTaskDrawer) puts an action's answer on screen only while THAT task is still the open one: a drawer closed
 * while the action was on its way (a department switch, «رجوع» dropping ?task) is never reopened by the late answer, and a drawer that
 * moved on to another card is not taken over by the first card's answer.
 */
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

import { useBoardTaskDrawer } from '@/pages/operations/hooks/useBoardTaskDrawer'
import type { BoardTaskDetail } from '@/api/taskActionsApi'
import type { OpsTask } from '@/types/operations'

const read = (id: number, status = 'in_progress') => ({
  data: { success: true, data: { id, title: `مهمة ${id}`, status, priority: 'high', available_actions: [], capabilities: {} }, meta: { department_id: 3 } },
})
const detail = (id: number, status: string): BoardTaskDetail => ({
  task: { id, title: `مهمة ${id}`, status, priority: 'high' } as OpsTask,
  actions: [],
  capabilities: { is_mine: false, can_edit: false, can_reassign: false },
  departmentId: 3,
})

beforeEach(() => {
  vi.clearAllMocks()
  http.get.mockImplementation(async (url: string) => read(Number(url.split('/').pop())))
})

describe('useBoardTaskDrawer.applyDetail', () => {
  it('applies the answer to the task that is still open', async () => {
    const { result } = renderHook(() => useBoardTaskDrawer(vi.fn()))
    await act(() => result.current.openTask(12))
    expect(result.current.open).toBe(true)
    act(() => result.current.applyDetail(detail(12, 'needs_evaluation')))
    expect(result.current.selected?.status).toBe('needs_evaluation')
  })

  it('a drawer closed while the action was in flight is NOT reopened by its answer', async () => {
    const { result } = renderHook(() => useBoardTaskDrawer(vi.fn()))
    await act(() => result.current.openTask(12))
    const apply = result.current.applyDetail
    act(() => result.current.close())
    // the answer arrives through the callback captured before the close (as the card's in-flight request holds it)
    act(() => apply(detail(12, 'needs_evaluation')))
    expect(result.current.open).toBe(false)
    expect(result.current.selected).toBeNull()
  })

  it('an answer for a card the drawer has moved away from does not take it over', async () => {
    const { result } = renderHook(() => useBoardTaskDrawer(vi.fn()))
    await act(() => result.current.openTask(12))
    await act(() => result.current.openTask(13))
    act(() => result.current.applyDetail(detail(12, 'needs_evaluation')))
    expect(result.current.selected?.id).toBe(13)
    expect(result.current.selected?.status).toBe('in_progress')
  })
})
