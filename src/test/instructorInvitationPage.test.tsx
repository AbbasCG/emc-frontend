import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import InstructorInvitation from '@/pages/InstructorInvitation'
import apiClient from '@/api/axios'
import { detectBrowserTimezone } from '@/utils/userTimezone'

/**
 * The public page behind the link in the instructor invitation message: the token is read from the URL fragment (and removed from the
 * address bar), every unusable state is told apart, the instructor completes the profile + password once, and the page never keeps the
 * token or the password after the link is spent.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
// the shared registration consent reads its wording through i18n; the keys are enough here
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey, components }: { i18nKey: string; components?: Record<string, React.ReactElement> }) => (
    <>
      {i18nKey}
      {components ? Object.entries(components).map(([name, el]) => <span key={name}>{el}</span>) : null}
    </>
  ),
}))
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

const TOKEN = 'A'.repeat(64)

function open(hash = `#t=${TOKEN}`) {
  window.history.replaceState(null, '', `/instructor-invitation${hash}`)

  return render(<MemoryRouter><InstructorInvitation /></MemoryRouter>)
}

const ok = (data: unknown) => ({ data: { success: true, data } })
const failed = (status: number, data: unknown) => Object.assign(new Error('failed'), { response: { status, data } })
const VALID = { state: 'valid', course_title: 'التسويق الرقمي', email_masked: 'd***@emc.test', expires_at: '2026-12-06T10:00:00Z', required_fields: [] as string[] }

async function tickConsent() {
  await userEvent.click(screen.getByTestId('consent-accept-terms'))
  await userEvent.click(screen.getByTestId('consent-age-confirmed'))
}

/** The country list is a searchable react-select: type part of the English name and take the first match. */
async function pickCountry(query = 'Yemen') {
  const input = screen.getByLabelText('اختر الدولة')
  await userEvent.click(input)
  await userEvent.type(input, `${query}{Enter}`)
}

async function fillLocation() {
  await pickCountry()
  await userEvent.type(screen.getByTestId('invitation-city'), 'عدن')
}

async function fillProfile(extra?: Record<string, string>, consent = true) {
  await userEvent.type(screen.getByTestId('invitation-name'), 'سارة المدربة')
  await userEvent.type(screen.getByTestId('invitation-title'), 'التسويق الرقمي')
  await userEvent.type(screen.getByTestId('invitation-bio'), 'خبرة عشر سنوات في التسويق.')
  for (const [k, v] of Object.entries(extra ?? {})) await userEvent.type(screen.getByTestId(`invitation-extra-${k}`), v)
  await fillLocation()
  await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
  await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
  if (consent) await tickConsent()
}

beforeEach(() => {
  post.mockReset()
})

