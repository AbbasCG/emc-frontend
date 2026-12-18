import { useState } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Assignment made easy to reach: the window header row («مسؤول المحتوى: … · المصمم: …» + «إسناد» / «تغيير الإسناد» or the
 * reason), the shared panel with searchable pickers (also inside «التصميم والتسليم»), the planner card's compact line, and the pure
 * rules in assignModel. Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)
const auth = vi.hoisted(() => ({ user: { id: 1 } as { id: number } | null }))
vi.mock('@/contexts/AuthContext', () => ({ useOptionalAuth: () => ({ user: auth.user }), useAuth: () => ({ user: auth.user }) }))

const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { usePieceDetail } = await import('@/components/marketingContent/card/usePieceDetail')
const { PieceAssigneesRow, PieceAssignPanel } = await import('@/components/marketingContent/card/PieceAssignees')
const { default: DesignTab } = await import('@/components/marketingContent/card/DesignTab')
const { default: PieceCard } = await import('@/components/marketingContent/planner/PieceCard')
const { normalizePiece } = await import('@/api/marketingContentApi')
const model = await import('@/components/marketingContent/card/assignModel')

type Raw = Record<string, unknown>

const ok = (data: unknown) => Promise.resolve({ data: { success: true, data, meta: {} } })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const MEMBERS = [
  { id: 1, name: 'مدير التسويق', is_manager: true },
  { id: 21, name: 'سارة الكاتبة', is_manager: false },
  { id: 22, name: 'سلمان المصمم', is_manager: false },
  { id: 23, name: 'أمل', is_manager: false },
]

const base = (over: Raw = {}): Raw => ({
  id: 7,
  title: 'كاروسيل تجريبي',
  type: 'carousel',
  stage: 'writing',
  stage_label: 'كتابة',
  requires_design: true,
  lock_version: 3,
  content_owner: null,
  designer: null,
  versions: [],
  progress: { published: 0, total: 0 },
  can: { assign: true },
  ...over,
})

let current: Raw = base()

function serve() {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/pieces/7') return ok(current)
    if (url === '/marketing/content/members') return ok(MEMBERS)

    return ok([])
  })
}

/** The window's wiring, as PieceDialog will do it. */
function Harness({ tab = false }: { tab?: boolean }) {
  const detail = usePieceDetail(7)
  const [open, setOpen] = useState(false)
  if (!detail.piece) return <p>…</p>
  const piece = detail.piece

  return (
    <div>
      <PieceAssigneesRow piece={piece} editing={open} onEdit={() => setOpen(true)} />
      {open && <PieceAssignPanel piece={piece} detail={detail} onClose={() => setOpen(false)} focusRequest={1} />}
      {tab && <DesignTab piece={piece} detail={detail} />}
    </div>
  )
}

const row = () => screen.findByTestId('piece-assignees-row')

beforeAll(() => {
  Element.prototype.scrollIntoView ??= function () {}
})

beforeEach(() => {
  vi.clearAllMocks()
  resetMembersCache()
  auth.user = { id: 1 }
  current = base()
  serve()
})

