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
 * The program form's helpers: «من طلب الورشة» fills only empty fields and lists what the request merely proposes as
 * «يحتاج تحديدًا»; «اقتراح الذكاء الاصطناعي» shows a wording next to each field, used by a button or Tab (empty field only),
 * hidden by Esc. Nothing is ever saved by them; the create payload carries `source_workshop_request_id`.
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

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement | HTMLTextAreaElement
const assistOf = (key: string) => document.querySelector(`[data-assist-field="${key}"]`) as HTMLElement
/** Steps change behind an exit animation: wait for the wrapper of a field of the next step. */
const waitForAssist = async (key: string) => {
  await waitFor(() => expect(document.querySelector(`[data-assist-field="${key}"]`)).not.toBeNull())
  return assistOf(key)
}

async function askForSuggestions() {
  await userEvent.click(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' }))
  await screen.findByTestId('ai-suggestion-short_description')
}

describe('a new workshop from a workshop request', () => {
  it('fills the empty fields with badges, lists «يحتاج تحديدًا», links the request, and fills no date / price / trainer', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL })
    mount({ sourceWorkshopRequestId: 7 })

    await waitFor(() => expect(field('العنوان')).toHaveValue('ورشة الوصف الوظيفي'))
    expect(fetchPrefill).toHaveBeenCalledWith(7, expect.any(AbortSignal))
    expect(field('الوصف الكامل')).toHaveValue('كتابة المهام\nالكفاءات')
    expect(field('الوصف المختصر')).toHaveValue('')
    expect(within(assistOf('title')).getByText('من طلب الورشة')).toBeInTheDocument()
    expect(within(assistOf('description')).getByText('من طلب الورشة')).toBeInTheDocument()
    expect(within(assistOf('short_description')).queryByText('من طلب الورشة')).toBeNull()

    // it opens as a workshop
    const kind = screen.getAllByRole('combobox').find((el) => Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'workshop')) as HTMLSelectElement
    expect(kind.value).toBe('workshop')

    const panel = screen.getByTestId('needs-decision')
    expect(within(panel).getByText('يحتاج تحديدًا')).toBeInTheDocument()
    expect(within(panel).getByTestId('needs-decision-schedule')).toHaveTextContent('الخيار الأول')
    expect(within(panel).getByTestId('needs-decision-schedule')).toHaveTextContent('المختار في الطلب')
    expect(within(panel).getByTestId('needs-decision-price')).toHaveTextContent('150 ريال')
    expect(within(panel).getByTestId('needs-decision-instructor')).toHaveTextContent('سارة أحمد')
    expect(screen.getByRole('link', { name: /الطلب الأصلي/ })).toHaveAttribute('href', '/dashboard/admin/workshop-requests/7')

    // step 2: the request's «حضوري» is in «نوع التقديم», but no date was written from the proposals
    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    const loc = within(await waitForAssist('location_type')).getByRole('combobox') as HTMLSelectElement
    expect(loc.value).toBe('offline')
    expect(within(assistOf('location_type')).getByText('من طلب الورشة')).toBeInTheDocument()
    expect(screen.getByTestId('program-start-date')).toHaveTextContent('اختر التاريخ')
    expect(upsert).not.toHaveBeenCalled()
  })

  it('never overwrites what the manager already typed', async () => {
    let resolve: (v: unknown) => void = () => {}
    fetchPrefill.mockReturnValue(new Promise((r) => { resolve = r }))
    mount({ sourceWorkshopRequestId: 7 })
    await userEvent.type(field('العنوان'), 'عنواني الخاص')
    resolve({ ok: true, prefill: PREFILL })
    await screen.findByTestId('needs-decision')
    expect(field('العنوان')).toHaveValue('عنواني الخاص')
    expect(within(assistOf('title')).queryByText('من طلب الورشة')).toBeNull()
    expect(field('الوصف الكامل')).toHaveValue('كتابة المهام\nالكفاءات')
  })

  it('a refused request fills nothing, shows no link, and the form stays usable', async () => {
    fetchPrefill.mockResolvedValue({ ok: false, status: 403, code: 'workshop_request_forbidden' })
    mount({ sourceWorkshopRequestId: 7 })
    expect(await screen.findByText(/لا تملك صلاحية الاطلاع على طلب الورشة/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /الطلب الأصلي/ })).toBeNull()
    await userEvent.type(field('العنوان'), 'ورشة يدوية')
    expect(field('العنوان')).toHaveValue('ورشة يدوية')
  })

  it('sends source_workshop_request_id with the create payload', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: { ...PREFILL, fromRequest: { ...PREFILL.fromRequest, locationType: 'online' } } })
    upsert.mockResolvedValue({ id: 55, slug: 'w', status: 'draft' })
    localStorage.setItem('emc-wizard-course-draft-v2-new', JSON.stringify({ startDate: '2027-01-12', startTime: '10:00', endTime: '12:00', durationMinutes: 120 }))
    mount({ sourceWorkshopRequestId: 7 })
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    await waitFor(() => expect(field('العنوان')).toHaveValue('ورشة الوصف الوظيفي'))
    for (let i = 0; i < 4; i++) await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    await userEvent.click(await screen.findByRole('button', { name: 'حفظ ونشر في النظام' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    const [payload, id] = upsert.mock.calls[0]!
    expect(id).toBeUndefined()
    expect(payload).toMatchObject({ title: 'ورشة الوصف الوظيفي', source_workshop_request_id: 7, program_type: 'one_session' })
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
  it('sends the current values once, shows each suggestion next to its field, and «تطبيق…» fills only the empty ones', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(field('العنوان'), 'ورشة الوصف')
    await userEvent.type(field('الوصف الكامل'), 'نصي أنا')
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'ورشة عملية')
    await askForSuggestions()

    expect(requestDraft).toHaveBeenCalledTimes(1)
    expect(requestDraft.mock.calls[0]![0]).toMatchObject({ idea: 'ورشة عملية', fields: { title: 'ورشة الوصف', description: 'نصي أنا' } })
    expect(requestDraft.mock.calls[0]![0]).not.toHaveProperty('workshop_request_id')

    const short = within(assistOf('short_description')).getByTestId('ai-suggestion-short_description')
    expect(within(short).getByText('اقتراح الذكاء الاصطناعي')).toBeInTheDocument()
    expect(short).toHaveTextContent('ورشة عملية قصيرة')
    // a field with the manager's text keeps it, the wording is shown for review
    expect(within(assistOf('description')).getByTestId('ai-suggestion-description')).toHaveTextContent('نصّك الحالي باقٍ')
    expect(field('الوصف الكامل')).toHaveValue('نصي أنا')
    expect(screen.getByTestId('needs-decision-notes')).toHaveTextContent('تأكد من عدد المقاعد')

    await userEvent.click(screen.getByRole('button', { name: 'تطبيق الاقتراحات على الحقول الفارغة' }))
    expect(field('الوصف المختصر')).toHaveValue('ورشة عملية قصيرة')
    expect(field('الوصف الكامل')).toHaveValue('نصي أنا')
    expect(field('العنوان')).toHaveValue('ورشة الوصف')
    expect(screen.queryByTestId('ai-suggestion-short_description')).toBeNull()

    // «استخدام الاقتراح» replaces the manager's text only when pressed
    await userEvent.click(within(assistOf('description')).getByRole('button', { name: 'استخدام الاقتراح' }))
    expect(field('الوصف الكامل')).toHaveValue('وصف كامل مقترح')

    // the select changes only by an explicit use, on its own step
    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    const loc = within(await waitForAssist('location_type')).getByRole('combobox') as HTMLSelectElement
    expect(loc.value).toBe('online')
    expect(within(assistOf('location_type')).getByTestId('ai-suggestion-location_type')).toHaveTextContent('هجين')
    await userEvent.click(within(assistOf('location_type')).getByRole('button', { name: 'استخدام الاقتراح' }))
    expect(loc.value).toBe('hybrid')
    expect(upsert).not.toHaveBeenCalled()
  })

  it('with a request, sends its id and needs no idea', async () => {
    fetchPrefill.mockResolvedValue({ ok: true, prefill: PREFILL })
    requestDraft.mockResolvedValue(DRAFT)
    mount({ sourceWorkshopRequestId: 7 })
    await screen.findByTestId('needs-decision')
    await askForSuggestions()
    expect(requestDraft.mock.calls[0]![0]).toMatchObject({ workshop_request_id: 7, fields: { title: 'ورشة الوصف الوظيفي' } })
    expect(requestDraft.mock.calls[0]![0]).not.toHaveProperty('idea')
  })

  it('the button needs an idea when the form has nothing to start from', async () => {
    mount()
    expect(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'فكرة')
    expect(screen.getByRole('button', { name: 'اقتراح تعبئة الحقول' })).toBeEnabled()
  })

  it('Tab uses a shown suggestion on an empty field; Esc hides it; otherwise Tab moves focus', async () => {
    requestDraft.mockResolvedValue(DRAFT)
    mount()
    await userEvent.type(field('الوصف الكامل'), 'نصي أنا')
    await userEvent.type(screen.getByLabelText(/فكرة مختصرة/), 'فكرة')
    await askForSuggestions()

    // empty title + shown suggestion: Tab takes it and focus stays
    field('العنوان').focus()
    await userEvent.keyboard('{Tab}')
    expect(field('العنوان')).toHaveValue('ورشة كتابة الوصف الوظيفي')
    expect(field('العنوان')).toHaveFocus()
    // nothing shown any more: Tab moves on
    await userEvent.keyboard('{Tab}')
    expect(field('العنوان')).not.toHaveFocus()

    // Esc hides the suggestion and keeps the field empty
    field('الوصف المختصر').focus()
    await userEvent.keyboard('{Escape}')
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
    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(await screen.findByTestId('program-start-date')).toBeInTheDocument()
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
