import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import EmailPreferencesSection from '@/components/settings/EmailPreferencesSection'
import type { EmailPreferenceType } from '@/api/emailPreferencesApi'

/**
 * The user's «رسائل البريد الإلكتروني»: only the types the SERVER says this account can receive, three states per type (follow the central
 * setting / enabled / disabled), the effective state with its source, and the pause shown without hiding or changing the personal choice.
 * Who may receive what, and the delivery decision itself, are tested on the backend.
 */

const api = vi.hoisted(() => ({
  fetchEmailPreferences: vi.fn(),
  saveEmailPreferences: vi.fn(),
}))
vi.mock('@/api/emailPreferencesApi', async (orig) => ({ ...(await orig<object>()), ...api }))

const type = (key: string, over: Partial<EmailPreferenceType> = {}): EmailPreferenceType => ({
  key,
  label: `نوع ${key}`,
  description: `وصف ${key}`,
  category: 'courses',
  preference: 'follow',
  legacy: false,
  central: { default_enabled: true, paused: false },
  effective: { enabled: true, source: 'central_default_on', source_label: 'يتبع الإعداد المركزي: مفعّل' },
  ...over,
})

const radio = (key: string, mode: 'follow' | 'enabled' | 'disabled') => screen.getByTestId(`email-pref-${key}-${mode}`)

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
})

