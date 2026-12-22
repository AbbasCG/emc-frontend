import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import InstructorsManagementPage from '@/pages/super-admin/crud/InstructorsManagementPage'
import * as directory from '@/api/adminInstructorsApi'
import type { AdminInstructorDirectoryRow } from '@/api/adminInstructorsApi'
import apiClient from '@/api/axios'
import toast from '@/lib/toast'

/**
 * Admin instructors page: the English badge on cards and drawer, the «المسار» filter, the «مدربو الإنجليزي» KPI, the assigned courses /
 * workshops on ONE base (assigned − assigned workshops; never the public `workshops_count` as «المسندة»), the published split, and the
 * «مسار المدرب» control (PATCH english_override) for the allowed roles only. Plus the row normalizer for the current and an older server.
 */
vi.mock('@/api/adminInstructorsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/adminInstructorsApi')>()),
  fetchInstructorsDirectoryOrThrow: vi.fn(),
  updateInstructorEnglishOverride: vi.fn(),
  fetchAdminInstructorRow: vi.fn(),
}))
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

const viewer: { current: { role: string; permissions: string[] } | null } = { current: null }
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => (viewer.current ? { user: viewer.current } : null) }))

const fetchRows = vi.mocked(directory.fetchInstructorsDirectoryOrThrow)
const patchTrack = vi.mocked(directory.updateInstructorEnglishOverride)
const fetchOneRow = vi.mocked(directory.fetchAdminInstructorRow)

function row(over: Partial<AdminInstructorDirectoryRow> = {}): AdminInstructorDirectoryRow {
  return {
    id: 5,
    user_id: 50,
    instructor_id: 5,
    has_instructor_profile: true,
    name: 'خالد المدرب',
    email: 'khaled@emc.test',
    role: 'instructor',
    is_active: true,
    expertise: [],
    assigned_courses_count: 0,
    assigned_workshops_count: 0,
    courses_count: 0,
    workshops_count: 0,
    workshop_sessions_count: 0,
    is_english_instructor: false,
    english_override: null,
    english_source: 'courses',
    ...over,
  }
}

const JOHN = row({
  id: 7, user_id: 70, instructor_id: 7, name: 'John English', email: 'john@emc.test',
  is_english_instructor: true, english_source: 'courses',
  assigned_courses_count: 5, assigned_workshops_count: 2, courses_count: 1, workshops_count: 1, workshop_sessions_count: 9,
})
const KHALED = row({ assigned_courses_count: 1, assigned_workshops_count: 0, courses_count: 1, workshops_count: 0 })

function mount() {
  return render(
    <MemoryRouter>
      <InstructorsManagementPage />
    </MemoryRouter>,
  )
}

const card = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('article') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  fetchRows.mockReset()
  patchTrack.mockReset()
  fetchOneRow.mockReset()
  viewer.current = { role: 'programs_manager', permissions: [] }
  fetchRows.mockResolvedValue({ rows: [JOHN, KHALED], meta: { total: 2, current_page: 1, last_page: 1, per_page: 2 } })
})

