import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router'

/**
 * «متطلبات التجهيز» at step 3 of a workshop request (mocked HTTP client): the fields follow the delivery mode, «حفظ متطلبات التجهيز»
 * sends only what changed (an emptied field as null), the approval is held while something required is missing, a 422
 * OPERATIONS_SETUP_INCOMPLETE lands on its fields, internal fields exist only when the server sent them, and an old request without a
 * setup still opens.
 */
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get: mocks.get, post: mocks.post, patch: vi.fn(), put: mocks.put } }))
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
  can_edit_operations_setup: false,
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
const putBody = (call = -1) => mocks.put.mock.calls.at(call)![1] as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  // a queued answer must never leak into the next test
  mocks.post.mockReset()
  mocks.put.mockReset()
})

type SetupOver = {
  venue?: Record<string, unknown>
  remote?: Record<string, unknown>
  [key: string]: unknown
}

/** A setup block as the server sends it; internal keys (coordinator_contact, join_url, join_details, instructions) only when given. */
function setup(over: SetupOver = {}) {
  const { venue = {}, remote = {}, ...rest } = over
  return {
    status: 'draft',
    status_label: 'مسودة',
    delivery_mode: 'in_person',
    delivery_mode_label: 'حضوري',
    delivery_mode_source: 'operations',
    requested_delivery_mode: 'hybrid',
    requested_location_types: ['Zoom', 'قاعة'],
    needs_venue: true,
    needs_remote: false,
    venue: {
      city: 'أمستردام',
      address: 'Damrak 1',
      hall_name: 'القاعة الكبرى',
      map_url: null,
      seat_capacity: 40,
      equipment: { screen: true, sound: null, internet: false, hall_arrangement: null },
      doors_open_time: null,
      check_in_method: null,
      accessibility: null,
      coordinator_name: null,
      notes: null,
      ...venue,
    },
    remote: { platform: null, ...remote },
    internals_visible: false,
    missing_for_approval: [],
    updated_by: null,
    updated_at: null,
    ...rest,
  }
}

const EDIT_ACTIONS = { ...NO_ACTIONS, can_approve: true, can_reject: true, can_set_schedule: true, can_edit_operations_setup: true }
const atOperations = (s: ReturnType<typeof setup> | null, actions: Record<string, boolean> = EDIT_ACTIONS) =>
  detail(flow(3, { actions, operations_setup: s }))

const approveButton = () => screen.getByRole('button', { name: /اعتماد الموعد والقبول/ })

describe('«متطلبات التجهيز» — the fields follow the delivery mode', () => {
  it('prefills the saved mode, shows what the requester asked for, and switches between venue, remote and both', async () => {
    serve(atOperations(setup()))
    mount()
    const editor = await screen.findByTestId('operations-setup-editor')

    expect(within(editor).getByTestId('setup-requested')).toHaveTextContent('طلب مقدم الطلب: مدمج — Zoom / قاعة')
    expect(within(editor).getByRole('radio', { name: 'حضوري' })).toBeChecked()
    expect(within(editor).getByTestId('setup-venue')).toBeInTheDocument()
    expect(within(editor).getByLabelText('المدينة (مطلوبة للاعتماد)')).toHaveValue('أمستردام')
    expect(within(editor).queryByTestId('setup-remote')).toBeNull()

    fireEvent.click(within(editor).getByRole('radio', { name: 'عن بُعد' }))
    expect(within(editor).queryByTestId('setup-venue')).toBeNull()
    expect(within(editor).getByTestId('setup-remote')).toBeInTheDocument()
    expect(within(editor).getByLabelText('المنصة')).toBeInTheDocument()

    fireEvent.click(within(editor).getByRole('radio', { name: 'مدمج' }))
    expect(within(editor).getByTestId('setup-venue')).toBeInTheDocument()
    expect(within(editor).getByTestId('setup-remote')).toBeInTheDocument()
  })

  it('is read-only (no editor) without can_edit_operations_setup', async () => {
    serve(atOperations(setup(), { ...NO_ACTIONS, can_approve: true, can_set_schedule: true }))
    mount()
    await screen.findByTestId('current-step-panel')
    expect(screen.queryByTestId('operations-setup-editor')).toBeNull()
    expect(screen.getByTestId('operations-setup-summary')).toBeInTheDocument()
  })
})