describe('/instructor-invitation', () => {
  it('reads the token from the fragment, removes it from the address bar, shows the course and a MASKED email, and never puts the token in a URL', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    open()

    const form = await screen.findByTestId('invitation-form')
    expect(screen.getByTestId('invitation-course')).toHaveTextContent('التسويق الرقمي')
    expect(screen.getByTestId('invitation-email')).toHaveTextContent('d***@emc.test')
    expect(form).not.toHaveTextContent('demo.instructor@emc.test')
    expect(window.location.hash).toBe('')
    expect(post).toHaveBeenCalledWith('/instructor-invitations/inspect', { token: TOKEN }, expect.anything())
    expect(post.mock.calls.every(([url]) => !String(url).includes(TOKEN))).toBe(true)
    // the page is Arabic RTL
    expect(form.closest('[dir="rtl"]')).not.toBeNull()
  })

  it.each([
    ['expired', 'انتهت صلاحية رابط الدعوة'],
    ['used', 'استُخدم هذا الرابط من قبل'],
    ['cancelled', 'أُلغيت هذه الدعوة'],
    ['unavailable', 'الدعوة غير متاحة'],
    ['needs_review', 'دعوتك قيد المراجعة'],
  ])('tells a %s link apart in Arabic and offers no form', async (state, text) => {
    post.mockResolvedValueOnce(ok({ state }))
    open(`#t=${'B'.repeat(64)}`)

    const box = await screen.findByTestId('invitation-unusable')
    expect(box).toHaveAttribute('data-status', state)
    expect(box).toHaveTextContent(text)
    expect(screen.queryByTestId('invitation-form')).not.toBeInTheDocument()
  })

  it('an unusable link answered with 410 is shown by its state, not as an error', async () => {
    post.mockRejectedValueOnce(failed(410, { success: false, data: { state: 'expired' } }))
    open(`#t=${'G'.repeat(64)}`)

    expect(await screen.findByTestId('invitation-unusable')).toHaveAttribute('data-status', 'expired')
  })

  it('a missing token is an unavailable link without calling the server', async () => {
    window.history.replaceState(null, '', '/instructor-invitation')
    vi.resetModules()
    const { default: Fresh } = await import('@/pages/InstructorInvitation')
    render(<MemoryRouter><Fresh /></MemoryRouter>)

    expect(await screen.findByTestId('invitation-unusable')).toHaveAttribute('data-status', 'unavailable')
    expect(post).not.toHaveBeenCalled()
  })

  it('keeps the button off until profile and password are complete, then completes the invitation ONCE with a multipart body', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    let finish!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finish = res }))
    open(`#t=${'C'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    // the button is never silently dead
    const submit = screen.getByTestId('invitation-submit')
    expect(submit).toBeEnabled()
    await userEvent.type(screen.getByTestId('invitation-name'), 'سارة المدربة')
    await userEvent.type(screen.getByTestId('invitation-title'), 'التسويق الرقمي')
    await userEvent.type(screen.getByTestId('invitation-bio'), 'خبرة عشر سنوات في التسويق.')
    await fillLocation()
    await userEvent.type(screen.getByTestId('invitation-password'), 'short')
    await userEvent.click(submit)
    expect(screen.getByTestId('invitation-summary')).toHaveTextContent('كلمة المرور: 8 أحرف على الأقل.')
    await userEvent.clear(screen.getByTestId('invitation-password'))
    await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-8')
    await userEvent.tab()
    expect(await screen.findByText('كلمتا المرور غير متطابقتين.')).toBeInTheDocument()
    await userEvent.clear(screen.getByTestId('invitation-confirmation'))
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
    // everything is filled but the two confirmations: pressing says so, sends nothing, and the list follows each fix
    await userEvent.click(submit)
    expect(screen.getByTestId('invitation-summary')).toHaveTextContent('الشروط وسياسة الخصوصية')
    expect(screen.getByTestId('invitation-summary')).toHaveTextContent('تأكيد العمر')
    expect(post.mock.calls.filter(([url]) => url === '/instructor-invitations/accept')).toHaveLength(0)
    await userEvent.click(screen.getByTestId('consent-accept-terms'))
    expect(screen.getByTestId('invitation-summary')).not.toHaveTextContent('الشروط وسياسة الخصوصية')
    await userEvent.click(screen.getByTestId('consent-age-confirmed'))
    expect(screen.queryByTestId('invitation-summary')).not.toBeInTheDocument()

    const photo = new File([new Uint8Array(32)], 'me.webp', { type: 'image/webp' })
    await userEvent.upload(screen.getByTestId('invitation-image').querySelector('input[type="file"]') as HTMLInputElement, photo)

    await userEvent.dblClick(submit)
    finish({ data: { success: true, message: 'تم', login_url: '/login' } })

    const done = await screen.findByTestId('invitation-done')
    expect(done).toHaveTextContent('اكتمل ملفك التدريبي')
    expect(done).toHaveTextContent('التسويق الرقمي')
    expect(screen.getByTestId('invitation-login')).toHaveTextContent('تسجيل الدخول')
    expect(screen.getByTestId('invitation-login')).toHaveAttribute('href', '/login')

    const accepts = post.mock.calls.filter(([url]) => url === '/instructor-invitations/accept')
    expect(accepts).toHaveLength(1)
    const body = accepts[0][1] as FormData
    expect(body.get('token')).toBe('C'.repeat(64))
    expect(body.get('name')).toBe('سارة المدربة')
    expect(body.get('title')).toBe('التسويق الرقمي')
    expect(body.get('bio')).toBe('خبرة عشر سنوات في التسويق.')
    expect(body.get('password')).toBe('Str0ng-Pass-9')
    expect(body.get('password_confirmation')).toBe('Str0ng-Pass-9')
    expect(body.get('terms_accepted')).toBe('1')
    expect(body.get('age_confirmed')).toBe('1')
    expect(body.get('country_code')).toBe('YE')
    expect(body.get('city')).toBe('عدن')
    expect(body.get('timezone')).toBe(detectBrowserTimezone())
    expect((body.get('image') as File).name).toBe('me.webp')
    // the password and the token are not left in the page or the address bar
    expect(screen.queryByTestId('invitation-password')).not.toBeInTheDocument()
    expect(window.location.href).not.toContain('C'.repeat(64))
  })

  it('shows the public-visibility notice and the two UNTICKED confirmations with the terms and privacy links; the required_fields keys are not rendered as extra inputs', async () => {
    post.mockResolvedValueOnce(ok({ ...VALID, required_fields: ['terms_accepted', 'age_confirmed'] }))
    open(`#t=${'K'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    expect(screen.getByTestId('invitation-public-notice')).toHaveTextContent('اسمك وتخصصك ونبذتك وصورتك علنًا في صفحة المدربين')
    expect(screen.getByTestId('consent-accept-terms')).not.toBeChecked()
    expect(screen.getByTestId('consent-age-confirmed')).not.toBeChecked()
    const hrefs = Array.from(screen.getByTestId('registration-consent').querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/terms', '/privacy'])
    expect(screen.queryByTestId('invitation-extra-terms_accepted')).not.toBeInTheDocument()
    expect(screen.queryByTestId('invitation-extra-age_confirmed')).not.toBeInTheDocument()
  })

  it('without the confirmations nothing is sent, even with the form otherwise complete', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    open(`#t=${'L'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    await fillProfile(undefined, false)

    expect(screen.getByTestId('invitation-submit')).toBeEnabled()
    await userEvent.click(screen.getByTestId('invitation-submit'))
    expect(post.mock.calls.filter(([url]) => url === '/instructor-invitations/accept')).toHaveLength(0)
    // the missing confirmations are listed and the first of them takes focus
    expect(screen.getByTestId('invitation-summary')).toHaveTextContent('الشروط وسياسة الخصوصية')
    expect(screen.getByTestId('consent-accept-terms')).toHaveFocus()
  })

  it('a rejected confirmation shows under its checkbox', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockRejectedValueOnce(failed(422, { success: false, message: 'x', errors: { terms_accepted: ['يجب الموافقة على الشروط.'] } }))
    open(`#t=${'M'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    await screen.findByTestId('invitation-submit-error')
    expect(within(screen.getByTestId('registration-consent')).getByText('يجب الموافقة على الشروط.')).toBeInTheDocument()
    expect(screen.getByTestId('consent-accept-terms')).toHaveAttribute('aria-invalid', 'true')
  })

  it('asks for the extra profile fields the server lists in required_fields and sends them', async () => {
    post.mockResolvedValueOnce(ok({ ...VALID, required_fields: ['phone'] }))
    post.mockResolvedValueOnce({ data: { success: true, login_url: '/login' } })
    open(`#t=${'H'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    expect(screen.getByTestId('invitation-extra-phone')).toBeInTheDocument()
    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))
    // the required extra field is missing: nothing is sent and the field is the one in focus
    expect(screen.getByTestId('invitation-summary')).toHaveTextContent('رقم الجوال: هذا الحقل مطلوب.')
    expect(screen.getByTestId('invitation-extra-phone')).toHaveFocus()
    expect(post).toHaveBeenCalledTimes(1)
    await userEvent.type(screen.getByTestId('invitation-extra-phone'), '+966500000000')
    await userEvent.click(screen.getByTestId('invitation-submit'))

    await screen.findByTestId('invitation-done')
    const body = post.mock.calls[1][1] as FormData
    expect(body.get('phone')).toBe('+966500000000')
  })

  it("applies the server's field limits and does not accept a one-letter profile", async () => {
    post.mockResolvedValueOnce(ok({ ...VALID, required_fields: ['name', 'title', 'bio', 'password', 'password_confirmation'], limits: { name: 100, title: 120, bio: 500 } }))
    open(`#t=${'K'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    expect(screen.getByTestId('invitation-name')).toHaveAttribute('maxLength', '100')
    expect(screen.getByTestId('invitation-title')).toHaveAttribute('maxLength', '120')
    expect(screen.getByTestId('invitation-bio')).toHaveAttribute('maxLength', '500')
    // the base fields in required_fields are NOT rendered a second time as "extra" fields
    expect(screen.queryByTestId('invitation-extra-name')).not.toBeInTheDocument()
    await userEvent.type(screen.getByTestId('invitation-name'), 'س')
    await userEvent.type(screen.getByTestId('invitation-title'), 'ت')
    await userEvent.type(screen.getByTestId('invitation-bio'), 'ن')
    await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
    await userEvent.click(screen.getByTestId('invitation-submit'))
    const summary = screen.getByTestId('invitation-summary')
    expect(summary).toHaveTextContent('الاسم الكامل')
    expect(summary).toHaveTextContent('التخصص')
    expect(summary).toHaveTextContent('نبذة عنك')
    expect(screen.getByTestId('invitation-name')).toHaveFocus()
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('the summary is an alert; every field ties its label, hint and error together (aria-describedby / aria-invalid) with the message OUTSIDE the label', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    open(`#t=${'N'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    const title = screen.getByTestId('invitation-title')
    // the hint is the description before any error; the label is a real <label for>
    expect(title).toHaveAttribute('aria-invalid', 'false')
    const hint = document.getElementById(title.getAttribute('aria-describedby') as string)!
    expect(hint).toHaveTextContent('مثال: التسويق الرقمي')
    expect(screen.getByLabelText('التخصص')).toBe(title)
    expect(title.closest('label')).toBeNull()
    expect(hint.closest('label')).toBeNull()

    await userEvent.click(screen.getByTestId('invitation-submit'))
    expect(screen.getByTestId('invitation-summary')).toHaveAttribute('role', 'alert')
    expect(title).toHaveAttribute('aria-invalid', 'true')
    const err = document.getElementById(title.getAttribute('aria-describedby') as string)!
    expect(err).toHaveTextContent('أدخل تخصصك')
    expect(err.closest('label')).toBeNull()
    // the reveal button is not inside a label either
    expect(screen.getByRole('button', { name: 'إظهار كلمة المرور' }).closest('label')).toBeNull()
    expect(screen.getByTestId('invitation-name')).toHaveFocus()
  })

  it('asks for country, city and a time zone suggested from the browser, lists them when missing and sends the confirmed values', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockResolvedValueOnce({ data: { success: true, login_url: '/login' } })
    open(`#t=${'P'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    // the zone is pre-filled from the browser, with the suggestion wording
    const zone = screen.getByTestId('invitation-timezone')
    expect(zone).toHaveTextContent(/\(|\//)
    expect(screen.getByText(/اقترحنا منطقتك الزمنية من متصفحك، أكّدها أو غيّرها/)).toBeInTheDocument()

    await userEvent.type(screen.getByTestId('invitation-name'), 'سارة المدربة')
    await userEvent.type(screen.getByTestId('invitation-title'), 'التسويق الرقمي')
    await userEvent.type(screen.getByTestId('invitation-bio'), 'خبرة عشر سنوات في التسويق.')
    await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
    await tickConsent()
    await userEvent.click(screen.getByTestId('invitation-submit'))
    const summary = screen.getByTestId('invitation-summary')
    expect(summary).toHaveTextContent('الدولة: اختر دولتك.')
    expect(summary).toHaveTextContent('المدينة: أدخل مدينتك.')
    expect(summary).not.toHaveTextContent('المنطقة الزمنية')
    expect(post).toHaveBeenCalledTimes(1)

    await pickCountry('Saudi')
    await userEvent.type(screen.getByTestId('invitation-city'), 'الرياض')
    // change the suggested zone
    const tzInput = document.getElementById('invitation-field-timezone') as HTMLInputElement
    await userEvent.click(tzInput)
    await userEvent.type(tzInput, 'Asia/Riyadh{Enter}')
    expect(screen.getByTestId('invitation-timezone')).toHaveTextContent('توقيت الرياض (Asia/Riyadh)')
    await userEvent.click(screen.getByTestId('invitation-submit'))

    await screen.findByTestId('invitation-done')
    const body = post.mock.calls[1][1] as FormData
    expect(body.get('country_code')).toBe('SA')
    expect(body.get('city')).toBe('الرياض')
    expect(body.get('timezone')).toBe('Asia/Riyadh')
  })

  it('shows the server rejection of country / city / timezone under its field', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockRejectedValueOnce(failed(422, { success: false, message: 'x', errors: { country_code: ['الدولة غير صالحة.'], timezone: ['المنطقة الزمنية غير صالحة.'], city: ['المدينة مطلوبة.'] } }))
    open(`#t=${'Q'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    await screen.findByTestId('invitation-submit-error')
    // the first message is also the banner at the top, so it appears twice
    expect(screen.getAllByText('الدولة غير صالحة.')).toHaveLength(2)
    expect(screen.getByText('المنطقة الزمنية غير صالحة.')).toBeInTheDocument()
    expect(screen.getByText('المدينة مطلوبة.')).toBeInTheDocument()
  })

  it('a link that was used or cancelled between opening the page and submitting switches to that message', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockRejectedValueOnce(failed(410, { success: false, code: 'cancelled', message: 'أُلغيت هذه الدعوة.' }))
    open(`#t=${'D'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    expect(await screen.findByTestId('invitation-unusable')).toHaveAttribute('data-status', 'cancelled')
  })

  it('an account that appeared while the invitation waited moves it to review without creating anything', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockRejectedValueOnce(failed(409, { success: false, code: 'needs_review', message: 'تحتاج الدعوة إلى مراجعة.' }))
    open(`#t=${'J'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    expect(await screen.findByTestId('invitation-unusable')).toHaveAttribute('data-status', 'needs_review')
  })

  it('rejected fields keep the form, show the reason under the field and do not burn the link', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockRejectedValueOnce(failed(422, { success: false, message: 'Validation failed.', errors: { password: ['كلمة المرور ضعيفة جدًا.'], bio: ['النبذة أقصر من المطلوب.'] } }))
    open(`#t=${'E'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    expect(await screen.findByTestId('invitation-submit-error')).toHaveTextContent('كلمة المرور ضعيفة جدًا.')
    expect(screen.getByText('النبذة أقصر من المطلوب.')).toBeInTheDocument()
    expect(screen.getByTestId('invitation-form')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('invitation-submit')).toBeEnabled())
    // what the person typed is still there
    expect(screen.getByTestId('invitation-name')).toHaveValue('سارة المدربة')
  })

  it('a network failure while checking the link is shown as an error, not as an unusable link', async () => {
    post.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { response: undefined }))
    open(`#t=${'F'.repeat(64)}`)

    expect(await screen.findByTestId('invitation-error')).toBeInTheDocument()
    expect(screen.queryByTestId('invitation-unusable')).not.toBeInTheDocument()
  })

  it('only sends the person to a login address on this site or a path', async () => {
    const { safeLoginTarget } = await import('@/api/instructorInvitationApi')
    expect(safeLoginTarget(null)).toBe('/login')
    expect(safeLoginTarget('/login')).toBe('/login')
    expect(safeLoginTarget(`${window.location.origin}/login?from=invite`)).toBe('/login?from=invite')
    expect(safeLoginTarget('https://evil.example/login')).toBe('/login')
    expect(safeLoginTarget('//evil.example/login')).toBe('/login')
  })

  it('an invitation with no course (sent from the instructors list) mentions no course, before or after completing', async () => {
    const { course_title: _none, ...noCourse } = VALID
    void _none
    post.mockResolvedValueOnce(ok({ ...noCourse, course: null }))
    post.mockResolvedValueOnce({ data: { success: true, login_url: '/login' } })
    open(`#t=${'N'.repeat(64)}`)

    const form = await screen.findByTestId('invitation-form')
    expect(screen.queryByTestId('invitation-course')).not.toBeInTheDocument()
    expect(form).not.toHaveTextContent(/دورة|الدورة/)
    expect(screen.getByTestId('invitation-email')).toHaveTextContent('d***@emc.test')

    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    const done = await screen.findByTestId('invitation-done')
    expect(done).not.toHaveTextContent(/دورة|الدورة/)
    expect(done).toHaveTextContent('إسنادك إلى البرامج')
  })

  it('a course invitation still names the course and keeps the draft note once completed', async () => {
    post.mockResolvedValueOnce(ok(VALID))
    post.mockResolvedValueOnce({ data: { success: true, login_url: '/login' } })
    open(`#t=${'C'.repeat(64)}`)
    await screen.findByTestId('invitation-form')
    expect(screen.getByText(/مواعيد الدورة/)).toBeInTheDocument()

    await fillProfile()
    await userEvent.click(screen.getByTestId('invitation-submit'))

    expect(await screen.findByTestId('invitation-done')).toHaveTextContent('تبقى الدورة مسودة')
  })
})