describe('header row', () => {
  it('a manager sees «إسناد» on an unassigned piece and «تغيير الإسناد» on an assigned one', async () => {
    const { unmount } = render(<Harness />)
    const r = await row()
    expect(r).toHaveTextContent('مسؤول المحتوى: غير مُسنَد')
    expect(r).toHaveTextContent('المصمم: غير مُسنَد')
    expect(within(r).getByRole('button', { name: 'إسناد' })).toHaveAttribute('aria-expanded', 'false')
    unmount()

    current = base({ content_owner: { id: 21, name: 'سارة الكاتبة' } })
    render(<Harness />)
    const r2 = await row()
    expect(r2).toHaveTextContent('مسؤول المحتوى: سارة الكاتبة')
    expect(within(r2).getByRole('button', { name: 'تغيير الإسناد' })).toBeInTheDocument()
  })

  it('a read-only member sees the names and the permission reason, no button', async () => {
    current = base({ content_owner: { id: 21, name: 'سارة الكاتبة' }, can: { assign: false } })
    render(<Harness />)
    const r = await row()
    expect(r).toHaveTextContent('سارة الكاتبة')
    expect(within(r).getByText(model.ASSIGN_REASON_FORBIDDEN)).toBeInTheDocument()
    expect(within(r).queryByRole('button', { name: /^(إسناد|تغيير الإسناد)$/ })).toBeNull()
    // Phone: the reason behind an info button, opened on tap.
    const info = within(r).getByRole('button', { name: /لماذا لا يمكنك تغيير الإسناد/ })
    fireEvent.click(info)
    expect(info).toHaveAttribute('aria-expanded', 'true')
    expect(http.get).not.toHaveBeenCalledWith('/marketing/content/members', expect.anything())
  })

  it('a published (or cancelled) piece shows the stage reason', async () => {
    current = base({ stage: 'published', stage_label: 'منشور', can: { assign: false } })
    render(<Harness />)
    const r = await row()
    expect(within(r).getByText(model.ASSIGN_REASON_CLOSED)).toBeInTheDocument()
    expect(within(r).queryByText(model.ASSIGN_REASON_FORBIDDEN)).toBeNull()
  })

  it('the designer appears only when the piece needs design', async () => {
    current = base({ requires_design: false, content_owner: { id: 21, name: 'سارة الكاتبة' } })
    render(<Harness />)
    const r = await row()
    expect(r).toHaveTextContent('مسؤول المحتوى: سارة الكاتبة')
    expect(r).not.toHaveTextContent('المصمم')
    fireEvent.click(within(r).getByRole('button', { name: 'تغيير الإسناد' }))
    const panel = await screen.findByTestId('piece-assign-panel')
    expect(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ })).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: /^المصمم/ })).toBeNull()
  })
})

