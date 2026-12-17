import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AxiosError } from 'axios'
import CourseCard from '@/pages/Courses/CourseCard'
import LearningPathJourneyCard from '@/pages/LearningPaths/LearningPathJourneyCard'
import PublicDetailCtaButton from '@/components/public/detail/PublicDetailCtaButton'
import LearningPathDetail from '@/pages/LearningPathDetail'
import type { CourseItem } from '@/services/coursesApi'
import type { LearningPath } from '@/api/learningPathsApi'
import {
  PROGRAM_ENDED_REGISTRATION_LABEL_AR,
  programEndedErrorMessage,
} from '@/utils/programRegistration'
import { resolveCourseEnrollCta } from '@/utils/publicCourseDetailCta'

/**
 * «امنع التسجيل بعد انتهاء الدورة»: every public register / checkout action of an ENDED program reads «التسجيل مغلق — انتهى البرنامج»
 * and is disabled, whatever registration_open says; a coming, running (between meetings) or unscheduled program keeps today's
 * behaviour; a 422 program_ended from the server closes the action with the server's words.
 */

const auth = vi.hoisted(() => ({ value: { isAuthenticated: false, user: null as null | Record<string, unknown>, isLoading: false } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }))

const pathsApi = vi.hoisted(() => ({
  fetchPublicLearningPath: vi.fn(),
  fetchEnrollmentStatus: vi.fn(),
  enrollInLearningPath: vi.fn(),
  checkoutLearningPath: vi.fn(),
}))
vi.mock('@/api/learningPathsApi', () => pathsApi)
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/api/sourceClaimsApi', () => ({ captureViaVisit: vi.fn() }))

const mockInitiateCheckout = vi.fn()
vi.mock('@/api/checkoutApi', () => ({
  initiateCheckout: (...a: unknown[]) => mockInitiateCheckout(...a),
  validateCoupon: vi.fn(),
}))

const toastError = vi.fn()
vi.mock('@/lib/toast', () => ({
  default: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a), warning: vi.fn(), message: vi.fn() },
}))

const CLOSED = 'التسجيل مغلق — انتهى البرنامج'

function axiosErr(status: number, data: unknown) {
  const err = new AxiosError('request failed', 'ERR_BAD_REQUEST')
  err.response = { status, data, statusText: '', headers: {}, config: { headers: {} } } as never
  return err
}

function course(over: Partial<CourseItem> & Record<string, unknown> = {}): CourseItem {
  return {
    id: 7, title: 'دورة', slug: 'dawra', description: '', thumbnail: null, cover_placeholder: '', price: 0, is_free: true,
    trainer: { name: 'م' }, duration_label: '', delivery_key: 'online', delivery_label_ar: 'عن بُعد', seats_count: null,
    registration_open: true, ...over,
  } as unknown as CourseItem
}

function path(over: Partial<LearningPath> & Record<string, unknown> = {}): LearningPath {
  return {
    id: 3, title: 'مسار', slug: 'masar', short_description: null, featured_image: null, price: 0, discount_price: null,
    courses_count: 0, courses: [], enrollment_open: true, level: null, language: null, ...over,
  } as unknown as LearningPath
}

describe('programEndedErrorMessage: the server refused because the program ended', () => {
  it('reads the 422 program_ended message (message_ar first), or falls back to the closed label', () => {
    expect(programEndedErrorMessage(axiosErr(422, { code: 'program_ended', message: 'انتهى البرنامج.' }))).toBe('انتهى البرنامج.')
    expect(programEndedErrorMessage(axiosErr(422, { code: 'program_ended', message: 'ended', message_ar: 'انتهى' }))).toBe('انتهى')
    expect(programEndedErrorMessage(axiosErr(422, { code: 'program_ended' }))).toBe(PROGRAM_ENDED_REGISTRATION_LABEL_AR)
  })

  it('any other error is not «ended»', () => {
    expect(programEndedErrorMessage(axiosErr(422, { message: 'يرجى مراجعة الحقول' }))).toBeNull()
    expect(programEndedErrorMessage(axiosErr(409, { code: 'program_ended' }))).toBeNull()
    expect(programEndedErrorMessage(new Error('boom'))).toBeNull()
    expect(programEndedErrorMessage(null)).toBeNull()
  })
})

