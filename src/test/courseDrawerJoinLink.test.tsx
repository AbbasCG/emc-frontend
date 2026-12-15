import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseManagementDrawer } from '@/components/programs/CourseManagementDrawer'
import * as courses from '@/api/adminCoursesApi'
import type { Course } from '@/types'

/**
 * The course management drawer hands out the program's joining page `/programs/{slug}` (open + «نسخ الرابط»), never the public
 * `/workshops` or `/courses` page; a program without a slug offers no link.
 */

const copyText = vi.hoisted(() => vi.fn().mockResolvedValue(true))
vi.mock('@/components/operations/formAdmin/shareUrl', () => ({ copyText }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/pages/super-admin/crud/programs/CourseProgramFormModal', () => ({ CourseProgramFormModal: () => null }))
vi.mock('@/api/adminCoursesApi', async (orig) => ({ ...(await orig<typeof import('@/api/adminCoursesApi')>()), fetchAdminCourseDetail: vi.fn() }))
vi.mock('@/api/certificatesApi', () => ({ fetchEligibility: vi.fn().mockResolvedValue(null) }))
vi.mock('@/components/programs/CourseStudentsTab', () => ({ CourseStudentsTab: () => null }))

const fetchDetail = courses.fetchAdminCourseDetail as unknown as ReturnType<typeof vi.fn>

beforeAll(() => {
  Element.prototype.scrollTo ??= function () {} as unknown as typeof Element.prototype.scrollTo
})
beforeEach(() => {
  fetchDetail.mockReset()
  copyText.mockClear()
})

function mount(course: Course) {
  fetchDetail.mockResolvedValue({ ...course })
  render(
    <MemoryRouter>
      <CourseManagementDrawer open course={course} mode="details" onClose={vi.fn()} onModeChange={vi.fn()} onSaved={vi.fn()} tracks={[]} departments={[]} learningPaths={[]} existingCourses={[]} />
    </MemoryRouter>,
  )
}

describe('course drawer — joining page link', () => {
  it('opens and copies /programs/{slug}, not the public page', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    mount({ id: 5, title: 'ورشة', slug: 'ai-basics', status: 'published', type: 'workshop' } as unknown as Course)

    const openButtons = await screen.findAllByRole('button', { name: 'صفحة الانضمام' })
    await userEvent.click(openButtons[0])
    expect(open).toHaveBeenCalledWith('/programs/ai-basics', '_blank', 'noopener')

    await userEvent.click(screen.getAllByRole('button', { name: 'نسخ الرابط' })[0])
    await waitFor(() => expect(copyText).toHaveBeenCalledWith(`${window.location.origin}/programs/ai-basics`))
    expect(screen.queryByText('صفحة الزائر')).toBeNull()
  })

  it('the details tab link points at the joining page too, percent-encoded for an Arabic slug', async () => {
    mount({ id: 7, title: 'ورشة', slug: ' ورشة-الذكاء ', status: 'published', type: 'workshop' } as unknown as Course)
    await userEvent.click(await screen.findByText('الإعدادات'))
    const link = await screen.findByRole('link', { name: 'صفحة الانضمام' })
    expect(link).toHaveAttribute('href', `/programs/${encodeURIComponent('ورشة-الذكاء')}`)
  })

  it('a program without a slug offers no joining link', async () => {
    mount({ id: 6, title: 'دورة', slug: '..', status: 'draft' } as unknown as Course)
    await waitFor(() => expect(fetchDetail).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'صفحة الانضمام' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'نسخ الرابط' })).toBeNull()
  })
})
