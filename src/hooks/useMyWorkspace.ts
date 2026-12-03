import { useCallback, useEffect, useRef, useState } from 'react'
import toast from '@/lib/toast'
import { useAuth } from '@/contexts/AuthContext'
import { fetchMyWorkspace, type MyWorkspace } from '@/api/myWorkspaceApi'
import { classifyWorkspaceFailure, type WorkspaceFailure } from '@/lib/workspaceLoadFailure'
import type { OpsTask } from '@/types/operations'

/**
 * The list of «مساحة العمل المكلّف بها»: ONE own-only read (`GET /my-work/workspace`) that carries the tasks, the tickets
 * (technology members only: the server's word) and so every counter of the page.
 *
 * - `reload`: the visible read (the refresh button, the retry button).
 * - `refresh`: a quiet read after an action or on a timer: the list stays on screen and updates in place.
 * Reads are ordered: one that started before a newer read, or before a local change (`patchTask`), is ignored when it
 * answers, so it can never put an older state back on screen.
 * A failed read never blanks a list that is already on screen; a failed quiet read says so once, until a read succeeds.
 * While there is no data yet, a failure is spoken by the page's error card (`error` + `failure`), not by a toast.
 */
export function useMyWorkspace() {
  const { user, isLoading: authLoading } = useAuth()
  const userId = user?.id
  const [data, setData] = useState<MyWorkspace | null>(null)
  const [loading, setLoading] = useState(true)
  /** The FIRST load failed (nothing to show): the page offers a retry. Never set once there is data on screen. */
  const [error, setError] = useState(false)
  /** Why the first load failed (HTTP status / server code / no response): set together with `error`, cleared by the next visible read. */
  const [failure, setFailure] = useState<WorkspaceFailure | null>(null)
  const seq = useRef(0)
  const hasData = useRef(false)
  const quietFailureShown = useRef(false)

  const read = useCallback(
    async (quiet: boolean): Promise<boolean> => {
      if (authLoading) return false
      if (userId == null) {
        // No signed-in user means nothing to load; never leave the spinner up.
        setLoading(false)

        return false
      }
      const id = ++seq.current
      // A visible retry keeps `error` / `failure` up until it answers, so the page's error card stays mounted (disabled, busy)
      // instead of being swapped for the spinner; a success clears both below.
      if (!quiet) setLoading(true)
      try {
        const next = await fetchMyWorkspace()
        // A newer read supersedes this one, EXCEPT while nothing has been applied yet: a good older answer is never thrown away
        // for a newer read that failed (the error card would flicker over a good answer).
        if (id !== seq.current && hasData.current) return true
        hasData.current = true
        quietFailureShown.current = false
        setData(next)
        setError(false)
        setFailure(null)

        return true
      } catch (e) {
        if (id === seq.current) {
          if (!hasData.current) {
            // Nothing to show: the page's error card is the one voice (with the real reason and a retry), so no toast repeats it.
            setError(true)
            setFailure(classifyWorkspaceFailure(e))
          } else if (!quiet) {
            toast.error('تعذر تحميل مساحة العمل')
          } else if (!quietFailureShown.current) {
            // the timer and the focus tick would otherwise repeat this every minute
            quietFailureShown.current = true
            toast.error('تعذر تحديث القائمة')
          }
        }

        return false
      } finally {
        if (id === seq.current) setLoading(false)
      }
    },
    [userId, authLoading],
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount / user change; the loading flag must reset before the request
    void read(false)
  }, [read])

  const reload = useCallback(() => read(false), [read])
  const refresh = useCallback(() => read(true), [read])

  /**
   * A change the server just confirmed (an accepted task) or the member just made (a ticked item): shown at once. Any read
   * still in flight started before it, so it is invalidated here; the caller follows with a read that confirms the change.
   */
  const patchTask = useCallback((taskId: number, patch: Partial<OpsTask>) => {
    if (hasData.current) {
      seq.current += 1
      setLoading(false)
    }
    setData((cur) => (cur ? { ...cur, tasks: cur.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)) } : cur))
  }, [])

  return { data, loading, error, failure, reload, refresh, patchTask }
}
