import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseProgramFormModal } from '@/pages/super-admin/crud/programs/CourseProgramFormModal'
import * as courses from '@/api/adminCoursesApi'
import * as instructors from '@/api/adminInstructorsApi'
import * as aiApi from '@/api/aiDraftApi'
import * as requestsApi from '@/api/workshopRequestsApi'
import type { AiDraftStatus, ProgramDraftResult } from '@/api/aiDraftApi'
import type { WorkshopRequestProgramPrefill } from '@/api/workshopRequestsApi'
import type { Course } from '@/types'

/**
 * The program form's helpers: «من طلب الورشة» fills only empty fields, opens on «المدرب والجدولة» and shows what the
 * request merely proposes (date, trainer, price) next to those fields; «اقتراح الذكاء الاصطناعي» shows each wording inside
 * its own field in its own step (ghost text in an empty field, a card next to the manager's text, the option next to a
 * select), used by a button or Tab (empty field only), hidden by Esc. Nothing is ever saved by them; the create payload
 * carries `source_workshop_request_id`, which the local draft keeps and re-checks on restore. Contact data is checked
 * before anything is sent.
 */
const hoisted = vi.hoisted(() => ({ status: null as AiDraftStatus | null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'مسؤول', role: 'programs_manager', permissions: [] } }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))
vi.mock('@/api/adminInstructorsApi', () => ({ fetchAdminInstructors: vi.fn() }))
vi.mock('@/api/adminCoursesApi', async (orig) => ({ ...(await orig<typeof import('@/api/adminCoursesApi')>()), upsertCourse: vi.fn() }))
vi.mock('@/components/aiDraft/useAiDraftStatus', () => ({ useAiDraftStatus: () => hoisted.status }))
vi.mock('@/api/aiDraftApi', async (orig) => ({ ...(await orig<typeof import('@/api/aiDraftApi')>()), requestProgramDraft: vi.fn() }))
vi.mock('@/api/workshopRequestsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/workshopRequestsApi')>()),
  fetchWorkshopRequestProgramPrefill: vi.fn(),
}))

const upsert = courses.upsertCourse as unknown as ReturnType<typeof vi.fn>
const requestDraft = aiApi.requestProgramDraft as unknown as ReturnType<typeof vi.fn>
const fetchPrefill = requestsApi.fetchWorkshopRequestProgramPrefill as unknown as ReturnType<typeof vi.fn>

const ON: AiDraftStatus = { enabled: true, can: { ticket: true, task: true, program: true }, limits: { maxTextChars: 4000, maxImageBytes: 1, acceptedMimes: [] } }

const PREFILL: WorkshopRequestProgramPrefill = {
  request: { id: 7, programName: 'ورشة الوصف الوظيفي', status: 'approved', workflowStatus: 'final_approved' },
  fromRequest: { title: 'ورشة الوصف الوظيفي', targetAudience: 'موظفو الموارد البشرية', topics: 'كتابة المهام\nالكفاءات', categories: ['إدارة'], locationType: 'offline' },
  needsDecision: [
    { field: 'schedule', labelAr: 'المواعيد المقترحة', options: [{ option: 1, date: '2027-01-10', time: '10:00 - 12:00' }, { option: 2, date: '2027-01-12', time: null }], selectedOption: 2 },
    { field: 'price', labelAr: 'رسوم الحضور', type: 'paid', amount: 150 },
    { field: 'instructor', labelAr: 'المدرب المقترح', name: 'سارة أحمد', jobTitle: 'مستشارة موارد بشرية' },
  ],
}

const PREFILL_ONLINE: WorkshopRequestProgramPrefill = { ...PREFILL, fromRequest: { ...PREFILL.fromRequest, locationType: 'online' } }
const DRAFT_KEY = 'emc-wizard-course-draft-v2-new'

const DRAFT: ProgramDraftResult = {
  kind: 'program',
  draft: {
    title: 'ورشة كتابة الوصف الوظيفي',
    shortDescription: 'ورشة عملية قصيرة',
    description: 'وصف كامل مقترح',
    targetAudience: 'مديرو الأقسام',
    learningOutcomes: ['صياغة المهام', 'تحديد الكفاءات'],
    requirements: [],
    locationType: 'hybrid',
  },
  needsConfirmation: ['تأكد من عدد المقاعد'],
}

