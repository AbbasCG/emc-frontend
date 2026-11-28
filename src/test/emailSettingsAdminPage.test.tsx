import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import EmailSettingsPage from '@/pages/super-admin/EmailSettingsPage'
import type { EmailSettingItem, EmailSettingsResponse } from '@/api/emailAdminApi'

/**
 * The administrator's email settings: for every configurable type two INDEPENDENT controls — «التفعيل افتراضيًا» and «إيقاف الإرسال للجميع
 * مؤقتًا» — each with its effect explained in Arabic; mandatory mail has only the stop and says it is mandatory; only the controls that
 * changed are sent. Who may read / write the settings, and what each control does to delivery, is the backend's and is tested there.
 */

const api = vi.hoisted(() => ({
  fetchEmailSettings: vi.fn(),
  updateEmailSettings: vi.fn(),
  sendTestEmail: vi.fn(),
}))
vi.mock('@/api/emailAdminApi', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('@/components/settings/AssignmentNotificationAdminPanel', () => ({ default: () => <div data-testid="assignment-admin-panel" /> }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const item = (key: string, over: Partial<EmailSettingItem> = {}): EmailSettingItem => ({
  key,
  label: `نوع ${key}`,
  description: `وصف ${key}`,
  category: 'courses',
  category_label: 'الدورات',
  default_enabled: true,
  paused: false,
  enabled: true,
  mandatory: false,
  user_configurable: true,
  audience: `مستلم ${key}`,
  updated_at: null,
  ...over,
})

const response = (...items: EmailSettingItem[]): EmailSettingsResponse => ({
  settings: Object.fromEntries(items.map((i) => [i.key, i])),
  sender_name: 'EMC',
  sender_email: 'no-reply@emc.test',
})

const defaultSwitch = (key: string) => within(screen.getByTestId(`email-setting-${key}`)).getByRole('switch', { name: /— التفعيل افتراضيًا$/ })
const pauseSwitch = (key: string) => within(screen.getByTestId(`email-setting-${key}`)).getByRole('switch', { name: /— إيقاف الإرسال للجميع مؤقتًا$/ })

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset())
})

