import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import RegistrationConsent from '@/components/auth/RegistrationConsent'
import Signup from '@/pages/Signup'

/**
 * The two explicit confirmations every sign-up form must ask for: the terms + privacy policy, and being 16 or older (or a guardian).
 * Both start unticked; neither can be skipped; the account is never created without them.
 */
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey, components }: { i18nKey: string; components?: Record<string, React.ReactElement> }) => (
    <>
      {i18nKey}
      {components ? Object.entries(components).map(([name, el]) => <span key={name}>{el}</span>) : null}
    </>
  ),
}))

const registerAccount = vi.fn()
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ registerAccount }) }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ registerAccount }) }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))

function withRouter(node: React.ReactNode) {
  return <MemoryRouter>{node}</MemoryRouter>
}

describe('RegistrationConsent', () => {
  it('starts unticked, links the terms and the privacy policy in a new tab, and reports each change', async () => {
    const onChange = vi.fn()
    render(withRouter(<RegistrationConsent value={{ acceptTerms: false, ageConfirmed: false }} onChange={onChange} />))

    expect(screen.getByTestId('consent-accept-terms')).not.toBeChecked()
    expect(screen.getByTestId('consent-age-confirmed')).not.toBeChecked()
    const group = screen.getByTestId('registration-consent')
    const hrefs = Array.from(group.querySelectorAll('a')).map((a) => [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')])
    expect(hrefs).toEqual([
      ['/terms', '_blank', 'noopener noreferrer'],
      ['/privacy', '_blank', 'noopener noreferrer'],
    ])

    await userEvent.click(screen.getByTestId('consent-accept-terms'))
    expect(onChange).toHaveBeenLastCalledWith({ acceptTerms: true, ageConfirmed: false })
    await userEvent.click(screen.getByTestId('consent-age-confirmed'))
    expect(onChange).toHaveBeenLastCalledWith({ acceptTerms: false, ageConfirmed: true })
  })

  it('shows each error next to its own box and marks the box invalid', () => {
    render(withRouter(
      <RegistrationConsent
        value={{ acceptTerms: false, ageConfirmed: false }}
        onChange={vi.fn()}
        errors={{ accept_terms: 'اقبل الشروط', age_confirmed: 'أكّد العمر' }}
      />,
    ))

    expect(screen.getByText('اقبل الشروط')).toHaveAttribute('role', 'alert')
    expect(screen.getByText('أكّد العمر')).toHaveAttribute('role', 'alert')
    expect(screen.getByTestId('consent-accept-terms')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('consent-age-confirmed')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('the sign-up page', () => {
  it('asks for both confirmations and creates no account until they are given', async () => {
    registerAccount.mockReset()
    render(withRouter(<Signup />))

    expect(screen.getByTestId('consent-accept-terms')).not.toBeChecked()
    fireEvent.submit(screen.getByTestId('consent-accept-terms').closest('form') as HTMLFormElement)

    expect(await screen.findByText('registrationConsent.acceptRequired')).toBeInTheDocument()
    expect(screen.getByText('registrationConsent.ageRequired')).toBeInTheDocument()
    expect(registerAccount).not.toHaveBeenCalled()
  })
})