beforeAll(() => {
  Element.prototype.scrollTo ??= function () {} as unknown as typeof Element.prototype.scrollTo
  Element.prototype.scrollIntoView ??= function () {} as unknown as typeof Element.prototype.scrollIntoView
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  upsert.mockReset()
  requestDraft.mockReset()
  fetchPrefill.mockReset()
  hoisted.status = ON
  ;(instructors.fetchAdminInstructors as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([])
  localStorage.clear()
})

function mount(props: Partial<React.ComponentProps<typeof CourseProgramFormModal>> = {}) {
  return render(
    <MemoryRouter>
      <CourseProgramFormModal open initial={null} tracks={[]} departments={[]} existingCourses={[]} onClose={vi.fn()} onSaved={vi.fn()} {...props} />
    </MemoryRouter>,
  )
}

/**
 * A step change runs behind an exit animation; under a loaded CI run (the coverage pass) it can take longer than the 1 s default of
 * waitFor / findBy*, so every wait that follows a step jump gets more room. A real regression still fails, only later.
 */
const STEP_WAIT = { timeout: 5000 }

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement | HTMLTextAreaElement
const assistOf = (key: string) => document.querySelector(`[data-assist-field="${key}"]`) as HTMLElement
/** Steps change behind an exit animation: wait for the wrapper of a field of the next step. */
const waitForAssist = async (key: string) => {
  await waitFor(() => expect(document.querySelector(`[data-assist-field="${key}"]`)).not.toBeNull(), STEP_WAIT)
  return assistOf(key)
}

async function askForSuggestions() {
  await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
  await screen.findByTestId('ai-suggestion-short_description')
}

const text = (testId: string) => screen.getByTestId(testId).textContent
const next = () => userEvent.click(screen.getByRole('button', { name: 'التالي' }))
/** Back to step 1 (behind the exit animation). */
async function back() {
  await userEvent.click(screen.getByRole('button', { name: 'السابق' }))
  await screen.findByLabelText('العنوان', {}, STEP_WAIT)
}
/** Step 2 of a multi-day course needs both dates to go on. */
async function pickCourseDates() {
  await userEvent.click(screen.getByTestId('program-start-date'))
  await userEvent.click(screen.getByRole('button', { name: '15' }))
  await userEvent.click(screen.getByTestId('program-end-date'))
  await userEvent.click(screen.getByRole('button', { name: '20' }))
}
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')

describe('a new workshop from a workshop request', () => {
  it('opens on «المدرب والجدولة»: the request location is set, the proposed date and trainer sit next to their fields, no date is written', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL })
    mount({ sourceWorkshopRequestId: 7 })

    const loc = within(await waitForAssist('location_type')).getByRole('combobox') as HTMLSelectElement
    await waitFor(() => expect(loc.value).toBe('offline'))
    expect(fetchPrefill).toHaveBeenCalledWith(7, expect.any(AbortSignal))
    expect(within(assistOf('location_type')).getByText('من طلب الورشة')).toBeInTheDocument()

    const sched = await screen.findByTestId('proposed-schedule')
    expect(within(sched).getByText('الموعد المقترح في طلب الورشة')).toBeInTheDocument()
    const items = within(sched).getAllByRole('listitem')
    // the option chosen in the request comes first
    expect(items[0]).toHaveTextContent('الخيار الثاني')
    expect(items[0]).toHaveTextContent('المختار في الطلب')
    expect(items[0]).toHaveTextContent('بدون وقت')
    expect(items[1]).toHaveTextContent('10:00 - 12:00')
    expect(screen.getByTestId('program-start-date')).toHaveTextContent('اختر التاريخ')
    expect(text('program-start-time')).toBe('اختر الوقت')

    const trainer = screen.getByTestId('proposed-instructor')
    expect(trainer).toHaveTextContent('سارة أحمد')
    await userEvent.click(within(trainer).getByRole('button', { name: 'البحث عنه في القائمة' }))
    expect(screen.getByPlaceholderText('ابحث بالاسم أو البريد…')).toHaveValue('سارة أحمد')

    // step 1 holds the request's explicit text, with its badges and the link; nothing about the schedule there
    await back()
    await waitFor(() => expect(field('العنوان')).toHaveValue('ورشة الوصف الوظيفي'))
    expect(field('الوصف الكامل')).toHaveValue('كتابة المهام\nالكفاءات')
    expect(field('الوصف المختصر')).toHaveValue('')
    expect(within(assistOf('title')).getByText('من طلب الورشة')).toBeInTheDocument()
    expect(within(assistOf('description')).getByText('من طلب الورشة')).toBeInTheDocument()
    expect(within(assistOf('short_description')).queryByText('من طلب الورشة')).toBeNull()
    const kind = screen.getAllByRole('combobox').find((el) => Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'workshop')) as HTMLSelectElement
    expect(kind.value).toBe('workshop')
    expect(screen.getByRole('link', { name: /الطلب الأصلي/ })).toHaveAttribute('href', '/dashboard/admin/workshop-requests/7')
    expect(screen.queryByTestId('proposed-schedule')).toBeNull()
    expect(screen.queryByText('المواعيد المقترحة')).toBeNull()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('never overwrites what the manager already typed', async () => {
    let resolve: (v: unknown) => void = () => {}
    fetchPrefill.mockReturnValue(new Promise((r) => { resolve = r }))
    mount({ sourceWorkshopRequestId: 7 })
    await waitForAssist('location_type')
    await back()
    await userEvent.type(field('العنوان'), 'عنواني الخاص')
    resolve({ ok: true, prefill: PREFILL })
    await waitFor(() => expect(field('الوصف الكامل')).toHaveValue('كتابة المهام\nالكفاءات'))
    expect(field('العنوان')).toHaveValue('عنواني الخاص')
    expect(within(assistOf('title')).queryByText('من طلب الورشة')).toBeNull()
  })

  it('a refused request fills nothing, shows no link or proposal, and the form stays usable', async () => {
    fetchPrefill.mockResolvedValue({ ok: false, status: 403, code: 'workshop_request_forbidden' })
    mount({ sourceWorkshopRequestId: 7 })
    await waitForAssist('location_type')
    expect(screen.queryByTestId('proposed-schedule')).toBeNull()
    await back()
    expect(await screen.findByText(/لا تملك صلاحية الاطلاع على طلب الورشة/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /الطلب الأصلي/ })).toBeNull()
    await userEvent.type(field('العنوان'), 'ورشة يدوية')
    expect(field('العنوان')).toHaveValue('ورشة يدوية')
  })

  it('«استخدام الموعد المقترح» fills the date and both times (the workshop end date follows); nothing is saved', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('proposed-schedule')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الموعد المقترح: الخيار الأول' }))
    expect(text('program-start-date')).toBe('2027-01-10')
    expect(text('program-end-date')).toBe('2027-01-10')
    expect(text('program-start-time')).toBe('10:00')
    expect(text('program-end-time')).toBe('12:00')
    expect(screen.getByTestId('proposed-schedule-option-1')).toHaveTextContent('مطابق للموعد الحالي')
    expect(screen.getByTestId('proposed-schedule-status')).toHaveTextContent('استُخدم الموعد المقترح')
    expect(upsert).not.toHaveBeenCalled()
  })

  it('a date-only proposal fills the date and leaves the times for the manager', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('proposed-schedule')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الموعد المقترح: الخيار الثاني' }))
    expect(text('program-start-date')).toBe('2027-01-12')
    expect(text('program-start-time')).toBe('اختر الوقت')
    expect(text('program-end-time')).toBe('اختر الوقت')
  })

  it('a date the manager picks is kept: the proposal stays visible and is never applied again by itself', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('proposed-schedule')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الموعد المقترح: الخيار الأول' }))
    await userEvent.click(screen.getByTestId('program-start-date'))
    await userEvent.click(screen.getByRole('button', { name: '15' }))
    const manual = text('program-start-date')
    expect(manual).toMatch(/-15$/)
    expect(manual).not.toBe('2027-01-10')

    // other edits re-render the step: the manual date stays, the proposal is still there for reference
    await userEvent.type(screen.getByLabelText('رابط الاجتماع (اختياري)'), 'https://meet.example/x')
    expect(text('program-start-date')).toBe(manual)
    expect(screen.getByTestId('proposed-schedule')).toBeInTheDocument()
    expect(screen.getByTestId('proposed-schedule-option-1')).not.toHaveTextContent('مطابق للموعد الحالي')
  })

  it('the proposed price sits next to the price field and is used only by its button', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('proposed-schedule')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الموعد المقترح: الخيار الأول' }))
    await next()
    await waitFor(() => expect(screen.queryByTestId('program-start-date')).toBeNull(), STEP_WAIT)
    await next()
    const price = await screen.findByTestId('proposed-price', {}, STEP_WAIT)
    expect(price).toHaveTextContent('مدفوع — 150')
    expect(screen.getByLabelText('البرنامج مجاني')).toBeChecked()
    await userEvent.click(within(price).getByRole('button', { name: 'استخدام السعر المقترح' }))
    expect(screen.getByLabelText('البرنامج مجاني')).not.toBeChecked()
    expect(screen.getByLabelText('السعر')).toHaveValue('150')
    expect(upsert).not.toHaveBeenCalled()
  })

  it('two quick step changes never leave the previous step on screen (it used to stay for good when the second came ~0.27 s after the first)', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('proposed-schedule')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الموعد المقترح: الخيار الأول' }))
    const shown = () => ({ step2: assistOf('location_type') !== null, step3: assistOf('target_audience') !== null })
    // the gaps cover the window around the end of the 0.26 s step animation, where the second change used to be lost
    for (const gap of [0, 150, 270, 290, 310]) {
      await next()
      expect(shown()).toEqual({ step2: false, step3: true })
      await new Promise((r) => setTimeout(r, gap))
      await userEvent.click(screen.getByRole('button', { name: 'السابق' }))
      expect(shown()).toEqual({ step2: true, step3: false })
      // and it stays that way once every animation is over
      await new Promise((r) => setTimeout(r, 600))
      expect(shown()).toEqual({ step2: true, step3: false })
    }
  }, 30_000)

  it('saving from a later step still checks step 1: a missing title takes the manager to the title field', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: { ...PREFILL_ONLINE, fromRequest: { ...PREFILL_ONLINE.fromRequest, title: '' } } })
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('proposed-schedule')
    await userEvent.click(screen.getByRole('button', { name: 'استخدام الموعد المقترح: الخيار الأول' }))
    for (let i = 0; i < 3; i++) await next()
    await userEvent.click(await screen.findByRole('button', { name: 'حفظ ونشر في النظام' }, STEP_WAIT))
    // step 1 is on screen at once, also when step 4 was still entering; the label now holds the error text, so the field is found by its id
    expect(document.getElementById('program-field-title')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'السابق' })).toBeNull()
    await waitFor(() => expect(document.getElementById('program-field-title')).toHaveFocus(), STEP_WAIT)
    expect(within(assistOf('title')).getByText('عنوان البرنامج مطلوب')).toBeInTheDocument()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('sends source_workshop_request_id with the create payload', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    upsert.mockResolvedValue({ id: 55, slug: 'w', status: 'draft' })
    // the real path: a draft kept with its source request, restored after a reload, then saved
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ kind: 'workshop', title: 'ورشة الوصف الوظيفي', startDate: '2027-01-12', startTime: '10:00', endTime: '12:00', durationMinutes: 120, sourceWorkshopRequestId: 7 }))
    mount()
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    await waitFor(() => expect(fetchPrefill).toHaveBeenCalledWith(7, expect.any(AbortSignal)))
    await next() // a restored draft opens on step 1; the schedule is on step 2
    await waitFor(() => expect(text('program-start-date')).toBe('2027-01-12'), STEP_WAIT)
    for (let i = 0; i < 3; i++) await next()
    await userEvent.click(await screen.findByRole('button', { name: 'حفظ ونشر في النظام' }, STEP_WAIT))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1), STEP_WAIT)
    const [payload, id] = upsert.mock.calls[0]!
    expect(id).toBeUndefined()
    expect(payload).toMatchObject({ title: 'ورشة الوصف الوظيفي', source_workshop_request_id: 7, program_type: 'one_session' })
  })

  it('an older draft offered for restore is never overwritten by the autosave, and the banner says so', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: 'مسودة أقدم' }))
    mount()
    expect(await screen.findByRole('button', { name: 'استعادة' })).toBeInTheDocument()
    expect(screen.getByTestId('program-draft-offer')).toHaveTextContent('لن تُحفظ تعديلاتك محليًا حتى تختار استعادة المسودة السابقة أو تجاهلها')
    // the empty form (and typing in it) must not replace the offered draft while it waits for «استعادة» / «تجاهل»
    await userEvent.type(field('العنوان'), 'عنوان جديد')
    await new Promise((r) => setTimeout(r, 900))
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').title).toBe('مسودة أقدم')
  })

  it('«حفظ مسودة» while an older draft is offered asks first: «لا» changes nothing, «نعم، استبدلها» saves and the autosave resumes', async () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: 'مسودة أقدم' }))
    mount()
    await screen.findByRole('button', { name: 'استعادة' })
    await userEvent.type(field('العنوان'), 'عنوان جديد')

    await userEvent.click(screen.getByRole('button', { name: 'حفظ مسودة' }))
    const ask = screen.getByTestId('program-replace-draft')
    expect(ask).toHaveTextContent('استبدال المسودة المحفوظة سابقًا؟')
    expect(within(ask).getByRole('button', { name: 'نعم، استبدلها' })).toHaveFocus()
    await userEvent.click(within(ask).getByRole('button', { name: 'لا' }))
    expect(screen.queryByTestId('program-replace-draft')).toBeNull()
    expect(screen.getByTestId('program-draft-offer')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').title).toBe('مسودة أقدم')

    await userEvent.click(screen.getByRole('button', { name: 'حفظ مسودة' }))
    await userEvent.click(screen.getByRole('button', { name: 'نعم، استبدلها' }))
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').title).toBe('عنوان جديد')
    expect(screen.queryByTestId('program-draft-offer')).toBeNull()
    // the autosave is back
    await userEvent.type(field('العنوان'), ' آخر')
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').title).toBe('عنوان جديد آخر'), { timeout: 3000 })
  })

  it('opening from the same request as the stored draft offers it: «استعادة» restores it and keeps the source', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ kind: 'workshop', title: 'مسودة هذا الطلب', sourceWorkshopRequestId: 7 }))
    mount({ sourceWorkshopRequestId: 7 })
    const banner = await screen.findByTestId('program-draft-offer')
    expect(banner).toHaveTextContent('توجد مسودة محفوظة لهذا الطلب')
    expect(within(banner).getByRole('button', { name: 'بدء مسودة جديدة' })).toBeInTheDocument()
    // the request's prefill does not replace it while the banner shows
    await waitFor(() => expect(fetchPrefill).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 900))
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').title).toBe('مسودة هذا الطلب')

    await userEvent.click(within(banner).getByRole('button', { name: 'استعادة' }))
    expect(screen.queryByTestId('program-draft-offer')).toBeNull()
    // the request is fetched again (the server re-checks access), and the draft keeps it
    await waitFor(() => expect(fetchPrefill).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}')).toMatchObject({ title: 'مسودة هذا الطلب', sourceWorkshopRequestId: 7, slugTyped: false }), { timeout: 3000 }) // slugTyped: written by the autosave
  })

  it('opening from the same request: «بدء مسودة جديدة» clears the old one and the fresh prefill is saved', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ kind: 'workshop', title: 'مسودة هذا الطلب', sourceWorkshopRequestId: 7 }))
    mount({ sourceWorkshopRequestId: 7 })
    await userEvent.click(await screen.findByRole('button', { name: 'بدء مسودة جديدة' }))
    expect(screen.queryByTestId('program-draft-offer')).toBeNull()
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}')).toMatchObject({ title: 'ورشة الوصف الوظيفي', sourceWorkshopRequestId: 7 }), { timeout: 3000 })
  })

  it.each([
    ['another request', { title: 'مسودة طلب آخر', sourceWorkshopRequestId: 9 }],
    ['no request', { title: 'مسودة عادية' }],
  ])('opening from a request with a stored draft of %s: it is announced as replaced, kept until «متابعة واستبدالها»', async (_label, stored) => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    localStorage.setItem(DRAFT_KEY, JSON.stringify(stored))
    mount({ sourceWorkshopRequestId: 7 })
    const banner = await screen.findByTestId('program-draft-offer')
    expect(banner).toHaveTextContent('توجد مسودة أخرى محفوظة محليًا؛ ستُستبدل إذا تابعت')
    expect(within(banner).queryByRole('button', { name: 'استعادة' })).toBeNull()
    await waitFor(() => expect(fetchPrefill).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 900))
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').title).toBe(stored.title)

    await userEvent.click(within(banner).getByRole('button', { name: 'متابعة واستبدالها' }))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}')).toMatchObject({ title: 'ورشة الوصف الوظيفي', sourceWorkshopRequestId: 7 }), { timeout: 3000 })
  })

  it('the local draft keeps the source request; restoring it (after a reload) fetches the request again', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL_ONLINE })
    const first = mount({ sourceWorkshopRequestId: 7 })
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}').sourceWorkshopRequestId).toBe(7), { timeout: 3000 })
    first.unmount()
    fetchPrefill.mockClear()

    // a plain «+ إنشاء برنامج» later: the draft brings the request back
    mount()
    expect(fetchPrefill).not.toHaveBeenCalled()
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    await waitFor(() => expect(fetchPrefill).toHaveBeenCalledWith(7, expect.any(AbortSignal)))
    expect(await screen.findByTestId('program-source')).toHaveTextContent('مسودة ورشة جديدة من طلب الورشة #7')
    expect(screen.getByRole('link', { name: /الطلب الأصلي/ })).toHaveAttribute('href', '/dashboard/admin/workshop-requests/7')
  })

  it.each([
    [403, /لا تملك صلاحية الاطلاع على طلب الورشة، فلن تُربط المسودة به/],
    [404, /لم يعد طلب الورشة المرتبط متاحًا، فلن تُربط المسودة به/],
  ])('a restored source the server answers %i to is dropped with a short note and never sent', async (status, note) => {
    fetchPrefill.mockResolvedValue({ ok: false, status, code: null })
    upsert.mockResolvedValue({ id: 57, slug: 'r', status: 'draft' })
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ title: 'ورشة مستعادة', kind: 'workshop', startDate: '2027-01-12', startTime: '10:00', endTime: '12:00', durationMinutes: 120, sourceWorkshopRequestId: 7 }),
    )
    mount()
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    expect(await screen.findByText(note)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /الطلب الأصلي/ })).toBeNull()
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}')).not.toHaveProperty('sourceWorkshopRequestId'), { timeout: 3000 })

    for (let i = 0; i < 4; i++) await next()
    await userEvent.click(await screen.findByRole('button', { name: 'حفظ ونشر في النظام' }, STEP_WAIT))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1), STEP_WAIT)
    expect(upsert.mock.calls[0]![0]).not.toHaveProperty('source_workshop_request_id')
    expect(upsert.mock.calls[0]![0]).toMatchObject({ title: 'ورشة مستعادة' })
  })

  it('an existing program never sends the source id', async () => {
    upsert.mockResolvedValue({ id: 91, slug: 'x', status: 'draft' })
    mount({
      sourceWorkshopRequestId: 7,
      initial: { id: 91, title: 'قائمة', slug: 'x', status: 'draft', type: 'free', is_free: true } as unknown as Course,
      presentation: 'drawer',
    })
    expect(fetchPrefill).not.toHaveBeenCalled()
  })
})

