import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseManagementDrawer } from '@/components/programs/CourseManagementDrawer'
import * as courses from '@/api/adminCoursesApi'
import type { Course } from '@/types'

/**
 * The course drawer's edit form can PUT the course while it sends an instructor invitation. The drawer must then refresh its lists and
 * details when the form is LEFT (back to details, or the drawer closed) — and never while the form is open, because the form's
 * `initial` must not change identity mid-flow.
 */
vi.mock('@/pages/super-admin/crud/programs/CourseProgramFormModal', () => ({
  CourseProgramFormModal: (props: Record<string, unknown>) => (
    <div data-testid="form-stub">
      <button type="button" onClick={() => (props.onCourseSavedForInvitation as (c: unknown) => void)({ id: 5 })}>stub-saved-for-invitation</button>
      <button type="button" onClick={() => (props.onCancelDrawer as () => void)()}>stub-cancel</button>
      <button type="button" onClick={() => (props.onSaved as () => void)()}>stub-saved</button>
    </div>
  ),
}))
vi.mock('@/api/adminCoursesApi', async (orig) => ({ ...(await orig<typeof import('@/api/adminCoursesApi')>()), fetchAdminCourseDetail: vi.fn() }))
vi.mock('@/api/certificatesApi', () => ({ fetchEligibility: vi.fn().mockResolvedValue(null) }))
vi.mock('@/components/programs/CourseStudentsTab', () => ({ CourseStudentsTab: () => null }))

const fetchDetail = courses.fetchAdminCourseDetail as unknown as ReturnType<typeof vi.fn>
const COURSE = { id: 5, title: 'دورة', slug: 'c', status: 'draft' } as unknown as Course

beforeAll(() => {
  Element.prototype.scrollTo ??= function () {} as unknown as typeof Element.prototype.scrollTo
})
beforeEach(() => {
  fetchDetail.mockReset()
  fetchDetail.mockResolvedValue({ ...COURSE })
})

function mount() {
  const onSaved = vi.fn()
  const onModeChange = vi.fn()
  const onClose = vi.fn()
  render(
    <MemoryRouter>
      <CourseManagementDrawer open course={COURSE} mode="edit" onClose={onClose} onModeChange={onModeChange} onSaved={onSaved} tracks={[]} departments={[]} learningPaths={[]} existingCourses={[]} />
    </MemoryRouter>,
  )

  return { onSaved, onModeChange, onClose }
}

describe('course drawer — refresh after an invitation PUT', () => {
  it('refreshes ONLY when the edit form is left, not the moment the course was saved', async () => {
    const { onSaved, onModeChange } = mount()
    await userEvent.click(await screen.findByText('stub-saved-for-invitation'))
    const callsWhileOpen = fetchDetail.mock.calls.length

    // mid-flow: nothing refreshed, the form's `initial` is untouched
    expect(onSaved).not.toHaveBeenCalled()

    await userEvent.click(screen.getByText('stub-cancel'))
    expect(onModeChange).toHaveBeenCalledWith('details')
    expect(onSaved).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(fetchDetail.mock.calls.length).toBeGreaterThan(callsWhileOpen))
  })

  it('leaving without having saved anything refreshes nothing', async () => {
    const { onSaved } = mount()
    await userEvent.click(await screen.findByText('stub-cancel'))

    expect(onSaved).not.toHaveBeenCalled()
  })

  it('closing the whole drawer after an invitation save also refreshes, once', async () => {
    const { onSaved, onClose } = mount()
    await userEvent.click(await screen.findByText('stub-saved-for-invitation'))
    await userEvent.click(screen.getAllByLabelText('إغلاق اللوحة')[0])

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('a normal save refreshes once and clears the flag (no second refresh when the form is left)', async () => {
    const { onSaved } = mount()
    await userEvent.click(await screen.findByText('stub-saved-for-invitation'))
    await userEvent.click(screen.getByText('stub-saved'))

    expect(onSaved).toHaveBeenCalledTimes(1)
  })
})
