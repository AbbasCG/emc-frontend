import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import ProgramDetailsPage from '@/pages/super-admin/crud/programs/ProgramDetailsPage'
import apiClient from '@/api/axios'
import toast from '@/lib/toast'

/**
 * The admin details page of ONE program (`/dashboard/admin/programs/:courseId`). The backend is not involved: every call goes through a mocked
 * axios client keyed by URL, so these tests pin the contract the page codes against (D6/D7/D9 of the program-journey contract).
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const put = apiClient.put as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

// ── fixtures ────────────────────────────────────────────────────────────────

function occ(id: number, sequence: number, code: string, start: string, end: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    code,
    sequence,
    title: null,
    starts_at_utc: start,
    ends_at_utc: end,
    schedule_timezone: 'Europe/Amsterdam',
    starts_at_nl: start,
    ends_at_nl: end,
    status: 'scheduled',
    revision: 0,
    counts: { registered: 3, tried_join: 2, confirmed: 1 },
    sheet_status: 'draft',
    ...extra,
  }
}

type OverviewOver = { kind?: 'workshop' | 'course'; confirmed?: boolean; occurrences?: unknown[]; share?: Record<string, unknown>; instructor?: unknown }

function overview(o: OverviewOver = {}) {
  const kind = o.kind ?? 'workshop'

  return {
    success: true,
    data: {
      program: { id: 7, slug: 'design-ws', kind, title: kind === 'course' ? 'دورة تصميم الواجهات' : 'ورشة تصميم الواجهات', status: 'published', registration_open: true, is_paid: false, finance_approval_status: 'approved', cover_url: null },
      instructor: o.instructor === undefined ? { id: 4, name: 'م. سارة', email: 'sara@example.com', timezone: 'Asia/Riyadh', invitation: { state: 'completed', expires_at: null } } : o.instructor,
      schedule: {
        timezone: 'Europe/Amsterdam',
        timezone_label: 'توقيت هولندا (Europe/Amsterdam)',
        confirmed: o.confirmed ?? true,
        confirmed_at: '2026-12-01T09:00:00Z',
        // Sunday 20 Dec 2026, 18:30-20:00 in Amsterdam (CET, UTC+1)
        occurrences: o.occurrences ?? [occ(11, 1, 'AB12CD', '2026-12-20T17:30:00Z', '2026-12-20T19:00:00Z')],
      },
      share: { public_url: 'https://emc.test/workshops/design-ws', program_url: 'https://emc.test/programs/design-ws', registration_status_label_ar: 'التسجيل مفتوح', registration_is_open: true, ...(o.share ?? {}) },
      counts: { registered: 24, pending_payment: 5, tried_join_unique: 9, confirmed_unique: 7, evaluation_invited: 12, evaluation_responses: 7, response_rate: 0.58 },
    },
  }
}

function sheetPayload(over: { approved?: boolean; rows?: Array<Record<string, unknown>>; course?: boolean } = {}) {
  const rows = over.rows ?? [
    { user_id: 1, name: 'أحمد', email: 'ahmad@example.com', registration_status: 'registered', join_attempt: { count: 3, first_at: '2026-12-20T17:25:00Z', last_at: '2026-12-20T17:40:00Z' }, attendance: null },
    { user_id: 2, name: 'ليلى', email: 'layla@example.com', registration_status: 'payment_confirmed', join_attempt: null, attendance: null },
    {
      user_id: 3,
      name: 'خالد',
      email: 'khaled@example.com',
      registration_status: 'registered',
      join_attempt: { count: 1, first_at: '2026-12-20T17:31:00Z', last_at: '2026-12-20T17:31:00Z' },
      attendance: { status: 'present', source: 'sheet', confirmed_by: { id: 9, name: 'المدير' }, confirmed_at: '2026-12-20T19:10:00Z' },
    },
  ]

  return {
    success: true,
    data: {
      occurrence: occ(11, 1, 'AB12CD', '2026-12-20T17:30:00Z', '2026-12-20T19:00:00Z'),
      // the default program is a workshop: automatic and read-only; a course sheet is the manual one
      mode: over.course ? 'manual' : 'auto',
      kind: over.course ? 'course' : 'workshop',
      can_edit: over.course === true,
      can_save: over.course === true,
      meeting_state: 'ended',
      sheet: over.approved ? { status: 'approved', approved_at: '2026-12-20T20:00:00Z', approved_by: { id: 9, name: 'المدير' } } : { status: 'draft', approved_at: null, approved_by: null },
      groups: { registered: [1, 2, 3], tried_join: [1, 3], confirmed: [3] },
      rows,
      summary: { registered: 3, tried_join: 2, confirmed: 1 },
    },
  }
}

const participantsPayload = {
  data: [
    { user_id: 1, name: 'أحمد', email: 'ahmad@example.com', registration_status: 'registered', join_attempt: { count: 3, first_at: '2026-12-20T17:25:00Z', last_at: '2026-12-20T17:40:00Z' }, attendance: null },
    { user_id: 3, name: 'خالد', email: 'khaled@example.com', registration_status: 'pending_payment', join_attempt: null, attendance: { status: 'present', source: 'sheet', confirmed_by: { id: 9, name: 'المدير' }, confirmed_at: '2026-12-20T19:10:00Z' } },
  ],
  meta: { current_page: 1, last_page: 3, total: 45 },
}

const evaluationsPayload = {
  success: true,
  data: {
    invited: 12,
    responses: 7,
    response_rate: 0.58,
    template_version: 1,
    completed: true,
    per_question: [
      { key: 'overall_rating', label_ar: 'التقييم الكلي', type: 'rating', avg: 4.5, distribution: { '1': 0, '2': 0, '3': 1, '4': 2, '5': 4 } },
      { key: 'difficulty_level', label_ar: 'مستوى الصعوبة', type: 'choice', counts: { سهل: 1, متوسط: 5, صعب: 1 } },
      { key: 'would_recommend', label_ar: 'هل توصي بها؟', type: 'boolean', yes: 6, no: 1 },
      { key: 'what_did_you_like', label_ar: 'ما الذي أعجبك؟', type: 'text' },
    ],
    comments: [
      { key: 'what_did_you_like', text: 'الأمثلة العملية كانت ممتازة', submitted_at: '2026-12-21T10:00:00Z' },
      { key: 'what_did_you_like', text: 'تنظيم رائع', submitted_at: '2026-12-21T11:00:00Z' },
    ],
  },
}

type Routes_ = { overview?: unknown; participants?: unknown; sheet?: unknown; evaluations?: unknown; notifications?: unknown }

function mockApi(r: Routes_ = {}) {
  get.mockImplementation((url: string) => {
    if (url === '/admin/programs/7/overview') return Promise.resolve({ data: r.overview ?? overview() })
    if (url === '/admin/programs/7/participants') return Promise.resolve({ data: r.participants ?? participantsPayload })
    if (url === '/admin/programs/7/occurrences/11/attendance') return Promise.resolve({ data: r.sheet ?? sheetPayload() })
    if (url === '/admin/programs/7/evaluations') return Promise.resolve({ data: r.evaluations ?? evaluationsPayload })
    if (url === '/admin/programs/7/notifications') return Promise.resolve({ data: r.notifications ?? { data: [] } })

    return Promise.reject(new Error(`unexpected GET ${url}`))
  })
}

function renderPage(path = '/dashboard/admin/programs/7') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard/admin/programs/:courseId" element={<ProgramDetailsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const failed = (status: number, data: unknown = {}) => Object.assign(new Error('failed'), { response: { status, data } })

function stubClipboard(writeText: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
}

beforeEach(() => {
  get.mockReset()
  put.mockReset()
  post.mockReset()
  ;(toast.success as unknown as ReturnType<typeof vi.fn>).mockClear()
  ;(toast.error as unknown as ReturnType<typeof vi.fn>).mockClear()
})

// ── top of the page ─────────────────────────────────────────────────────────

describe('overview: the top of the page', () => {
  it('shows the title, badges, registration, instructor, the meeting in Amsterdam time and the numbers', async () => {
    mockApi()
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: 'ورشة تصميم الواجهات' })).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/admin/programs/7/overview', expect.anything())
    expect(screen.getAllByText('ورشة').length).toBeGreaterThan(0)
    expect(screen.getByText('منشور')).toBeInTheDocument()
    expect(screen.getAllByText('التسجيل مفتوح').length).toBeGreaterThan(0)
    // instructor + invitation state
    expect(screen.getByText('م. سارة')).toBeInTheDocument()
    expect(screen.getByText('اكتملت')).toBeInTheDocument()
    // the schedule: Sunday 20 December 2026, 18:30-20:00 Amsterdam, confirmed, with the zone note
    const list = screen.getByTestId('schedule-list')
    expect(list).toHaveTextContent('الأحد')
    expect(list).toHaveTextContent('20 ديسمبر 2026')
    expect(list).toHaveTextContent('18:30')
    expect(list).toHaveTextContent('20:00')
    expect(screen.getByText(/كل الأوقات بتوقيت هولندا \(Europe\/Amsterdam\)/)).toBeInTheDocument()
    expect(screen.getByText(/^مؤكَّد/)).toBeInTheDocument()

    const numbers = screen.getByTestId('program-numbers')
    const tiles = within(numbers).getAllByTestId('stat-tile')
    expect(tiles).toHaveLength(5)
    expect(numbers).toHaveTextContent('المسجّلون')
    expect(tiles[0]).toHaveTextContent('24')
    expect(tiles[1]).toHaveTextContent('5')
    expect(tiles[2]).toHaveTextContent('9')
    expect(tiles[3]).toHaveTextContent('7')
    // 7 of 12 invited, derived from the counts (not the server's fraction)
    expect(tiles[4]).toHaveTextContent('58.3%')
    expect(tiles[4]).toHaveTextContent('7 من 12')
  })

  it('says «لم يُؤكَّد بعد» while the schedule is not confirmed, and handles a missing instructor', async () => {
    mockApi({ overview: overview({ confirmed: false, instructor: null }) })
    renderPage()

    expect(await screen.findByText('لم يُؤكَّد بعد')).toBeInTheDocument()
    expect(screen.getByText('لم يُسنَد مدرّب بعد')).toBeInTheDocument()
  })

  it('is mobile-safe: two stat tiles per row on a phone, scrollable tab strip, no wide table', async () => {
    mockApi()
    const { container } = renderPage()

    await screen.findByTestId('program-numbers')
    expect(screen.getByTestId('program-numbers').className).toContain('grid-cols-2')
    expect(screen.getByTestId('program-tabs').className).toContain('overflow-x-auto')
    expect(container.querySelector('table')).toBeNull()
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull()
  })

  it('shows a neutral not-found for an unknown program and an error with retry otherwise', async () => {
    get.mockRejectedValueOnce(failed(404))
    const first = renderPage()
    expect(await screen.findByText('البرنامج غير موجود')).toBeInTheDocument()
    first.unmount()

    get.mockReset()
    get.mockRejectedValueOnce(failed(500))
    renderPage()
    expect(await screen.findByText('تعذّر تحميل تفاصيل البرنامج')).toBeInTheDocument()
    mockApi()
    await userEvent.setup().click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'ورشة تصميم الواجهات' })).toBeInTheDocument()
  })
})

// ── share card ──────────────────────────────────────────────────────────────

describe('«رابط التسجيل والانضمام»', () => {
  it('shows the share address and registration status, and «نسخ الرابط» copies it and says so', async () => {
    mockApi()
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    renderPage()

    const card = (await screen.findByRole('heading', { name: 'رابط التسجيل والانضمام' })).closest('section') as HTMLElement
    // the field shows the readable path (the program name stays visible on a phone); copying gives the full URL
    expect(within(card).getByDisplayValue('/programs/design-ws')).toBeInTheDocument()
    expect(within(card).getByText('التسجيل مفتوح')).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'نسخ الرابط' }))
    expect(writeText).toHaveBeenCalledWith('https://emc.test/programs/design-ws')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('تم نسخ الرابط'))
  })

  it('shares the joining page (/programs/{slug}), never the public page in public_url, and every meeting keeps its own joining address', async () => {
    mockApi({
      overview: overview({
        kind: 'course',
        share: { public_url: 'https://emc.test/courses/design-ws' },
        occurrences: [occ(11, 1, 'AB12CD', '2026-12-20T17:30:00Z', '2026-12-20T19:00:00Z')],
      }),
    })
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    renderPage()

    const card = (await screen.findByRole('heading', { name: 'رابط التسجيل والانضمام' })).closest('section') as HTMLElement
    expect(within(card).getByDisplayValue('/programs/design-ws')).toBeInTheDocument()
    expect(within(card).queryByDisplayValue('/courses/design-ws')).not.toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'نسخ الرابط' }))
    expect(writeText).toHaveBeenCalledWith('https://emc.test/programs/design-ws')
    const wa = decodeURIComponent((within(card).getByTestId('share-whatsapp') as HTMLAnchorElement).href)
    expect(wa).toContain('https://emc.test/programs/design-ws?src=wa')
    expect(wa).not.toContain('/courses/')
    expect(within(await screen.findByTestId('meeting-links')).getByDisplayValue('/programs/design-ws/sessions/AB12CD')).toBeInTheDocument()
  })

  it('selects the address for a manual copy when the clipboard refuses', async () => {
    mockApi()
    const user = userEvent.setup()
    stubClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    renderPage()

    const field = await screen.findByDisplayValue('/programs/design-ws')
    await user.click(screen.getByRole('button', { name: 'نسخ الرابط' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(toast.success).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field)
  })

  it('a course lists one address per meeting, each with its own copy button; a workshop has none', async () => {
    mockApi({
      overview: overview({
        kind: 'course',
        occurrences: [
          occ(11, 1, 'AB12CD', '2026-12-20T17:30:00Z', '2026-12-20T19:00:00Z'),
          occ(12, 2, 'ZX98YW', '2026-12-27T17:30:00Z', '2026-12-27T19:00:00Z', { title: 'اللقاء الختامي' }),
        ],
      }),
    })
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    renderPage()

    const links = await screen.findByTestId('meeting-links')
    expect(within(links).getByDisplayValue('/programs/design-ws/sessions/AB12CD')).toBeInTheDocument()
    expect(within(links).getByDisplayValue('/programs/design-ws/sessions/ZX98YW')).toBeInTheDocument()
    const buttons = within(links).getAllByRole('button', { name: 'نسخ رابط اللقاء' })
    expect(buttons).toHaveLength(2)
    await user.click(buttons[1])
    expect(writeText).toHaveBeenCalledWith('https://emc.test/programs/design-ws/sessions/ZX98YW')
    expect(within(links).getByText('اللقاء الختامي')).toBeInTheDocument()
    // never the external meeting link
    expect(document.body.innerHTML).not.toMatch(/zoom|meet\.google|meeting_link/i)
  })

  it('a workshop shows no per-meeting list', async () => {
    mockApi()
    renderPage()
    await screen.findByRole('heading', { name: 'رابط التسجيل والانضمام' })
    expect(screen.queryByTestId('meeting-links')).not.toBeInTheDocument()
  })
})

// ── participants ────────────────────────────────────────────────────────────

describe('«المشاركون»', () => {
  it('lists registration status, join attempts (count, first, last) and confirmed attendance', async () => {
    mockApi()
    renderPage()

    expect(await screen.findByText('أحمد')).toBeInTheDocument()
    const ahmad = screen.getByText('أحمد').closest('li') as HTMLElement
    expect(within(ahmad).getByText('مسجّل')).toBeInTheDocument()
    expect(ahmad).toHaveTextContent('3 محاولات')
    expect(ahmad).toHaveTextContent('20/12/2026 18:25') // first attempt, Amsterdam
    expect(ahmad).toHaveTextContent('20/12/2026 18:40') // last attempt
    const khaled = screen.getByText('خالد').closest('li') as HTMLElement
    expect(within(khaled).getByText('بانتظار الدفع')).toBeInTheDocument()
    expect(within(khaled).getByText('حضور مؤكد')).toBeInTheDocument()
    expect(khaled).toHaveTextContent('لم يحاول')
    expect(screen.getByText(/الإجمالي/)).toHaveTextContent('45')
  })

  it('searches, filters by registration status and pages through the server', async () => {
    mockApi()
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('أحمد')

    await user.type(screen.getByPlaceholderText('ابحث بالاسم أو البريد…'), 'سارة')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/participants', expect.objectContaining({ params: { q: 'سارة' } })), { timeout: 2000 })

    await user.selectOptions(screen.getByLabelText('حالة التسجيل'), 'pending_payment')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/participants', expect.objectContaining({ params: { status: 'pending_payment', q: 'سارة' } })))

    await user.click(screen.getByRole('button', { name: /التالي/ }))
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/participants', expect.objectContaining({ params: { status: 'pending_payment', q: 'سارة', page: 2 } })))
  })

  it('a course can be filtered by meeting; a workshop has no meeting filter', async () => {
    mockApi({
      overview: overview({ kind: 'course', occurrences: [occ(11, 1, 'AB12CD', '2026-12-20T17:30:00Z', '2026-12-20T19:00:00Z'), occ(12, 2, 'ZX98YW', '2026-12-27T17:30:00Z', '2026-12-27T19:00:00Z')] }),
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByText('أحمد')

    await user.selectOptions(screen.getByLabelText('اللقاء'), '12')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/participants', expect.objectContaining({ params: { occurrence: 12 } })))
  })

  it('has an empty state and an error state with retry', async () => {
    mockApi({ participants: { data: [], meta: { current_page: 1, last_page: 1, total: 0 } } })
    const first = renderPage()
    expect(await screen.findByText('لا يوجد مشاركون بعد')).toBeInTheDocument()
    first.unmount()

    get.mockImplementation((url: string) =>
      url.endsWith('/overview') ? Promise.resolve({ data: overview() }) : Promise.reject(failed(500)),
    )
    renderPage()
    expect(await screen.findByText('تعذّر تحميل المشاركين')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /إعادة المحاولة/ })).toBeInTheDocument()
  })

  it('the participants list is cards on a phone and a grid row from md up (no table)', async () => {
    mockApi()
    const { container } = renderPage()
    const row = (await screen.findByText('أحمد')).closest('li') as HTMLElement
    expect(row.className).toContain('md:grid-cols-')
    expect(container.querySelector('table')).toBeNull()
  })
})

// ── attendance ──────────────────────────────────────────────────────────────

describe('«الحضور»: the meeting sheet', () => {
  async function openAttendance(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'الحضور' }))

    return screen.findByTestId('attendance-sheet')
  }

  it('a workshop: read-only cards with «حاضر» / «لم ينضم», the summary, and no save, approval or direct record', async () => {
    const workshopRows = [
      { user_id: 1, name: 'أحمد', email: 'ahmad@example.com', state: 'present', joined_at: '2026-12-20T17:31:00Z', source: 'emc', join_attempt: { count: 3, first_at: '2026-12-20T17:31:00Z', last_at: '2026-12-20T17:40:00Z' }, attendance: { status: 'present', source: 'emc', confirmed_at: '2026-12-20T17:31:00Z', confirmed_by: null } },
      { user_id: 2, name: 'ليلى', email: 'layla@example.com', state: 'not_joined', joined_at: null, source: null, join_attempt: null, attendance: null },
    ]
    mockApi({ sheet: sheetPayload({ rows: workshopRows }) })
    const user = userEvent.setup()
    renderPage()
    await openAttendance(user)

    expect(screen.getByTestId('att-card-1')).toHaveTextContent('عبر EMC')
    expect(screen.getByTestId('att-card-1')).toHaveTextContent('أول انضمام 18:31')
    expect(within(screen.getByTestId('att-card-2')).getByTestId('state-badge')).toHaveTextContent('لم ينضم')
    expect(screen.getByTestId('attendance-summary')).toHaveTextContent('حضر 1 من 2 · لم ينضم 1')
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /حفظ|اعتماد|تأكيد الكشف|تسجيل حضور مباشر/ })).not.toBeInTheDocument()
  })

  it('a course: programs management marks «حاضر» / «غائب» and «حفظ الكشف» confirms after a question', async () => {
    mockApi({ sheet: sheetPayload({ course: true }) })
    const user = userEvent.setup()
    put.mockResolvedValueOnce({ data: sheetPayload({ course: true, approved: true }) })
    renderPage()
    await openAttendance(user)

    expect(within(screen.getByTestId('att-card-1')).getByTestId('join-reference')).toHaveTextContent('ضغط انضم الآن 18:25 · 3 مرات')
    expect(screen.getByTestId('att-card-3')).toHaveTextContent('سجّله المدير · 20/12/2026 20:10')
    await user.click(within(screen.getByTestId('att-card-1')).getByRole('radio', { name: 'حاضر' }))
    await user.click(within(screen.getByTestId('att-card-2')).getByRole('radio', { name: 'غائب' }))
    expect(screen.getByText('تغييرات غير محفوظة')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /حفظ الكشف \(2\)/ }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حفظ الكشف' }))

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/admin/programs/7/occurrences/11/attendance',
        { rows: [{ user_id: 1, status: 'present', source: 'sheet' }, { user_id: 2, status: 'absent', source: 'sheet' }] },
        expect.anything(),
      ),
    )
    const info = await screen.findByTestId('confirmed-info')
    expect(info).toHaveTextContent('محفوظ ومؤكد · بواسطة المدير · 20/12/2026 21:00')
    expect(info).toHaveTextContent('بتوقيت هولندا')
    // a manager can still edit after confirmation
    expect(screen.queryByTestId('locked-note')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('att-card-1')).getByRole('radio', { name: 'حاضر' })).toBeEnabled()
  })

  it('a course shows a meeting picker with per-meeting counts and the unique-attended number', async () => {
    get.mockImplementation((url: string) => {
      if (url === '/admin/programs/7/overview') {
        return Promise.resolve({
          data: overview({
            kind: 'course',
            occurrences: [
              occ(11, 1, 'AB12CD', '2025-12-20T17:30:00Z', '2025-12-20T19:00:00Z', { counts: { registered: 10, tried_join: 8, confirmed: 6 }, sheet_status: 'approved' }),
              occ(12, 2, 'ZX98YW', '2099-12-27T17:30:00Z', '2099-12-27T19:00:00Z', { counts: { registered: 10, tried_join: 4, confirmed: 3 } }),
            ],
          }),
        })
      }
      if (/\/occurrences\/1[12]\/attendance$/.test(url)) return Promise.resolve({ data: sheetPayload() })
      if (url.endsWith('/participants')) return Promise.resolve({ data: participantsPayload })

      return Promise.reject(new Error(`unexpected GET ${url}`))
    })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'الحضور' }))

    const picker = await screen.findByRole('list', { name: 'لقاءات الدورة' })
    expect(within(picker).getAllByRole('button')).toHaveLength(2)
    expect(picker).toHaveTextContent('مسجّلون 10')
    expect(picker).toHaveTextContent('حاولوا 8')
    expect(picker).toHaveTextContent('حاضرون 6')
    expect(screen.getAllByText(/حضروا لقاءً واحدًا على الأقل/).some((el) => el.textContent?.includes('7'))).toBe(true)

    // the next meeting that has not ended is opened first (the second, in 2099; the first ended in 2025)
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/occurrences/12/attendance', expect.anything()))
    await user.click(within(picker).getAllByRole('button')[0])
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/occurrences/11/attendance', expect.anything()))
  })

  it('shows a clear message (not an empty sheet) when the server refuses the sheet', async () => {
    mockApi()
    get.mockImplementation((url: string) =>
      url.endsWith('/overview') ? Promise.resolve({ data: overview() }) : url.endsWith('/participants') ? Promise.resolve({ data: participantsPayload }) : Promise.reject(failed(403, { code: 'WORKSHOP_ATTENDANCE_RESTRICTED' })),
    )
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'الحضور' }))
    expect(await screen.findByTestId('attendance-denied')).toHaveAttribute('data-code', 'WORKSHOP_ATTENDANCE_RESTRICTED')
  })
})

// ── evaluations ─────────────────────────────────────────────────────────────

describe('«التقييمات»', () => {
  it('shows invited / responses / rate and per-question results, with no names on comments', async () => {
    mockApi()
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'التقييمات' }))

    const section = await screen.findByTestId('evaluations-section')
    expect(section).toHaveTextContent('المدعوّون')
    expect(within(section).getAllByTestId('stat-tile')[0]).toHaveTextContent('12')
    expect(within(section).getAllByTestId('stat-tile')[1]).toHaveTextContent('7')
    expect(within(section).getAllByTestId('stat-tile')[2]).toHaveTextContent('58.3%')

    const rating = screen.getByTestId('question-overall_rating')
    expect(within(rating).getByTestId('avg-overall_rating')).toHaveTextContent('4.5')
    expect(within(rating).getByRole('img', { name: '5 نجوم: 4' })).toBeInTheDocument()
    expect(within(rating).getByRole('img', { name: '1 نجمة: 0' })).toBeInTheDocument()

    const choice = screen.getByTestId('question-difficulty_level')
    expect(within(choice).getByRole('img', { name: 'متوسط: 5' })).toBeInTheDocument()

    const yesNo = screen.getByTestId('question-would_recommend')
    expect(within(yesNo).getByRole('img', { name: 'نعم: 6' })).toBeInTheDocument()
    expect(within(yesNo).getByRole('img', { name: 'لا: 1' })).toBeInTheDocument()

    const comments = screen.getByTestId('question-what_did_you_like')
    expect(within(comments).getByText('الأمثلة العملية كانت ممتازة')).toBeInTheDocument()
    expect(within(comments).getByText('تنظيم رائع')).toBeInTheDocument()
  })

  it('has an empty state before any invitation and another before any response', async () => {
    mockApi({ evaluations: { data: { invited: 0, responses: 0, per_question: [], comments: [], completed: false } } })
    const user = userEvent.setup()
    const first = renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'التقييمات' }))
    expect(await screen.findByText('لم تُرسل دعوات التقييم بعد')).toBeInTheDocument()
    first.unmount()

    mockApi({ evaluations: { data: { invited: 5, responses: 0, response_rate: 0, per_question: [{ key: 'overall_rating', label_ar: 'التقييم الكلي', type: 'rating', avg: null, distribution: {} }], comments: [], completed: false } } })
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'التقييمات' }))
    expect(await screen.findByTestId('no-responses')).toBeInTheDocument()
  })

  it('shows an error state with retry', async () => {
    get.mockImplementation((url: string) => (url.endsWith('/overview') ? Promise.resolve({ data: overview() }) : Promise.reject(failed(500))))
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'التقييمات' }))
    expect(await screen.findByText('تعذّر تحميل التقييمات')).toBeInTheDocument()
  })
})

// ── notifications ───────────────────────────────────────────────────────────

describe('«الإشعارات»', () => {
  const notifications = {
    data: [
      { id: 1, type: 'program_schedule_confirmed', type_label_ar: 'تأكيد الجدول', recipient_name: 'م. سارة', recipient_email: 'sara@example.com', status: 'sent', sent_at: '2026-12-01T09:05:00Z', error: null },
      { id: 2, type: 'program_registration_confirmed', type_label_ar: 'تأكيد التسجيل', recipient_name: 'أحمد', recipient_email: 'ahmad@example.com', status: 'failed', sent_at: null, error: 'صندوق المستلم ممتلئ' },
      {
        id: 3,
        type: 'program_schedule_updated',
        type_label_ar: 'تحديث الجدول',
        recipient_name: 'ليلى',
        recipient_email: 'layla@example.com',
        status: 'sent',
        sent_at: '2026-12-10T10:00:00Z',
        error: null,
        schedule_snapshot: {
          previous: [{ starts_at_utc: '2026-12-20T17:30:00Z', ends_at_utc: '2026-12-20T19:00:00Z', sequence: 1 }],
          new: [{ starts_at_utc: '2026-12-21T18:00:00Z', ends_at_utc: '2026-12-21T19:30:00Z', sequence: 1 }],
        },
      },
    ],
  }

  it('lists type, recipient, status, sent time, the failure reason and the schedule snapshot of an update', async () => {
    mockApi({ notifications })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'الإشعارات' }))

    const sent = await screen.findByTestId('notification-1')
    expect(sent).toHaveTextContent('تأكيد الجدول')
    expect(sent).toHaveTextContent('أُرسل')
    expect(sent).toHaveTextContent('01/12/2026 10:05') // Amsterdam

    const failedRow = screen.getByTestId('notification-2')
    expect(failedRow).toHaveTextContent('فشل')
    expect(within(failedRow).getByRole('alert')).toHaveTextContent('سبب الفشل: صندوق المستلم ممتلئ')

    const snapshot = within(screen.getByTestId('notification-3')).getByTestId('schedule-snapshot')
    expect(snapshot).toHaveTextContent('الموعد السابق')
    expect(snapshot).toHaveTextContent('18:30')
    expect(snapshot).toHaveTextContent('الموعد الجديد')
    expect(snapshot).toHaveTextContent('19:00')
  })

  it('filters by type through the server and shows an empty state', async () => {
    mockApi({ notifications })
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('tab', { name: 'الإشعارات' }))
    await screen.findByTestId('notification-1')

    mockApi({ notifications: { data: [] } })
    await user.selectOptions(screen.getByLabelText('نوع الإشعار'), 'program_schedule_updated')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/admin/programs/7/notifications', expect.objectContaining({ params: { type: 'program_schedule_updated' } })))
    expect(await screen.findByText('لا إشعارات من هذا النوع')).toBeInTheDocument()
  })
})


describe('«العودة إلى لوحة إدارة البرامج» (PMD-1)', () => {
  function renderWithState(state: unknown) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/dashboard/admin/programs/7', search: '?tab=participants', state }]}>
        <Routes>
          <Route path="/dashboard/admin/programs/:courseId" element={<ProgramDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('links back to the dashboard URL it came from (filters kept), also after a tab change', async () => {
    mockApi()
    const user = userEvent.setup()
    renderWithState({ backTo: '/dashboard/programs-manager?att_type=course&att_from=2026-12-01' })
    const back = await screen.findByTestId('back-to-dashboard')
    expect(back).toHaveAttribute('href', '/dashboard/programs-manager?att_type=course&att_from=2026-12-01')
    await user.click(screen.getByRole('tab', { name: 'التقييمات' }))
    expect(screen.getByTestId('back-to-dashboard')).toHaveAttribute('href', '/dashboard/programs-manager?att_type=course&att_from=2026-12-01')
  })

  it('ignores any other back target', async () => {
    mockApi()
    renderWithState({ backTo: 'https://evil.example/dashboard/programs-manager' })
    await screen.findByRole('heading', { level: 1, name: 'ورشة تصميم الواجهات' })
    expect(screen.queryByTestId('back-to-dashboard')).toBeNull()
  })
})
