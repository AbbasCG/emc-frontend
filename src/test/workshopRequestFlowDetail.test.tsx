import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router'

/**
 * The request page's «تسلسل الطلب» and the actions of each step, against the server's `flow` block (mocked HTTP client). The server
 * decides every action (`flow.actions`); the page shows exactly that, always sends the step the viewer saw (`expected_step`), and
 * turns a 409 STEP_ALREADY_PROCESSED into a refetch + «تم تنفيذ هذا الإجراء مسبقًا، تم تحديث الطلب».
 */
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get: mocks.get, post: mocks.post, patch: vi.fn(), put: vi.fn() } }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, name: 'سلمى', role: 'super_admin' } }) }))
vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: () => true }) }))
// the app's popover date / time pickers are not under test: plain inputs with the same contract (YYYY-MM-DD, HH:MM)
vi.mock('@/components/ui/EmcDatePicker', () => ({
  default: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))
vi.mock('@/components/ui/EmcTimePicker', () => ({
  default: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}))

import WorkshopRequestDetailPage from '@/pages/WorkshopRequestDetailPage'
import { RejectionPanel } from '@/components/workshopRequests/RejectionPanel'
import { WorkshopFlowError, type FlowRejection } from '@/api/workshopRequestsApi'

const STEP_LABELS = [
  'إدارة الجودة والحوكمة',
  'إدارة البرامج والمسارات',
  'إدارة العمليات والتشغيل',
  'الإدارة المالية',
  'إدارة الإعلام والتسويق',
  'إدارة الجودة والحوكمة (مراجعة نهائية)',
  'الإدارة العليا',
]

const NO_ACTIONS = {
  can_approve: false,
  can_reject: false,
  can_link_program: false,
  can_set_schedule: false,
  can_marketing_acknowledge: false,
  can_send_rejection: false,
  can_open_marketing_task: false,
}

type StepOver = Partial<Record<number, Record<string, unknown>>>

function flow(current: number, over: Record<string, unknown> = {}, stepOver: StepOver = {}) {
  return {
    current_step: current,
    current_department: 'x',
    workflow_status: 'in_review',
    status_label: `قيد المراجعة — ${STEP_LABELS[current - 1]}`,
    is_closed: false,
    is_paid: false,
    steps: STEP_LABELS.map((label, i) => {
      const n = i + 1
      return {
        number: n,
        key: `k${n}`,
        label,
        status: n < current ? 'approved' : n === current ? 'pending' : 'upcoming',
        status_label: null,
        actor: n < current ? { id: 1, name: 'منى' } : null,
        actor_name: n < current ? 'منى' : null,
        acted_at: n < current ? '2026-12-10T09:30:00Z' : null,
        notes: null,
        is_current: n === current,
        ...(stepOver[n] ?? {}),
      }
    }),
    schedule: {
      approved_date: null,
      approved_time: null,
      approved_date_option: null,
      is_custom: false,
      set_by: null,
      set_at: null,
      options: [
        { option: 1, date: '2026-12-20', time: '10:00 - 12:00' },
        { option: 2, date: '2026-12-22', time: '14:00 - 16:00' },
        { option: 3, date: null, time: null },
      ],
    },
    linked_program: null,
    marketing_task: null,
    marketing_acknowledged_by: null,
    marketing_acknowledged_at: null,
    rejection: null,
    images: { workshop_image_url: null, speaker_photo_url: null },
    actions: { ...NO_ACTIONS },
    ...over,
  }
}

function detail(f: ReturnType<typeof flow>, over: Record<string, unknown> = {}) {
  return {
    id: 41,
    requester_name: 'ريم',
    requester_email: 'reem@example.com',
    requester_phone: null,
    requester_department: null,
    program_name: 'ورشة كتابة السيرة الذاتية',
    speaker_name: 'د. خالد',
    speaker_job_title: 'مستشار',
    speaker_photo_url: null,
    topics: 'محاور',
    categories: [],
    target_audience: 'طلاب',
    proposed_date_1: '2026-12-20',
    proposed_time_1: '10:00 - 12:00',
    proposed_date_2: '2026-12-22',
    proposed_time_2: '14:00 - 16:00',
    proposed_date_3: null,
    proposed_time_3: null,
    location_types: ['Zoom'],
    price_type: 'free',
    price_amount: null,
    generated_announcement_text: null,
    status: 'in_review',
    current_step: f.current_step,
    current_department: 'x',
    workflow_status: f.workflow_status,
    status_label: f.status_label,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    can_act: f.actions.can_approve,
    flow: f,
    ...over,
  }
}

/** The detail endpoint answers `queue` in order (the last one repeats); anything else (prefill probes) answers 403. */
function serve(...queue: Array<ReturnType<typeof detail>>) {
  let i = 0
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/admin/workshop-requests/41') {
      const d = queue[Math.min(i, queue.length - 1)]
      i++
      return { data: { success: true, data: d, can_act: d.can_act } }
    }
    throw new AxiosError('x', '403', undefined, undefined, { status: 403, statusText: '', headers: {}, config: {} as never, data: { success: false } })
  })
}

