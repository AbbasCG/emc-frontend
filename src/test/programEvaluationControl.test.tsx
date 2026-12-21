import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EvaluationControlCard from '@/components/programs/details/EvaluationControlCard'
import EvaluationsSection from '@/components/programs/details/EvaluationsSection'
import { validityPreview } from '@/components/programs/details/evaluationControlCopy'
import { normalizeEvaluationControl, validityBody } from '@/api/programEvaluationControlApi'
import { amsterdamWallClockParts, amsterdamWallClockToUtc } from '@/utils/amsterdamTime'
import apiClient from '@/api/axios'

/**
 * «التقييمات» → the control card of ONE program's evaluation: a state badge (word + icon), Amsterdam dates, the sending rule, counts,
 * buttons only from `allowed_actions` and only with `can_manage`, the validity editor (Amsterdam wall time sent as-is), the final
 * cancel dialog, the history, and Arabic errors.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))

const get = apiClient.get as unknown as ReturnType<typeof vi.fn>
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>
const put = apiClient.put as unknown as ReturnType<typeof vi.fn>
const failed = (status: number, data: unknown) => Object.assign(new Error('failed'), { response: { status, data } })
const ok = (data: unknown) => ({ status: 200, data: { success: true, data } })

const BASE = {
  status: 'open',
  effective_state: 'open',
  validity_mode: '7d',
  custom_expires_at: null,
  first_opened_at: '2026-12-01T09:00:00Z',
  expires_at: '2026-12-08T09:00:00Z',
  due_at: null,
  paused_at: null,
  cancelled_at: null,
  timezone: 'Europe/Amsterdam',
  counts: { invited: 12, answered: 5, withheld: 1 },
  can_manage: true,
  allowed_actions: ['pause', 'validity', 'cancel'],
  history: [
    { action: 'pause', from_status: 'open', to_status: 'paused', old_validity: null, new_validity: null, actor: { id: 3, name: 'سارة' }, created_at: '2026-12-02T10:15:00Z' },
    { action: 'auto_open', from_status: 'scheduled', to_status: 'open', old_validity: null, new_validity: null, actor: null, created_at: '2026-12-01T09:00:00Z' },
  ],
}

function control(over: Record<string, unknown> = {}) {
  return { ...BASE, ...over }
}

async function mount(payload: Record<string, unknown>, kind: 'workshop' | 'course' = 'workshop') {
  get.mockResolvedValueOnce(ok(payload))
  render(<EvaluationControlCard courseId={7} kind={kind} />)

  return screen.findByTestId('evaluation-control')
}

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  put.mockReset()
})

describe('evaluation control: state, dates and buttons', () => {
  it.each([
    ['scheduled_waiting', 'بانتظار الموعد'],
    ['open', 'مفتوح'],
    ['paused', 'موقوف مؤقتًا'],
    ['expired', 'منتهي'],
    ['cancelled', 'ملغى'],
  ])('%s shows the word «%s» with an icon, never colour alone', async (state, word) => {
    const card = await mount(control({ effective_state: state }))
    const badge = within(card).getByTestId('control-badge')
    expect(badge).toHaveTextContent(word)
    expect(badge.querySelector('svg')).not.toBeNull()
    expect(card).toHaveAttribute('data-state', state)
  })

  it('shows the first opening and the end in Amsterdam time (24h) with «بتوقيت هولندا», the sending rule and the counts', async () => {
    const card = await mount(control())
    expect(get).toHaveBeenCalledWith('/admin/programs/7/evaluation-control', expect.anything())
    // 09:00 UTC in December = 10:00 in Amsterdam
    expect(within(card).getByTestId('fact-first-opened')).toHaveTextContent('01/12/2026 10:00 بتوقيت هولندا')
    expect(within(card).getByTestId('fact-expires')).toHaveTextContent('08/12/2026 10:00 بتوقيت هولندا')
    expect(within(card).getByTestId('fact-validity')).toHaveTextContent('7 أيام')
    expect(within(card).getByTestId('sending-rule')).toHaveTextContent('بعد 30 دقيقة من نهاية الورشة')
    expect(within(card).getByTestId('count-invited')).toHaveTextContent('12')
    expect(within(card).getByTestId('count-answered')).toHaveTextContent('5')
    expect(within(card).getByTestId('count-withheld')).toHaveTextContent('1')
  })

  it('before the first opening: «لم يُفتح بعد», the preset counts from the first opening, and the course rule', async () => {
    const card = await mount(control({ status: 'scheduled', effective_state: 'scheduled_waiting', first_opened_at: null, expires_at: null, due_at: '2026-12-10T19:30:00Z', allowed_actions: ['open', 'pause', 'validity', 'cancel'] }), 'course')
    expect(within(card).getByTestId('fact-first-opened')).toHaveTextContent('لم يُفتح بعد')
    expect(within(card).getByTestId('fact-expires')).toHaveTextContent('بعد 7 أيام من أول فتح فعلي')
    expect(within(card).getByTestId('fact-due')).toHaveTextContent('10/12/2026 20:30 بتوقيت هولندا')
    expect(within(card).getByTestId('sending-rule')).toHaveTextContent('بعد تأكيد كل كشوف الحضور')
    expect(within(card).getByTestId('open-hint')).toHaveTextContent('الفتح لا يرسل الدعوات قبل موعدها')
  })

  it.each([
    ['not_ended', 'لم ينتهِ البرنامج بعد'],
    ['sheets_pending', 'بانتظار تأكيد كشوف الحضور'],
    ['no_meetings', 'لا توجد لقاءات مجدولة'],
    ['not_published', 'البرنامج غير منشور'],
    ['cancelled', 'البرنامج ملغى'],
    ['deleted', 'البرنامج محذوف'],
    ['something_new', 'لم تتحقق شروط إرسال الدعوات بعد'],
  ])('while «بانتظار الموعد» the waiting_reason %s reads «%s»', async (reason, text) => {
    const card = await mount(control({ status: 'scheduled', effective_state: 'scheduled_waiting', first_opened_at: null, expires_at: null, waiting_reason: reason }))
    expect(within(card).getByTestId('waiting-reason')).toHaveTextContent(text)
  })

  it('no waiting line once opened, or when the server gives no reason', async () => {
    const card = await mount(control({ waiting_reason: 'not_ended' }))
    expect(within(card).queryByTestId('waiting-reason')).not.toBeInTheDocument()
  })

  it('history: the validity line only for «تعديل الصلاحية»; the first opening shows its status change and the end it fixed', async () => {
    const v30 = { mode: '30d', custom_expires_at: null, expires_at: null }
    const card = await mount(control({ history: [
      { action: 'validity', from_status: 'open', to_status: 'open', old_validity: { mode: '7d', custom_expires_at: null, expires_at: '2026-12-08T09:00:00Z' }, new_validity: { mode: '30d', custom_expires_at: null, expires_at: '2026-12-31T09:00:00Z' }, actor: { id: 1, name: 'هدى' }, created_at: '2026-12-02T10:15:00Z' },
      { action: 'auto_open', from_status: 'scheduled_waiting', to_status: 'open', old_validity: v30, new_validity: { ...v30, expires_at: '2026-12-31T09:00:00Z' }, actor: null, created_at: '2026-12-01T09:00:00Z' },
    ] }))
    const [validity, autoOpen] = within(card).getAllByTestId('history-item')
    expect(validity).toHaveTextContent('الصلاحية: من 7 أيام إلى 30 يومًا')
    expect(autoOpen).toHaveTextContent('الحالة: من بانتظار الموعد إلى مفتوح')
    expect(autoOpen).toHaveTextContent('ينتهي في 31/12/2026 10:00 بتوقيت هولندا')
    expect(autoOpen).not.toHaveTextContent('الصلاحية:')
  })

  it('history from/to written as effective states get the badge words', async () => {
    const card = await mount(control({ history: [{ action: 'reopen', from_status: 'expired', to_status: 'scheduled_waiting', actor: { id: 1, name: 'هدى' }, created_at: '2026-12-02T10:15:00Z' }] }))
    expect(within(card).getByTestId('history-item')).toHaveTextContent('الحالة: من منتهي إلى بانتظار الموعد')
  })

  it('renders exactly the buttons in allowed_actions', async () => {
    const card = await mount(control({ allowed_actions: ['reopen', 'validity', 'cancel', 'something_new'] }))
    const actions = within(card).getByTestId('control-actions')
    expect(within(actions).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['إعادة فتح', 'تعديل الصلاحية', 'إلغاء التقييم'])
    expect(within(card).getByTestId('reopen-hint')).toHaveTextContent('إعادة الفتح لا تمدّد موعد الانتهاء.')
    expect(within(card).queryByTestId('action-open')).not.toBeInTheDocument()
    expect(within(card).queryByTestId('action-pause')).not.toBeInTheDocument()
  })

  it('a read-only viewer sees the state and the history, but no button even when the list has actions', async () => {
    const card = await mount(control({ can_manage: false, allowed_actions: ['pause', 'validity', 'cancel'] }))
    expect(within(card).getByTestId('control-badge')).toHaveTextContent('مفتوح')
    expect(within(card).queryByTestId('control-actions')).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: /إيقاف|إلغاء|تعديل/ })).not.toBeInTheDocument()
    expect(within(card).getAllByTestId('history-item')).toHaveLength(2)
  })

  it('the history says who, what and when (Amsterdam); a system entry says «النظام»', async () => {
    const card = await mount(control())
    const items = within(card).getAllByTestId('history-item')
    expect(items[0]).toHaveTextContent('إيقاف مؤقت')
    expect(items[0]).toHaveTextContent('سارة')
    expect(items[0]).toHaveTextContent('من مفتوح إلى موقوف مؤقتًا')
    expect(items[0]).toHaveTextContent('02/12/2026 11:15 بتوقيت هولندا')
    expect(items[1]).toHaveTextContent('فُتح تلقائيًا مع أول دعوة')
    expect(items[1]).toHaveTextContent('النظام')
  })

  it('a missing or broken payload never claims «مفتوح»', () => {
    const c = normalizeEvaluationControl({ data: { status: 'paused', effective_state: 'weird', allowed_actions: 'x', counts: null } })
    expect(c.effectiveState).toBe('paused')
    expect(c.allowedActions).toEqual([])
    expect(c.counts).toEqual({ invited: 0, answered: 0, withheld: 0 })
    expect(normalizeEvaluationControl(undefined).effectiveState).toBe('scheduled_waiting')
  })
})

describe('evaluation control: actions', () => {
  it('pause posts once and shows the new state the server returns', async () => {
    await mount(control())
    post.mockResolvedValueOnce(ok(control({ status: 'paused', effective_state: 'paused', paused_at: '2026-12-03T08:00:00Z', allowed_actions: ['reopen', 'validity', 'cancel'] })))
    await userEvent.click(screen.getByTestId('action-pause'))

    expect(post).toHaveBeenCalledWith('/admin/programs/7/evaluation-control/pause', {}, expect.anything())
    await waitFor(() => expect(screen.getByTestId('control-badge')).toHaveTextContent('موقوف مؤقتًا'))
    expect(screen.getByTestId('fact-paused')).toHaveTextContent('03/12/2026 09:00 بتوقيت هولندا')
    expect(screen.getByTestId('action-reopen')).toBeInTheDocument()
    expect(screen.getByTestId('control-notice')).toHaveAttribute('data-tone', 'ok')
  })

  it('reopen that is still expired says so and does not pretend the end moved', async () => {
    await mount(control({ status: 'paused', effective_state: 'paused', allowed_actions: ['reopen', 'validity', 'cancel'] }))
    post.mockResolvedValueOnce({ status: 200, data: { success: true, still_expired: true, data: control({ status: 'open', effective_state: 'expired', allowed_actions: ['pause', 'validity', 'cancel'] }) } })
    await userEvent.click(screen.getByTestId('action-reopen'))

    const notice = await screen.findByTestId('control-notice')
    expect(notice).toHaveAttribute('data-tone', 'warn')
    expect(notice).toHaveTextContent('موعد انتهائه قد مضى')
    expect(screen.getByTestId('control-badge')).toHaveTextContent('منتهي')
  })

  it('a 409 shows the Arabic transition message and reloads the real state', async () => {
    await mount(control())
    post.mockRejectedValueOnce(failed(409, { code: 'EVALUATION_TRANSITION_NOT_ALLOWED', status: 'cancelled' }))
    get.mockResolvedValueOnce(ok(control({ status: 'cancelled', effective_state: 'cancelled', cancelled_at: '2026-12-03T08:00:00Z', allowed_actions: [] })))
    await userEvent.click(screen.getByTestId('action-pause'))

    await waitFor(() => expect(screen.getByTestId('control-badge')).toHaveTextContent('ملغى'))
    expect(get).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('control-actions')).not.toBeInTheDocument()
  })

  it('a 403 IMPERSONATION_READ_ONLY says a preview cannot change the evaluation', async () => {
    await mount(control())
    post.mockRejectedValueOnce(failed(403, { success: false, code: 'IMPERSONATION_READ_ONLY', message: 'x' }))
    await userEvent.click(screen.getByTestId('action-pause'))

    expect(await screen.findByTestId('control-notice')).toHaveTextContent('لا يمكن تعديل التقييم أثناء معاينة حساب آخر.')
  })

  it('a 403 is told in Arabic', async () => {
    await mount(control())
    post.mockRejectedValueOnce(failed(403, { message: 'Forbidden' }))
    await userEvent.click(screen.getByTestId('action-pause'))

    expect(await screen.findByTestId('control-notice')).toHaveTextContent('ليست لديك صلاحية إدارة تقييم هذا البرنامج.')
  })
})

describe('evaluation control: validity editor', () => {
  // «in the future» is checked against the real clock: «now» is pinned inside the fixture week (first opened 01/12, ends 08/12), so the
  // custom ends of 2027 stay in the future on any day. Only `Date` is faked; timers stay real.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-06T00:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('offers the four choices with the note, and sends a preset as {mode} only', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-validity'))
    const editor = screen.getByTestId('validity-editor')
    expect(within(editor).getAllByRole('radio').map((r) => r.closest('label')?.textContent?.trim())).toEqual(['7 أيام', '30 يومًا', 'تاريخ ووقت مخصصان', 'بدون انتهاء'])
    expect(within(editor).getByTestId('validity-note')).toHaveTextContent('تُحسب المدد الجاهزة من أول فتح فعلي للتقييم')
    expect(screen.getByTestId('validity-mode-7d')).toBeChecked()

    await userEvent.click(screen.getByTestId('validity-mode-30d'))
    // already opened on 01/12 10:00 → 30 days later
    expect(screen.getByTestId('validity-preview')).toHaveTextContent('ينتهي في: 31/12/2026 10:00 بتوقيت هولندا')

    put.mockResolvedValueOnce(ok(control({ validity_mode: '30d', expires_at: '2026-12-31T09:00:00Z' })))
    await userEvent.click(screen.getByTestId('validity-save'))
    expect(put).toHaveBeenCalledWith('/admin/programs/7/evaluation-control/validity', { mode: '30d' }, expect.anything())
    await waitFor(() => expect(screen.getByTestId('fact-expires')).toHaveTextContent('31/12/2026 10:00'))
    expect(screen.queryByTestId('validity-editor')).not.toBeInTheDocument()
    expect(screen.getByTestId('control-notice')).toHaveFocus()
  })

  it('sends a custom end as Amsterdam wall time `custom_expires_at_local`, never converted to UTC by the browser', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-validity'))
    await userEvent.click(screen.getByTestId('validity-mode-custom'))
    fireEvent.change(screen.getByTestId('validity-date'), { target: { value: '2027-07-15' } })
    fireEvent.change(screen.getByTestId('validity-time'), { target: { value: '18:30' } })
    expect(screen.getByTestId('validity-preview')).toHaveTextContent('15/07/2027 18:30 بتوقيت هولندا')

    put.mockResolvedValueOnce(ok(control({ validity_mode: 'custom', custom_expires_at: '2027-07-15T16:30:00Z', expires_at: '2027-07-15T16:30:00Z' })))
    await userEvent.click(screen.getByTestId('validity-save'))
    expect(put).toHaveBeenCalledWith('/admin/programs/7/evaluation-control/validity', { mode: 'custom', custom_expires_at_local: '2027-07-15T18:30' }, expect.anything())
  })

  it('refuses a custom end in the past or without a time before calling the server, and shows a server 422 on the field', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-validity'))
    await userEvent.click(screen.getByTestId('validity-mode-custom'))
    fireEvent.change(screen.getByTestId('validity-date'), { target: { value: '2020-01-01' } })
    await userEvent.click(screen.getByTestId('validity-save'))
    expect(screen.getByTestId('validity-error')).toHaveTextContent('اختر التاريخ والوقت')
    fireEvent.change(screen.getByTestId('validity-time'), { target: { value: '10:00' } })
    await userEvent.click(screen.getByTestId('validity-save'))
    expect(screen.getByTestId('validity-error')).toHaveTextContent('اختر موعدًا في المستقبل.')
    expect(put).not.toHaveBeenCalled()

    fireEvent.change(screen.getByTestId('validity-date'), { target: { value: '2027-02-01' } })
    put.mockRejectedValueOnce(failed(422, { message: 'x', errors: { custom_expires_at_local: ['الموعد يجب أن يكون في المستقبل.'] } }))
    await userEvent.click(screen.getByTestId('validity-save'))
    expect(await screen.findByTestId('validity-error')).toHaveTextContent('الموعد يجب أن يكون في المستقبل.')
    expect(screen.getByTestId('validity-editor')).toBeInTheDocument()
  })

  it('«بدون انتهاء» sends {mode: none}', () => {
    expect(validityBody({ mode: 'none' })).toEqual({ mode: 'none' })
    expect(validityBody({ mode: 'custom', customExpiresAtLocal: '2027-03-30T09:00' })).toEqual({ mode: 'custom', custom_expires_at_local: '2027-03-30T09:00' })
  })

  it('previews: preset before the first opening waits for it; a past preset end is flagged', () => {
    expect(validityPreview('7d', null, '')?.text).toBe('يبدأ العدّ عند أول فتح فعلي للتقييم')
    const past = validityPreview('7d', '2026-01-01T09:00:00Z', '', Date.parse('2026-12-06T00:00:00Z'))
    expect(past?.past).toBe(true)
  })
})

describe('evaluation control: cancel dialog', () => {
  it('is an accessible dialog: final wording, confirm disabled until «أفهم أن الإلغاء نهائي», Escape closes', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-cancel'))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleName('إلغاء التقييم نهائيًا')
    expect(dialog).toHaveTextContent('الإلغاء نهائي')
    expect(dialog).toHaveTextContent('كل روابط التقييم المرسلة تتوقف')
    expect(dialog).toHaveTextContent('الإجابات المستلمة وتقاريرها تبقى محفوظة')
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(screen.getByTestId('cancel-confirm')).toBeDisabled()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('keeps Tab inside the dialog', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-cancel'))
    const dialog = screen.getByRole('dialog')
    for (let i = 0; i < 6; i += 1) {
      await userEvent.tab()
      expect(dialog.contains(document.activeElement)).toBe(true)
    }
  })

  it('sends {confirmation: "CANCEL"} once the box is ticked, then shows «ملغى» with no buttons', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-cancel'))
    await userEvent.click(screen.getByTestId('cancel-understood'))
    expect(screen.getByTestId('cancel-confirm')).toBeEnabled()

    post.mockResolvedValueOnce(ok(control({ status: 'cancelled', effective_state: 'cancelled', cancelled_at: '2026-12-03T08:00:00Z', can_manage: true, allowed_actions: [] })))
    await userEvent.click(screen.getByTestId('cancel-confirm'))

    expect(post).toHaveBeenCalledWith('/admin/programs/7/evaluation-control/cancel', { confirmation: 'CANCEL' }, expect.anything())
    await waitFor(() => expect(screen.getByTestId('control-badge')).toHaveTextContent('ملغى'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByTestId('control-actions')).not.toBeInTheDocument()
    expect(screen.getByTestId('fact-cancelled')).toHaveTextContent('03/12/2026 09:00 بتوقيت هولندا')
    // the button that was pressed is gone: focus lands on the result, not on <body>
    await waitFor(() => expect(screen.getByTestId('control-notice')).toHaveFocus())
  })

  it('a refused cancel keeps the dialog open with the Arabic reason', async () => {
    await mount(control())
    await userEvent.click(screen.getByTestId('action-cancel'))
    await userEvent.click(screen.getByTestId('cancel-understood'))
    post.mockRejectedValueOnce(failed(403, {}))
    await userEvent.click(screen.getByTestId('cancel-confirm'))

    expect(await screen.findByTestId('cancel-error')).toHaveTextContent('ليست لديك صلاحية')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('Amsterdam wall clock helpers', () => {
  it('round-trips winter and summer times and refuses the skipped spring hour', () => {
    expect(amsterdamWallClockToUtc('2027-01-15T18:30')?.toISOString()).toBe('2027-01-15T17:30:00.000Z')
    expect(amsterdamWallClockToUtc('2027-07-15T18:30')?.toISOString()).toBe('2027-07-15T16:30:00.000Z')
    expect(amsterdamWallClockToUtc('2027-03-28T02:30')).toBeNull()
    // the repeated autumn hour resolves to its first occurrence (still summer time)
    expect(amsterdamWallClockToUtc('2027-10-31T02:30')?.toISOString()).toBe('2027-10-31T00:30:00.000Z')
    expect(amsterdamWallClockToUtc('2027-13-01T10:00')).toBeNull()
    expect(amsterdamWallClockParts('2027-07-15T16:30:00Z')).toEqual({ date: '2027-07-15', time: '18:30' })
  })
})

describe('viewer zone on the programs manager dashboard (PMD-1)', () => {
  const results = {
    invited: 12, responses: 3, response_rate: 25,
    per_question: [{ key: 'notes', label_ar: 'ملاحظات', type: 'text' }],
    comments: [{ key: 'notes', text: 'ممتاز', submitted_at: '2026-12-10T22:30:00Z' }],
    comments_total: 1, comments_hidden: false,
  }

  function mockBoth() {
    get.mockImplementation(async (url: string) => (url.endsWith('/evaluation-control') ? ok(control()) : ok(results)))
  }

  it('with a timezone (dashboard) the end and the comment day are in that zone, named', async () => {
    mockBoth()
    render(<EvaluationsSection courseId={7} kind="workshop" timezone="Asia/Riyadh" />)
    const card = await screen.findByTestId('evaluation-control')
    // 09:00 UTC = 12:00 in Riyadh
    expect(within(card).getByTestId('fact-expires')).toHaveTextContent('الثلاثاء 8 ديسمبر 2026 12:00 (توقيت الرياض)')
    expect(within(card).getByTestId('fact-expires')).not.toHaveTextContent('بتوقيت هولندا')
    // 22:30 UTC on 10 Dec is already Friday 11 Dec in Riyadh
    expect(await screen.findByTestId('comment-date')).toHaveTextContent('الجمعة 11 ديسمبر 2026')
  })

  it('without one (program details page) everything stays Amsterdam, exactly as before', async () => {
    mockBoth()
    render(<EvaluationsSection courseId={7} kind="workshop" />)
    const card = await screen.findByTestId('evaluation-control')
    expect(within(card).getByTestId('fact-expires')).toHaveTextContent('08/12/2026 10:00 بتوقيت هولندا')
    expect(await screen.findByTestId('comment-date')).toHaveTextContent('10/12/2026')
  })
})

describe('«سجل التغييرات» collapsed on the dashboard (PMD-1)', () => {
  it('closed until opened when collapseHistory is set; open by default on the details page', async () => {
    get.mockResolvedValueOnce(ok(control()))
    const { unmount } = render(<EvaluationControlCard courseId={7} kind="workshop" collapseHistory />)
    await screen.findByTestId('evaluation-control')
    expect(screen.queryAllByTestId('history-item')).toHaveLength(0)
    const toggle = screen.getByTestId('history-toggle')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('سجل التغييرات (2)')
    fireEvent.click(toggle)
    expect(screen.getAllByTestId('history-item')).toHaveLength(2)
    unmount()

    get.mockResolvedValueOnce(ok(control()))
    render(<EvaluationControlCard courseId={7} kind="workshop" />)
    await screen.findByTestId('evaluation-control')
    expect(screen.getAllByTestId('history-item')).toHaveLength(2)
    expect(screen.queryByTestId('history-toggle')).toBeNull()
  })
})