describe('admin instructors: English track', () => {
  it('shows the badge, the KPI and counts on one base', async () => {
    mount()
    await screen.findByText('John English')

    expect(within(card('John English')).getByTestId('english-institute-badge')).toBeInTheDocument()
    expect(within(card('خالد المدرب')).queryByTestId('english-institute-badge')).not.toBeInTheDocument()
    expect(screen.getByTestId('kpi-english')).toHaveTextContent('1')

    const john = card('John English')
    // 5 assigned − 2 assigned workshops = 3 assigned courses; the public workshops_count (1) is never «المسندة»
    expect(within(john).getByTestId('card-assigned-courses')).toHaveTextContent('3')
    expect(within(john).getByTestId('card-assigned-workshops')).toHaveTextContent('2')
    expect(within(john).getByTestId('card-published')).toHaveTextContent('1 دورة · 1 ورشة')
    expect(screen.getByTestId('kpi-courses')).toHaveTextContent('4')
    expect(screen.getByTestId('kpi-workshops')).toHaveTextContent('2')
  })

  it('filters by «المسار»', async () => {
    mount()
    await screen.findByText('John English')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'المسار' }), 'english')
    // the cards leave with an exit animation
    await waitFor(() => expect(screen.queryByText('خالد المدرب')).not.toBeInTheDocument())
    expect(screen.getByText('John English')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'المسار' }), 'general')
    await waitFor(() => expect(screen.queryByText('John English')).not.toBeInTheDocument())
    expect(screen.getByText('خالد المدرب')).toBeInTheDocument()
  })

  it('«الإسناد» counts non-workshop courses, as the cards do', async () => {
    const onlyWorkshops = row({ id: 9, user_id: 90, instructor_id: 9, name: 'منى الورش', assigned_courses_count: 2, assigned_workshops_count: 2 })
    fetchRows.mockResolvedValue({ rows: [JOHN, onlyWorkshops], meta: { total: 2, current_page: 1, last_page: 1, per_page: 2 } })
    mount()
    await screen.findByText('منى الورش')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'الإسناد' }), 'assigned')
    await waitFor(() => expect(screen.queryByText('منى الورش')).not.toBeInTheDocument())
    expect(screen.getByText('John English')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'الإسناد' }), 'unassigned')
    await waitFor(() => expect(screen.queryByText('John English')).not.toBeInTheDocument())
    expect(screen.getByText('منى الورش')).toBeInTheDocument()
  })

  it('saves «مسار المدرب» with PATCH and shows the source and the feedback', async () => {
    patchTrack.mockResolvedValue({ ...KHALED, is_english_instructor: true, english_override: true, english_source: 'manual' })
    mount()
    await screen.findByText('خالد المدرب')
    await userEvent.click(within(card('خالد المدرب')).getByRole('button', { name: 'عرض الملف' }))

    const control = await screen.findByTestId('instructor-track-control')
    expect(within(control).getByTestId('instructor-track-current')).toHaveTextContent('مدرب عام')
    expect(within(control).getByTestId('instructor-track-current')).toHaveTextContent('تلقائي من الدورات')
    expect(within(control).getByRole('radio', { name: 'تلقائي (من الدورات)' })).toBeChecked()
    expect(within(control).getByTestId('instructor-track-save')).toBeDisabled()

    await userEvent.click(within(control).getByRole('radio', { name: 'مدرب إنجليزي' }))
    await userEvent.click(within(control).getByTestId('instructor-track-save'))

    expect(patchTrack).toHaveBeenCalledWith(50, true)
    expect(await within(control).findByRole('status')).toHaveTextContent('مدربي المعهد الإنجليزي')
    expect(within(control).getByTestId('instructor-track-current')).toHaveTextContent('حدّده مسؤول يدوياً')
    // announced once: the inline status, no toast on top
    expect(toast.success).not.toHaveBeenCalled()
    // the list follows the saved row
    expect(screen.getByTestId('kpi-english')).toHaveTextContent('2')
  })

  it('sends null for «تلقائي» and shows an error when the save fails', async () => {
    patchTrack.mockRejectedValue(new Error('تعذّر الحفظ من الخادم'))
    fetchRows.mockResolvedValue({ rows: [{ ...KHALED, english_override: false, english_source: 'manual' }], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } })
    mount()
    await userEvent.click(within(await screen.findByRole('article')).getByRole('button', { name: 'عرض الملف' }))
    const control = await screen.findByTestId('instructor-track-control')
    await userEvent.click(within(control).getByRole('radio', { name: 'تلقائي (من الدورات)' }))
    await userEvent.click(within(control).getByTestId('instructor-track-save'))
    expect(patchTrack).toHaveBeenCalledWith(50, null)
    expect(await within(control).findByRole('alert')).toBeInTheDocument()
    // announced once: the inline alert, no toast on top
    expect(toast.error).not.toHaveBeenCalled()
  })

  async function saveChoice(name: string) {
    mount()
    await screen.findByText('خالد المدرب')
    await userEvent.click(within(card('خالد المدرب')).getByRole('button', { name: 'عرض الملف' }))
    const control = await screen.findByTestId('instructor-track-control')
    await userEvent.click(within(control).getByRole('radio', { name }))
    await userEvent.click(within(control).getByTestId('instructor-track-save'))
    return control
  }

  it('an unreadable PATCH body: a manual choice is the track', async () => {
    patchTrack.mockResolvedValue(null)
    const control = await saveChoice('مدرب إنجليزي')
    expect(await within(control).findByRole('status')).toHaveTextContent('مدربي المعهد الإنجليزي')
    expect(within(control).getByTestId('instructor-track-current')).toHaveTextContent('مدرب المعهد الإنجليزي')
    expect(fetchOneRow).not.toHaveBeenCalled()
  })

  it('an unreadable PATCH body for «تلقائي»: reads the row again', async () => {
    fetchRows.mockResolvedValue({ rows: [{ ...KHALED, english_override: false, english_source: 'manual' }], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } })
    patchTrack.mockResolvedValue(null)
    fetchOneRow.mockResolvedValue({ ...KHALED, is_english_instructor: true, english_override: null, english_source: 'courses' })
    const control = await saveChoice('تلقائي (من الدورات)')
    expect(fetchOneRow).toHaveBeenCalledWith(50)
    expect(await within(control).findByRole('status')).toHaveTextContent('مدربي المعهد الإنجليزي')
  })

  it('an unreadable PATCH body for «تلقائي» and no row: claims no track', async () => {
    fetchRows.mockResolvedValue({ rows: [{ ...KHALED, english_override: true, english_source: 'manual', is_english_instructor: true }], meta: { total: 1, current_page: 1, last_page: 1, per_page: 1 } })
    patchTrack.mockResolvedValue(null)
    fetchOneRow.mockRejectedValue(new Error('offline'))
    const control = await saveChoice('تلقائي (من الدورات)')
    const status = await within(control).findByRole('status')
    expect(status).toHaveTextContent('يُحدَّد المسار تلقائياً من الدورات')
    expect(status).not.toHaveTextContent('ضمن')
    expect(within(control).getByTestId('instructor-track-current')).toHaveTextContent('—')
  })

  it('does not render the control for other roles', async () => {
    viewer.current = { role: 'hr_manager', permissions: [] }
    mount()
    await screen.findByText('خالد المدرب')
    await userEvent.click(within(card('خالد المدرب')).getByRole('button', { name: 'عرض الملف' }))
    expect(await screen.findByTestId('instructor-track-readonly')).toHaveTextContent('مدرب عام')
    expect(screen.queryByTestId('instructor-track-control')).not.toBeInTheDocument()
  })
})