const conflict = (status: number, data: Record<string, unknown>) =>
  new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data: { success: false, ...data } })

function mount() {
  return render(
    <MemoryRouter initialEntries={['/dashboard/admin/workshop-requests/41']}>
      <Routes>
        <Route path="/dashboard/admin/workshop-requests/:id" element={<WorkshopRequestDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const postBody = (call = -1) => mocks.post.mock.calls.at(call)![1] as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
})

describe('«تسلسل الطلب»: the free path', () => {
  it('shows the finance step as skipped («تم التخطي — ورشة مجانية») to every viewer, with the final quality review as its own step', async () => {
    serve(
      detail(
        flow(5, {}, { 4: { status: 'skipped', status_label: 'تم التخطي — ورشة مجانية', notes: 'تم التخطي — ورشة مجانية', actor: null, actor_name: null } }),
      ),
    )
    mount()
    const timeline = await screen.findByTestId('flow-timeline')

    expect(within(timeline).getByRole('heading', { name: 'تسلسل الطلب' })).toBeInTheDocument()
    expect(screen.getByTestId('flow-status-label')).toHaveTextContent('قيد المراجعة — إدارة الإعلام والتسويق')
    const finance = screen.getByTestId('flow-step-4')
    expect(within(finance).getByTestId('step-chip')).toHaveTextContent('تم التخطي — ورشة مجانية')
    expect(within(screen.getByTestId('flow-step-1')).getByTestId('step-chip')).toHaveTextContent('معتمد')
    expect(within(screen.getByTestId('flow-step-1')).getByText('منى')).toBeInTheDocument()
    expect(within(screen.getByTestId('flow-step-5')).getByTestId('step-chip')).toHaveTextContent('قيد الانتظار')
    expect(screen.getByTestId('flow-step-5')).toHaveAttribute('aria-current', 'step')
    expect(within(screen.getByTestId('flow-step-7')).getByTestId('step-chip')).toHaveTextContent('قادمة')
    expect(within(screen.getByTestId('flow-step-6')).getByText('مراجعة نهائية')).toBeInTheDocument()
    expect(screen.queryByTestId('final-approved-banner')).toBeNull()
  })

  it('shows «معتمد نهائيًا — الورشة جاهزة للتنفيذ» once the request is final-approved', async () => {
    const f = flow(7, { workflow_status: 'final_approved', status_label: 'معتمد نهائيًا', is_closed: true }, { 7: { status: 'approved', is_current: false } })
    serve(detail(f))
    mount()
    const banner = await screen.findByTestId('final-approved-banner')
    expect(banner).toHaveTextContent('معتمد نهائيًا')
    expect(banner).toHaveTextContent('الورشة جاهزة للتنفيذ')
    expect(screen.queryByTestId('current-step-panel')).toBeNull()
  })
})

describe('step 5 — media & marketing', () => {
  const marketing = (over: Record<string, unknown> = {}) =>
    flow(5, {
      marketing_task: { id: 88, title: 'تصميم إعلان الورشة', status: 'in_progress', acceptance_status: 'accepted', assigned_to: { id: 9, name: 'هدى' }, assigned_to_name: 'هدى', department_id: 3 },
      actions: { ...NO_ACTIONS, can_open_marketing_task: true, can_marketing_acknowledge: true },
      ...over,
    })

  it('offers «فتح مهمة التسويق» (board deep link) and «تم الاطلاع وإرسال للجودة», never approve or reject', async () => {
    serve(detail(marketing()))
    mount()
    const panel = await screen.findByTestId('marketing-step-panel')

    expect(within(panel).getByTestId('open-marketing-task')).toHaveAttribute('href', '/dashboard/operations/board?task=88')
    expect(within(panel).getByRole('button', { name: /تم الاطلاع وإرسال للجودة/ })).toBeInTheDocument()
    const summary = within(panel).getByTestId('marketing-task-summary')
    expect(summary).toHaveTextContent('قيد التنفيذ')
    expect(summary).toHaveTextContent('هدى')
    expect(screen.queryByRole('button', { name: /^قبول$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /رفض الطلب/ })).toBeNull()
  })

  it('acknowledges inline with expected_step 5, then shows who confirmed and when', async () => {
    const after = flow(6, {
      marketing_acknowledged_by: { id: 7, name: 'سلمى' },
      marketing_acknowledged_at: '2026-12-14T08:00:00Z',
    }, { 5: { status: 'acknowledged', actor: { id: 7, name: 'سلمى' }, actor_name: 'سلمى', acted_at: '2026-12-14T08:00:00Z' } })
    serve(detail(marketing()))
    mocks.post.mockResolvedValueOnce({ data: { success: true, message: 'تم تأكيد الاطلاع وتمرير الطلب إلى إدارة الجودة والحوكمة للمراجعة النهائية', data: detail(after) } })
    mount()

    fireEvent.click(await screen.findByRole('button', { name: /تم الاطلاع وإرسال للجودة/ }))
    // inline confirmation first: nothing is sent yet
    expect(mocks.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^تأكيد$/ }))

    await screen.findByTestId('marketing-acknowledged')
    expect(mocks.post).toHaveBeenCalledTimes(1)
    expect(mocks.post.mock.calls[0][0]).toBe('/admin/workshop-requests/41/marketing-acknowledge')
    expect(postBody()).toEqual({ expected_step: 5 })
    expect(screen.getByTestId('marketing-acknowledged')).toHaveTextContent('أكّد التسويق الاطلاع: سلمى')
    expect(within(screen.getByTestId('flow-step-5')).getByTestId('step-chip')).toHaveTextContent('تم الاطلاع')
    expect(screen.getByTestId('flow-feedback')).toHaveTextContent('تم تأكيد الاطلاع')
  })

  it('a second acknowledge (409 STEP_ALREADY_PROCESSED) refetches the request and says it was already done', async () => {
    const after = flow(6, { marketing_acknowledged_by: { id: 2, name: 'نورة' }, marketing_acknowledged_at: '2026-12-14T07:00:00Z' }, { 5: { status: 'acknowledged' } })
    serve(detail(marketing()), detail(after))
    mocks.post.mockRejectedValueOnce(conflict(409, { code: 'STEP_ALREADY_PROCESSED', message: 'تمت معالجة هذه المرحلة بالفعل', current_step: 6, workflow_status: 'in_review' }))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: /تم الاطلاع وإرسال للجودة/ }))
    fireEvent.click(screen.getByRole('button', { name: /^تأكيد$/ }))

    expect(await screen.findByText('تم تنفيذ هذا الإجراء مسبقًا، تم تحديث الطلب')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('marketing-acknowledged')).toHaveTextContent('نورة'))
    expect(postBody()).toEqual({ expected_step: 5 })
    // the refetch replaced the step: the acknowledge button is gone
    expect(screen.queryByRole('button', { name: /تم الاطلاع وإرسال للجودة/ })).toBeNull()
  })

  it('a double click sends one request only', async () => {
    serve(detail(marketing()))
    let release: (v: unknown) => void = () => {}
    mocks.post.mockReturnValueOnce(new Promise((r) => { release = r }))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: /تم الاطلاع وإرسال للجودة/ }))
    const confirm = screen.getByRole('button', { name: /^تأكيد$/ })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    expect(mocks.post).toHaveBeenCalledTimes(1)
    release({ data: { success: true, message: 'ok', data: detail(flow(6)) } })
    await screen.findByTestId('flow-feedback')
  })
})

