import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { sourceWorkshopRequestOf } from '@/api/adminCoursesApi'
import type { Course } from '@/types'

/**
 * «الطلب الأصلي» in the program details: shown only when the admin detail carries `source_workshop_request` (the server
 * sends it only to a viewer allowed to see that request), linking to the request page.
 */
const hoisted = vi.hoisted(() => ({ detail: vi.fn() }))
vi.mock('@/api/adminCoursesApi', async (orig) => ({ ...(await orig<typeof import('@/api/adminCoursesApi')>()), fetchAdminCourseDetail: hoisted.detail }))
vi.mock('@/api/certificatesApi', () => ({ fetchEligibility: vi.fn(async () => null) }))
vi.mock('@/components/programs/CourseStudentsTab', () => ({ CourseStudentsTab: () => null }))

import { CourseManagementDrawer } from '@/components/programs/CourseManagementDrawer'

const COURSE = { id: 55, title: 'ورشة الوصف الوظيفي', slug: 'job-description', status: 'draft', type: 'free', is_free: true } as unknown as Course

function mount() {
  return render(
    <MemoryRouter>
      <CourseManagementDrawer
        open
        course={COURSE}
        mode="details"
        onClose={vi.fn()}
        onModeChange={vi.fn()}
        onSaved={vi.fn()}
        tracks={[]}
        departments={[]}
        learningPaths={[]}
        existingCourses={[]}
      />
    </MemoryRouter>,
  )
}

describe('«الطلب الأصلي» in the program details', () => {
  it('links to the source request when the detail carries it', async () => {
    hoisted.detail.mockResolvedValue({ ...COURSE, source_workshop_request: { id: 7, program_name: 'ورشة الوصف الوظيفي' } })
    mount()
    const link = await screen.findByTestId('program-source-request')
    expect(link).toHaveAttribute('href', '/dashboard/admin/workshop-requests/7')
    expect(link).toHaveTextContent('طلب الورشة #7')
    expect(screen.getByText('الطلب الأصلي')).toBeInTheDocument()
  })

  it('shows nothing when the server leaves it out (no source, or a viewer not allowed to see it)', async () => {
    hoisted.detail.mockResolvedValue({ ...COURSE, source_workshop_request: null })
    mount()
    await screen.findByText('المعلومات الأساسية')
    expect(screen.queryByTestId('program-source-request')).toBeNull()
    expect(screen.queryByText('الطلب الأصلي')).toBeNull()
  })

  it('parser: only a positive integer id counts', () => {
    expect(sourceWorkshopRequestOf({ source_workshop_request: { id: '7', program_name: ' ورشة ' } })).toEqual({ id: 7, programName: 'ورشة' })
    expect(sourceWorkshopRequestOf({ source_workshop_request: { id: 0 } })).toBeNull()
    expect(sourceWorkshopRequestOf({})).toBeNull()
    expect(sourceWorkshopRequestOf(null)).toBeNull()
  })
})