describe('admin instructors: unknown English flag (HR page, older server)', () => {
  const unknown = (r: AdminInstructorDirectoryRow): AdminInstructorDirectoryRow => ({ ...r, is_english_instructor: null, english_override: null, english_source: null })

  it.each([
    ['the HR page', true],
    ['an older server', false],
  ])('on %s hides the track filter, the KPI and the badge and shows «—»', async (_label, isHrPage) => {
    viewer.current = { role: isHrPage ? 'hr_manager' : 'programs_manager', permissions: [] }
    fetchRows.mockResolvedValue({ rows: [unknown(JOHN), unknown(KHALED)], meta: { total: 2, current_page: 1, last_page: 1, per_page: 2 } })
    render(
      <MemoryRouter>
        <InstructorsManagementPage isHrPage={isHrPage} />
      </MemoryRouter>,
    )
    await screen.findByText('John English')
    expect(fetchRows).toHaveBeenCalledWith(undefined, isHrPage ? 'hr' : 'admin')

    expect(screen.queryByRole('combobox', { name: 'المسار' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('kpi-english')).not.toBeInTheDocument()
    expect(screen.queryByTestId('english-institute-badge')).not.toBeInTheDocument()

    await userEvent.click(within(card('John English')).getByRole('button', { name: 'عرض الملف' }))
    expect(await screen.findByTestId('instructor-track-readonly')).toHaveTextContent('—')
    expect(screen.getByTestId('instructor-track-readonly')).not.toHaveTextContent('مدرب عام')
    expect(screen.queryByTestId('instructor-track-control')).not.toBeInTheDocument()
  })

  it('on the HR page with the flag sent shows the track UI read-only', async () => {
    viewer.current = { role: 'hr_manager', permissions: [] }
    render(
      <MemoryRouter>
        <InstructorsManagementPage isHrPage />
      </MemoryRouter>,
    )
    await screen.findByText('John English')
    expect(screen.getByRole('combobox', { name: 'المسار' })).toBeInTheDocument()
    expect(screen.getByTestId('kpi-english')).toHaveTextContent('1')
    await userEvent.click(within(card('John English')).getByRole('button', { name: 'عرض الملف' }))
    expect(await screen.findByTestId('instructor-track-readonly')).toHaveTextContent('مدرب المعهد الإنجليزي')
    expect(screen.queryByTestId('instructor-track-control')).not.toBeInTheDocument()
  })
})

describe('admin row normalizer', () => {
  const get = vi.mocked(apiClient.get)
  const real = async () => (await vi.importActual<typeof import('@/api/adminInstructorsApi')>('@/api/adminInstructorsApi')).fetchInstructorsDirectoryOrThrow

  it('reads the current server fields', async () => {
    get.mockResolvedValueOnce({
      data: {
        data: [{ id: 7, user_id: 70, name: 'J', assigned_courses_count: 5, assigned_workshops_count: 2, courses_count: 1, workshops_count: 1, workshop_sessions_count: 9, is_english_instructor: true, english_override: null, english_source: 'courses' }],
        meta: { last_page: 1, total: 1 },
      },
    })
    const { rows } = await (await real())()
    expect(rows[0]).toMatchObject({ assigned_courses_count: 5, assigned_workshops_count: 2, courses_count: 1, workshops_count: 1, workshop_sessions_count: 9, is_english_instructor: true, english_override: null, english_source: 'courses' })
    expect(directory.assignedNonWorkshopCount(rows[0])).toBe(3)
  })

  it('reads an older server’s workshops_count as sessions and leaves the split unknown', async () => {
    get.mockResolvedValueOnce({ data: { data: [{ id: 7, name: 'J', assigned_courses_count: 4, workshops_count: 6, upcoming_workshops_count: 1 }] } })
    const { rows } = await (await real())()
    expect(rows[0]).toMatchObject({ assigned_courses_count: 4, assigned_workshops_count: null, courses_count: null, workshops_count: null, workshop_sessions_count: 6, is_english_instructor: null, english_source: null })
    expect(directory.assignedNonWorkshopCount(rows[0])).toBeNull()
  })

  it('reads every page', async () => {
    get
      .mockResolvedValueOnce({ data: { data: [{ id: 1, name: 'A' }], meta: { last_page: 2, total: 2 } } })
      .mockResolvedValueOnce({ data: { data: [{ id: 2, name: 'B' }], meta: { last_page: 2, total: 2 } } })
    const { rows } = await (await real())()
    expect(rows.map((r) => r.id)).toEqual([1, 2])
    expect(get).toHaveBeenLastCalledWith('/admin/instructors', expect.objectContaining({ params: expect.objectContaining({ page: 2, per_page: 200 }) }))
  })
})