describe('step 3 — the schedule', () => {
  const operations = () => flow(3, { actions: { ...NO_ACTIONS, can_approve: true, can_reject: true, can_set_schedule: true } })

  it('approving with one of the proposed options sends selected_date_option and expected_step', async () => {
    serve(detail(operations()))
    mocks.post.mockResolvedValueOnce({ data: { success: true, message: 'تمت الموافقة', data: detail(flow(4)) } })
    mount()
    const chooser = await screen.findByTestId('schedule-chooser')
    // the third option has no date: not selectable
    expect(within(chooser).getByRole('radio', { name: /الخيار الثالث/ })).toBeDisabled()

    fireEvent.click(within(chooser).getByRole('radio', { name: /الخيار الثاني/ }))
    fireEvent.click(screen.getByRole('button', { name: /اعتماد الموعد والقبول/ }))
    fireEvent.click(screen.getByRole('button', { name: /تأكيد اعتماد الموعد والقبول/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(mocks.post.mock.calls[0][0]).toBe('/admin/workshop-requests/41/approve')
    expect(postBody()).toEqual({ expected_step: 3, selected_date_option: 2 })
  })

  it('«موعد جديد» sends approved_date + approved_time (no option); approving without any choice is stopped client-side', async () => {
    serve(detail(operations()))
    mocks.post.mockResolvedValueOnce({ data: { success: true, message: 'تمت الموافقة', data: detail(flow(4)) } })
    mount()
    await screen.findByTestId('schedule-chooser')

    fireEvent.click(screen.getByRole('button', { name: /اعتماد الموعد والقبول/ }))
    fireEvent.click(screen.getByRole('button', { name: /تأكيد اعتماد الموعد والقبول/ }))
    expect(await screen.findByText('اختر أحد المواعيد المقترحة أو حدّد موعدًا جديدًا قبل القبول.')).toBeInTheDocument()
    expect(mocks.post).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('radio', { name: 'موعد جديد' }))
    fireEvent.change(screen.getByLabelText('تاريخ الموعد'), { target: { value: '2027-01-05' } })
    fireEvent.change(screen.getByLabelText('وقت البداية (اختياري)'), { target: { value: '18:30' } })
    fireEvent.click(screen.getByRole('button', { name: /تأكيد اعتماد الموعد والقبول/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(postBody()).toEqual({ expected_step: 3, approved_date: '2027-01-05', approved_time: '18:30' })
  })

  it('shows the saved schedule and who set it, while the requester’s originals stay visible', async () => {
    const f = flow(4, {
      schedule: { ...operations().schedule, approved_date: '2027-01-05', approved_time: '18:30', approved_date_option: null, is_custom: true, set_by: { id: 3, name: 'عمر' }, set_at: '2026-12-12T10:00:00Z' },
    })
    serve(detail(f))
    mount()
    const saved = await screen.findByTestId('saved-schedule')
    expect(saved).toHaveTextContent('الموعد المعتمد')
    expect(saved).toHaveTextContent('18:30')
    expect(saved).toHaveTextContent('حدّده: عمر')
    expect(screen.getByText('الخيار الأول')).toBeInTheDocument()
  })
})

describe('step 2 — the program link', () => {
  it('keeps «قبول» disabled with the server’s reason until a program is linked, and offers «ربط بسجل موجود»', async () => {
    serve(detail(flow(2, { actions: { ...NO_ACTIONS, can_reject: true, can_link_program: true } })))
    mount()
    const approve = await screen.findByRole('button', { name: /^قبول$/ })
    expect(approve).toBeDisabled()
    expect(screen.getByTestId('approve-blocked-reason')).toHaveTextContent('أنشئ الورشة أو اربط الطلب بالسجل المرتبط قبل القبول')
    expect(screen.getByRole('button', { name: /ربط بسجل موجود/ })).toBeInTheDocument()
  })

  it('shows the linked program (with a link to it) once there is one', async () => {
    serve(detail(flow(2, { linked_program: { id: 501, title: 'ورشة السيرة الذاتية', slug: 'cv', program_type: 'workshop' }, actions: { ...NO_ACTIONS, can_approve: true, can_reject: true } })))
    mount()
    const linked = await screen.findByTestId('linked-program')
    expect(linked).toHaveTextContent('ورشة السيرة الذاتية')
    expect(within(linked).getByRole('link', { name: /فتح البرنامج/ })).toHaveAttribute('href', '/dashboard/admin/programs?id=501')
    expect(screen.getByRole('button', { name: /^قبول$/ })).toBeEnabled()
  })

  it('searches workshop records only, hides published/archived ones, and shows COURSE_NOT_LINKABLE inline in the link panel', async () => {
    serve(detail(flow(2, { actions: { ...NO_ACTIONS, can_reject: true, can_link_program: true } })))
    const served = mocks.get.getMockImplementation()!
    mocks.get.mockImplementation(async (url: string, cfg?: unknown) => {
      if (url === '/admin/courses') {
        return { data: { data: [
          { id: 601, title: 'ورشة المقابلات (مسودة)', program_type: 'workshop', status: 'draft' },
          { id: 602, title: 'ورشة المقابلات (منشورة)', program_type: 'workshop', status: 'published' },
          { id: 603, title: 'ورشة المقابلات (مؤرشفة)', program_type: 'workshop', status: 'archived' },
        ] } }
      }
      return served(url, cfg)
    })
    mocks.post.mockRejectedValueOnce(new AxiosError('x', '422', undefined, undefined, {
      status: 422, statusText: '', headers: {}, config: {} as never,
      data: { success: false, code: 'COURSE_NOT_LINKABLE', message: 'لا يمكن ربط هذا السجل بالطلب', errors: { course_id: ['لا يمكن ربط هذا السجل بالطلب'] } },
    }))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: /ربط بسجل موجود/ }))
    fireEvent.change(screen.getByLabelText('ابحث عن البرنامج المراد ربطه'), { target: { value: 'المقابلات' } })
    const picker = screen.getByTestId('program-link-picker')
    fireEvent.click(await within(picker).findByRole('radio', { name: /ورشة المقابلات \(مسودة\)/ }, { timeout: 3000 }))
    expect(within(picker).queryByText(/منشورة/)).toBeNull()
    expect(within(picker).queryByText(/مؤرشفة/)).toBeNull()
    expect(mocks.get).toHaveBeenCalledWith('/admin/courses', expect.objectContaining({ params: expect.objectContaining({ linkable_for_workshop_request: 1, search: 'المقابلات' }) }))

    fireEvent.click(within(picker).getByRole('button', { name: /ربط البرنامج بالطلب/ }))
    expect(await within(picker).findByRole('alert')).toHaveTextContent('لا يمكن ربط هذا السجل بالطلب')
    expect(mocks.post).toHaveBeenCalledWith('/admin/workshop-requests/41/link-program', { course_id: 601, expected_step: 2 }, expect.anything())
    expect(screen.getByTestId('program-link-picker')).toBeInTheDocument()
  })
})

describe('reject', () => {
  it('requires a reason (client-side), then sends reason + expected_step', async () => {
    serve(detail(flow(1, { actions: { ...NO_ACTIONS, can_approve: true, can_reject: true } })))
    mocks.post.mockResolvedValueOnce({ data: { success: true, message: 'تم رفض الطلب', data: detail(flow(1, { workflow_status: 'rejected', is_closed: true })) } })
    mount()

    fireEvent.click(await screen.findByRole('button', { name: /رفض الطلب/ }))
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الرفض/ }))
    expect(await screen.findByText('سبب الرفض مطلوب.')).toBeInTheDocument()
    expect(mocks.post).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/سبب الرفض/), { target: { value: 'المحاور لا تناسب الجمهور' } })
    fireEvent.click(screen.getByRole('button', { name: /تأكيد الرفض/ }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(mocks.post.mock.calls[0][0]).toBe('/admin/workshop-requests/41/reject')
    expect(postBody()).toEqual({ expected_step: 1, reason: 'المحاور لا تناسب الجمهور' })
  })
})