describe('«حفظ متطلبات التجهيز»', () => {
  it('sends expected_step 3 and only the changed fields, an emptied field as null', async () => {
    serve(atOperations(setup()))
    mocks.put.mockResolvedValueOnce({
      data: { success: true, message: 'تم حفظ متطلبات التجهيز', data: atOperations(setup({ venue: { hall_name: null, map_url: 'https://maps.example.com/x' } })) },
    })
    mount()
    const editor = await screen.findByTestId('operations-setup-editor')
    const save = within(editor).getByTestId('save-operations-setup')
    expect(save).toBeDisabled()

    fireEvent.change(within(editor).getByLabelText('اسم القاعة (مطلوب للاعتماد)'), { target: { value: '' } })
    fireEvent.change(within(editor).getByLabelText('رابط الخريطة'), { target: { value: 'https://maps.example.com/x' } })
    fireEvent.click(within(editor).getByRole('radio', { name: 'نظام صوت: نعم' }))
    expect(save).toBeEnabled()
    fireEvent.click(save)

    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1))
    expect(mocks.put.mock.calls[0][0]).toBe('/admin/workshop-requests/41/operations-setup')
    expect(putBody()).toEqual({
      expected_step: 3,
      setup: { venue: { hall_name: null, map_url: 'https://maps.example.com/x', equipment: { sound: true } } },
    })
    expect(await screen.findByTestId('setup-message')).toHaveTextContent('تم حفظ متطلبات التجهيز')
  })

  it('shows a 422 refusal on its own field', async () => {
    serve(atOperations(setup()))
    mocks.put.mockRejectedValueOnce(
      conflict(422, { message: 'تحقق من الحقول.', errors: { 'setup.venue.map_url': ['رابط الخريطة يجب أن يبدأ بـ https://.'] } }),
    )
    mount()
    const editor = await screen.findByTestId('operations-setup-editor')
    fireEvent.change(within(editor).getByLabelText('رابط الخريطة'), { target: { value: 'https://bad' } })
    fireEvent.click(within(editor).getByTestId('save-operations-setup'))

    expect(await within(editor).findByTestId('setup-error-venue-map_url')).toHaveTextContent('رابط الخريطة يجب أن يبدأ بـ https://.')
    expect(within(editor).getByLabelText('رابط الخريطة')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('approving step 3 with the setup', () => {
  it('lists missing_for_approval in Arabic and holds the approval until the draft settles it', async () => {
    serve(
      atOperations(
        setup({ venue: { address: null }, missing_for_approval: [{ field: 'setup.venue.address', message: 'العنوان مطلوب للتنفيذ الحضوري.' }] }),
      ),
    )
    mount()
    const checklist = await screen.findByTestId('setup-missing')
    expect(checklist).toHaveTextContent('قبل الاعتماد أكمل متطلبات التجهيز:')
    expect(checklist).toHaveTextContent('العنوان مطلوب للتنفيذ الحضوري.')
    expect(approveButton()).toBeDisabled()

    fireEvent.change(screen.getByLabelText('العنوان (مطلوب للاعتماد)'), { target: { value: 'Damrak 1' } })
    await waitFor(() => expect(screen.queryByTestId('setup-missing')).toBeNull())
    expect(approveButton()).toBeEnabled()
  })

  it('sends the unsaved setup with the approval, and maps 422 OPERATIONS_SETUP_INCOMPLETE onto the fields', async () => {
    serve(atOperations(setup()))
    mocks.post.mockRejectedValueOnce(
      conflict(422, {
        code: 'OPERATIONS_SETUP_INCOMPLETE',
        message: 'أكمل متطلبات التجهيز قبل القبول.',
        errors: { 'setup.venue.city': ['المدينة مطلوبة للتنفيذ الحضوري.'] },
      }),
    )
    mount()
    const chooser = await screen.findByTestId('schedule-chooser')
    fireEvent.click(within(chooser).getByRole('radio', { name: /الخيار الأول/ }))
    fireEvent.change(screen.getByLabelText('طريقة تسجيل الحضور'), { target: { value: 'QR' } })
    fireEvent.click(approveButton())
    fireEvent.click(screen.getByRole('button', { name: /تأكيد اعتماد الموعد والقبول/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(postBody()).toEqual({ expected_step: 3, selected_date_option: 1, setup: { venue: { check_in_method: 'QR' } } })
    expect(await screen.findByTestId('setup-error-venue-city')).toHaveTextContent('المدينة مطلوبة للتنفيذ الحضوري.')
  })
})

describe('the draft survives a refused approval (only a success replaces it)', () => {
  it('a refused approve carrying the request back (same setup, new object) keeps what was typed', async () => {
    serve(atOperations(setup()))
    mocks.post.mockRejectedValueOnce(
      conflict(422, {
        code: 'SCHEDULE_REQUIRED',
        message: 'اختر موعدًا قبل القبول.',
        data: atOperations(setup()),
      }),
    )
    mount()
    const chooser = await screen.findByTestId('schedule-chooser')
    fireEvent.click(within(chooser).getByRole('radio', { name: /الخيار الأول/ }))
    fireEvent.change(screen.getByLabelText('طريقة تسجيل الحضور'), { target: { value: 'QR عند الباب' } })
    fireEvent.change(screen.getByLabelText('رابط الخريطة'), { target: { value: 'https://maps.example.com/typed' } })
    fireEvent.click(approveButton())
    fireEvent.click(screen.getByRole('button', { name: /تأكيد اعتماد الموعد والقبول/ }))

    await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('اختر موعدًا قبل القبول.')).toBeInTheDocument()
    expect(screen.getByLabelText('طريقة تسجيل الحضور')).toHaveValue('QR عند الباب')
    expect(screen.getByLabelText('رابط الخريطة')).toHaveValue('https://maps.example.com/typed')
    expect(screen.getByTestId('save-operations-setup')).toBeEnabled()
  })

  it('a new server copy while the draft is dirty keeps the typed input; after a successful save the saved copy is the draft', async () => {
    serve(atOperations(setup()))
    // the save answers with the stored copy (another field changed elsewhere meanwhile, so the content and time differ)
    mocks.put.mockResolvedValueOnce({
      data: {
        success: true,
        message: 'تم حفظ متطلبات التجهيز',
        data: atOperations(setup({ venue: { check_in_method: 'QR', notes: 'من الخادم' }, updated_at: '2026-12-15T10:00:00Z' })),
      },
    })
    mount()
    const editor = await screen.findByTestId('operations-setup-editor')
    fireEvent.change(within(editor).getByLabelText('طريقة تسجيل الحضور'), { target: { value: 'QR' } })
    fireEvent.click(within(editor).getByTestId('save-operations-setup'))

    expect(await screen.findByTestId('setup-message')).toHaveTextContent('تم حفظ متطلبات التجهيز')
    await waitFor(() => expect(within(editor).getByLabelText('ملاحظات التجهيز')).toHaveValue('من الخادم'))
    expect(within(editor).getByLabelText('طريقة تسجيل الحضور')).toHaveValue('QR')
    expect(within(editor).getByTestId('save-operations-setup')).toBeDisabled()
  })
})

describe('an old request (no setup) edited at step 3', () => {
  it('approval waits for the client rule: a mode, then city / address / hall for in person', async () => {
    serve(atOperations(null))
    mount()
    const editor = await screen.findByTestId('operations-setup-editor')
    const chooser = await screen.findByTestId('schedule-chooser')
    fireEvent.click(within(chooser).getByRole('radio', { name: /الخيار الأول/ }))

    expect(await screen.findByTestId('setup-missing')).toHaveTextContent('حدّد طريقة تنفيذ الورشة')
    expect(approveButton()).toBeDisabled()

    fireEvent.click(within(editor).getByRole('radio', { name: 'حضوري' }))
    await waitFor(() => expect(screen.getByTestId('setup-missing')).toHaveTextContent('المدينة مطلوبة للتنفيذ الحضوري.'))
    expect(screen.getByTestId('setup-missing')).toHaveTextContent('اسم القاعة مطلوب للتنفيذ الحضوري.')
    expect(approveButton()).toBeDisabled()

    fireEvent.change(within(editor).getByLabelText('المدينة (مطلوبة للاعتماد)'), { target: { value: 'أمستردام' } })
    fireEvent.change(within(editor).getByLabelText('العنوان (مطلوب للاعتماد)'), { target: { value: 'Damrak 1' } })
    fireEvent.change(within(editor).getByLabelText('اسم القاعة (مطلوب للاعتماد)'), { target: { value: 'القاعة الكبرى' } })
    await waitFor(() => expect(screen.queryByTestId('setup-missing')).toBeNull())
    expect(approveButton()).toBeEnabled()
  })

  it('a remote workshop needs only the mode (platform and join details stay optional)', async () => {
    serve(atOperations(null))
    mount()
    const editor = await screen.findByTestId('operations-setup-editor')
    fireEvent.click(within(editor).getByRole('radio', { name: 'عن بُعد' }))
    await waitFor(() => expect(screen.queryByTestId('setup-missing')).toBeNull())
    expect(approveButton()).toBeEnabled()
  })
})

describe('internal fields and old requests', () => {
  it('renders internal fields only when the payload carries them', async () => {
    serve(atOperations(setup({ delivery_mode: 'hybrid', remote: { platform: 'Zoom' } })))
    const { unmount } = mount()
    const editor = await screen.findByTestId('operations-setup-editor')
    expect(within(editor).queryByLabelText('تواصل المنسق (داخلي)')).toBeNull()
    expect(within(editor).queryByLabelText('رابط الانضمام (داخلي)')).toBeNull()
    expect(within(editor).queryByLabelText('بيانات الانضمام (داخلي)')).toBeNull()
    expect(within(editor).queryByLabelText('تعليمات تشغيلية (داخلي)')).toBeNull()
    unmount()

    serve(
      atOperations(
        setup({
          delivery_mode: 'hybrid',
          internals_visible: true,
          venue: { coordinator_contact: '+31 6 1234 5678' },
          remote: { platform: 'Zoom', join_url: 'https://zoom.example.com/j/1', join_details: null, instructions: null },
        }),
      ),
    )
    mount()
    const full = await screen.findByTestId('operations-setup-editor')
    expect(within(full).getByLabelText('تواصل المنسق (داخلي)')).toHaveValue('+31 6 1234 5678')
    expect(within(full).getByLabelText('رابط الانضمام (داخلي)')).toHaveValue('https://zoom.example.com/j/1')
  })

  it('the read-only summary of a later stage hides internals the viewer was not sent', async () => {
    const s = setup({ delivery_mode: 'remote', delivery_mode_label: 'عن بُعد', needs_venue: false, needs_remote: true, remote: { platform: 'Zoom' } })
    serve(detail(flow(4, { operations_setup: s })))
    mount()
    const summary = await screen.findByTestId('operations-setup-summary')
    expect(within(summary).getByTestId('summary-platform')).toHaveTextContent('Zoom')
    expect(within(summary).queryByTestId('summary-join-url')).toBeNull()
    expect(within(summary).queryByTestId('summary-coordinator-contact')).toBeNull()
  })

  it('an old request without a setup opens: empty state later, and step 3 approves as before', async () => {
    serve(detail(flow(4)))
    const { unmount } = mount()
    expect(await screen.findByTestId('setup-empty')).toHaveTextContent('لم تُسجَّل متطلبات التجهيز بعد')
    unmount()

    serve(detail(flow(3, { actions: { ...NO_ACTIONS, can_approve: true, can_set_schedule: true } })))
    mount()
    await screen.findByTestId('schedule-chooser')
    expect(screen.queryByTestId('setup-missing')).toBeNull()
    expect(approveButton()).toBeEnabled()
  })
})
