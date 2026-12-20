import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AxiosError, type AxiosResponseHeaders } from 'axios'
import AmbassadorApply from '@/pages/AmbassadorApply'
import { STEP_LABEL } from '@/lib/ambassadorApply/formModel'

const { submit, toastError, toastMessage, LONG } = vi.hoisted(() => ({
  submit: vi.fn(),
  toastError: vi.fn(),
  toastMessage: vi.fn(),
  LONG: 'أرغب في الانضمام إلى برنامج السفراء لأنني أؤمن بأهمية التحول الرقمي في جامعتي ومجتمعي.',
}))

// The form starts filled with valid answers, so a test can walk straight to «المراجعة والإرسال».
vi.mock('@/api/ambassadorApplicationApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/ambassadorApplicationApi')>()
  return {
    ...actual,
    submitAmbassadorApplication: (...args: unknown[]) => submit(...args),
    defaultAmbassadorForm: {
      ...actual.defaultAmbassadorForm,
      full_name: 'سارة محمد',
      email: 'sara@example.com',
      mobile_phone: '+967 781681290',
      nationality: 'يمنية',
      gender: 'female',
      country: 'اليمن',
      city: 'صنعاء',
      university_name: 'جامعة صنعاء',
      faculty: 'الحاسب',
      major: 'علوم الحاسب',
      study_year: 'السنة الثالثة',
      motivation_why: LONG,
      contribution_what: LONG,
      expected_gain: 'مهارات وخبرات وعلاقات جديدة',
      social_instagram: '@sara',
      interests: ['الذكاء الاصطناعي'],
      skills: ['Python'],
      weekly_hours_available: '5',
      cv_file: new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' }),
      agree_terms: true,
    },
  }
})

vi.mock('@/api/imageUploadSpecsApi', async () => {
  const { STATIC_IMAGE_UPLOAD_SPECS } = await import('@/utils/imageUploadSpecs')
  return { useImageUploadSpec: (kind: keyof typeof STATIC_IMAGE_UPLOAD_SPECS) => STATIC_IMAGE_UPLOAD_SPECS[kind] }
})

vi.mock('@/lib/toast', () => ({
  default: { error: (...a: unknown[]) => toastError(...a), success: vi.fn(), warning: vi.fn(), message: (...a: unknown[]) => toastMessage(...a) },
  errorToast: vi.fn(),
}))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/components/PageHeader', () => ({ default: ({ title }: { title: string }) => <header>{title}</header> }))

function laravel(status: number, data: unknown, headers: Record<string, string> = {}) {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: headers as unknown as AxiosResponseHeaders,
    config: {} as never,
  })
}

async function stepHeading(step: number) {
  return screen.findByRole('heading', { level: 3, name: STEP_LABEL[step] }, { timeout: 3000 })
}

async function walkToReview() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <AmbassadorApply />
    </MemoryRouter>,
  )
  for (let step = 1; step < 11; step++) {
    await stepHeading(step)
    await user.click(screen.getByRole('button', { name: /التالي/ }))
  }
  await stepHeading(11)
  return user
}

beforeEach(() => {
  // jsdom has no layout: scrolling is a no-op here
  Element.prototype.scrollIntoView = vi.fn()
  submit.mockReset()
  toastError.mockReset()
  toastMessage.mockReset()
})

