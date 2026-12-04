import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import InstructorSubmissionsPage from '@/pages/lms/instructor/InstructorSubmissionsPage'
import type { AssignmentAttachment, InstructorSubmission, SubmissionDetail } from '@/types/lms'

/**
 * The instructor's «التسليمات» screen and its centered review window: filters kept in the URL, counters that are filters, late /
 * zero / ungraded told apart, the review window (open the right submission, unsaved-work guards, save and go to the next),
 * and the file preview (PDF, image, text, download-only types, failures in Arabic, nothing left over from the previous file).
 */

const api = vi.hoisted(() => ({
  fetchInstructorSubmissionsQueue: vi.fn(),
  fetchSubmissionDetail: vi.fn(),
  reviewInstructorSubmission: vi.fn(),
  bulkReviewSubmissions: vi.fn(),
}))
vi.mock('@/api/instructorApi', async (orig) => ({ ...(await orig<typeof import('@/api/instructorApi')>()), ...api }))

const files = vi.hoisted(() => ({ fetchAttachmentBlob: vi.fn(), downloadAssignmentAttachment: vi.fn() }))
vi.mock('@/api/assignmentAttachmentsApi', async (orig) => ({ ...(await orig<typeof import('@/api/assignmentAttachmentsApi')>()), ...files }))

vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

let urlSeq = 0
const created: string[] = []
const revoked: string[] = []

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  URL.createObjectURL = vi.fn(() => {
    const u = `blob:test/${++urlSeq}`
    created.push(u)

    return u
  })
  URL.revokeObjectURL = vi.fn((u: string) => {
    revoked.push(u)
  })
  Blob.prototype.text ??= function (this: Blob) {
    return new Promise<string>((resolve) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.readAsText(this)
    })
  }
})

const att = (id: number, name: string, mime: string, kind: AssignmentAttachment['preview_kind']): AssignmentAttachment => ({
  id, name, size: 2048, mime, download_url: `/api/submissions/1/files/${id}/download`, preview_kind: kind, preview_url: kind ? `/api/submissions/1/files/${id}/preview` : null,
})

const PDF = att(1, 'تقرير.pdf', 'application/pdf', 'pdf')
const PNG = att(2, 'لقطة.png', 'image/png', 'image')
const RAR = att(3, 'project.rar', 'application/vnd.rar', null)
const TXT = att(4, 'notes.txt', 'text/plain', 'text')

const base = (over: Partial<InstructorSubmission>): InstructorSubmission => ({
  id: 1, student_id: 11, student_name: 'سارة المنصوري', student_email: 'sara@example.test', assignment_id: 5, assignment_title: 'ترجمة فقرة', course_id: 80,
  course_name: 'الإنجليزية', submitted_at: '2026-11-30T10:00:00Z', due_date: '2026-11-28T10:00:00Z', status: 'pending_review', score: null, max_score: 20,
  body_preview: 'إجابة قصيرة', attachments: [], ...over,
} as InstructorSubmission)

const ROWS: InstructorSubmission[] = [
  base({ id: 1, student_name: 'سارة المنصوري', attachments: [PDF, PNG] }),                                                              // late, ungraded
  base({ id: 2, student_name: 'خالد الحربي', student_id: 12, attachments: [RAR] }),                                                    // late, archive only
  base({ id: 3, student_name: 'نورة القحطاني', student_id: 13, assignment_id: 6, assignment_title: 'المشروع', due_date: '2026-12-30T10:00:00Z', status: 'reviewed', score: 0, max_score: 100, attachments: [TXT] }), // on time, ZERO
  base({ id: 4, student_name: 'يوسف الشمري', student_id: 14, assignment_id: 6, assignment_title: 'المشروع', due_date: '2026-12-30T10:00:00Z', status: 'reviewed', score: 15, max_score: 100, attachments: [] }),
]

const detailOf = (r: InstructorSubmission): SubmissionDetail => ({ ...r, body_text: `نص كامل لإجابة ${r.student_name}`, feedback: null, assignment: { id: r.assignment_id ?? 0, title: r.assignment_title, max_score: r.max_score, due_date: r.due_date } }) as SubmissionDetail

function Probe() {
  const l = useLocation()

  return <span data-testid="loc">{l.pathname + l.search}</span>
}

function mount(entry = '/dashboard/instructor/submissions?course_id=80') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/instructor/submissions/:submissionId?" element={<><InstructorSubmissionsPage /><Probe /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

