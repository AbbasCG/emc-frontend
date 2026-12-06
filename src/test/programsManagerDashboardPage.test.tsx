import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

/**
 * «إنشاء برنامج» on `/dashboard/programs-manager` (PMD-1): needs page access to the programs console AND a role the create endpoint
 * (`POST admin/courses`) accepts.
 */

const auth = vi.hoisted(() => ({ role: 'programs_manager' as string | null }))
const access = vi.hoisted(() => ({ console: true as boolean | null }))

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'x', email: 'x@example.test', role: auth.role, timezone: 'Asia/Riyadh' } }) }))
vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: () => access.console }) }))
vi.mock('@/components/programs-manager/ProgramsManagerDashboardView', () => ({
  default: ({ canCreateProgram, userTimezone }: { canCreateProgram?: boolean; userTimezone?: string | null }) => (
    <div data-testid="view">{`${canCreateProgram ? 'create' : 'no-create'}|${userTimezone ?? ''}`}</div>
  ),
}))

import ProgramsManagerDashboardPage from '@/pages/manager-dashboards/ProgramsManagerDashboardPage'
import { mayCreateProgram } from '@/components/programs-manager/dashboard/createProgramAccess'

beforeEach(() => {
  auth.role = 'programs_manager'
  access.console = true
})

describe('«إنشاء برنامج» gate', () => {
  it.each(['admin', 'super_admin', 'tech_admin', 'department_manager', 'programs_manager', 'Super Admin', 'dept_manager'])('%s with console access may create', (role) => {
    expect(mayCreateProgram(role, true)).toBe(true)
  })

  it('another role, no console access or an unknown decision never may', () => {
    expect(mayCreateProgram('hr_manager', true)).toBe(false)
    expect(mayCreateProgram('instructor', true)).toBe(false)
    expect(mayCreateProgram(null, true)).toBe(false)
    expect(mayCreateProgram('programs_manager', false)).toBe(false)
    expect(mayCreateProgram('programs_manager', null)).toBe(false)
  })

  it('the page shows the button for a programs manager with console access, and passes the saved zone', () => {
    render(<ProgramsManagerDashboardPage />)
    expect(screen.getByTestId('view')).toHaveTextContent('create|Asia/Riyadh')
  })

  it('a user with console access but another role does not get the button', () => {
    auth.role = 'hr_manager'
    render(<ProgramsManagerDashboardPage />)
    expect(screen.getByTestId('view')).toHaveTextContent('no-create')
  })
})