describe('«اقتراح تعبئة الحقول»', () => {
  it('sends the current values once; an empty field gets ghost text, a field with text a card; «تطبيق…» fills only the empty ones', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(field('العنوان'), 'ورشة الوصف')
    await userEvent.type(field('الوصف الكامل'), 'نصي أنا')
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'ورشة عملية')
    await askForSuggestions()

    expect(requestDraft).toHaveBeenCalledTimes(1)
    expect(requestDraft.mock.calls[0]![0]).toMatchObject({ idea: 'ورشة عملية', fields: { title: 'ورشة الوصف', description: 'نصي أنا' } })
    expect(requestDraft.mock.calls[0]![0]).not.toHaveProperty('workshop_request_id')

    // empty field: faint ghost text inside it (aria-hidden, never the value), given to screen readers by aria-describedby
    const ghost = within(assistOf('short_description')).getByTestId('ai-ghost-short_description')
    expect(ghost).toHaveTextContent('ورشة عملية قصيرة')
    expect(ghost).toHaveAttribute('aria-hidden', 'true')
    expect(field('الوصف المختصر')).toHaveValue('')
    expect(describedText(field('الوصف المختصر'))).toContain('ورشة عملية قصيرة')
    expect(within(screen.getByTestId('ai-suggestion-short_description')).getByRole('button', { name: 'استخدام الاقتراح' })).toBeInTheDocument()

    // a field with the manager's text keeps it, the wording is shown beside it for review (no ghost)
    expect(within(assistOf('description')).getByTestId('ai-suggestion-description')).toHaveTextContent('نصّك الحالي باقٍ')
    expect(within(assistOf('description')).getByTestId('ai-suggestion-description')).toHaveTextContent('اقتراح الذكاء الاصطناعي')
    expect(screen.queryByTestId('ai-ghost-description')).toBeNull()
    expect(field('الوصف الكامل')).toHaveValue('نصي أنا')
    expect(screen.getByTestId('needs-decision-notes')).toHaveTextContent('تأكد من عدد المقاعد')

    await userEvent.click(screen.getByRole('button', { name: 'تطبيق الاقتراحات على الحقول الفارغة' }))
    expect(field('الوصف المختصر')).toHaveValue('ورشة عملية قصيرة')
    expect(field('الوصف الكامل')).toHaveValue('نصي أنا')
    expect(field('العنوان')).toHaveValue('ورشة الوصف')
    expect(screen.queryByTestId('ai-suggestion-short_description')).toBeNull()
    expect(screen.queryByTestId('ai-ghost-short_description')).toBeNull()

    // «استخدام الاقتراح» replaces the manager's text only when pressed
    await userEvent.click(within(assistOf('description')).getByRole('button', { name: 'استخدام الاقتراح' }))
    expect(field('الوصف الكامل')).toHaveValue('وصف كامل مقترح')

    // the select changes only by an explicit use, on its own step
    await next()
    const loc = within(await waitForAssist('location_type')).getByRole('combobox') as HTMLSelectElement
    expect(loc.value).toBe('online')
    expect(within(assistOf('location_type')).getByTestId('ai-suggestion-location_type')).toHaveTextContent('هجين')
    await userEvent.click(within(assistOf('location_type')).getByRole('button', { name: 'استخدام الاقتراح' }))
    expect(loc.value).toBe('hybrid')
    expect(upsert).not.toHaveBeenCalled()
  })

  it('each suggestion shows in its own step only, never grouped on step 1', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'ورشة عملية')
    await askForSuggestions()

    expect(screen.getByTestId('program-ai-steps')).toHaveTextContent('الخطوة 1، الخطوة 2، الخطوة 3')
    expect(screen.queryByTestId('ai-suggestion-location_type')).toBeNull()
    expect(screen.queryByTestId('ai-suggestion-target_audience')).toBeNull()
    expect(screen.queryByTestId('ai-suggestion-learning_outcomes')).toBeNull()
    expect(screen.queryByText('مديرو الأقسام')).toBeNull()
    expect(screen.queryByText(/صياغة المهام/)).toBeNull()

    await userEvent.type(field('العنوان'), 'دورة')
    await next()
    await waitForAssist('location_type')
    expect(screen.queryByTestId('ai-suggestion-target_audience')).toBeNull()
    await pickCourseDates()
    await next()

    // step 3: ghost text inside the empty target audience and inside the empty outcomes list (one item per line)
    await waitForAssist('target_audience')
    expect(screen.getByTestId('ai-ghost-target_audience')).toHaveTextContent('مديرو الأقسام')
    const outcomes = screen.getByTestId('ai-ghost-learning_outcomes')
    expect(outcomes.textContent).toBe('صياغة المهام\nتحديد الكفاءات')
    await userEvent.click(within(screen.getByTestId('ai-suggestion-learning_outcomes')).getByRole('button', { name: 'استخدام الاقتراح' }))
    expect(screen.getByLabelText(/المخرجات التعليمية/)).toHaveValue('صياغة المهام\nتحديد الكفاءات')
    expect(screen.queryByTestId('ai-ghost-learning_outcomes')).toBeNull()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('typing in an empty field drops its ghost suggestion (it was for an empty field)', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'فكرة')
    await askForSuggestions()
    await userEvent.type(field('الوصف المختصر'), 'ن')
    expect(field('الوصف المختصر')).toHaveValue('ن')
    expect(screen.queryByTestId('ai-ghost-short_description')).toBeNull()
    expect(screen.queryByTestId('ai-suggestion-short_description')).toBeNull()
  })

  it('the button needs an idea when the form has nothing to start from', async () => {
    mount()
    expect(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'فكرة')
    expect(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' })).toBeEnabled()
  })

  it('Tab uses a ghost suggestion on an empty field, then moves focus; Esc hides it; Tab never replaces the manager\'s text', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(field('الوصف الكامل'), 'نصي أنا')
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'فكرة')
    await askForSuggestions()

    // empty title + ghost: Tab takes it and focus stays
    expect(screen.getByTestId('ai-ghost-title')).toHaveTextContent('ورشة كتابة الوصف الوظيفي')
    field('العنوان').focus()
    await userEvent.keyboard('{Tab}')
    expect(field('العنوان')).toHaveValue('ورشة كتابة الوصف الوظيفي')
    expect(field('العنوان')).toHaveFocus()
    expect(screen.queryByTestId('ai-ghost-title')).toBeNull()
    // nothing shown any more: Tab moves on
    await userEvent.keyboard('{Tab}')
    expect(field('العنوان')).not.toHaveFocus()

    // Esc hides the ghost and keeps the field empty
    field('الوصف المختصر').focus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('ai-ghost-short_description')).toBeNull()
    expect(screen.queryByTestId('ai-suggestion-short_description')).toBeNull()
    expect(field('الوصف المختصر')).toHaveValue('')
    await userEvent.keyboard('{Tab}')
    expect(field('الوصف المختصر')).not.toHaveFocus()

    // a field with the manager's text: Tab moves focus and the text stays
    field('الوصف الكامل').focus()
    await userEvent.keyboard('{Tab}')
    expect(field('الوصف الكامل')).toHaveValue('نصي أنا')
    expect(field('الوصف الكامل')).not.toHaveFocus()

    // Enter in the description stays a new line
    field('الوصف الكامل').focus()
    await userEvent.keyboard('{End}{Enter}x')
    expect(field('الوصف الكامل')).toHaveValue('نصي أنا\nx')
    expect(upsert).not.toHaveBeenCalled()
  })

  it('a provider failure shows a short note and the form stays usable', async () => {
    requestDraft.mockRejectedValue(new aiApi.AiDraftError('ai_unavailable', 503))
    mount()
    await userEvent.type(field('العنوان'), 'ورشة')
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
    expect(await screen.findByTestId('program-ai-error')).toHaveTextContent('خدمة الصياغة غير متاحة الآن')
    expect(screen.getByTestId('program-ai-error')).toHaveTextContent('يمكنك متابعة تعبئة النموذج يدويًا')
    await userEvent.type(field('العنوان'), ' يدوية')
    expect(field('العنوان')).toHaveValue('ورشة يدوية')
    await next()
    expect(await screen.findByTestId('program-start-date', {}, STEP_WAIT)).toBeInTheDocument()
  })

  it('a throttle says when to retry', async () => {
    requestDraft.mockRejectedValue(new aiApi.AiDraftError('ai_draft_throttled', 429, 'وصلت إلى الحد المسموح من طلبات الصياغة. حاول مرة أخرى بعد قليل. (بعد 30 ثانية تقريبًا)', 30))
    mount()
    await userEvent.type(field('العنوان'), 'ورشة')
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
    expect(await screen.findByTestId('program-ai-error')).toHaveTextContent('بعد 30 ثانية')
  })

  it('no AI UI at all without can.program', async () => {
    hoisted.status = { ...ON, can: { ticket: true, task: true } }
    mount()
    await screen.findByLabelText('العنوان')
    expect(screen.queryByRole('button', { name: 'اقتراح تعبئة الحقول' })).toBeNull()
    expect(screen.queryByTestId('program-ai-assist')).toBeNull()
  })
})

