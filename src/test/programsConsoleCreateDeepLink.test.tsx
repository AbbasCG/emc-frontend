import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'

/**
 * `/dashboard/admin/programs?create=1` (the programs manager dashboard's «إنشاء برنامج», PMD-1) opens the console's existing create form
 * once and removes the param, so a refresh or a back navigation does not open it again.
 */

vi.mock('@/api/superAdminCatalogApi', () => ({
  fetchAdminCoursesPage: vi.fn(async () => ({ rows: [], meta: { current_page: 1, last_page: 1, per_page: 24, total: 0 }, summary: null })),
  fetchTracksStrict: vi.fn(async () => ({ ok: true, rows: [] })),
}))
vi.mock('@/api/adminInstructorsApi', () => ({ fetchAdminInstructors: vi.fn(async () => []) }))
vi.mock('@/api/adminCoursesApi', () => ({
  deleteCourse: vi.fn(),
  fetchDepartmentOptions: vi.fn(async () => []),
  patchCoursePublishState: vi.fn(),
  patchCourseStatus: vi.fn(),
}))
vi.mock('@/api/learningPathsApi', () => ({ fetchAdminLearningPaths: vi.fn(async () => ({ data: [] })) }))
vi.mock('@/api/programFinanceApi', () => ({ programFinanceApi: {} }))
vi.mock('@/pages/super-admin/crud/programs/CourseProgramFormModal', () => ({
  CourseProgramFormModal: ({ open, initial, onClose }: { open: boolean; initial: unknown; onClose: () => void }) =>
    open ? (
      <div role="dialog" aria-label="نموذج البرنامج" data-testid="create-form" data-mode={initial === null ? 'create' : 'edit'}>
        <button type="button" onClick={onClose}>إغلاق</button>
      </div>
    ) : null,
}))
vi.mock('@/pages/super-admin/crud/programs/AssignInstructorModal', () => ({ AssignInstructorModal: () => null }))
vi.mock('@/pages/super-admin/crud/programs/ScheduleCourseModal', () => ({ ScheduleCourseModal: () => null }))

import ProgramsConsolePage from '@/pages/super-admin/crud/programs/ProgramsConsolePage'

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.search}</output>
}

function renderConsole(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProgramsConsolePage />
      <LocationProbe />
    </MemoryRouter>,
  )
}

describe('programs console «?create=1»', () => {
  it('opens the create form once and removes the param from the URL', async () => {
    renderConsole('/dashboard/admin/programs?create=1')
    const form = await screen.findByTestId('create-form')
    expect(form).toHaveAttribute('data-mode', 'create')
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(''))

    // closing it does not bring it back (the param is gone)
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(screen.queryByTestId('create-form')).toBeNull())
    expect(screen.getByTestId('location').textContent).toBe('')
  })

  it('without the param the form stays closed', async () => {
    renderConsole('/dashboard/admin/programs')
    await screen.findByRole('button', { name: /إنشاء برنامج/ })
    expect(screen.queryByTestId('create-form')).toBeNull()
  })
})