const dialog = () => screen.getByTestId('submission-review-dialog')

beforeEach(() => {
  vi.clearAllMocks()
  created.length = 0
  revoked.length = 0
  api.fetchInstructorSubmissionsQueue.mockResolvedValue({ rows: ROWS, total: ROWS.length, truncated: false })
  api.fetchSubmissionDetail.mockImplementation(async (id: number) => detailOf(ROWS.find((r) => r.id === id)!))
  api.reviewInstructorSubmission.mockImplementation(async (id: number, p: { score?: number; status: string; feedback?: string }) => ({
    // Mirrors the server: a score that is not sent leaves the saved one as it was (null stays null).
    ...detailOf(ROWS.find((r) => r.id === id)!), status: p.status === 'needs_revision' ? 'needs_revision' : 'reviewed', score: p.score ?? ROWS.find((r) => r.id === id)!.score ?? null, feedback: p.feedback ?? null,
  }))
  files.fetchAttachmentBlob.mockImplementation(async (url: string) => ({ blob: new Blob([url.includes('4') ? 'محتوى نصي <b>خام</b>' : 'bytes'], { type: 'application/octet-stream' }), truncated: false }))
})

async function open(row: number) {
  await userEvent.click(within(screen.getByTestId(`row-${row}`)).getByRole('button', { name: /مراجعة|عرض/ }))
  await screen.findByTestId('submission-review-dialog')
  await waitFor(() => expect(screen.getByTestId('student-answer')).toHaveTextContent('نص كامل'))
}

describe('the list', () => {
  it('shows the course scope, keeps course_id in the URL, and counts the statuses over the same rows', async () => {
    mount()

    expect(await screen.findByTestId('course-scope')).toHaveTextContent('الإنجليزية')
    expect(api.fetchInstructorSubmissionsQueue).toHaveBeenCalledWith({ course_id: 80 }, expect.any(AbortSignal))
    expect(screen.getByTestId('chip-all')).toHaveTextContent('4')
    expect(screen.getByTestId('chip-pending_review')).toHaveTextContent('2')
    expect(screen.getByTestId('chip-reviewed')).toHaveTextContent('2')
    expect(screen.getByTestId('chip-needs_revision')).toHaveTextContent('0')
    expect(screen.getByTestId('result-count')).toHaveTextContent('4 نتائج')
    expect(screen.getByTestId('loc')).toHaveTextContent('course_id=80')
  })

  it('the counters are filters: a chip narrows the list, the URL remembers it, and «مسح الفلاتر» restores everything', async () => {
    mount()
    await screen.findByTestId('row-1')

    await userEvent.click(screen.getByTestId('chip-reviewed'))
    expect(screen.queryByTestId('row-1')).not.toBeInTheDocument()
    expect(screen.getByTestId('row-3')).toBeInTheDocument()
    expect(screen.getByTestId('result-count')).toHaveTextContent('نتيجتان')
    expect(screen.getByTestId('loc')).toHaveTextContent('status=reviewed')
    expect(screen.getByTestId('loc')).toHaveTextContent('course_id=80')
    // the counters still describe the whole scope, so they keep adding up
    expect(screen.getByTestId('chip-pending_review')).toHaveTextContent('2')

    await userEvent.click(screen.getByTestId('clear-filters'))
    expect(screen.getByTestId('row-1')).toBeInTheDocument()
    expect(screen.getByTestId('loc')).not.toHaveTextContent('status=')
    expect(screen.getByTestId('loc')).toHaveTextContent('course_id=80')
  })

  it('offers the assignment filter only because the course has more than one, and narrows by it', async () => {
    mount()
    await screen.findByTestId('row-1')

    const select = screen.getByRole('combobox', { name: 'الواجب' })
    await userEvent.selectOptions(select, 'المشروع')
    expect(screen.queryByTestId('row-1')).not.toBeInTheDocument()
    expect(screen.getByTestId('row-4')).toBeInTheDocument()
    expect(screen.getByTestId('chip-all')).toHaveTextContent('2')
    expect(screen.getByTestId('loc')).toHaveTextContent('assignment_id=6')
  })

  it('does not offer it when the course has a single assignment', async () => {
    api.fetchInstructorSubmissionsQueue.mockResolvedValue({ rows: ROWS.slice(0, 2), total: 2, truncated: false })
    mount()
    await screen.findByTestId('row-1')

    expect(screen.queryByRole('combobox', { name: 'الواجب' })).not.toBeInTheDocument()
  })

  it('writes the grade as «0 / 100», keeps zero apart from «لم يُقيَّم», and flags only the late ones', async () => {
    mount()
    await screen.findByTestId('row-3')

    const zero = within(screen.getByTestId('row-3'))
    expect(zero.getByText('0 / 100')).toHaveAttribute('data-grade-state', 'zero')
    expect(zero.queryByTestId('row-late')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('row-4')).getByText('15 / 100')).toHaveAttribute('data-grade-state', 'graded')
    const ungraded = within(screen.getByTestId('row-1'))
    expect(ungraded.getByText('لم يُقيَّم')).toBeInTheDocument()
    expect(ungraded.getByTestId('row-late')).toBeInTheDocument()
  })

  it('searches, then says there are no results with a way back', async () => {
    mount()
    await screen.findByTestId('row-1')

    await userEvent.type(screen.getByRole('searchbox', { name: 'بحث في التسليمات' }), 'لا أحد بهذا الاسم')
    expect(await screen.findByText('لا توجد نتائج')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'مسح الفلاتر' })[0]!)
    expect(await screen.findByTestId('row-1')).toBeInTheDocument()
  })

  it('does not carry the page-wide Cairo font any more: the brand font is the page\'s own', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)

    // the dialog is portaled to <body>, so the whole document is checked
    expect(document.body.innerHTML).not.toMatch(/cairo/i)
  })
})

