import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import AmbassadorInvitation from '@/pages/AmbassadorInvitation'
import apiClient from '@/api/axios'

/**
 * The page behind the link in the invitation message: the token is read from the URL fragment (and removed from the address bar), a
 * wrong / expired / used link is told apart, the person chooses a password, and the link is used once.
 */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

const TOKEN = 'A'.repeat(64)

function open(hash = `#t=${TOKEN}`) {
  window.history.replaceState(null, '', `/ambassador-invitation${hash}`)

  return render(<MemoryRouter><AmbassadorInvitation /></MemoryRouter>)
}

const ok = (data: unknown) => ({ data: { success: true, data } })
const gone = (status: number, data: unknown) => Object.assign(new Error('gone'), { response: { status, data } })

beforeEach(() => {
  post.mockReset()
})

describe('/ambassador-invitation', () => {
  it('reads the token from the fragment, removes it from the address bar, and never puts it in a URL', async () => {
    post.mockResolvedValueOnce(ok({ status: 'valid', name: 'نورة الأحمدي', email_masked: 'n••••@e••••.test' }))
    open()

    expect(await screen.findByTestId('invitation-form')).toHaveTextContent('نورة الأحمدي')
    expect(screen.getByTestId('invitation-form')).toHaveTextContent('n••••@e••••.test')
    expect(window.location.hash).toBe('')
    expect(post).toHaveBeenCalledWith('/ambassador-invitations/inspect', { token: TOKEN }, expect.anything())
    expect(post.mock.calls.every(([url]) => !String(url).includes(TOKEN))).toBe(true)
  })

  it.each([
    ['expired', 'انتهت صلاحية رابط الدعوة'],
    ['used', 'استُخدم هذا الرابط من قبل'],
    ['invalid', 'رابط الدعوة غير صالح'],
  ])('tells an %s link apart in Arabic and offers no form', async (status, text) => {
    post.mockRejectedValueOnce(gone(410, { success: false, data: { status } }))
    open(`#t=${'B'.repeat(64)}`)

    const box = await screen.findByTestId('invitation-unusable')
    expect(box).toHaveAttribute('data-status', status)
    expect(box).toHaveTextContent(text)
    expect(screen.queryByTestId('invitation-form')).not.toBeInTheDocument()
  })

  it('a missing token is an invalid link without calling the server', async () => {
    window.history.replaceState(null, '', '/ambassador-invitation')
    // nothing remembered from an earlier test in this module: use a fresh module state
    vi.resetModules()
    const { default: Fresh } = await import('@/pages/AmbassadorInvitation')
    render(<MemoryRouter><Fresh /></MemoryRouter>)

    expect(await screen.findByTestId('invitation-unusable')).toHaveAttribute('data-status', 'invalid')
  })

  it('keeps the button off until the password is long enough and both match, then completes the invitation once', async () => {
    post.mockResolvedValueOnce(ok({ status: 'valid', name: 'نورة', email_masked: 'n••@e••.test' }))
    let finish!: (v: unknown) => void
    post.mockReturnValueOnce(new Promise((res) => { finish = res }))
    open(`#t=${'C'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    const submit = screen.getByTestId('invitation-submit')
    expect(submit).toBeDisabled()
    await userEvent.type(screen.getByTestId('invitation-password'), 'short')
    expect(submit).toBeDisabled()
    await userEvent.clear(screen.getByTestId('invitation-password'))
    await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-8')
    await userEvent.tab()   // leaving the field is when a mismatch is reported
    expect(await screen.findByText('كلمتا المرور غير متطابقتين.')).toBeInTheDocument()
    expect(submit).toBeDisabled()
    await userEvent.clear(screen.getByTestId('invitation-confirmation'))
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
    expect(submit).toBeEnabled()

    await userEvent.dblClick(submit)
    finish({ data: { success: true } })

    expect(await screen.findByTestId('invitation-done')).toHaveTextContent('اكتملت الدعوة')
    const accepts = post.mock.calls.filter(([url]) => url === '/ambassador-invitations/accept')
    expect(accepts).toHaveLength(1)
    expect(accepts[0][1]).toEqual({ token: 'C'.repeat(64), password: 'Str0ng-Pass-9', password_confirmation: 'Str0ng-Pass-9' })
    // the password is not left in the page
    expect(screen.queryByTestId('invitation-password')).not.toBeInTheDocument()
  })

  it('a link that was used or expired between opening the page and submitting switches to that message', async () => {
    post.mockResolvedValueOnce(ok({ status: 'valid', name: 'نورة', email_masked: 'n••@e••.test' }))
    post.mockRejectedValueOnce(gone(410, { success: false, reason: 'used', message: 'استُخدم رابط الدعوة هذا من قبل.' }))
    open(`#t=${'D'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
    await userEvent.click(screen.getByTestId('invitation-submit'))

    expect(await screen.findByTestId('invitation-unusable')).toHaveAttribute('data-status', 'used')
  })

  it('a password the server rejects keeps the form, shows the reason and does not burn the link', async () => {
    post.mockResolvedValueOnce(ok({ status: 'valid', name: 'نورة', email_masked: 'n••@e••.test' }))
    post.mockRejectedValueOnce(gone(422, { success: false, message: 'Validation failed.', errors: { password: ['كلمة المرور ضعيفة جدًا.'] } }))
    open(`#t=${'E'.repeat(64)}`)
    await screen.findByTestId('invitation-form')

    await userEvent.type(screen.getByTestId('invitation-password'), 'Str0ng-Pass-9')
    await userEvent.type(screen.getByTestId('invitation-confirmation'), 'Str0ng-Pass-9')
    await userEvent.click(screen.getByTestId('invitation-submit'))

    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور ضعيفة جدًا.')
    expect(screen.getByTestId('invitation-form')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('invitation-submit')).toBeEnabled())
  })

  it('a network failure while checking the link is shown as an error, not as an invalid link', async () => {
    post.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { response: undefined }))
    open(`#t=${'F'.repeat(64)}`)

    expect(await screen.findByTestId('invitation-error')).toBeInTheDocument()
    expect(screen.queryByTestId('invitation-unusable')).not.toBeInTheDocument()
  })
})
