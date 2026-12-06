import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import ProgramEvaluationPage from '@/pages/public/ProgramEvaluationPage'
import apiClient from '@/api/axios'

/**
 * /evaluate#t=… — the token is read once from the fragment and removed from the address bar; the questions come from the API; every
 * required question must be answered; one response only; no name or email is asked.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

const TOKEN = 'T'.repeat(48)

const QUESTIONS = [
  { key: 'overall_rating', type: 'rating', label_ar: 'التقييم الكلي', required: true },
  { key: 'course_content_rating', type: 'rating', label_ar: 'محتوى الورشة', required: true },
  { key: 'instructor_rating', type: 'rating', label_ar: 'المدرب', required: true },
  { key: 'organization_rating', type: 'rating', label_ar: 'التنظيم والإدارة', required: true },
  { key: 'difficulty_level', type: 'choice', label_ar: 'مستوى الصعوبة', required: true, options: ['سهل', 'متوسط', 'صعب'] },
  { key: 'what_did_you_like', type: 'text', label_ar: 'ما الذي أعجبك؟', required: true },
  { key: 'what_can_be_improved', type: 'text', label_ar: 'ما الذي يمكن تحسينه؟', required: true },
  { key: 'would_recommend', type: 'boolean', label_ar: 'هل توصي بها لغيرك؟', required: true },
  { key: 'additional_notes', type: 'text', label_ar: 'ملاحظات إضافية', required: false },
]

const OPEN = { state: 'open', program: { title: 'ورشة التسويق', kind: 'workshop' }, questions: QUESTIONS }
const ok = (data: unknown, status = 200) => ({ status, data: { success: true, data } })
const failed = (status: number, data: unknown) => Object.assign(new Error('failed'), { response: { status, data } })

function open(hash = `#t=${TOKEN}`) {
  window.history.replaceState(null, '', `/evaluate${hash}`)

  return render(<MemoryRouter><ProgramEvaluationPage /></MemoryRouter>)
}

async function answerEverything() {
  for (const k of ['overall_rating', 'course_content_rating', 'instructor_rating', 'organization_rating']) {
    await userEvent.click(screen.getByTestId(`evaluation-q-${k}-4`))
  }
  await userEvent.click(screen.getByTestId('evaluation-q-difficulty_level-متوسط'))
  await userEvent.type(screen.getByTestId('evaluation-q-what_did_you_like'), 'التطبيق العملي')
  await userEvent.type(screen.getByTestId('evaluation-q-what_can_be_improved'), 'وقت أطول')
  await userEvent.click(screen.getByTestId('evaluation-q-would_recommend-yes'))
}

beforeEach(() => post.mockReset())

describe('/evaluate', () => {
  it('reads the token from the fragment, cleans the address bar, inspects it in the BODY, and renders the API questions in Arabic RTL', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    open()

    const form = await screen.findByTestId('evaluation-form')
    expect(window.location.hash).toBe('')
    expect(post).toHaveBeenCalledWith('/program-evaluations/inspect', { token: TOKEN }, expect.anything())
    expect(post.mock.calls.every(([url]) => !String(url).includes(TOKEN))).toBe(true)
    expect(form.closest('[dir="rtl"]')).not.toBeNull()
    expect(screen.getByTestId('evaluation-program')).toHaveTextContent('ورشة التسويق')
    // 4 star rows (5 stars each), 3 difficulty buttons, 2 required + 1 optional text areas, yes / no
    for (const k of ['overall_rating', 'course_content_rating', 'instructor_rating', 'organization_rating']) {
      expect(within(screen.getByTestId(`evaluation-q-${k}`)).getAllByRole('radio')).toHaveLength(5)
    }
    expect(within(screen.getByTestId('evaluation-q-difficulty_level')).getAllByRole('radio').map((b) => b.textContent)).toEqual(['سهل', 'متوسط', 'صعب'])
    expect(screen.getAllByRole('textbox')).toHaveLength(3)
    expect(screen.getByTestId('evaluation-q-would_recommend-yes')).toHaveTextContent('نعم')
    expect(screen.getByTestId('evaluation-q-would_recommend-no')).toHaveTextContent('لا')
    // no identity fields: the link already says who the participant is
    expect(form.querySelector('input[type="email"], input[name*="name"], input[name*="email"]')).toBeNull()
    expect(screen.getByTestId('evaluation-q-additional_notes-wrap')).toHaveTextContent('اختياري')
  })

  it('labels the stars ضعيف / مقبول / جيد / جيد جداً / ممتاز', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    open(`#t=${'A'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')

    const labels = ['ضعيف', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز']
    for (const [i, label] of labels.entries()) {
      await userEvent.click(screen.getByTestId(`evaluation-q-overall_rating-${i + 1}`))
      expect(screen.getByTestId('evaluation-q-overall_rating-text')).toHaveTextContent(label)
      expect(screen.getByTestId(`evaluation-q-overall_rating-${i + 1}`)).toHaveAttribute('aria-checked', 'true')
    }
  })

  it('does not submit until every required question is answered, and lists what is missing', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    open(`#t=${'B'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')

    // no star is pre-selected: a rating is a real choice
    expect(screen.getByTestId('evaluation-q-overall_rating-text')).toHaveTextContent('اختر تقييمك')
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    const summary = await screen.findByTestId('evaluation-summary')
    expect(summary).toHaveTextContent('التقييم الكلي')
    expect(summary).toHaveTextContent('مستوى الصعوبة')
    expect(summary).toHaveTextContent('ما الذي أعجبك؟')
    expect(summary).toHaveTextContent('هل توصي بها لغيرك؟')
    expect(summary).not.toHaveTextContent('ملاحظات إضافية')
    expect(post).toHaveBeenCalledTimes(1) // only the inspect call

    // whitespace is not an answer
    await userEvent.type(screen.getByTestId('evaluation-q-what_did_you_like'), '   ')
    await userEvent.click(screen.getByTestId('evaluation-submit'))
    expect(screen.getByTestId('evaluation-summary')).toHaveTextContent('ما الذي أعجبك؟')
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('submits the answers once and shows the thank-you state; the optional note is left out when empty', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    let finish!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finish = res }))
    open(`#t=${'C'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()

    await userEvent.dblClick(screen.getByTestId('evaluation-submit'))
    expect(post).toHaveBeenCalledTimes(2)
    expect(post).toHaveBeenLastCalledWith(
      '/program-evaluations/submit',
      {
        token: 'C'.repeat(48),
        answers: {
          overall_rating: 4,
          course_content_rating: 4,
          instructor_rating: 4,
          organization_rating: 4,
          difficulty_level: 'متوسط',
          what_did_you_like: 'التطبيق العملي',
          what_can_be_improved: 'وقت أطول',
          would_recommend: true,
        },
      },
      expect.anything(),
    )

    finish(ok({}, 201))
    expect(await screen.findByTestId('evaluation-done')).toHaveTextContent('شكرًا لك')
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
  })

  it('«لا» is a real answer for the yes/no question, and the optional note is sent when written', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockResolvedValueOnce(ok({}, 201))
    open(`#t=${'D'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-q-would_recommend-no'))
    await userEvent.type(screen.getByTestId('evaluation-q-additional_notes'), 'شكرًا')
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    const body = post.mock.calls[1][1] as { answers: Record<string, unknown> }
    expect(body.answers.would_recommend).toBe(false)
    expect(body.answers.additional_notes).toBe('شكرًا')
  })

  it.each([
    ['answered', 'وصلنا تقييمك من قبل'],
    ['expired', 'انتهت صلاحية رابط التقييم'],
    ['invalid', 'رابط التقييم غير صحيح'],
  ])('a %s link is told apart in Arabic and shows no form', async (state, text) => {
    post.mockResolvedValueOnce(ok({ state }))
    open(`#t=${'E'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', state)
    expect(box).toHaveTextContent(text)
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
  })

  it('«unavailable» (program cancelled / no longer published): a clear screen, no form, no resubmission', async () => {
    post.mockResolvedValueOnce(ok({ state: 'unavailable', program: { title: 'ورشة التسويق', kind: 'workshop' }, questions: QUESTIONS }))
    open(`#t=${'U'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'unavailable')
    expect(box).toHaveTextContent('هذا التقييم لم يعد متاحًا لأن البرنامج أُلغي أو لم يعد منشورًا')
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-submit')).not.toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('«unavailable» also arrives as a 410 body', async () => {
    post.mockRejectedValueOnce(failed(410, { success: false, data: { state: 'unavailable' } }))
    open(`#t=${'V'.repeat(48)}`)

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'unavailable')
  })

  it('a submit answered «unavailable» closes the form', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockRejectedValueOnce(failed(410, { message: 'closed', code: 'unavailable' }))
    open(`#t=${'W'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'unavailable')
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
  })

  it('«not_eligible» on opening: a clear «attended only» page, no form, no retry', async () => {
    post.mockResolvedValueOnce(ok({ state: 'not_eligible', program: { title: 'ورشة التسويق', kind: 'workshop' }, questions: QUESTIONS }))
    open(`#t=${'N'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'not_eligible')
    expect(box).toHaveTextContent('هذا التقييم متاح لمن حضر البرنامج فقط.')
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-retry')).not.toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('«not_eligible» also arrives as a 403 on opening', async () => {
    post.mockRejectedValueOnce(failed(403, { success: false, code: 'NOT_ELIGIBLE', message: 'x' }))
    open(`#t=${'M'.repeat(48)}`)

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'not_eligible')
    expect(screen.queryByTestId('evaluation-retry')).not.toBeInTheDocument()
  })

  it('a submit refused with 403 NOT_ELIGIBLE closes the form on the same page, with no retry loop', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockRejectedValueOnce(failed(403, { success: false, code: 'NOT_ELIGIBLE', message: 'Forbidden' }))
    open(`#t=${'L'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'not_eligible')
    expect(box).toHaveTextContent('هذا التقييم متاح لمن حضر البرنامج فقط.')
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-retry')).not.toBeInTheDocument()
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('a state this client does not know degrades to the invalid screen, never a blank page', async () => {
    post.mockResolvedValueOnce(ok({ state: 'archived_by_future_server', program: null, questions: [] }))
    open(`#t=${'X'.repeat(48)}`)

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'invalid')
  })

  it('an evaluation link stays usable after the program ended (state open)', async () => {
    post.mockResolvedValueOnce(ok({ ...OPEN, program: { title: 'ورشة انتهت', kind: 'workshop' } }))
    open(`#t=${'Y'.repeat(48)}`)

    expect(await screen.findByTestId('evaluation-form')).toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-unusable')).not.toBeInTheDocument()
  })

  it('an unusable link answered with 410 is shown by its state, not as an error', async () => {
    post.mockRejectedValueOnce(failed(410, { success: false, data: { state: 'expired' } }))
    open(`#t=${'F'.repeat(48)}`)

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'expired')
  })

  it('a server failure is an error message, not an invalid-link verdict', async () => {
    post.mockRejectedValueOnce(failed(500, { message: 'boom' }))
    open(`#t=${'G'.repeat(48)}`)

    expect(await screen.findByTestId('evaluation-error')).toBeInTheDocument()
  })

  it('a response that races in elsewhere turns the page into the «already answered» state', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockRejectedValueOnce(failed(409, { message: 'answered', code: 'answered' }))
    open(`#t=${'H'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'answered')
  })

  it('a rejected field from the server is shown on that question and the form stays', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockRejectedValueOnce(failed(422, { message: 'x', errors: { 'answers.what_did_you_like': ['النص قصير جدًا.'] } }))
    open(`#t=${'I'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    expect(await screen.findByTestId('evaluation-submit-error')).toHaveTextContent('النص قصير جدًا.')
    expect(screen.getByTestId('evaluation-form')).toBeInTheDocument()
    expect(within(screen.getByTestId('evaluation-q-what_did_you_like-wrap')).getByRole('alert')).toHaveTextContent('النص قصير جدًا.')
  })

  it('a missing token is an invalid link without calling the server', async () => {
    window.history.replaceState(null, '', '/evaluate')
    vi.resetModules()
    const { default: Fresh } = await import('@/pages/public/ProgramEvaluationPage')
    render(<MemoryRouter><Fresh /></MemoryRouter>)

    expect(await screen.findByTestId('evaluation-unusable')).toHaveAttribute('data-status', 'invalid')
    expect(post).not.toHaveBeenCalled()
  })
})

describe('/evaluate: the token across retries, leaving and races', () => {
  const STORAGE_KEY = 'emc:program-evaluation-token'

  it('keeps the token out of the URL but in sessionStorage (this tab only), so «إعادة المحاولة» after a transient error works', async () => {
    post.mockRejectedValueOnce(failed(500, { message: 'boom' }))
    post.mockResolvedValueOnce(ok(OPEN))
    open(`#t=${'J'.repeat(48)}`)

    await screen.findByTestId('evaluation-error')
    expect(window.location.hash).toBe('')
    expect(window.location.href).not.toContain('J'.repeat(48))
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe('J'.repeat(48))
    await userEvent.click(screen.getByTestId('evaluation-retry'))

    expect(await screen.findByTestId('evaluation-form')).toBeInTheDocument()
    expect(post).toHaveBeenLastCalledWith('/program-evaluations/inspect', { token: 'J'.repeat(48) }, expect.anything())
  })

  it('a page reload (no fragment any more) still finds the token in sessionStorage', async () => {
    sessionStorage.setItem(STORAGE_KEY, 'K'.repeat(48))
    post.mockResolvedValueOnce(ok(OPEN))
    open('')

    expect(await screen.findByTestId('evaluation-form')).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/program-evaluations/inspect', { token: 'K'.repeat(48) }, expect.anything())
  })

  it('forgets the token when the page is left', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    const { unmount } = open(`#t=${'L'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe('L'.repeat(48))

    unmount()
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('a slower, older inspection can never overwrite the answer for a newer link', async () => {
    let finishOld!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finishOld = res }))
    post.mockResolvedValueOnce(ok(OPEN))
    open(`#t=${'M'.repeat(48)}`)

    window.history.replaceState(null, '', `/evaluate#t=${'N'.repeat(48)}`)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(await screen.findByTestId('evaluation-form')).toBeInTheDocument()

    finishOld(ok({ state: 'expired' }))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('evaluation-form')).toBeInTheDocument()
    expect(screen.queryByTestId('evaluation-unusable')).not.toBeInTheDocument()
  })
})

describe('/evaluate: paused, cancelled, expired and the shared-link refusal', () => {
  it.each([
    ['paused', ['التقييم متوقف مؤقتًا.', 'سيعمل الرابط نفسه عند إعادة فتحه.']],
    ['cancelled', ['أُلغي هذا التقييم ولم يعد يقبل إجابات.']],
  ])('inspect «%s» shows its own clear page and no form', async (state, texts) => {
    post.mockResolvedValueOnce(ok({ state }))
    open(`#t=${'P'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', state)
    for (const text of texts) expect(box).toHaveTextContent(text)
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
  })

  it('expired with `expired_at` shows the date in Amsterdam time', async () => {
    post.mockResolvedValueOnce(ok({ state: 'expired', expired_at: '2026-12-08T09:00:00Z' }))
    open(`#t=${'Q'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveTextContent('انتهت صلاحية رابط التقييم')
    expect(screen.getByTestId('evaluation-expired-at')).toHaveTextContent('08/12/2026 10:00')
    expect(screen.getByTestId('evaluation-expired-at')).toHaveTextContent('بتوقيت هولندا')
  })

  it('a 403 NOT_INVITEE on opening is the «another account» page, not «not eligible»', async () => {
    post.mockRejectedValueOnce(failed(403, { success: false, code: 'NOT_INVITEE', message: 'x' }))
    open(`#t=${'R'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'not_invitee')
    expect(box).toHaveTextContent('هذا الرابط مرسل إلى حساب آخر. سجّل الدخول بالحساب الذي وصلته الدعوة.')
  })

  it.each([
    [409, 'EVALUATION_PAUSED', 'paused', 'التقييم متوقف مؤقتًا.'],
    [409, 'EVALUATION_CANCELLED', 'cancelled', 'أُلغي هذا التقييم ولم يعد يقبل إجابات.'],
    [410, 'EVALUATION_EXPIRED', 'expired', 'انتهت صلاحية رابط التقييم'],
    [403, 'NOT_INVITEE', 'not_invitee', 'هذا الرابط مرسل إلى حساب آخر.'],
    [401, null, 'signin_required', 'سجّل الدخول لتقييم البرنامج'],
  ])('a submit refused %s %s closes the form with the same message', async (status, code, state, text) => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockRejectedValueOnce(failed(status, code ? { success: false, code, message: 'x' } : { message: 'Unauthenticated.' }))
    open(`#t=${'S'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', state)
    expect(box).toHaveTextContent(text)
    expect(screen.queryByTestId('evaluation-form')).not.toBeInTheDocument()
  })

  it('a preview refused on opening says it cannot SEND, not that it cannot open', async () => {
    post.mockRejectedValueOnce(failed(403, { success: false, code: 'IMPERSONATION_READ_ONLY', message: 'x' }))
    open(`#t=${'O'.repeat(48)}`)

    const box = await screen.findByTestId('evaluation-unusable')
    expect(box).toHaveAttribute('data-status', 'read_only')
    expect(box).toHaveTextContent('لا يمكن إرساله نيابةً عنه')
    expect(box).not.toHaveTextContent('لا يمكن فتح')
  })

  it('a preview session (IMPERSONATION_READ_ONLY) keeps the form with a clear message', async () => {
    post.mockResolvedValueOnce(ok(OPEN))
    post.mockRejectedValueOnce(failed(403, { success: false, code: 'IMPERSONATION_READ_ONLY', message: 'x' }))
    open(`#t=${'Z'.repeat(48)}`)
    await screen.findByTestId('evaluation-form')
    await answerEverything()
    await userEvent.click(screen.getByTestId('evaluation-submit'))

    expect(await screen.findByTestId('evaluation-submit-error')).toHaveTextContent('أثناء المعاينة')
    expect(screen.getByTestId('evaluation-form')).toBeInTheDocument()
  })
})