describe('the review window', () => {
  it('opens the right submission, with the answer first, and keeps the filters in the URL while open and after closing', async () => {
    mount()
    await screen.findByTestId('row-2')

    await open(2)
    expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument()
    expect(screen.getByTestId('student-answer')).toHaveTextContent('نص كامل لإجابة خالد الحربي')
    expect(screen.getByTestId('loc')).toHaveTextContent('course_id=80')

    await userEvent.click(within(dialog()).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(screen.queryByTestId('submission-review-dialog')).not.toBeInTheDocument(), { timeout: 5000 })
    expect(screen.getByTestId('loc')).toHaveTextContent('course_id=80')
  })

  it('returns focus to the submission\'s button when it closes', async () => {
    mount()
    await screen.findByTestId('row-1')
    const button = within(screen.getByTestId('row-1')).getByRole('button', { name: 'مراجعة' })

    await open(1)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('submission-review-dialog')).not.toBeInTheDocument(), { timeout: 5000 })
    await waitFor(() => expect(button).toHaveFocus())
  })

  it('opens a linked submission (`?submission=`) and drops only that marker', async () => {
    mount('/dashboard/instructor/submissions?course_id=80&submission=2')

    expect(await screen.findByTestId('submission-review-dialog')).toBeInTheDocument()
    expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('loc')).not.toHaveTextContent('submission='))
    expect(screen.getByTestId('loc')).toHaveTextContent('course_id=80')
  })

  it('keeps the scroll reachable: the body is a keyboard stop with a visible (slim) scrollbar, not a hidden one', async () => {
    mount('/dashboard/instructor/submissions?course_id=80&submission=2')
    await screen.findByTestId('submission-review-dialog')

    const body = within(dialog()).getByRole('region')
    expect(body).toHaveAttribute('tabindex', '0')
    expect(body).toHaveClass('emc-scroll')
    expect(body).not.toHaveClass('scrollbar-hide')
  })

  it('saves a zero grade as a real 0 and reports a score above the maximum without saving', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)

    await userEvent.type(within(dialog()).getByTestId('score-input'), '25')
    await userEvent.click(within(dialog()).getByTestId('save-review'))
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('الدرجة لا يمكن أن تتجاوز 20')
    expect(api.reviewInstructorSubmission).not.toHaveBeenCalled()

    await userEvent.clear(within(dialog()).getByTestId('score-input'))
    await userEvent.type(within(dialog()).getByTestId('score-input'), '0')
    await userEvent.click(within(dialog()).getByTestId('save-review'))
    await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenCalledWith(1, { score: 0, feedback: undefined, status: 'reviewed' }))
    // the list now shows the zero as a grade
    await waitFor(() => expect(within(screen.getByTestId('row-1')).getByText('0 / 20')).toBeInTheDocument())
  })

  it('records a blank score as 0 when the work is reviewed, and sends no score for a request to resubmit', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)

    await userEvent.click(within(dialog()).getByTestId('save-review'))
    await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(1, { score: 0, feedback: undefined, status: 'reviewed' }))

    // another submission, ungraded: asking for a new submission without a score keeps it ungraded
    await userEvent.click(within(dialog()).getByRole('button', { name: 'التسليم التالي' }))
    await waitFor(() => expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument())
    await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
    await userEvent.click(within(dialog()).getByTestId('save-review'))
    await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(2, { feedback: undefined, status: 'needs_revision' }))
  })

  describe('the score across a save and a reopen (the server keeps what it was given)', () => {
    /** The mock server remembers what was saved, so a reopened submission shows the stored state, not the fixture. */
    function rememberingServer() {
      const store = new Map(ROWS.map((r) => [r.id, { ...r }]))
      api.fetchSubmissionDetail.mockImplementation(async (id: number) => detailOf(store.get(id)!))
      api.reviewInstructorSubmission.mockImplementation(async (id: number, p: { score?: number; status: string; feedback?: string }) => {
        const cur = store.get(id)!
        const next = { ...cur, status: p.status === 'needs_revision' ? 'needs_revision' : 'reviewed', score: p.score ?? cur.score ?? null } as InstructorSubmission
        store.set(id, next)

        return detailOf(next)
      })
    }
    const closeDialog = async () => {
      await userEvent.click(within(dialog()).getByRole('button', { name: 'إغلاق' }))
      await waitFor(() => expect(screen.queryByTestId('submission-review-dialog')).not.toBeInTheDocument(), { timeout: 5000 })
    }

    it('a request to resubmit with a blank score stays «لم يُقيَّم» after saving and after reopening', async () => {
      rememberingServer()
      mount()
      await screen.findByTestId('row-1')
      await open(1)

      await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
      expect(within(dialog()).getByTestId('score-input')).toHaveValue('')
      await userEvent.click(within(dialog()).getByTestId('save-review'))
      await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(1, { feedback: undefined, status: 'needs_revision' }))
      expect(within(dialog()).queryByText(/الدرجة المحفوظة/)).not.toBeInTheDocument()

      await closeDialog()
      expect(within(screen.getByTestId('row-1')).getByText('لم يُقيَّم')).toBeInTheDocument()
      expect(within(screen.getByTestId('row-1')).queryByText(/\/ 20/)).not.toBeInTheDocument()

      await open(1)
      expect(within(dialog()).getByTestId('score-input')).toHaveValue('')
      expect(within(dialog()).queryByText(/الدرجة المحفوظة/)).not.toBeInTheDocument()
      expect(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' })).toBeChecked()
    })

    it('an explicit 0 shows «0 / 20» in the list, and again in the window after reopening', async () => {
      rememberingServer()
      mount()
      await screen.findByTestId('row-1')
      await open(1)

      await userEvent.type(within(dialog()).getByTestId('score-input'), '0')
      await userEvent.click(within(dialog()).getByTestId('save-review'))
      await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(1, { score: 0, feedback: undefined, status: 'reviewed' }))

      await closeDialog()
      expect(within(screen.getByTestId('row-1')).getByText('0 / 20')).toBeInTheDocument()
      expect(within(screen.getByTestId('row-1')).queryByText('لم يُقيَّم')).not.toBeInTheDocument()

      await open(1)
      expect(within(dialog()).getByTestId('score-input')).toHaveValue('0')
      expect(within(dialog()).getAllByText('0 / 20').length).toBeGreaterThan(0)
    })

    it('a request to resubmit without a new score leaves a saved grade untouched, and says so', async () => {
      rememberingServer()
      mount()
      await screen.findByTestId('row-4')
      await open(4)

      expect(within(dialog()).getByTestId('score-input')).toHaveValue('15')
      await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
      await userEvent.clear(within(dialog()).getByTestId('score-input'))
      expect(within(dialog()).getByTestId('grade-kept-note')).toHaveTextContent('تبقى هذه الدرجة كما هي حتى يعيد الطالب التسليم')
      // the hint no longer suggests that clearing the box removes the grade
      expect(within(dialog()).getByTestId('grade-not-cleared-hint')).toHaveTextContent('حذف الرقم لا يمسح الدرجة المحفوظة؛ لتغييرها أدخل درجة جديدة.')
      expect(within(dialog()).queryByText('يمكنك طلب إعادة التسليم دون درجة.')).not.toBeInTheDocument()
      await userEvent.click(within(dialog()).getByTestId('save-review'))
      await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(4, { feedback: undefined, status: 'needs_revision' }))

      await closeDialog()
      expect(within(screen.getByTestId('row-4')).getByText('15 / 100')).toBeInTheDocument()
      await open(4)
      expect(within(dialog()).getByTestId('score-input')).toHaveValue('15')
    })

    it('shows no «grade is kept» note when there is no saved grade', async () => {
      mount()
      await screen.findByTestId('row-1')
      await open(1)

      await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
      expect(within(dialog()).queryByTestId('grade-kept-note')).not.toBeInTheDocument()
      expect(within(dialog()).queryByTestId('grade-not-cleared-hint')).not.toBeInTheDocument()
      expect(within(dialog()).getByText('يمكنك طلب إعادة التسليم دون درجة.')).toBeInTheDocument()
    })
  })

  it('«حفظ والانتقال للتالي» opens the next submission only after the save succeeded', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)
    expect(within(dialog()).getByTestId('review-position')).toHaveTextContent('1 / 4')

    await userEvent.type(within(dialog()).getByTestId('score-input'), '12')
    await userEvent.click(within(dialog()).getByTestId('save-and-next'))

    await waitFor(() => expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument())
    expect(api.reviewInstructorSubmission).toHaveBeenCalledTimes(1)
    expect(within(dialog()).getByTestId('review-position')).toHaveTextContent('2 / 4')
  })

  it('stays on this submission, with its work intact and an Arabic error, when the save fails', async () => {
    api.reviewInstructorSubmission.mockRejectedValueOnce(new Error('boom'))
    mount()
    await screen.findByTestId('row-1')
    await open(1)

    await userEvent.type(within(dialog()).getByTestId('score-input'), '12')
    await userEvent.type(within(dialog()).getByTestId('feedback-input'), 'ملاحظة')
    await userEvent.click(within(dialog()).getByTestId('save-and-next'))

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('لم يُحفظ شيء')
    expect(within(dialog()).getByRole('heading', { name: 'سارة المنصوري' })).toBeInTheDocument()
    expect(within(dialog()).getByTestId('score-input')).toHaveValue('12')
    expect(within(dialog()).getByTestId('feedback-input')).toHaveValue('ملاحظة')
  })

  it('offers no «حفظ والانتقال للتالي» on the last submission of the results', async () => {
    mount()
    await screen.findByTestId('row-4')
    await open(4)

    expect(within(dialog()).queryByTestId('save-and-next')).not.toBeInTheDocument()
  })

  it('warns before closing, or moving to another submission, while a grade is unsaved', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)
    await userEvent.type(within(dialog()).getByTestId('feedback-input'), 'ملاحظة لم تُحفظ')
    expect(within(dialog()).getByText('لديك تغييرات لم تُحفظ.')).toBeInTheDocument()

    await userEvent.click(within(dialog()).getByRole('button', { name: 'إغلاق' }))
    const discard = await screen.findByText('تجاهل التغييرات؟')
    expect(discard).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'متابعة التحرير', hidden: true }))
    expect(screen.getByTestId('submission-review-dialog')).toBeInTheDocument()

    await userEvent.click(within(dialog()).getByRole('button', { name: 'التسليم التالي' }))
    expect(await screen.findByText('تجاهل التقييم غير المحفوظ؟')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'البقاء هنا', hidden: true }))
    expect(within(dialog()).getByRole('heading', { name: 'سارة المنصوري' })).toBeInTheDocument()

    await userEvent.click(within(dialog()).getByRole('button', { name: 'التسليم التالي' }))
    await userEvent.click(await screen.findByRole('button', { name: 'تجاهل وانتقال', hidden: true }))
    await waitFor(() => expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument())
  })
})

