import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TimezonePrompt, { TIMEZONE_PROMPT_DISMISS_KEY } from '@/components/profile/TimezonePrompt'
import { saveProfileTimezone } from '@/api/profileApi'
import { detectBrowserTimezone } from '@/utils/userTimezone'

const auth = vi.hoisted(() => ({ user: { id: 1, name: 'س', email: 's@e.test' } as Record<string, unknown> | null, refreshUser: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/api/profileApi', () => ({ saveProfileTimezone: vi.fn() }))
const save = saveProfileTimezone as unknown as ReturnType<typeof vi.fn>

beforeEach(() => {
  save.mockReset()
  auth.refreshUser.mockReset().mockResolvedValue(null)
  auth.user = { id: 1, name: 'س', email: 's@e.test' }
  sessionStorage.clear()
})

describe('TimezonePrompt', () => {
  it('suggests the browser zone to a signed-in user without one and saves it on confirm', async () => {
    save.mockResolvedValueOnce({ timezone: detectBrowserTimezone(), timezone_confirmed_at: '2026-12-05T10:00:00Z' })
    const onSaved = vi.fn()
    render(<TimezonePrompt onSaved={onSaved} />)

    const card = screen.getByTestId('timezone-prompt')
    expect(card).toHaveAttribute('dir', 'rtl')
    expect(screen.getByTestId('timezone-prompt-suggestion')).toHaveTextContent('نقترح منطقتك الزمنية:')
    await userEvent.click(screen.getByTestId('timezone-prompt-confirm'))

    expect(save).toHaveBeenCalledWith(detectBrowserTimezone())
    expect(await screen.findByTestId('timezone-prompt-saved')).toBeInTheDocument()
    expect(onSaved).toHaveBeenCalledWith(detectBrowserTimezone())
    expect(auth.refreshUser).toHaveBeenCalledTimes(1)
  })

  it('lets the person change the zone and saves the chosen one', async () => {
    save.mockResolvedValueOnce({ timezone: 'Asia/Riyadh', timezone_confirmed_at: null })
    render(<TimezonePrompt />)

    await userEvent.click(screen.getByTestId('timezone-prompt-change'))
    const input = screen.getByLabelText('اختر منطقتك الزمنية')
    await userEvent.click(input)
    await userEvent.type(input, 'Asia/Riyadh{Enter}')
    await userEvent.click(screen.getByTestId('timezone-prompt-confirm'))

    expect(save).toHaveBeenCalledWith('Asia/Riyadh')
    expect(await screen.findByTestId('timezone-prompt-saved')).toHaveTextContent('توقيت الرياض')
  })

  it('shows nothing when the user already has a zone, or when nobody is signed in', () => {
    auth.user = { id: 1, name: 'س', email: 's@e.test', timezone: 'Asia/Dubai' }
    const { container, rerender } = render(<TimezonePrompt />)
    expect(container).toBeEmptyDOMElement()
    auth.user = null
    rerender(<TimezonePrompt />)
    expect(container).toBeEmptyDOMElement()
  })

  it('can be dismissed for the session', async () => {
    const { container } = render(<TimezonePrompt compact />)
    await userEvent.click(screen.getByTestId('timezone-prompt-dismiss'))

    expect(container).toBeEmptyDOMElement()
    expect(sessionStorage.getItem(TIMEZONE_PROMPT_DISMISS_KEY)).toBe('1')
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps the card and shows the reason when the server refuses', async () => {
    save.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { status: 422, data: { message: 'المنطقة الزمنية غير صالحة.' } } }))
    render(<TimezonePrompt />)
    await userEvent.click(screen.getByTestId('timezone-prompt-confirm'))

    await waitFor(() => expect(screen.getByTestId('timezone-prompt-error')).toBeInTheDocument())
    expect(screen.getByTestId('timezone-prompt')).toBeInTheDocument()
    expect(screen.getByTestId('timezone-prompt-confirm')).toBeEnabled()
  })

  it('does not undo a saved zone when the user refresh fails', async () => {
    save.mockResolvedValueOnce({ timezone: 'Asia/Dubai', timezone_confirmed_at: null })
    auth.refreshUser.mockRejectedValueOnce(new Error('offline'))
    render(<TimezonePrompt />)
    await userEvent.click(screen.getByTestId('timezone-prompt-confirm'))

    expect(await screen.findByTestId('timezone-prompt-saved')).toBeInTheDocument()
  })
})