describe('AmbassadorApply: a failed send leads to the step and field', () => {
  it('a 422 about a step-1 field raised on step 11 opens step 1, shows the error and focuses the field', async () => {
    const user = await walkToReview()
    submit.mockRejectedValueOnce(laravel(422, {
      success: false,
      message: 'Validation failed.',
      errors: {
        mobile_phone: ['The mobile phone field format is invalid.'],
        cv_file: ['The cv file failed to upload.'],
      },
    }))

    await user.click(screen.getByRole('button', { name: 'إرسال الطلب' }))

    await stepHeading(1)
    // the normalised phone was sent
    expect(submit.mock.calls[0][0].mobile_phone).toBe('+967781681290')
    expect(submit.mock.calls[0][0].social_instagram).toBe('https://instagram.com/sara')

    const summary = screen.getByRole('alert', { name: /يرجى تصحيح/ })
    expect(within(summary).getByText(/رقم الهاتف:/)).toBeInTheDocument()
    const phone = screen.getByRole('textbox', { name: /رقم الهاتف/ })
    expect(phone).toHaveAttribute('aria-invalid', 'true')
    expect(phone.getAttribute('aria-describedby')).toContain('mobile_phone-error')
    await waitFor(() => expect(document.activeElement).toBe(phone), { timeout: 3000 })

    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('«البيانات الشخصية»'), expect.anything())
    // the summary also lists the other step's error, as a button that opens that step
    const otherStep = within(summary).getByText(/الخطوة 10 «المستندات»/).closest('button')
    expect(otherStep).toHaveTextContent('السيرة الذاتية:')

    // the other step with an error is listed (the phone has no stepper)
    const pending = screen.getByRole('navigation', { name: 'خطوات تحتاج إلى تصحيح' })
    expect(within(pending).getByRole('button', { name: /المستندات/ })).toBeInTheDocument()

    // after fixing, «التالي» goes to the next step with an error, then back to review
    await user.clear(phone)
    await user.type(phone, '+967781681290')
    await user.click(screen.getByRole('button', { name: /التالي/ }))
    await stepHeading(10)
    expect(screen.getByRole('alert', { name: /يرجى تصحيح/ })).toHaveTextContent('السيرة الذاتية:')
    await user.click(screen.getByRole('button', { name: /التالي/ }))
    await stepHeading(11)
  }, 30_000)

  it('429 keeps the review step, explains the wait and holds the send button', async () => {
    const user = await walkToReview()
    submit.mockRejectedValueOnce(laravel(429, { message: 'Too Many Attempts.' }, { 'retry-after': '30' }))

    await user.click(screen.getByRole('button', { name: 'إرسال الطلب' }))

    const banner = await screen.findByText('لم يُرسل الطلب')
    expect(banner.closest('[role="alert"]')).toHaveTextContent('30 ثانية')
    expect(screen.getByRole('heading', { level: 3, name: STEP_LABEL[11] })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /أعد المحاولة بعد/ })).toBeDisabled()
    // the banner carries the details: the toast is short-lived
    expect(toastError).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ duration: 4000 }))
  }, 30_000)

  it('on a phone the toast goes to the bottom so it does not cover the summary', async () => {
    const realMatchMedia = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as typeof window.matchMedia
    try {
      const user = await walkToReview()
      submit.mockRejectedValueOnce(laravel(422, { errors: { city: ['The city field is required.'] } }))
      await user.click(screen.getByRole('button', { name: 'إرسال الطلب' }))
      await stepHeading(1)
      expect(toastError).toHaveBeenLastCalledWith(
        expect.stringContaining('«البيانات الشخصية»'),
        { duration: 4000, position: 'bottom-center' },
      )
    } finally {
      window.matchMedia = realMatchMedia
    }
  }, 30_000)

  it('413 opens the documents step and focuses the summary at once (no wait for a missing field)', async () => {
    const user = await walkToReview()
    submit.mockRejectedValueOnce(laravel(413, '<html>Request Entity Too Large</html>'))

    await user.click(screen.getByRole('button', { name: 'إرسال الطلب' }))

    await stepHeading(10)
    const summary = screen.getByRole('alert', { name: /يرجى تصحيح/ })
    expect(summary).toHaveTextContent('المرفقات:')
    // the fallback after the retries would take ~1.5 s; the summary is the anchor for «files_total»
    await waitFor(() => expect(document.activeElement).toBe(summary), { timeout: 700 })
  }, 30_000)

  it('409 (already received) is a neutral notice, not «لم يُرسل الطلب»', async () => {
    const user = await walkToReview()
    submit.mockRejectedValueOnce(laravel(409, { data: { reference_number: 'AMB-2026-0042' } }))

    await user.click(screen.getByRole('button', { name: 'إرسال الطلب' }))

    const notice = await screen.findByRole('status')
    expect(notice).toHaveTextContent('طلبك وصلنا سابقًا')
    expect(notice).toHaveTextContent('AMB-2026-0042')
    expect(screen.queryByText('لم يُرسل الطلب')).not.toBeInTheDocument()
    expect(toastMessage).toHaveBeenCalledWith(expect.stringContaining('تحقّق من بريدك'), expect.anything())
    expect(toastError).not.toHaveBeenCalled()
  }, 30_000)

  it('a network error keeps everything and says to check the connection', async () => {
    const user = await walkToReview()
    submit.mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))

    await user.click(screen.getByRole('button', { name: 'إرسال الطلب' }))

    // it may have arrived: not «لم يُرسل», and resending is safe
    const banner = await screen.findByText('لم يكتمل الإرسال')
    expect(banner.closest('[role="alert"]')).toHaveTextContent('اتصالك بالإنترنت')
    expect(screen.getByRole('button', { name: 'إرسال الطلب' })).toBeEnabled()
  }, 30_000)
})