describe('the email preferences section', () => {
  it('lists only the types the server returned, grouped, each with the three states and «اتباع الإعداد المركزي» chosen by default', async () => {
    api.fetchEmailPreferences.mockResolvedValue([
      type('course_enrollment'),
      type('certificate_ready', { category: 'certificates' }),
    ])
    render(<EmailPreferencesSection />)

    expect(await screen.findByTestId('email-pref-row-course_enrollment')).toBeInTheDocument()
    expect(screen.getByTestId('email-pref-row-certificate_ready')).toBeInTheDocument()
    expect(screen.queryByTestId('email-pref-row-assignment_submitted')).toBeNull()
    expect(screen.getByTestId('email-pref-category-courses')).toBeInTheDocument()
    expect(screen.getByTestId('email-pref-category-certificates')).toBeInTheDocument()

    const group = within(screen.getByTestId('email-pref-row-course_enrollment')).getByRole('radiogroup')
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['اتباع الإعداد المركزي', 'مفعّل', 'متوقف'])
    expect(radio('course_enrollment', 'follow')).toHaveAttribute('aria-checked', 'true')
    expect(radio('course_enrollment', 'enabled')).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('button', { name: 'حفظ تفضيلات البريد' })).toBeDisabled()
  })

  it('tells the mandatory security messages are always sent and never listed', async () => {
    api.fetchEmailPreferences.mockResolvedValue([type('course_enrollment')])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-course_enrollment')

    expect(screen.getByText(/رسائل أمان الحساب.*إلزامية وتصلك دائمًا/)).toBeInTheDocument()
    expect(screen.queryByTestId('email-pref-row-password_reset')).toBeNull()
  })

  it('shows the effective state and its source for each preference', async () => {
    api.fetchEmailPreferences.mockResolvedValue([
      type('a_follow_on'),
      type('b_follow_off', { central: { default_enabled: false, paused: false }, effective: { enabled: false, source: 'central_default_off', source_label: 'يتبع الإعداد المركزي: متوقف' } }),
      type('c_enabled', { preference: 'enabled', effective: { enabled: true, source: 'user_enabled', source_label: 'بحسب اختيارك: مفعّل' } }),
      type('d_disabled', { preference: 'disabled', effective: { enabled: false, source: 'user_disabled', source_label: 'بحسب اختيارك: متوقف' } }),
    ])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-a_follow_on')

    expect(screen.getByTestId('email-pref-status-a_follow_on')).toHaveTextContent('يصلك')
    expect(screen.getByTestId('email-pref-source-a_follow_on')).toHaveTextContent('يتبع الإعداد المركزي: مفعّل')
    expect(screen.getByTestId('email-pref-status-b_follow_off')).toHaveTextContent('لن يصلك')
    expect(screen.getByTestId('email-pref-source-b_follow_off')).toHaveTextContent('يتبع الإعداد المركزي: متوقف')
    expect(screen.getByTestId('email-pref-status-c_enabled')).toHaveTextContent('يصلك')
    expect(radio('c_enabled', 'enabled')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('email-pref-status-d_disabled')).toHaveTextContent('لن يصلك')
    expect(screen.getByTestId('email-pref-source-d_disabled')).toHaveTextContent('بحسب اختيارك: متوقف')
  })

  it('shows «موقوف مؤقتًا من الإدارة» for a paused type while the personal choice stays visible and can still be saved', async () => {
    api.fetchEmailPreferences.mockResolvedValue([
      type('course_enrollment', {
        preference: 'enabled',
        central: { default_enabled: true, paused: true },
        effective: { enabled: false, source: 'central_paused', source_label: 'موقوف مؤقتًا من الإدارة' },
      }),
    ])
    api.saveEmailPreferences.mockImplementation(async () => [
      type('course_enrollment', {
        preference: 'disabled',
        central: { default_enabled: true, paused: true },
        effective: { enabled: false, source: 'central_paused', source_label: 'موقوف مؤقتًا من الإدارة' },
      }),
    ])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-course_enrollment')

    expect(screen.getByTestId('email-pref-status-course_enrollment')).toHaveTextContent('موقوف مؤقتًا من الإدارة')
    expect(screen.getByTestId('email-pref-source-course_enrollment')).toHaveTextContent('اختيارك محفوظ ويُطبَّق عند رفع الإيقاف')
    expect(screen.getByTestId('email-pref-paused-note')).toHaveTextContent(/نوعًا واحدًا/)
    expect(radio('course_enrollment', 'enabled')).toHaveAttribute('aria-checked', 'true')
    expect(radio('course_enrollment', 'enabled')).toBeEnabled()

    // a choice made during the pause is saved and applies when it is lifted
    fireEvent.click(radio('course_enrollment', 'disabled'))
    expect(screen.getByTestId('email-pref-source-course_enrollment')).toHaveTextContent('سيُحفظ اختيارك ويُطبَّق عند رفع الإيقاف')
    fireEvent.click(screen.getByTestId('email-pref-save'))
    await screen.findByText(/تم حفظ تفضيلات البريد/)
    expect(api.saveEmailPreferences).toHaveBeenCalledWith({ course_enrollment: 'disabled' })
    expect(radio('course_enrollment', 'disabled')).toHaveAttribute('aria-checked', 'true')
  })

  it('saves only what changed and shows the saved state read back from the server', async () => {
    api.fetchEmailPreferences.mockResolvedValue([type('course_enrollment'), type('certificate_ready', { category: 'certificates' })])
    api.saveEmailPreferences.mockResolvedValue([
      type('course_enrollment', { preference: 'disabled', effective: { enabled: false, source: 'user_disabled', source_label: 'بحسب اختيارك: متوقف' } }),
      type('certificate_ready', { category: 'certificates' }),
    ])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-course_enrollment')

    fireEvent.click(radio('course_enrollment', 'disabled'))
    expect(screen.getByText(/لديك تغيير واحد غير محفوظ/)).toBeInTheDocument()
    expect(screen.getByTestId('email-pref-status-course_enrollment')).toHaveTextContent('لن يصلك') // the preview, before saving
    fireEvent.click(screen.getByTestId('email-pref-save'))

    await screen.findByText(/تم حفظ تفضيلات البريد/)
    expect(api.saveEmailPreferences).toHaveBeenCalledWith({ course_enrollment: 'disabled' })
    expect(screen.getByTestId('email-pref-source-course_enrollment')).toHaveTextContent('بحسب اختيارك: متوقف')
    expect(radio('certificate_ready', 'follow')).toHaveAttribute('aria-checked', 'true')
  })

  it('is ONE tab stop and the arrows move along the reading direction (RTL: left is next)', async () => {
    api.fetchEmailPreferences.mockResolvedValue([type('course_enrollment')])
    const rtl = vi.spyOn(window, 'getComputedStyle').mockReturnValue({ direction: 'rtl' } as CSSStyleDeclaration)
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-course_enrollment')

    expect(radio('course_enrollment', 'follow')).toHaveAttribute('tabindex', '0')
    expect(radio('course_enrollment', 'enabled')).toHaveAttribute('tabindex', '-1')
    expect(radio('course_enrollment', 'disabled')).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(radio('course_enrollment', 'follow'), { key: 'ArrowLeft' })
    expect(radio('course_enrollment', 'enabled')).toHaveAttribute('aria-checked', 'true')
    expect(radio('course_enrollment', 'enabled')).toHaveFocus()
    fireEvent.keyDown(radio('course_enrollment', 'enabled'), { key: 'ArrowRight' })
    expect(radio('course_enrollment', 'follow')).toHaveAttribute('aria-checked', 'true')
    rtl.mockRestore()
  })

  it('drops a change that is set back to the saved value, so nothing is sent for it', async () => {
    api.fetchEmailPreferences.mockResolvedValue([type('course_enrollment')])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-course_enrollment')

    fireEvent.click(radio('course_enrollment', 'enabled'))
    expect(screen.getByTestId('email-pref-save')).toBeEnabled()
    fireEvent.click(radio('course_enrollment', 'follow'))
    expect(screen.getByTestId('email-pref-save')).toBeDisabled()
  })

  it('marks a choice saved before this page existed, and lets the person move to the central setting', async () => {
    api.fetchEmailPreferences.mockResolvedValue([
      type('assignment_graded', { preference: 'disabled', legacy: true, effective: { enabled: false, source: 'user_disabled', source_label: 'بحسب اختيارك: متوقف' } }),
    ])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-assignment_graded')

    expect(screen.getByTestId('email-pref-legacy-assignment_graded')).toHaveTextContent('اختيار محفوظ سابقًا')
    expect(radio('assignment_graded', 'disabled')).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(radio('assignment_graded', 'follow'))
    expect(screen.queryByTestId('email-pref-legacy-assignment_graded')).toBeNull()
  })

  it('shows an empty state when the account has no configurable email types', async () => {
    api.fetchEmailPreferences.mockResolvedValue([])
    render(<EmailPreferencesSection />)

    expect(await screen.findByTestId('email-pref-empty')).toHaveTextContent('لا توجد رسائل بريد قابلة للتخصيص')
    expect(screen.queryByTestId('email-pref-save')).toBeNull()
  })

  it('shows the server refusal on save, keeps the change and can retry', async () => {
    api.fetchEmailPreferences.mockResolvedValue([type('course_enrollment')])
    api.saveEmailPreferences.mockRejectedValue(new Error('network'))
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-course_enrollment')

    fireEvent.click(radio('course_enrollment', 'disabled'))
    fireEvent.click(screen.getByTestId('email-pref-save'))

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر حفظ التفضيلات')
    expect(radio('course_enrollment', 'disabled')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('email-pref-save')).toHaveTextContent('إعادة المحاولة')
  })

  it('re-reads the list when the server refuses a save (a type stopped being available) instead of retrying the same draft', async () => {
    api.fetchEmailPreferences
      .mockResolvedValueOnce([type('course_enrollment'), type('assignment_submitted')])
      .mockResolvedValueOnce([type('course_enrollment')])
    api.saveEmailPreferences.mockRejectedValue(Object.assign(new Error('422'), { isAxiosError: true, response: { status: 422, data: { message: 'تعذّر حفظ التفضيلات: بعض الأنواع غير متاحة لحسابك.' } } }))
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-row-assignment_submitted')

    fireEvent.click(radio('assignment_submitted', 'disabled'))
    fireEvent.click(screen.getByTestId('email-pref-save'))

    expect(await screen.findByRole('alert')).toHaveTextContent('بعض الأنواع غير متاحة لحسابك')
    await waitFor(() => expect(screen.queryByTestId('email-pref-row-assignment_submitted')).toBeNull())
    expect(screen.getByTestId('email-pref-save')).toBeDisabled() // the stuck draft is gone
  })

  it('shows a load error with a retry', async () => {
    api.fetchEmailPreferences.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([type('course_enrollment')])
    render(<EmailPreferencesSection />)

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل تفضيلات البريد الإلكتروني')
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))
    await screen.findByTestId('email-pref-row-course_enrollment')
  })

  it('groups in the shared category order, on a layout that stacks on a phone', async () => {
    api.fetchEmailPreferences.mockResolvedValue([
      type('certificate_ready', { category: 'certificates' }),
      type('contact_confirmation', { category: 'support' }),
    ])
    render(<EmailPreferencesSection />)
    await screen.findByTestId('email-pref-category-support')

    const ids = screen.getAllByTestId(/^email-pref-category-/).map((el) => el.getAttribute('data-testid'))
    expect(ids).toEqual(['email-pref-category-support', 'email-pref-category-certificates'])
    // each row stacks (column) below the sm breakpoint and the three options share the width
    expect(screen.getByTestId('email-pref-row-certificate_ready').className).toMatch(/flex-col/)
    expect(within(screen.getByTestId('email-pref-row-certificate_ready')).getByRole('radiogroup').className).toMatch(/grid-cols-3/)
  })
})