describe('contact data before anything goes to the AI', () => {
  it('an email in the idea holds the request: alert, «تنقيح النص», then the cleaned copy sends masked text only', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    const idea = screen.getByLabelText(/فكرة مختصرة/) as HTMLTextAreaElement
    await userEvent.type(idea, 'ورشة عملية، راسلني على coach.demo@example.test')
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))

    expect(requestDraft).not.toHaveBeenCalled()
    const alert = await screen.findByTestId('ai-contact-alert')
    expect(alert).toHaveTextContent('يحتوي النص على بريد إلكتروني أو رقم هاتف محتمل')
    expect(alert).not.toHaveTextContent('example.test')
    expect(screen.getByTestId('program-ai-contact-where')).toHaveTextContent('الفكرة المختصرة')

    await userEvent.click(within(alert).getByRole('button', { name: 'تنقيح النص' }))
    expect(idea).toHaveFocus()

    await userEvent.click(within(alert).getByRole('button', { name: 'استخدام نسخة بدون هذه البيانات' }))
    await waitFor(() => expect(requestDraft).toHaveBeenCalledTimes(1))
    expect(requestDraft.mock.calls[0]![0].idea).toBe('ورشة عملية، راسلني على [بريد محذوف]')
    // the manager's own text is unchanged
    expect(idea).toHaveValue('ورشة عملية، راسلني على coach.demo@example.test')
    expect(await screen.findByTestId('ai-contact-removed')).toHaveTextContent('أُزيلت بيانات تواصل من النص قبل الإرسال')
    expect(screen.queryByTestId('ai-contact-alert')).toBeNull()
  })

  it('re-checks after edits: once the number is gone the alert goes and the next press sends as usual', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(field('الوصف الكامل'), 'للتسجيل اتصل 0612345678')
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
    expect(await screen.findByTestId('program-ai-contact-where')).toHaveTextContent('الوصف الكامل')
    expect(requestDraft).not.toHaveBeenCalled()

    await userEvent.clear(field('الوصف الكامل'))
    await userEvent.type(field('الوصف الكامل'), 'للتسجيل من صفحة الورشة')
    expect(screen.queryByTestId('ai-contact-alert')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
    await waitFor(() => expect(requestDraft).toHaveBeenCalledTimes(1))
    expect(requestDraft.mock.calls[0]![0].fields.description).toBe('للتسجيل من صفحة الورشة')
  })

  it('contact data only in the request\'s own text does not hold the send: an info line, the copy is masked and keeps the request id', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: { ...PREFILL_ONLINE, fromRequest: { ...PREFILL_ONLINE.fromRequest, topics: 'المحاور، وللاستفسار +31 6 12345678' } } })
    requestDraft.mockResolvedValue(DRAFT)
    mount({ sourceWorkshopRequestId: 7 })
    await waitForAssist('location_type')
    await back()
    await waitFor(() => expect(field('الوصف الكامل')).toHaveValue('المحاور، وللاستفسار +31 6 12345678'))
    expect(screen.getByTestId('program-ai-request-contact-note')).toHaveTextContent('تُزال بيانات التواصل الواردة في الطلب تلقائيًا قبل الإرسال')
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
    await waitFor(() => expect(requestDraft).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('ai-contact-alert')).toBeNull()
    const body = requestDraft.mock.calls[0]![0]
    expect(body.workshop_request_id).toBe(7)
    expect(body.fields.description).toBe('المحاور، وللاستفسار [هاتف محذوف]')
    expect(field('الوصف الكامل')).toHaveValue('المحاور، وللاستفسار +31 6 12345678')
  })

  it('contact data the manager typed still holds the send when the request has some too; the cleaned copy keeps the request id', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: { ...PREFILL_ONLINE, fromRequest: { ...PREFILL_ONLINE.fromRequest, topics: 'المحاور، وللاستفسار +31 6 12345678' } } })
    requestDraft.mockResolvedValue(DRAFT)
    mount({ sourceWorkshopRequestId: 7 })
    await waitForAssist('location_type')
    await back()
    await waitFor(() => expect(field('الوصف الكامل')).toHaveValue('المحاور، وللاستفسار +31 6 12345678'))
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'راسلني على coach.demo@example.test')
    await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
    expect(requestDraft).not.toHaveBeenCalled()
    expect(await screen.findByTestId('program-ai-contact-where')).toHaveTextContent('الفكرة المختصرة')

    await userEvent.click(screen.getByRole('button', { name: 'استخدام نسخة بدون هذه البيانات' }))
    await waitFor(() => expect(requestDraft).toHaveBeenCalledTimes(1))
    const body = requestDraft.mock.calls[0]![0]
    expect(body.workshop_request_id).toBe(7)
    expect(body.idea).toBe('راسلني على [بريد محذوف]')
    expect(body.fields.description).toBe('المحاور، وللاستفسار [هاتف محذوف]')
  })
})