describe('assignment panel', () => {
  async function openPanel() {
    render(<Harness />)
    fireEvent.click(within(await row()).getByRole('button', { name: 'إسناد' }))
    const panel = await screen.findByTestId('piece-assign-panel')
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ })).toBeEnabled())

    return panel
  }

  it('the picker is searchable (Arabic folding) and the signed-in user is shown but disabled', async () => {
    const panel = await openPanel()
    expect(panel).toHaveFocus()
    fireEvent.click(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ }))
    const list = screen.getByRole('listbox', { name: 'مسؤول المحتوى' })
    const self = within(list).getByRole('option', { name: /مدير التسويق/ })
    expect(self).toHaveAttribute('aria-disabled', 'true')
    expect(self).toHaveTextContent(model.SELF_ASSIGN_NOTE)
    fireEvent.click(self)
    // Not picked: the list stays open and nothing changes.
    expect(screen.getByRole('listbox', { name: 'مسؤول المحتوى' })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'بحث في مسؤول المحتوى' }), { target: { value: 'امل' } })
    const options = within(screen.getByRole('listbox', { name: 'مسؤول المحتوى' })).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['أمل'])
  })

  it('saving sends only the changed field, closes, and the row shows the new name', async () => {
    http.patch.mockImplementation((_url: string, body: Raw) =>
      ok(base({ content_owner: { id: 21, name: 'سارة الكاتبة' }, lock_version: 4, ...(body.designer_id ? { designer: { id: 22, name: 'x' } } : {}) })),
    )
    const panel = await openPanel()
    expect(within(panel).getByRole('button', { name: 'حفظ الإسناد' })).toBeDisabled()
    fireEvent.click(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ }))
    fireEvent.click(within(screen.getByRole('listbox', { name: 'مسؤول المحتوى' })).getByRole('option', { name: 'سارة الكاتبة' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'حفظ الإسناد' }))

    await waitFor(() => expect(screen.queryByTestId('piece-assign-panel')).toBeNull())
    expect(http.patch).toHaveBeenCalledTimes(1)
    const [url, body] = http.patch.mock.calls[0]
    expect(url).toBe('/marketing/content/pieces/7/assignees')
    expect(body).toEqual({ content_owner_id: 21, lock_version: 3 })
    expect(toast.successToast).toHaveBeenCalledWith('حُفظ الإسناد.')
    const r = await row()
    expect(r).toHaveTextContent('مسؤول المحتوى: سارة الكاتبة')
    expect(within(r).getByRole('button', { name: 'تغيير الإسناد' })).toBeInTheDocument()
  })

  it('«غير مُسنَد» clears an assignee; Cancel closes without saving', async () => {
    current = base({ content_owner: { id: 21, name: 'سارة الكاتبة' }, designer: { id: 22, name: 'سلمان المصمم' } })
    render(<Harness />)
    fireEvent.click(within(await row()).getByRole('button', { name: 'تغيير الإسناد' }))
    const panel = await screen.findByTestId('piece-assign-panel')
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^المصمم/ })).toBeEnabled())
    fireEvent.click(within(panel).getByRole('button', { name: /^المصمم/ }))
    fireEvent.click(within(screen.getByRole('listbox', { name: 'المصمم' })).getByRole('option', { name: 'غير مُسنَد' }))
    expect(within(panel).getByRole('button', { name: /^المصمم/ })).toHaveTextContent('غير مُسنَد')

    http.patch.mockImplementation(() => ok(base({ content_owner: { id: 21, name: 'سارة الكاتبة' } })))
    fireEvent.click(within(panel).getByRole('button', { name: 'حفظ الإسناد' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(1))
    expect(http.patch.mock.calls[0][1]).toEqual({ designer_id: null, lock_version: 3 })
    await waitFor(() => expect(screen.queryByTestId('piece-assign-panel')).toBeNull())

    fireEvent.click(within(await row()).getByRole('button', { name: 'تغيير الإسناد' }))
    fireEvent.click(within(await screen.findByTestId('piece-assign-panel')).getByRole('button', { name: 'إلغاء' }))
    expect(screen.queryByTestId('piece-assign-panel')).toBeNull()
    expect(http.patch).toHaveBeenCalledTimes(1)
  })

  it('the server refusal is shown as returned, and the choice is kept', async () => {
    http.patch.mockImplementation(() => reject(422, { message: 'لا يمكنك إسناد القطعة إلى نفسك.', code: 'SELF_ASSIGNMENT' }))
    const panel = await openPanel()
    fireEvent.click(within(panel).getByRole('button', { name: /^المصمم/ }))
    fireEvent.click(within(screen.getByRole('listbox', { name: 'المصمم' })).getByRole('option', { name: 'سلمان المصمم' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'حفظ الإسناد' }))
    expect(await within(panel).findByRole('alert')).toHaveTextContent('لا يمكنك إسناد القطعة إلى نفسك.')
    expect(http.patch.mock.calls[0][1]).toEqual({ designer_id: 22, lock_version: 3 })
    expect(within(panel).getByRole('button', { name: /^المصمم/ })).toHaveTextContent('سلمان المصمم')
  })

  it('a current assignee who left the department stays in the list', async () => {
    current = base({ content_owner: { id: 99, name: 'عضو سابق' } })
    render(<Harness />)
    fireEvent.click(within(await row()).getByRole('button', { name: 'تغيير الإسناد' }))
    const panel = await screen.findByTestId('piece-assign-panel')
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ })).toBeEnabled())
    expect(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ })).toHaveTextContent('عضو سابق')
  })

  it('«التصميم والتسليم» uses the same panel (searchable pickers), read only with the reason for a member', async () => {
    render(<Harness tab />)
    const panel = await screen.findByTestId('piece-assign-panel')
    await waitFor(() => expect(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ })).toBeEnabled())
    fireEvent.click(within(panel).getByRole('button', { name: /^مسؤول المحتوى/ }))
    expect(screen.getByRole('combobox', { name: 'بحث في مسؤول المحتوى' })).toBeInTheDocument()
    expect(screen.getByText('مواعيد التسليم')).toBeInTheDocument()
  })

  it('the design tab is read only with the reason when the viewer cannot assign', async () => {
    current = base({ designer: { id: 22, name: 'سلمان المصمم' }, can: { assign: false } })
    render(<Harness tab />)
    const panel = await screen.findByTestId('piece-assign-panel')
    expect(within(panel).getByText('سلمان المصمم')).toBeInTheDocument()
    expect(within(panel).getByText(model.ASSIGN_REASON_FORBIDDEN)).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'حفظ الإسناد' })).toBeNull()
  })
})