describe('rejected request — notice to the requester', () => {
  const rejected = (notice: Record<string, unknown>, canSend = true) =>
    flow(3, {
      workflow_status: 'rejected',
      is_closed: true,
      status_label: 'مرفوض — بانتظار إبلاغ مقدم الطلب',
      rejection: {
        step: 3,
        department_key: 'operations',
        department_label: 'إدارة العمليات والتشغيل',
        rejected_by: { id: 4, name: 'عمر' },
        rejected_at: '2026-12-11T12:00:00Z',
        reason: 'لا توجد قاعة متاحة في المواعيد المقترحة',
        status_label: 'مرفوض — بانتظار إبلاغ مقدم الطلب',
        notice: { status: 'pending', status_label: 'بانتظار إبلاغ مقدم الطلب', text: null, sent_by: null, sent_at: null, error: null, ...notice },
      },
      actions: { ...NO_ACTIONS, can_send_rejection: canSend },
    }, { 3: { status: 'rejected' } })

  it('shows the internal decision, opens the editor prefilled with the original reason and sends the edited final_text', async () => {
    const sent = rejected({ status: 'sent', status_label: 'تم إبلاغ مقدم الطلب', text: 'نعتذر عن عدم قبول الطلب', sent_by: { id: 7, name: 'سلمى' }, sent_at: '2026-12-14T09:00:00Z' })
    serve(detail(rejected({})))
    mocks.post.mockResolvedValueOnce({ data: { success: true, message: 'تم إرسال قرار الرفض لمقدم الطلب', data: detail(sent) } })
    mount()

    const panel = await screen.findByTestId('rejection-panel')
    expect(panel).toHaveTextContent('عمر')
    expect(panel).toHaveTextContent('إدارة العمليات والتشغيل')
    expect(within(panel).getByTestId('rejection-reason')).toHaveTextContent('لا توجد قاعة متاحة في المواعيد المقترحة')
    expect(within(panel).getByTestId('notice-chip')).toHaveTextContent('بانتظار إبلاغ مقدم الطلب')

    fireEvent.click(within(panel).getByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    const editor = screen.getByTestId('rejection-notice-editor')
    const box = within(editor).getByLabelText('نص الإبلاغ لمقدم الطلب')
    expect(box).toHaveValue('لا توجد قاعة متاحة في المواعيد المقترحة')
    expect(editor).toHaveTextContent('يصل مقدم الطلب قرار الرفض وهذا النص فقط')

    fireEvent.change(box, { target: { value: 'نعتذر عن عدم قبول الطلب' } })
    fireEvent.click(within(editor).getByRole('button', { name: 'إرسال' }))

    await screen.findByTestId('notice-sent')
    expect(mocks.post.mock.calls[0][0]).toBe('/admin/workshop-requests/41/send-rejection')
    expect(postBody()).toEqual({ final_text: 'نعتذر عن عدم قبول الطلب' })
    expect(screen.getByTestId('notice-sent')).toHaveTextContent('بواسطة سلمى')
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('a failed delivery (502) shows the error and keeps the editor for a retry', async () => {
    const failed = rejected({ status: 'failed', status_label: 'تعذّر الإرسال — أعد المحاولة', error: 'SMTP timeout' })
    serve(detail(rejected({})))
    mocks.post.mockRejectedValueOnce(conflict(502, { code: 'REJECTION_NOTICE_FAILED', message: 'تعذّر إرسال البريد لمقدم الطلب؛ يمكنك إعادة المحاولة.', data: detail(failed) }))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    fireEvent.click(within(screen.getByTestId('rejection-notice-editor')).getByRole('button', { name: 'إرسال' }))

    expect(await screen.findByText('تعذّر إرسال البريد لمقدم الطلب؛ يمكنك إعادة المحاولة.')).toBeInTheDocument()
    expect(screen.getByTestId('notice-chip')).toHaveTextContent('تعذّر الإرسال — أعد المحاولة')
    expect(within(screen.getByTestId('rejection-notice-editor')).getByRole('button', { name: 'إعادة الإرسال' })).toBeEnabled()
  })

  it('without the send permission the decision is shown read-only', async () => {
    serve(detail(rejected({}, false)))
    mount()
    const panel = await screen.findByTestId('rejection-panel')
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
    expect(within(panel).getByTestId('rejection-read-only')).toHaveTextContent('عرض فقط — إرسال قرار الرفض لمقدم الطلب من صلاحية مدير إدارة الجودة والحوكمة أو العضو الذي فوّضه.')
    expect(within(panel).getByTestId('rejection-reason')).toHaveTextContent('لا توجد قاعة متاحة في المواعيد المقترحة')
  })

  it('a missing can_send_rejection flag hides the send control (fail closed)', async () => {
    const f = rejected({})
    // `rejected` builds a fresh actions object (spread of NO_ACTIONS), so dropping the key here touches nothing shared
    delete (f.actions as Record<string, unknown>).can_send_rejection
    serve(detail(f))
    mount()
    await screen.findByTestId('rejection-panel')
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  })

  it('a send refused with 403 SEND_REJECTION_FORBIDDEN shows an Arabic message and hides the editor', async () => {
    serve(detail(rejected({})))
    mocks.post.mockRejectedValueOnce(conflict(403, { code: 'SEND_REJECTION_FORBIDDEN', message: 'أُلغي تفويضك بإرسال قرار الرفض.' }))
    mount()

    fireEvent.click(await screen.findByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    fireEvent.click(within(screen.getByTestId('rejection-notice-editor')).getByRole('button', { name: 'إرسال' }))

    const refused = await screen.findByTestId('rejection-send-refused')
    expect(refused).toHaveTextContent('أُلغي تفويضك بإرسال قرار الرفض.')
    expect(refused).not.toHaveTextContent('عرض فقط')
    expect(screen.queryByTestId('rejection-notice-editor')).toBeNull()
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
    expect(screen.getByTestId('rejection-panel')).toBeInTheDocument()
  })
})

describe('RejectionPanel — a refusal is reset by a new request or a changed permission', () => {
  const rejection: FlowRejection = {
    step: 3,
    department_key: 'operations',
    department_label: 'إدارة العمليات والتشغيل',
    rejected_by: { id: 4, name: 'عمر' },
    rejected_at: '2026-12-11T12:00:00Z',
    reason: 'لا توجد قاعة متاحة',
    status_label: null,
    notice: { status: 'pending', status_label: null, text: null, sent_by: null, sent_at: null, error: null },
  }
  const refusal = () => new WorkshopFlowError('أُلغي تفويضك بإرسال قرار الرفض.', 403, 'SEND_REJECTION_FORBIDDEN', { message: 'أُلغي تفويضك بإرسال قرار الرفض.' }, null)

  async function refuse(run: ReturnType<typeof vi.fn>) {
    fireEvent.click(screen.getByRole('button', { name: 'إرسال إلى مقدم الطلب' }))
    fireEvent.click(within(screen.getByTestId('rejection-notice-editor')).getByRole('button', { name: 'إرسال' }))
    await screen.findByTestId('rejection-send-refused')
    expect(run).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeNull()
  }

  it('canSend false → true clears the refusal and offers the send again', async () => {
    const run = vi.fn().mockResolvedValue(refusal())
    const view = render(<RejectionPanel requestId={41} rejection={rejection} canSend busy={false} run={run} />)
    await refuse(run)

    view.rerender(<RejectionPanel requestId={41} rejection={rejection} canSend={false} busy={false} run={run} />)
    expect(screen.queryByTestId('rejection-send-refused')).toBeNull()
    expect(screen.getByTestId('rejection-read-only')).toBeInTheDocument()

    view.rerender(<RejectionPanel requestId={41} rejection={rejection} canSend busy={false} run={run} />)
    expect(screen.getByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeInTheDocument()
  })

  it('another request id clears the refusal', async () => {
    const run = vi.fn().mockResolvedValue(refusal())
    const view = render(<RejectionPanel requestId={41} rejection={rejection} canSend busy={false} run={run} />)
    await refuse(run)

    view.rerender(<RejectionPanel requestId={42} rejection={rejection} canSend busy={false} run={run} />)
    expect(screen.queryByTestId('rejection-send-refused')).toBeNull()
    expect(screen.getByRole('button', { name: 'إرسال إلى مقدم الطلب' })).toBeInTheDocument()
  })
})
