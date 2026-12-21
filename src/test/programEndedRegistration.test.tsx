import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AxiosError } from 'axios'
import CourseCard from '@/pages/Courses/CourseCard'
import LearningPathJourneyCard from '@/pages/LearningPaths/LearningPathJourneyCard'
import PublicDetailCtaButton from '@/components/public/detail/PublicDetailCtaButton'
import LearningPathDetail from '@/pages/LearningPathDetail'
import Checkout from '@/pages/Checkout'
import { mapApiCourseToCourseItem } from '@/utils/mapApiCourseToCourseItem'
import { deriveCourseDetail } from '@/utils/courseDetailDerived'
import { OPEN_ENROLLMENT_LABEL } from '@/data/webSpec'
import type { Course } from '@/types'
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

const mockFetchCourseBySlug = vi.fn()
vi.mock('@/api/coursesApi.public', () => ({ fetchCourseBySlug: (...a: unknown[]) => mockFetchCourseBySlug(...a) }))
vi.mock('@/api/registrationsApi', () => ({ submitCourseRegistration: vi.fn() }))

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

/** Rows as production sent them (17 Dec 2026): ended by the schedule, while registration_open / registration_status still say open. */
const PROD_ENDED_COURSE = {
  id: 41, title: 'المستوى a1', slug: 'englsh-a1', status: 'published', program_type: 'course', price: 0, type: 'free',
  schedule_status: 'ended', schedule_starts_at: '2026-08-03T07:00:00Z', schedule_ends_at: '2026-09-02T22:00:00Z', schedule_time_known: true,
  is_ended: true, computed_status: 'ended', registration_open: true, registration_status: 'open', start_date: '2026-08-03', end_date: '2026-09-03',
}
const PROD_ENDED_WORKSHOP = {
  id: 98, title: 'فيتامين د', slug: 'fytamyn-d', status: 'published', program_type: 'one_session', public_section: 'workshops', price: 0,
  type: 'free', schedule_status: 'ended', schedule_starts_at: '2026-12-17T18:00:00Z', schedule_ends_at: '2026-12-17T18:45:00Z',
  schedule_time_known: true, is_ended: true, computed_status: 'ended', registration_open: true, registration_status: 'open',
  start_date: '2026-12-17', end_date: '2026-12-17', start_time: '19:00:00', end_time: '19:45:00',
  public_schedule: { confirmed: false, timezone: 'Europe/Amsterdam', meetings_count: 0, first: null, last: null, next: null },
}

describe('production rows: the ended rule comes from the schedule, not registration_open / registration_status', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T21:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('the /courses list card (API row → CourseItem → CourseCard) shows the closed label on a disabled button', () => {
    render(<MemoryRouter><CourseCard course={mapApiCourseToCourseItem(PROD_ENDED_COURSE)} /></MemoryRouter>)
    const button = screen.getByTestId('course-card-register')
    expect(button).toHaveTextContent(CLOSED)
    expect(button).toBeDisabled()
    expect(screen.queryByText('سجل الآن')).toBeNull()
    expect(screen.queryByText(OPEN_ENROLLMENT_LABEL)).toBeNull()
  })

  it('the program page never reads «التسجيل مفتوح» for an ended workshop (hero chip, journey, sidebar read registration)', () => {
    const derived = deriveCourseDetail(PROD_ENDED_WORKSHOP as unknown as Course)
    expect(derived.isEnded).toBe(true)
    expect(derived.registration.open).toBe(false)
  })

  it('a coming program keeps its open registration', () => {
    const derived = deriveCourseDetail({
      ...PROD_ENDED_WORKSHOP, schedule_status: 'upcoming', schedule_starts_at: '2026-12-20T18:00:00Z', schedule_ends_at: '2026-12-20T19:00:00Z',
      is_ended: false, computed_status: 'published',
    } as unknown as Course)
    expect(derived.isEnded).toBe(false)
    expect(derived.registration.open).toBe(true)
  })
})

describe('per-kind ended wording for an enrolled learner (the visitor keeps the closed register label)', () => {
  const base = { registrationOpen: true, seatsFull: false, isAuthenticated: true, courseSlug: 'x', courseId: 1, isEnded: true }

  it('a workshop: «انتهت الورشة»; a course: «انتهت الدورة»', () => {
    expect(resolveCourseEnrollCta({ ...base, alreadyEnrolled: true, publicSection: 'workshops' }).label).toBe('انتهت الورشة')
    expect(resolveCourseEnrollCta({ ...base, alreadyEnrolled: true, publicSection: 'courses' }).label).toBe('انتهت الدورة')
  })

  it('a visitor of an ended workshop sees the closed register label', () => {
    expect(resolveCourseEnrollCta({ ...base, alreadyEnrolled: false, publicSection: 'workshops' }).label).toBe(CLOSED)
  })
})

describe('/checkout of an ended program: no way to pay', () => {
  beforeEach(() => {
    // the coming program runs 01/02 → 01/03/2027 and «ended» is read against the real clock: «now» is pinned (Date only, timers stay real)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T21:00:00Z'))
    auth.value = { isAuthenticated: true, user: { id: 5, name: 'سارة', role: 'student' }, isLoading: false }
  })
  afterEach(() => {
    auth.value = { isAuthenticated: false, user: null, isLoading: false }
    mockFetchCourseBySlug.mockReset()
    vi.useRealTimers()
  })

  const renderCheckout = () =>
    render(
      <MemoryRouter initialEntries={['/checkout/englsh-a1']}>
        <Routes>
          <Route path="/checkout/:slug" element={<Checkout />} />
        </Routes>
      </MemoryRouter>,
    )

  it('an ended paid program: the closed label, no steps, no card / PayPal / bank transfer, no pay button, no «تسجيل مفتوح»', async () => {
    mockFetchCourseBySlug.mockResolvedValue({ ...PROD_ENDED_COURSE, type: 'paid', price: 120, is_paid: true, capacity: 20, seats_remaining: 5 })
    renderCheckout()

    const closed = await screen.findByTestId('checkout-closed-ended')
    expect(closed).toHaveTextContent(CLOSED)
    expect(closed).toBeDisabled()
    expect(closed).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByText('تحويل بنكي محلي')).toBeNull()
    expect(screen.queryByText('ادفع وأكد مقعدك')).toBeNull()
    expect(screen.queryByText('متابعة إلى التأكيد')).toBeNull()
    expect(screen.queryByText('بياناتك')).toBeNull()
    expect(screen.queryByText(OPEN_ENROLLMENT_LABEL)).toBeNull()
  })

  it('a coming paid program keeps the checkout steps', async () => {
    mockFetchCourseBySlug.mockResolvedValue({
      ...PROD_ENDED_COURSE, type: 'paid', price: 120, is_paid: true, schedule_status: 'upcoming', schedule_starts_at: '2027-02-01T09:00:00Z',
      schedule_ends_at: '2027-03-01T09:00:00Z', is_ended: false, computed_status: 'published', start_date: '2027-02-01', end_date: '2027-03-01',
    })
    renderCheckout()

    expect(await screen.findAllByText('بياناتك')).not.toHaveLength(0)
    expect(screen.getByText(OPEN_ENROLLMENT_LABEL)).toBeInTheDocument()
    expect(screen.queryByTestId('checkout-closed-ended')).toBeNull()
  })
})