describe('the email settings page (administrator)', () => {
  it('gives every configurable type two independent switches, with who receives it and the effect in Arabic', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('course_enrollment'), item('assignment_submitted', { default_enabled: false })))
    render(<EmailSettingsPage />)

    const row = await screen.findByTestId('email-setting-course_enrollment')
    expect(within(row).getAllByRole('switch')).toHaveLength(2)
    expect(defaultSwitch('course_enrollment')).toHaveAttribute('aria-checked', 'true')
    expect(pauseSwitch('course_enrollment')).toHaveAttribute('aria-checked', 'false')
    expect(row).toHaveTextContent('يستقبله: مستلم course_enrollment')
    expect(within(row).getByText(/يستقبلها المستخدمون المؤهلون الذين يتبعون الإعداد المركزي في الأحداث الجديدة/)).toBeInTheDocument()
    expect(within(row).getByText(/وعند رفعه يعود كل مستخدم إلى حالته وفق تفضيله والافتراضي الحالي/)).toBeInTheDocument()

    // an off default says what it does: followers stop, an explicit «مفعّل» continues
    expect(defaultSwitch('assignment_submitted')).toHaveAttribute('aria-checked', 'false')
    expect(within(screen.getByTestId('email-setting-assignment_submitted')).getByText(/من اختار «مفعّل» بنفسه يظل يستقبلها/)).toBeInTheDocument()
  })

  it('names every switch after its email type so a screen reader can tell the rows apart', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('course_enrollment'), item('certificate_ready', { category: 'certificates' })))
    render(<EmailSettingsPage />)
    await screen.findByTestId('email-setting-course_enrollment')

    expect(screen.getByRole('switch', { name: 'نوع course_enrollment — التفعيل افتراضيًا' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'نوع certificate_ready — إيقاف الإرسال للجميع مؤقتًا' })).toBeInTheDocument()
  })

  it('saves each control on its own and sends only the field that changed', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('course_enrollment')))
    api.updateEmailSettings.mockResolvedValue(undefined)
    render(<EmailSettingsPage />)
    await screen.findByTestId('email-setting-course_enrollment')

    fireEvent.click(defaultSwitch('course_enrollment'))
    expect(screen.getAllByText('تغيير واحد غير محفوظ').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /حفظ التغييرات/ }))
    await waitFor(() => expect(api.updateEmailSettings).toHaveBeenCalledWith({ settings: { course_enrollment: { default_enabled: false } } }))

    api.updateEmailSettings.mockClear()
    fireEvent.click(pauseSwitch('course_enrollment'))
    fireEvent.click(screen.getByRole('button', { name: /حفظ التغييرات/ }))
    await waitFor(() => expect(api.updateEmailSettings).toHaveBeenCalledWith({ settings: { course_enrollment: { paused: true } } }))
  })

  it('sends both fields when both changed, and nothing for a control switched back', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('course_enrollment')))
    api.updateEmailSettings.mockResolvedValue(undefined)
    render(<EmailSettingsPage />)
    await screen.findByTestId('email-setting-course_enrollment')

    fireEvent.click(defaultSwitch('course_enrollment'))
    fireEvent.click(pauseSwitch('course_enrollment'))
    fireEvent.click(pauseSwitch('course_enrollment')) // back to the saved value: no longer a change
    fireEvent.click(screen.getByRole('button', { name: /حفظ التغييرات/ }))

    await waitFor(() => expect(api.updateEmailSettings).toHaveBeenCalledWith({ settings: { course_enrollment: { default_enabled: false } } }))
  })

  it('shows a paused type clearly, with the count at the top and the effect, and the default untouched', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(
      item('course_enrollment', { paused: true, enabled: false }),
      item('certificate_ready', { category: 'certificates' }),
    ))
    render(<EmailSettingsPage />)

    expect(await screen.findByTestId('email-paused-summary')).toHaveTextContent('الأنواع الموقوفة مؤقتًا للجميع: 1')
    const row = screen.getByTestId('email-setting-course_enrollment')
    expect(within(row).getByText('موقوف مؤقتًا')).toBeInTheDocument()
    expect(pauseSwitch('course_enrollment')).toHaveAttribute('aria-checked', 'true')
    expect(defaultSwitch('course_enrollment')).toHaveAttribute('aria-checked', 'true')
    expect(within(row).getByText(/هذه الرسائل متوقفة للجميع الآن، حتى لمن اختار «مفعّل»/)).toBeInTheDocument()
    expect(within(screen.getByTestId('email-setting-certificate_ready')).queryByText('موقوف مؤقتًا')).toBeNull()
  })

  it('shows mandatory mail as mandatory, with only the stop and no default to set', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('password_reset', { category: 'users', mandatory: true, user_configurable: false })))
    render(<EmailSettingsPage />)

    const row = await screen.findByTestId('email-setting-password_reset')
    expect(within(row).getByText('إلزامية')).toBeInTheDocument()
    expect(within(row).getAllByRole('switch')).toHaveLength(1)
    expect(within(row).queryByRole('switch', { name: /التفعيل افتراضيًا/ })).toBeNull()
    expect(within(row).getByText(/لا تخضع للتفعيل الافتراضي ولا لتفضيلات المستخدمين/)).toBeInTheDocument()
    expect(pauseSwitch('password_reset')).toBeEnabled()
  })

  it('says when a type has no personal preference because its recipient has no account', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('contact_admin_notification', { category: 'support', user_configurable: false })))
    render(<EmailSettingsPage />)

    const row = await screen.findByTestId('email-setting-contact_admin_notification')
    expect(within(row).getByText('بلا تفضيل شخصي')).toBeInTheDocument()
    expect(within(row).getByText(/فلا يوجد تفضيل شخصي لهذا النوع/)).toBeInTheDocument()
    expect(within(row).getAllByRole('switch')).toHaveLength(2)
  })

  it('lists the two assignment emails with every other type instead of hiding them in the assignment panel', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(item('operations_ticket_assigned', { category: 'support' }), item('ticket_assigned', { category: 'support' })))
    render(<EmailSettingsPage />)

    expect(await screen.findByTestId('email-setting-operations_ticket_assigned')).toBeInTheDocument()
    expect(screen.getByTestId('email-setting-ticket_assigned')).toBeInTheDocument()
    expect(screen.getByTestId('assignment-admin-panel')).toBeInTheDocument()
  })

  it('groups the types by category in the shared order and stacks the controls on a phone', async () => {
    api.fetchEmailSettings.mockResolvedValue(response(
      item('certificate_ready', { category: 'certificates' }),
      item('contact_confirmation', { category: 'support' }),
    ))
    render(<EmailSettingsPage />)
    await screen.findByTestId('email-setting-certificate_ready')

    const cats = screen.getAllByRole('button', { expanded: true }).map((b) => b.textContent)
    expect(cats[0]).toContain('الدعم الفني')
    expect(cats[1]).toContain('الشهادات')
    expect(within(screen.getByTestId('email-setting-certificate_ready')).getAllByRole('switch')[0].closest('div.flex.flex-col')).not.toBeNull()
  })

  it('shows a load error with a retry', async () => {
    api.fetchEmailSettings.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(response(item('course_enrollment')))
    render(<EmailSettingsPage />)

    expect(await screen.findByText('تعذّر تحميل الإعدادات')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    await screen.findByTestId('email-setting-course_enrollment')
  })
})