describe('CourseCard register button by schedule status', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  const renderCard = (c: CourseItem) => render(<MemoryRouter><CourseCard course={c} /></MemoryRouter>)

  it('an ended program with registration_open=true shows the closed label on a disabled button; the badge stays «منتهية»', () => {
    renderCard(course({
      schedule_status: 'ended', schedule_starts_at: '2026-12-01T09:00:00Z', schedule_ends_at: '2026-12-10T10:00:00Z',
      schedule_time_known: true, registration_open: true,
    }))
    const button = screen.getByTestId('course-card-register')
    expect(button).toHaveTextContent(CLOSED)
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('course-card-status')).toHaveTextContent('منتهية')
  })

  it('a program whose last meeting ended under the page (server still said live) is closed on this clock', () => {
    renderCard(course({
      schedule_status: 'live', schedule_starts_at: '2026-12-10T09:00:00Z', schedule_ends_at: '2026-12-17T09:30:00Z',
      schedule_time_known: true, registration_open: true,
    }))
    expect(screen.getByTestId('course-card-register')).toHaveTextContent(CLOSED)
    expect(screen.getByTestId('course-card-register')).toBeDisabled()
  })

  it('an upcoming program stays registrable', () => {
    renderCard(course({
      schedule_status: 'upcoming', schedule_starts_at: '2026-12-20T09:00:00Z', schedule_ends_at: '2026-12-20T10:00:00Z',
      schedule_time_known: true, registration_open: true,
    }))
    const button = screen.getByRole('button', { name: 'سجل الآن' })
    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-disabled')
  })

  it('a multi-meeting program between meetings (first meeting over, next one coming) stays registrable', () => {
    renderCard(course({
      schedule_status: 'live',
      schedule_starts_at: '2026-12-10T18:00:00Z',
      schedule_ends_at: '2026-12-24T20:00:00Z',
      next_meeting_starts_at: '2026-12-18T18:00:00Z',
      next_meeting_ends_at: '2026-12-18T20:00:00Z',
      schedule_time_known: true,
      registration_open: true,
    }))
    expect(screen.getByRole('button', { name: 'سجل الآن' })).toBeEnabled()
    expect(screen.queryByText(CLOSED)).toBeNull()
  })

  it('an unscheduled program keeps today\'s behaviour: open when registration is open, closed «سجل الآن» when the server closed it', () => {
    const { unmount } = renderCard(course({ registration_open: true }))
    expect(screen.getByRole('button', { name: 'سجل الآن' })).toBeEnabled()
    unmount()
    renderCard(course({ registration_open: false }))
    expect(screen.getByRole('button', { name: 'سجل الآن' })).toBeDisabled()
    expect(screen.queryByText(CLOSED)).toBeNull()
  })
})

describe('learning-path card register action by schedule status', () => {
  const NOW = Date.parse('2026-12-17T10:00:00Z')
  const renderPath = (p: LearningPath) => render(<MemoryRouter><LearningPathJourneyCard path={p} index={0} enrolled={false} nowMs={NOW} /></MemoryRouter>)

  it('an ended path with enrollment_open=true: closed label on a disabled button, no register link', () => {
    renderPath(path({ schedule_status: 'ended', schedule_starts_at: '2026-10-01T00:00:00Z', schedule_ends_at: '2026-12-01T00:00:00Z', schedule_time_known: false }))
    const closed = screen.getByRole('button', { name: CLOSED })
    expect(closed).toBeDisabled()
    expect(closed).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('link', { name: 'سجّل في المسار' })).toBeNull()
    expect(screen.getByTestId('path-schedule-status')).toHaveTextContent('منتهية')
  })

  it('an upcoming path keeps its register link', () => {
    renderPath(path({ schedule_status: 'upcoming', schedule_starts_at: '2027-01-10T00:00:00Z', schedule_ends_at: '2027-03-01T00:00:00Z', schedule_time_known: false }))
    expect(screen.getByRole('link', { name: 'سجّل في المسار' })).toBeInTheDocument()
    expect(screen.queryByText(CLOSED)).toBeNull()
  })

  it('an unscheduled path keeps today\'s behaviour (enrollment_open decides)', () => {
    const { unmount } = renderPath(path({ enrollment_open: true }))
    expect(screen.getByRole('link', { name: 'سجّل في المسار' })).toBeInTheDocument()
    unmount()
    renderPath(path({ enrollment_open: false }))
    expect(screen.queryByRole('link', { name: 'سجّل في المسار' })).toBeNull()
    expect(screen.queryByText(CLOSED)).toBeNull()
  })
})