describe('planner card', () => {
  const card = (over: Raw) =>
    render(
      <MemoryRouter>
        <PieceCard piece={normalizePiece(base(over))} search="" />
      </MemoryRouter>,
    )

  it('shows both people when the piece needs design, otherwise «المسؤول»', () => {
    const { unmount } = card({ content_owner: { id: 21, name: 'سارة الكاتبة' } })
    expect(screen.getByTestId('piece-card-assignees')).toHaveTextContent('المحتوى: سارة الكاتبةالتصميم: غير مُسنَد')
    unmount()
    card({ requires_design: false, content_owner: { id: 21, name: 'سارة الكاتبة' } })
    expect(screen.getByTestId('piece-card-assignees')).toHaveTextContent('المسؤول: سارة الكاتبة')
    expect(screen.getByTestId('piece-card-assignees')).not.toHaveTextContent('التصميم')
  })
})

describe('assignModel', () => {
  const p = (over: Raw = {}) => normalizePiece(base(over))

  it('reason, button label and lines', () => {
    expect(model.assignBlockReason(p())).toBeNull()
    expect(model.assignBlockReason(p({ can: { assign: false } }))).toBe(model.ASSIGN_REASON_FORBIDDEN)
    expect(model.assignBlockReason(p({ stage: 'cancelled', can: { assign: false } }))).toBe(model.ASSIGN_REASON_CLOSED)
    expect(model.assignButtonLabel(p())).toBe('إسناد')
    expect(model.assignButtonLabel(p({ designer: { id: 22, name: 'س' } }))).toBe('تغيير الإسناد')
    expect(model.assigneeLines(p({ requires_design: false })).map((l) => l.label)).toEqual(['مسؤول المحتوى'])
    // A designer left on a piece whose «تحتاج تصميمًا» was turned off still holds rights on the server: shown, so it can be cleared.
    const leftover = p({ requires_design: false, designer: { id: 22, name: 'س' } })
    expect(model.assignButtonLabel(leftover)).toBe('تغيير الإسناد')
    expect(model.assigneeLines(leftover).map((l) => l.label)).toEqual(['مسؤول المحتوى', 'المصمم'])
    expect(model.cardAssigneeParts(leftover).map((x) => x.label)).toEqual(['المحتوى', 'التصميم'])
    expect(model.assignPayload(leftover, null, null)).toEqual({ designer_id: null })
  })

  it('payload has only the changed fields', () => {
    const piece = p({ content_owner: { id: 21, name: 'س' }, designer: { id: 22, name: 'ص' } })
    expect(model.assignPayload(piece, 21, 22)).toEqual({})
    expect(model.assignPayload(piece, 23, 22)).toEqual({ content_owner_id: 23 })
    expect(model.assignPayload(piece, 21, null)).toEqual({ designer_id: null })
    expect(model.assignPayload(p({ requires_design: false }), null, 22)).toEqual({})
  })

  it('member options keep the current assignee and disable yourself', () => {
    const opts = model.memberOptions(MEMBERS, { id: 99, name: 'عضو سابق' }, 1)
    expect(opts.map((o) => o.label)).toEqual(['مدير التسويق', 'سارة الكاتبة', 'سلمان المصمم', 'أمل', 'عضو سابق'])
    expect(opts[0]).toMatchObject({ disabled: true, sub: model.SELF_ASSIGN_NOTE })
    expect(opts.filter((o) => o.disabled)).toHaveLength(1)
  })
})