describe('a request to resubmit and the grade', () => {
  /**
   * A server that follows the backend's rule (InstructorSubmissionController::review): no score in the request keeps
   * the stored score as it is; an explicit score replaces it. The list and the reopened window read from it.
   */
  function useServer() {
    const store = new Map(ROWS.map((r) => [r.id, { ...r }]))
    const detail = (id: number) => ({ ...detailOf(store.get(id)!), score: store.get(id)!.score, status: store.get(id)!.status }) as SubmissionDetail
    api.fetchInstructorSubmissionsQueue.mockImplementation(async () => ({ rows: [...store.values()], total: store.size, truncated: false }))
    api.fetchSubmissionDetail.mockImplementation(async (id: number) => detail(id))
    api.reviewInstructorSubmission.mockImplementation(async (id: number, p: { score?: number; status: string; feedback?: string }) => {
      const row = store.get(id)!
      store.set(id, { ...row, status: p.status === 'needs_revision' ? 'needs_revision' : 'reviewed', score: 'score' in p && p.score != null ? p.score : row.score })

      return detail(id)
    })

    return store
  }

  async function closeAndReopen(row: number) {
    await userEvent.click(within(dialog()).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(screen.queryByTestId('submission-review-dialog')).not.toBeInTheDocument(), { timeout: 5000 })
    await open(row)
  }

  it('a blank grade with «إعادة التسليم» stays ungraded after saving and reopening the submission', async () => {
    const store = useServer()
    mount()
    await screen.findByTestId('row-2')
    await open(2)

    expect(within(dialog()).getByTestId('score-input')).toHaveValue('')
    await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
    expect(within(dialog()).getByText('يمكنك طلب إعادة التسليم دون درجة.')).toBeInTheDocument()
    await userEvent.click(within(dialog()).getByTestId('save-review'))
    await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(2, { feedback: undefined, status: 'needs_revision' }))
    expect(store.get(2)!.score).toBeNull()

    // the list still says «لم يُقيَّم», never «0 / 20»
    await waitFor(() => expect(within(screen.getByTestId('row-2')).getByText('لم يُقيَّم')).toBeInTheDocument())
    expect(within(screen.getByTestId('row-2')).queryByText('0 / 20')).not.toBeInTheDocument()

    // reopened: the box is empty, no saved grade is announced, and the request is remembered
    await closeAndReopen(2)
    expect(within(dialog()).getByTestId('score-input')).toHaveValue('')
    expect(within(dialog()).queryByText(/الدرجة المحفوظة/)).not.toBeInTheDocument()
    expect(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' })).toBeChecked()
  })

  it('an explicit 0 with «إعادة التسليم» is a real grade: «0 / 20» in the list and 0 when reopened', async () => {
    const store = useServer()
    mount()
    await screen.findByTestId('row-2')
    await open(2)

    await userEvent.type(within(dialog()).getByTestId('score-input'), '0')
    await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
    await userEvent.click(within(dialog()).getByTestId('save-review'))
    await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(2, { score: 0, feedback: undefined, status: 'needs_revision' }))
    expect(store.get(2)!.score).toBe(0)

    await waitFor(() => expect(within(screen.getByTestId('row-2')).getByText('0 / 20')).toBeInTheDocument())
    expect(within(screen.getByTestId('row-2')).queryByText('لم يُقيَّم')).not.toBeInTheDocument()

    await closeAndReopen(2)
    expect(within(dialog()).getByTestId('score-input')).toHaveValue('0')
    expect(within(dialog()).getByText('0 / 20')).toBeInTheDocument() // «الدرجة المحفوظة: 0 / 20»
  })

  it('a grade saved earlier is kept by a request to resubmit, even if the box is cleared (the server keeps it)', async () => {
    const store = useServer()
    mount()
    await screen.findByTestId('row-4')
    await open(4)

    expect(within(dialog()).getByTestId('score-input')).toHaveValue('15')
    await userEvent.clear(within(dialog()).getByTestId('score-input'))
    await userEvent.click(within(dialog()).getByRole('radio', { name: 'إعادة التسليم' }))
    await userEvent.click(within(dialog()).getByTestId('save-review'))
    // a cleared box sends no score at all, so it cannot erase the stored 15 …
    await waitFor(() => expect(api.reviewInstructorSubmission).toHaveBeenLastCalledWith(4, { feedback: undefined, status: 'needs_revision' }))
    expect(store.get(4)!.score).toBe(15)

    // … and the list and the reopened window show it again
    await waitFor(() => expect(within(screen.getByTestId('row-4')).getByText('15 / 100')).toBeInTheDocument())
    await closeAndReopen(4)
    expect(within(dialog()).getByTestId('score-input')).toHaveValue('15')
  })
})

