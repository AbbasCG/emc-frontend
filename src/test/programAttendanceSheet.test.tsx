import { beforeAll, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import AttendanceSheet from '@/components/programs/details/AttendanceSheet'
import { normalizeAdminOccurrence, normalizeAttendanceSheet, type AttendanceAdapter, type AttendanceSheetData } from '@/api/programAdminApi'

/**
 * The ONE attendance sheet used by the admin details page and by the course instructor page. Here it is driven through a fake adapter, so the
 * flags (`canApprove`, `readOnly`, `isManager`) and the locked state are pinned independently of either door.
 */
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

const OCC_RAW = {
  id: 11,
  code: 'AB12CD',
  sequence: 1,
  title: null,
  starts_at_utc: '2026-12-20T17:30:00Z',
  ends_at_utc: '2026-12-20T19:00:00Z',
  schedule_timezone: 'Europe/Amsterdam',
  starts_at_nl: '2026-12-20T18:30:00+01:00',
  ends_at_nl: '2026-12-20T20:00:00+01:00',
  status: 'scheduled',
  revision: 0,
}

function sheet(approved: boolean): AttendanceSheetData {
  return normalizeAttendanceSheet({
    data: {
      occurrence: OCC_RAW,
      sheet: approved ? { status: 'approved', approved_at: '2026-12-20T20:00:00Z', approved_by: { id: 9, name: 'المدير' } } : { status: 'draft' },
      groups: { registered: [1], tried_join: [], confirmed: [] },
      rows: [{ user_id: 1, name: 'أحمد', email: 'a@example.com', registration_status: 'registered', join_attempt: null, attendance: null }],
      summary: { registered: 1, tried_join: 0, confirmed: 0 },
    },
  })
}

function adapterFor(data: AttendanceSheetData): AttendanceAdapter {
  return { load: vi.fn().mockResolvedValue(data), save: vi.fn().mockResolvedValue(data), approve: vi.fn().mockResolvedValue(data) }
}

const occurrence = normalizeAdminOccurrence(OCC_RAW)!

function renderSheet(adapter: AttendanceAdapter, props: Partial<React.ComponentProps<typeof AttendanceSheet>> = {}) {
  return render(
    <MemoryRouter>
      <AttendanceSheet adapter={adapter} occurrence={occurrence} canApprove {...props} />
    </MemoryRouter>,
  )
}

describe('AttendanceSheet: locked state', () => {
  it('after approval a non-manager can neither edit, save nor approve, and is told why', async () => {
    renderSheet(adapterFor(sheet(true)), { isManager: false })

    expect(await screen.findByTestId('locked-note')).toHaveTextContent('لا يمكن تعديله إلا من إدارة البرامج')
    expect(screen.getByLabelText('حالة حضور أحمد')).toBeDisabled()
    expect(screen.getByRole('button', { name: /حفظ الكشف/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'اعتماد الكشف' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تسجيل حضور مباشر' })).not.toBeInTheDocument()
    expect(screen.getByTestId('approval-info')).toHaveTextContent('اعتمده المدير')
  })

  it('after approval a manager can still edit', async () => {
    renderSheet(adapterFor(sheet(true)), { isManager: true })

    await screen.findByTestId('attendance-sheet')
    expect(screen.getByLabelText('حالة حضور أحمد')).toBeEnabled()
    expect(screen.queryByTestId('locked-note')).not.toBeInTheDocument()
  })

  it('a read-only viewer sees the sheet with no actions at all', async () => {
    renderSheet(adapterFor(sheet(false)), { readOnly: true })

    await screen.findByTestId('attendance-sheet')
    expect(screen.getByLabelText('حالة حضور أحمد')).toBeDisabled()
    expect(screen.queryByRole('button', { name: /حفظ الكشف/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'اعتماد الكشف' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'تسجيل حضور مباشر' })).not.toBeInTheDocument()
  })

  it('without canApprove there is no approval action (and a draft stays editable)', async () => {
    renderSheet(adapterFor(sheet(false)), { canApprove: false })

    await screen.findByTestId('attendance-sheet')
    expect(screen.queryByRole('button', { name: 'اعتماد الكشف' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('حالة حضور أحمد')).toBeEnabled()
  })

  it('a refused save reloads a sheet that was approved meanwhile (423) and says so', async () => {
    const adapter = adapterFor(sheet(false))
    adapter.save = vi.fn().mockRejectedValue(Object.assign(new Error('locked'), { response: { status: 423, data: {} } }))
    const user = userEvent.setup()
    renderSheet(adapter)

    await user.selectOptions(await screen.findByLabelText('حالة حضور أحمد'), 'present')
    await user.click(screen.getByRole('button', { name: /حفظ الكشف \(1\)/ }))
    const toast = (await import('@/lib/toast')).default
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('اعتُمد هذا الكشف ولا يمكن تعديله إلا من إدارة البرامج.'))
    await waitFor(() => expect(adapter.load).toHaveBeenCalledTimes(2))
  })
})

describe('AttendanceSheet: refusals', () => {
  it('a workshop instructor sees the workshop message and a way back, never an empty roster', async () => {
    const adapter: AttendanceAdapter = {
      load: vi.fn().mockRejectedValue(Object.assign(new Error('forbidden'), { response: { status: 403, data: { code: 'WORKSHOP_ATTENDANCE_RESTRICTED', message: 'x' } } })),
      save: vi.fn(),
      approve: vi.fn(),
    }
    renderSheet(adapter, { backHref: '/dashboard/instructor/courses', backLabel: 'العودة إلى دوراتي' })

    const panel = await screen.findByTestId('attendance-denied')
    expect(panel).toHaveAttribute('data-code', 'WORKSHOP_ATTENDANCE_RESTRICTED')
    expect(panel).toHaveTextContent('حضور الورشة يعتمده فريق إدارة البرامج فقط')
    expect(screen.getByRole('link', { name: 'العودة إلى دوراتي' })).toHaveAttribute('href', '/dashboard/instructor/courses')
  })

  it('another course instructor (plain 403) gets the course message', async () => {
    const adapter: AttendanceAdapter = {
      load: vi.fn().mockRejectedValue(Object.assign(new Error('forbidden'), { response: { status: 403, data: { message: 'Forbidden' } } })),
      save: vi.fn(),
      approve: vi.fn(),
    }
    renderSheet(adapter)

    const panel = await screen.findByTestId('attendance-denied')
    expect(panel).toHaveAttribute('data-code', 'FORBIDDEN')
    expect(panel).toHaveTextContent('المسند إليها')
  })

  it('a network failure shows an error with retry (not a denial)', async () => {
    const adapter = adapterFor(sheet(false))
    adapter.load = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(sheet(false))
    const user = userEvent.setup()
    renderSheet(adapter)

    expect(await screen.findByText('تعذّر تحميل كشف الحضور')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(await screen.findByTestId('attendance-sheet')).toBeInTheDocument()
  })
})
