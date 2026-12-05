import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { useState } from 'react'
import AttendancePanel from '@/components/programs/details/AttendancePanel'
import AttendanceSheet from '@/components/programs/details/AttendanceSheet'
import { useFetchRetained } from '@/hooks/useFetchRetained'
import { normalizeAdminOccurrence, normalizeAttendanceSheet, type AttendanceAdapter, type AttendanceSheetData } from '@/api/programAdminApi'

/** Follow-ups of the review of the programs journey: drafts that survive, a refresh that fails without blanking the screen, tab keys. */
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn(), info: vi.fn() } }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

function occRaw(id: number, sequence: number) {
  return {
    id,
    code: `AB12C${id}`,
    sequence,
    title: null,
    starts_at_utc: `2026-12-${20 + sequence}T17:30:00Z`,
    ends_at_utc: `2026-12-${20 + sequence}T19:00:00Z`,
    schedule_timezone: 'Europe/Amsterdam',
    status: 'scheduled',
    revision: 0,
    counts: { registered: 1, tried_join: 0, confirmed: 0 },
  }
}

function sheet(id: number, attendance: Record<string, unknown> | null = null): AttendanceSheetData {
  return normalizeAttendanceSheet({
    data: {
      occurrence: occRaw(id, id),
      sheet: { status: 'draft' },
      groups: { registered: [1], tried_join: [], confirmed: [] },
      rows: [{ user_id: 1, name: 'أحمد', email: 'a@example.com', registration_status: 'registered', join_attempt: null, attendance }],
      summary: { registered: 1, tried_join: 0, confirmed: 0 },
    },
  })
}

function adapterFor(make: (id: number) => AttendanceSheetData): AttendanceAdapter {
  return { load: vi.fn((id: number) => Promise.resolve(make(id))), save: vi.fn(), approve: vi.fn() }
}

const occurrences = [normalizeAdminOccurrence(occRaw(11, 1))!, normalizeAdminOccurrence(occRaw(12, 2))!]

beforeEach(() => vi.clearAllMocks())

describe('AttendancePanel: unsaved choices', () => {
  it('survive switching to another meeting and back, and the picker says which meeting has them', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <AttendancePanel adapter={adapterFor((id) => sheet(id))} occurrences={occurrences} canApprove />
      </MemoryRouter>,
    )

    await user.selectOptions(await screen.findByLabelText('حالة حضور أحمد'), 'present')
    expect(screen.getByRole('button', { name: /حفظ الكشف \(1\)/ })).toBeEnabled()

    await user.click(screen.getAllByRole('button', { pressed: false })[0])
    await screen.findByTestId('attendance-sheet')
    await waitFor(() => expect(screen.getByLabelText('حالة حضور أحمد')).toHaveValue(''))
    expect(screen.getByTestId('pending-11')).toHaveTextContent('تغييرات غير محفوظة')

    await user.click(screen.getAllByRole('button', { pressed: false })[0])
    await waitFor(() => expect(screen.getByLabelText('حالة حضور أحمد')).toHaveValue('present'))
  })
})

describe('AttendanceSheet: a recorded status is not «cleared» by the empty option', () => {
  it('offers no empty choice for a participant whose status is already recorded, and choosing the recorded value is not a change', async () => {
    const recorded = { status: 'present', source: 'sheet', confirmed_at: '2026-12-20T18:00:00Z', confirmed_by: { id: 9, name: 'م' } }
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <AttendanceSheet adapter={adapterFor((id) => sheet(id, recorded))} occurrence={occurrences[0]} canApprove />
      </MemoryRouter>,
    )

    const select = await screen.findByLabelText('حالة حضور أحمد')
    expect(select).toHaveValue('present')
    expect(screen.getByRole('option', { name: '— اختر —' })).toBeDisabled()
    await user.selectOptions(select, 'late')
    expect(screen.getByRole('button', { name: /حفظ الكشف \(1\)/ })).toBeEnabled()
    await user.selectOptions(select, 'present')
    expect(screen.getByRole('button', { name: /حفظ الكشف/ })).toBeDisabled()
  })
})

describe('AttendanceSheet: a failed refresh', () => {
  it('keeps the sheet and the unsaved choices, and says the refresh failed', async () => {
    const adapter = adapterFor((id) => sheet(id))
    adapter.load = vi.fn().mockResolvedValueOnce(sheet(11)).mockRejectedValue(new Error('network'))
    adapter.save = vi.fn().mockRejectedValue(Object.assign(new Error('locked'), { response: { status: 423, data: {} } }))
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <AttendanceSheet adapter={adapter} occurrence={occurrences[0]} canApprove />
      </MemoryRouter>,
    )

    await user.selectOptions(await screen.findByLabelText('حالة حضور أحمد'), 'late')
    await user.click(screen.getByRole('button', { name: /حفظ الكشف \(1\)/ }))
    expect(await screen.findByTestId('refresh-failed')).toBeInTheDocument()
    expect(screen.getByTestId('attendance-sheet')).toBeInTheDocument()
    expect(screen.getByLabelText('حالة حضور أحمد')).toHaveValue('late')
  })
})

describe('AttendanceSheet: group tabs by keyboard', () => {
  it('arrow keys (reading direction), Home and End move between the three groups', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <div dir="rtl">
          <AttendanceSheet adapter={adapterFor((id) => sheet(id))} occurrence={occurrences[0]} canApprove />
        </div>
      </MemoryRouter>,
    )

    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1'])
    tabs[0].focus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab')[1]).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowRight}{Home}')
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true')
  })
})

describe('useFetchRetained', () => {
  function Probe({ id, fail }: { id: number; fail: { on: boolean } }) {
    const { data, error, refreshError, refetch } = useFetchRetained(async () => {
      if (fail.on) throw new Error('boom')

      return `record-${id}`
    }, [id])
    const [, bump] = useState(0)

    return (
      <div>
        <p data-testid="data">{data ?? 'none'}</p>
        <p data-testid="error">{error ? 'error' : 'ok'}</p>
        <p data-testid="refresh-error">{refreshError ? 'refresh-error' : 'ok'}</p>
        <button type="button" onClick={() => void refetch().then(() => bump((n) => n + 1))}>refetch</button>
      </div>
    )
  }

  it('keeps the last good data through a failed refetch, and never shows one record\'s data for another', async () => {
    const fail = { on: false }
    const { rerender } = render(<Probe id={1} fail={fail} />)
    await waitFor(() => expect(screen.getByTestId('data')).toHaveTextContent('record-1'))

    fail.on = true
    await userEvent.click(screen.getByText('refetch'))
    await waitFor(() => expect(screen.getByTestId('refresh-error')).toHaveTextContent('refresh-error'))
    expect(screen.getByTestId('data')).toHaveTextContent('record-1')
    expect(screen.getByTestId('error')).toHaveTextContent('ok')

    // another record whose load fails: nothing of record 1 is handed out
    rerender(<Probe id={2} fail={fail} />)
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('error'))
    expect(screen.getByTestId('data')).toHaveTextContent('none')
  })
})