describe('the file preview', () => {
  it('opens the first showable file by itself: a PDF in the viewer, never forced to download', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)

    const frame = await screen.findByTestId('preview-pdf')
    expect(frame).toHaveAttribute('src', expect.stringMatching(/^blob:/))
    expect(files.fetchAttachmentBlob).toHaveBeenCalledWith('/api/submissions/1/files/1/preview', expect.anything())
    expect(files.downloadAssignmentAttachment).not.toHaveBeenCalled()
    expect(within(dialog()).getByText('تقرير.pdf', { selector: 'p' })).toBeInTheDocument()
  })

  it('shows an image, and a text file as plain text (markup is shown, never interpreted)', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)
    await userEvent.click(within(dialog()).getByRole('button', { name: /لقطة\.png/ }))
    expect(await screen.findByTestId('preview-image')).toHaveAttribute('src', expect.stringMatching(/^blob:/))
    expect(screen.queryByTestId('preview-pdf')).not.toBeInTheDocument()

    await userEvent.click(within(dialog()).getByRole('button', { name: 'التسليم التالي' }))
    await waitFor(() => expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument())
  })

  it('says «المعاينة غير متاحة لهذا النوع» for a .rar, with the download, and never requests the bytes', async () => {
    mount()
    await screen.findByTestId('row-2')
    await open(2)

    expect(await screen.findByTestId('preview-unsupported')).toHaveTextContent('المعاينة غير متاحة لهذا النوع')
    expect(within(dialog()).getByRole('button', { name: 'تنزيل' })).toBeInTheDocument()
    expect(files.fetchAttachmentBlob).not.toHaveBeenCalled()
    await userEvent.click(within(dialog()).getByRole('button', { name: 'تنزيل' }))
    expect(files.downloadAssignmentAttachment).toHaveBeenCalledWith(expect.objectContaining({ name: 'project.rar' }))
  })

  it('shows text without interpreting it', async () => {
    mount()
    await screen.findByTestId('row-3')
    await open(3)

    const text = await screen.findByTestId('preview-text')
    expect(text).toHaveTextContent('محتوى نصي <b>خام</b>')
    expect(text.querySelector('b')).toBeNull()
  })

  it('says there is nothing attached when the student sent no file', async () => {
    mount()
    await screen.findByTestId('row-4')
    await open(4)

    expect(within(dialog()).getByTestId('no-attachments')).toHaveTextContent('لم يرفق الطالب أي ملفات')
  })

  it('never leaves the previous submission\'s preview behind: the old file is released and the new one is shown', async () => {
    mount()
    await screen.findByTestId('row-1')
    await open(1)
    await screen.findByTestId('preview-pdf')
    const first = created[created.length - 1]!

    await userEvent.click(within(dialog()).getByRole('button', { name: 'التسليم التالي' }))
    await waitFor(() => expect(within(dialog()).getByRole('heading', { name: 'خالد الحربي' })).toBeInTheDocument())

    expect(screen.queryByTestId('preview-pdf')).not.toBeInTheDocument()
    expect(revoked).toContain(first)
    expect(await screen.findByTestId('preview-unsupported')).toBeInTheDocument()
  })

  it('tells each failure apart, in Arabic, and retries only where retrying can help', async () => {
    const { AttachmentPreviewError } = await vi.importActual<typeof import('@/api/assignmentAttachmentsApi')>('@/api/assignmentAttachmentsApi')
    const cases: Array<[ConstructorParameters<typeof AttachmentPreviewError>[0], string, boolean]> = [
      ['missing', 'الملف غير موجود أو حُذف', false],
      ['forbidden', 'لا تملك صلاحية فتح هذا الملف', false],
      ['session', 'انتهت صلاحية الجلسة أو الرابط', true],
      ['network', 'تعذّر تحميل الملف', true],
    ]
    for (const [failure, message, retry] of cases) {
      files.fetchAttachmentBlob.mockRejectedValueOnce(new AttachmentPreviewError(failure))
      const { unmount } = mount()
      await screen.findByTestId('row-1')
      await open(1)

      const error = await screen.findByTestId('preview-error')
      expect(error).toHaveTextContent(message)
      expect(within(error).queryByRole('button', { name: 'إعادة المحاولة' }) !== null).toBe(retry)
      unmount()
    }
  })

  it('retries after a failure and then shows the file', async () => {
    const { AttachmentPreviewError } = await vi.importActual<typeof import('@/api/assignmentAttachmentsApi')>('@/api/assignmentAttachmentsApi')
    files.fetchAttachmentBlob.mockRejectedValueOnce(new AttachmentPreviewError('network'))
    mount()
    await screen.findByTestId('row-1')
    await open(1)
    await screen.findByTestId('preview-error')

    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))
    })
    expect(await screen.findByTestId('preview-pdf')).toBeInTheDocument()
  })
})
