import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import AmbassadorApplicationsPage from '@/pages/super-admin/AmbassadorApplicationsPage'
import type { AmbassadorApplication } from '@/api/ambassadorApplicationApi'

/**
 * The list's bulk action «إرسال التوثيق للمحدّدين»: offered only when the SERVER says the viewer may manage ambassadors' accounts (not guessed
 * from the role), only with a selection, it previews before sending, and after a send the selection is cleared and the list is read again.
 */
const api = vi.hoisted(() => ({
  fetchAmbassadorApplications: vi.fn(), fetchAmbassadorFilterOptions: vi.fn(), fetchAmbassadorApplication: vi.fn(),
  previewAmbassadorVerificationBatch: vi.fn(), sendAmbassadorVerificationBatch: vi.fn(),
}))
vi.mock('@/api/ambassadorApplicationApi', async (orig) => ({ ...(await orig<typeof import('@/api/ambassadorApplicationApi')>()), ...api }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))

const viewer = vi.hoisted(() => ({ role: 'admin' }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'مشرف', role: viewer.role }, isAuthenticated: true, isLoading: false }) }))
vi.mock('react-select', () => ({ default: () => null }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

const row = (id: number, name: string): AmbassadorApplication => ({
  id, uuid: `u${id}`, status: 'approved', is_draft: false, full_name: name, email: `a${id}@example.test`, mobile_phone: '1', country: 'هولندا', city: 'بريدا',
  university_name: 'Avans', major: 'Software', created_at: '2026-08-01T10:00:00Z',
} as AmbassadorApplication)

const list = (manage: boolean) => ({
  data: [row(1, 'سارة'), row(2, 'خالد'), row(3, 'ريم')],
  meta: { current_page: 1, last_page: 1, per_page: 20, total: 3, from: 1, to: 3 },
  statistics: { total: 3, approved: 3 }, by_country: [], monthly_trend: [], capabilities: { manage_accounts: manage },
})

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/dashboard/super-admin/ambassador-applications']}>
      <Routes>
        <Route path="/dashboard/super-admin/ambassador-applications/:id?" element={<AmbassadorApplicationsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  viewer.role = 'admin'   // a role that is NOT allowed to export: only the server's capability can show the selection
  api.fetchAmbassadorFilterOptions.mockResolvedValue({ countries: [], cities: [], universities: [], specializations: [] })
})

describe('«إرسال التوثيق للمحدّدين» on the list', () => {
  it('is not offered (and the rows are not selectable) when the server says the viewer may not manage accounts', async () => {
    api.fetchAmbassadorApplications.mockResolvedValue(list(false))
    renderPage()

    expect(await screen.findByText('سارة')).toBeInTheDocument()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByTestId('ambassador-bulk-verification-button')).not.toBeInTheDocument()
  })

  it('appears only with a selection, previews first, and after a send clears the selection and reads the list again', async () => {
    api.fetchAmbassadorApplications.mockResolvedValue(list(true))
    api.previewAmbassadorVerificationBatch.mockResolvedValue({
      total: 2, eligible: 1, excluded: 1, eligibleIds: [1],
      excludedItems: [{ id: 2, name: 'خالد', reason: 'already_verified', label: 'البريد موثَّق مسبقًا' }], byReason: { already_verified: 1 },
    })
    api.sendAmbassadorVerificationBatch.mockResolvedValue({ sent: 1, excluded: 1, total: 2, replayed: false, results: [] })
    renderPage()
    await screen.findByText('سارة')
    expect(screen.queryByTestId('ambassador-bulk-verification-button')).not.toBeInTheDocument()

    const boxes = screen.getAllByRole('checkbox')   // [select all, سارة, خالد, ريم]
    await userEvent.click(boxes[1])
    await userEvent.click(boxes[2])
    const button = await screen.findByTestId('ambassador-bulk-verification-button')
    expect(button).toHaveTextContent('إرسال التوثيق للمحدّدين (2)')

    await userEvent.click(button)
    expect(await screen.findByTestId('ambassador-batch-eligible')).toHaveTextContent('1')
    expect(api.previewAmbassadorVerificationBatch).toHaveBeenCalledWith([1, 2])
    expect(api.sendAmbassadorVerificationBatch).not.toHaveBeenCalled()

    const loadsBefore = api.fetchAmbassadorApplications.mock.calls.length
    await userEvent.click(screen.getByTestId('ambassador-batch-send'))
    expect(await screen.findByTestId('ambassador-batch-result')).toHaveTextContent('أُرسلت 1 رسالة توثيق')
    expect(api.sendAmbassadorVerificationBatch).toHaveBeenCalledWith([1, 2], expect.any(String))

    await waitFor(() => expect(api.fetchAmbassadorApplications.mock.calls.length).toBeGreaterThan(loadsBefore))
    await waitFor(() => expect(screen.queryByTestId('ambassador-bulk-verification-button')).not.toBeInTheDocument())
    within(screen.getByTestId('ambassador-batch-body'))   // the dialog still shows its own result
  })
})