describe('course page checkout CTA', () => {
  afterEach(() => {
    mockInitiateCheckout.mockReset()
    toastError.mockReset()
  })

  it('an ended course renders a disabled closed button (not a link, not a checkout)', () => {
    const cta = resolveCourseEnrollCta({
      registrationOpen: true, seatsFull: false, alreadyEnrolled: false, isAuthenticated: true, courseSlug: 'x', courseId: 1,
      isEnded: true, isPaid: true, price: 50,
    })
    render(<MemoryRouter><PublicDetailCtaButton cta={cta} /></MemoryRouter>)
    const closed = screen.getByRole('button', { name: CLOSED })
    expect(closed).toBeDisabled()
    expect(closed).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('a 422 program_ended from checkout shows the server message and switches the button to the closed state', async () => {
    const user = userEvent.setup()
    mockInitiateCheckout.mockRejectedValue(axiosErr(422, { code: 'program_ended', message: 'انتهى هذا البرنامج ولا يقبل تسجيلات جديدة.' }))
    const onProgramEnded = vi.fn()
    const cta = resolveCourseEnrollCta({
      registrationOpen: true, seatsFull: false, alreadyEnrolled: false, isAuthenticated: true, courseSlug: 'x', courseId: 9,
      isPaid: true, price: 50, enrollLabel: 'الالتحاق بالدورة',
    })
    expect(cta.checkout).toBe(true)
    render(<MemoryRouter><PublicDetailCtaButton cta={cta} onProgramEnded={onProgramEnded} /></MemoryRouter>)

    await user.click(screen.getByRole('button', { name: /الالتحاق بالدورة/ }))

    const closed = await screen.findByRole('button', { name: CLOSED })
    expect(closed).toBeDisabled()
    expect(closed).toHaveAttribute('aria-disabled', 'true')
    expect(mockInitiateCheckout).toHaveBeenCalledWith(9, null)
    expect(toastError).toHaveBeenCalledWith('انتهى هذا البرنامج ولا يقبل تسجيلات جديدة.')
    expect(onProgramEnded).toHaveBeenCalledWith('انتهى هذا البرنامج ولا يقبل تسجيلات جديدة.')
    expect(screen.queryByRole('button', { name: /الالتحاق بالدورة/ })).toBeNull()
  })

  it('any other checkout failure keeps the action and shows its own message', async () => {
    const user = userEvent.setup()
    mockInitiateCheckout.mockRejectedValue(axiosErr(422, { message: 'بوابة الدفع غير متاحة' }))
    const cta = resolveCourseEnrollCta({
      registrationOpen: true, seatsFull: false, alreadyEnrolled: false, isAuthenticated: true, courseSlug: 'x', courseId: 9,
      isPaid: true, price: 50, enrollLabel: 'الالتحاق بالدورة',
    })
    render(<MemoryRouter><PublicDetailCtaButton cta={cta} /></MemoryRouter>)

    await user.click(screen.getByRole('button', { name: /الالتحاق بالدورة/ }))

    expect(await screen.findByRole('button', { name: /الالتحاق بالدورة/ })).toBeEnabled()
    expect(screen.queryByText(CLOSED)).toBeNull()
  })
})

describe('learning-path page: the server refuses an ended path (422 program_ended)', () => {
  beforeEach(() => {
    auth.value = { isAuthenticated: true, user: { id: 5, name: 'سارة', role: 'student' }, isLoading: false }
  })
  afterEach(() => {
    auth.value = { isAuthenticated: false, user: null, isLoading: false }
    for (const fn of Object.values(pathsApi)) fn.mockReset()
  })

  it('a free path whose enrolment answers 422 program_ended shows the server message and closes every register action', async () => {
    const user = userEvent.setup()
    pathsApi.fetchPublicLearningPath.mockResolvedValue(path({ price: 0 }))
    pathsApi.fetchEnrollmentStatus.mockResolvedValue({ enrolled: false, enrollment: null })
    pathsApi.enrollInLearningPath.mockRejectedValue(axiosErr(422, { code: 'program_ended', message: 'انتهى هذا المسار.' }))
    render(
      <MemoryRouter initialEntries={['/learning-paths/masar']}>
        <Routes>
          <Route path="/learning-paths/:slug" element={<LearningPathDetail />} />
        </Routes>
      </MemoryRouter>,
    )

    const actions = await screen.findAllByRole('button', { name: 'courseDetailsPage.enrollAction.path' })
    await user.click(actions[0])

    await waitFor(() => expect(screen.getAllByRole('button', { name: CLOSED }).length).toBe(actions.length))
    for (const b of screen.getAllByRole('button', { name: CLOSED })) {
      expect(b).toBeDisabled()
      expect(b).toHaveAttribute('aria-disabled', 'true')
    }
    expect(screen.getAllByText('انتهى هذا المسار.').length).toBeGreaterThan(0)
    expect(pathsApi.enrollInLearningPath).toHaveBeenCalledTimes(1)
  })

  it('an ended path (its schedule) never offers the enrolment, whatever enrollment_open says', async () => {
    pathsApi.fetchPublicLearningPath.mockResolvedValue(
      path({ schedule_status: 'ended', schedule_starts_at: '2026-01-01T00:00:00Z', schedule_ends_at: '2026-02-01T00:00:00Z', schedule_time_known: false }),
    )
    pathsApi.fetchEnrollmentStatus.mockResolvedValue({ enrolled: false, enrollment: null })
    render(
      <MemoryRouter initialEntries={['/learning-paths/masar']}>
        <Routes>
          <Route path="/learning-paths/:slug" element={<LearningPathDetail />} />
        </Routes>
      </MemoryRouter>,
    )

    const closed = await screen.findAllByRole('button', { name: CLOSED })
    expect(closed.length).toBeGreaterThan(0)
    for (const b of closed) expect(b).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'courseDetailsPage.enrollAction.path' })).toBeNull()
  })
})
