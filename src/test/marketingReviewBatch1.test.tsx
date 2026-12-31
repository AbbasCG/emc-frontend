import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import appSource from '@/App.tsx?raw'
import { MY_WORK_COLUMNS } from '@/lib/myWorkColumns'
import { FormSuccessState, FormWizardShell } from '@/components/emc-form-wizard'
import type { BoardTask } from '@/api/operationsBoardApi'
import TaskReassignModal from '@/components/operations/TaskReassignModal'
import { axeCheck } from './axe'

/**
 * Marketing review, batch 1: stopped platform appointments, the server's `notice` after saving a user, the old content address,
 * assigning a workshop request's marketing task from its window, and the owner of a piece a member adds. Fake data only.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toasts = vi.hoisted(() => {
  const t = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() }

  return { default: t, toast: t, successToast: vi.fn(), errorToast: vi.fn() }
})
vi.mock('@/lib/toast', () => toasts)
const hot = vi.hoisted(() => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('react-hot-toast', () => hot)
const who = vi.hoisted(() => ({ role: 'super_admin', permissions: [] as string[] | undefined }))
vi.mock('@/contexts/AuthContext', () => {
  const auth = () => ({ user: { id: 7, name: 'سلمى', role: who.role, permissions: who.permissions }, isImpersonating: false, startImpersonationPreview: vi.fn() })

  return { useAuth: auth, useOptionalAuth: auth }
})
vi.mock('@/contexts/PageAccessContext', () => ({
  usePageAccess: () => ({ canAccessPath: () => true }),
  useOptionalPageAccess: () => ({ canAccessPath: () => true }),
}))

const { default: PlatformOwnersPanel } = await import('@/components/marketingContent/PlatformOwnersPanel')
const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { default: AddContentDialog } = await import('@/components/marketingContent/addContent/AddContentDialog')
const { normalizePlatformOwner, normalizeModuleCan } = await import('@/api/marketingContentApi').then((m) => ({
  normalizePlatformOwner: m.normalizePlatformOwner,
  normalizeModuleCan: m.normalizeModuleCan,
}))
const { default: UsersManagementPage } = await import('@/pages/super-admin/crud/UsersManagementPage')
const { createAdminUser, updateAdminUser } = await import('@/api/adminUsersApi')
const { default: OperationsBoardPage } = await import('@/pages/operations/OperationsBoardPage')

type Raw = Record<string, unknown>
/** What a browser does to a focused button that becomes disabled: the focus falls to the body (jsdom keeps it, and refuses to blur it). */
const dropFocus = () => act(() => {
  const other = document.body.appendChild(document.createElement('input'))
  other.focus()
  other.remove()
})
const deferred = <T,>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })

  return { promise, resolve, reject }
}
const ok = (data: unknown, meta: Raw = {}, top: Raw = {}) => Promise.resolve({ data: { success: true, data, meta, ...top } })
const refuse = (status: number, message: string) =>
  Promise.reject(new AxiosError('x', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: {} as never, data: { success: false, message } }))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  Element.prototype.scrollIntoView ??= () => {}
  Element.prototype.scrollTo ??= () => {}
})
beforeEach(() => {
  vi.resetAllMocks()
  resetMembersCache()
  who.role = 'super_admin'
  who.permissions = []
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

describe('a. «صلاحيات المنصات»: a stopped appointment', () => {
  const RAWAN = { id: 11, name: 'روان' }
  const SARA = { id: 12, name: 'سارة' }
  const STOPPED = /توقّف التعيين: تغيّرت عضويته بعد تعيينه/
  const row = (over: Raw = {}): Raw => ({ platform: 'instagram', platform_label: 'إنستغرام', configured: true, is_enabled: true, owner: RAWAN, backup: null, delegation_starts_at: null, delegation_ends_at: null, ...over })

  function open(rows: Raw[], { canManage = true, members = [RAWAN, SARA] as Raw[] | 'fail' } = {}) {
    http.get.mockImplementation((url: string) => {
      if (url === '/marketing/content/platform-owners') return ok(rows, { can_manage: canManage })
      if (url === '/marketing/content/members') return members === 'fail' ? refuse(500, 'تعذّر') : ok(members)

      return ok([])
    })

    return render(<PlatformOwnersPanel />)
  }

  it('an older server (no flags) reads as not stopped, and nothing new is shown', async () => {
    expect(normalizePlatformOwner(row())).toMatchObject({ owner_lapsed: false, backup_lapsed: false })
    open([row()])
    await screen.findByLabelText('مسؤول المنصة')
    expect(screen.queryByText(STOPPED)).toBeNull()
    expect(screen.queryByRole('button', { name: /إعادة تعيين/ })).toBeNull()
    expect(screen.getByText('مفعّلة')).toBeInTheDocument()
  })

  it('the manager re-appoints the same person with one button; the row then reads as active', async () => {
    const { container } = open([row({ owner_lapsed: true })])
    const button = await screen.findByRole('button', { name: 'إعادة تعيين روان' })
    expect(screen.getByLabelText('مسؤول المنصة')).toHaveAccessibleDescription(STOPPED)
    expect(screen.getByText('التعيين متوقّف')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'حفظ مسؤول إنستغرام' })).toBeDisabled()
    expect((await axeCheck(container)).violations).toEqual([])

    http.put.mockImplementation(() => ok([row({ owner_lapsed: false })], { can_manage: true }))
    fireEvent.click(button)
    await waitFor(() => expect(screen.queryByText(STOPPED)).toBeNull())
    expect(http.put.mock.calls[0][0]).toBe('/marketing/content/platform-owners/instagram')
    expect(http.put.mock.calls[0][1]).toEqual({ owner_id: 11, backup_id: null, delegation_starts_at: null, delegation_ends_at: null, is_enabled: true })
    expect(toasts.successToast).toHaveBeenCalledWith('أُعيد تعيين روان في منصة إنستغرام.')
    expect(screen.queryByRole('button', { name: /إعادة تعيين/ })).toBeNull()
  })

  it('a server refusal stays on the row', async () => {
    open([row({ owner_lapsed: true })])
    http.put.mockImplementation(() => refuse(422, 'مسؤول المنصة وبديله يجب أن يكونا عضوين نشطين.'))
    fireEvent.click(await screen.findByRole('button', { name: 'إعادة تعيين روان' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('عضوين نشطين')
    expect(screen.getByText(STOPPED)).toBeInTheDocument()
  })

  it.each([['success'], ['refusal']])('keyboard: after re-appointing (%s) the focus stays in the row', async (outcome) => {
    open([row({ owner_lapsed: true })])
    const answer = deferred<unknown>()
    http.put.mockImplementation(() => answer.promise)
    const button = await screen.findByRole('button', { name: 'إعادة تعيين روان' })
    button.focus()
    fireEvent.click(button)
    await waitFor(() => expect(button).toBeDisabled())
    dropFocus()
    expect(document.body).toHaveFocus()

    if (outcome === 'success') {
      answer.resolve(await ok([row()], { can_manage: true }))
      await waitFor(() => expect(screen.getByLabelText('مسؤول المنصة')).toHaveFocus())
    } else {
      answer.reject(await refuse(422, 'مرفوض').catch((e: unknown) => e))
      await waitFor(() => expect(button).toHaveFocus())
      expect(screen.getByRole('alert')).toHaveTextContent('مرفوض')
    }
  })

  it('keyboard: a user who moved on while it saved is not pulled back', async () => {
    open([row({ owner_lapsed: true })])
    render(<a href="#x">رابط آخر</a>)
    const answer = deferred<unknown>()
    http.put.mockImplementation(() => answer.promise)
    fireEvent.click(await screen.findByRole('button', { name: 'إعادة تعيين روان' }))
    const elsewhere = screen.getByRole('link', { name: 'رابط آخر' })
    act(() => elsewhere.focus())
    answer.resolve(await ok([row()], { can_manage: true }))
    await waitFor(() => expect(screen.queryByText(STOPPED)).toBeNull())
    expect(elsewhere).toHaveFocus()
  })

  it('no longer an active member: they must be replaced, and no re-appoint button is offered', async () => {
    open([row({ owner_lapsed: true })], { members: [SARA] })
    expect(await screen.findByText(/ليس عضوًا نشطًا في الإدارة الآن؛ اختر شخصًا آخر/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /إعادة تعيين/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('مسؤول المنصة'), { target: { value: '12' } })
    expect(screen.queryByText(STOPPED)).toBeNull()
    expect(screen.getByRole('button', { name: 'حفظ مسؤول إنستغرام' })).toBeEnabled()
  })

  it('became a manager: said as such, no button', async () => {
    open([row({ owner_lapsed: true })], { members: [{ ...RAWAN, is_manager: true }, SARA] })
    expect(await screen.findByText(/والمدير يعتمد ولا ينشر/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /إعادة تعيين/ })).toBeNull()
  })

  it('one save covers both: a backup who must be replaced blocks the button until another is picked', async () => {
    open([row({ owner_lapsed: true, backup: { id: 13, name: 'هدى' }, backup_lapsed: true })])
    await screen.findByText(/ليس عضوًا نشطًا/)
    expect(screen.queryByRole('button', { name: /إعادة تعيين/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('البديل'), { target: { value: '12' } })
    expect(screen.getByText('حفظ تغييراتك يعيد تعيين روان أيضًا.')).toBeInTheDocument()
    http.put.mockImplementation(() => ok([row({ backup: SARA })], { can_manage: true }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ مسؤول إنستغرام' }))
    await waitFor(() => expect(http.put.mock.calls[0][1]).toMatchObject({ owner_id: 11, backup_id: 12 }))
  })

  it('both stopped and both members: one button names both', async () => {
    open([row({ owner_lapsed: true, backup: SARA, backup_lapsed: true })])
    expect(await screen.findByRole('button', { name: 'إعادة تعيين روان وسارة' })).toBeInTheDocument()
    expect(screen.getAllByText(STOPPED)).toHaveLength(2)
  })

  it('members not loaded: the state is shown without claiming anything about the person, and no button', async () => {
    open([row({ owner_lapsed: true })], { members: 'fail' })
    await screen.findByText(/تعذّر تحميل أعضاء الإدارة/)
    expect(screen.getByText(STOPPED)).toBeInTheDocument()
    expect(screen.queryByText(/ليس عضوًا نشطًا/)).toBeNull()
    expect(screen.queryByRole('button', { name: /إعادة تعيين/ })).toBeNull()
  })

  it('a viewer sees the state, never the action', async () => {
    open([row({ owner_lapsed: true })], { canManage: false })
    expect(await screen.findByText(STOPPED)).toBeInTheDocument()
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/members', expect.anything()))
    expect(screen.queryByRole('button', { name: /إعادة تعيين|حفظ/ })).toBeNull()
  })
})

describe('b. the server\'s notice after saving a user', () => {
  const NOTICE = 'للإدارة قائد معيّن بالفعل، فبقي كما هو.'
  const USER = { id: 39, name: 'نور', email: 'noor@example.test', role: 'student', is_active: true }
  const base = { name: 'نور', email: 'noor@example.test', role: 'student', password: 'x', password_confirmation: 'x' }

  it('create and update (JSON and with a photo) return it; absent, null or blank = null', async () => {
    http.post.mockImplementation(() => ok(USER, {}, { notice: NOTICE }))
    http.put.mockImplementation(() => ok(USER, {}, { notice: NOTICE }))
    expect((await createAdminUser(base)).notice).toBe(NOTICE)
    expect((await updateAdminUser(39, base)).notice).toBe(NOTICE)
    expect((await updateAdminUser(39, { ...base, remove_avatar: true })).notice).toBe(NOTICE)
    for (const top of [{}, { notice: null }, { notice: '  ' }]) {
      http.put.mockImplementation(() => ok(USER, {}, top))
      expect((await updateAdminUser(39, base)).notice).toBeNull()
    }
  })

  async function saveFromDrawer(top: Raw) {
    http.get.mockImplementation((url: string) => {
      if (url === '/admin/roles/options') return ok([{ value: 'student', label: 'student' }])
      if (url === '/admin/users/39') return ok(USER)
      if (url === '/admin/users') return ok([USER], { total: 1, current_page: 1, per_page: 15, last_page: 1 })

      return ok([])
    })
    http.put.mockImplementation(() => ok(USER, {}, top))
    render(<MemoryRouter><UsersManagementPage /></MemoryRouter>)
    fireEvent.click((await screen.findAllByText('نور'))[0])
    fireEvent.click(await screen.findByRole('button', { name: 'حفظ التغييرات' }))
    await waitFor(() => expect(toasts.default.success).toHaveBeenCalledWith('تم الحفظ'))
  }

  it('the edit drawer shows it beside the success, long enough to read', async () => {
    await saveFromDrawer({ notice: NOTICE })
    expect(toasts.default.warning).toHaveBeenCalledWith(NOTICE, { duration: 20_000 })
  })

  it('without a notice only the success is shown', async () => {
    await saveFromDrawer({})
    expect(toasts.default.warning).not.toHaveBeenCalled()
  })
})

describe('b2. the created-user window', () => {
  it('its fixed layer refuses the margin a spaced parent (space-y-8) gives its children', () => {
    const done = render(<div className="space-y-8"><p>x</p><FormSuccessState open title="تم إنشاء المستخدم" /></div>)
    expect(screen.getByRole('dialog', { name: 'تم إنشاء المستخدم' })).toHaveClass('fixed', 'inset-0', '!m-0')
    done.unmount()
    // The window it follows (the create wizard) sits beside it, with the same fixed layer.
    render(<FormWizardShell open onClose={vi.fn()} title="مستخدم جديد" stepsMeta={[{ id: 1, title: 'البيانات' }]} currentStep={1} progressPercent={0} mainColumn="x" sidebar={null} />)
    expect(screen.getByRole('dialog')).toHaveClass('fixed', 'inset-0', '!m-0')
  })
})

describe('c. /dashboard/marketing/content', () => {
  it('redirects to the planner, declared once and before DashboardAccessGuard like the other old addresses', () => {
    const line = '<Route path="/dashboard/marketing/content" element={<Navigate to={MARKETING_PLANNER_PATH} replace />} />'
    expect(appSource).toContain("const MARKETING_PLANNER_PATH = '/dashboard/marketing/planner'")
    expect(appSource.split(line)).toHaveLength(2)
    expect(appSource.indexOf(line)).toBeLessThan(appSource.indexOf('<Route element={<DashboardAccessGuard />}>'))
  })

  it('an old notice link (with its query) lands on the planner', () => {
    const Where = () => <output data-testid="where">{useLocation().pathname + useLocation().search}</output>
    render(
      <MemoryRouter initialEntries={['/dashboard/marketing/content?piece=01ABC']}>
        <Routes>
          <Route path="/dashboard/marketing/content" element={<Navigate to="/dashboard/marketing/planner" replace />} />
          <Route path="/dashboard/marketing/planner" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/dashboard\/marketing\/planner$/)
  })
})

describe('d. assigning a workshop request\'s marketing task from its window', () => {
  const TASK = { id: 88, title: 'تجهيز مواد النشر', department: { id: 3, name: 'الإعلام' }, assigned_to: null as Raw | null, status: 'idea', priority: 'medium', comments: [], checklist_items: [] }
  const MEMBERS_URL = '/operations/board/task-scope/departments/3/members'
  const boardMeta = {
    scope: 'all', kind: 'all', per_column: 30, column: null, page: 1, counts: { all: 0, tasks: 0, tickets: 0 },
    task_actions: { can_create: false, can_assign: false, can_update: false, manageable_department_ids: [] },
    applied_department_id: 5, default_department_id: 5, default_department_source: 'single', departments: [{ id: 5, name: 'البرامج' }], all_allowed: false, visibility: 'departments',
  }
  const column = (key: string, items: Raw[]) => {
    const c = MY_WORK_COLUMNS.find((x) => x.key === key)!

    return { key, label: c.label, count: items.length, counts: { tasks: items.length, tickets: 0 }, has_more: false, items }
  }

  function serve(opts: { canAssign?: boolean; members?: () => Promise<unknown>; task?: () => { data: Raw; canAssign?: boolean }; cards?: Raw[] } = {}) {
    http.get.mockImplementation((url: string) => {
      if (url === '/operations/work-board/tasks/88') return refuse(403, 'هذه المهمة خارج الإدارات التي تتابعها، فلا يمكنك فتحها.')
      if (url === '/marketing/tasks/88') {
        const t = opts.task?.() ?? { data: TASK, canAssign: opts.canAssign }

        return ok(t.data, { read_only: true, workshop_request_id: 41, ...(t.canAssign === undefined ? {} : { can_assign: t.canAssign }) })
      }
      if (url === MEMBERS_URL) return (opts.members ?? (() => ok([{ id: 11, name: 'روان', role: 'member' }])))()

      return ok({ columns: MY_WORK_COLUMNS.map((c) => column(c.key, c.key === 'planning' ? (opts.cards ?? []) : [])) }, boardMeta)
    })
  }
  const mount = (entry = '/dashboard/operations/board?task=88') =>
    render(<MemoryRouter initialEntries={[entry]}><Routes><Route path="/dashboard/operations/board" element={<OperationsBoardPage />} /></Routes></MemoryRouter>)

  beforeEach(() => {
    who.role = 'department_manager'
  })

  it.each([[undefined], [false]])('can_assign %s: exactly the read-only window of today', async (canAssign) => {
    serve({ canAssign })
    mount()
    expect(await screen.findByTestId('marketing-readonly-note')).toHaveTextContent('للعرض فقط — يُسند لاحقًا من اللوحة')
    expect(screen.queryByTestId('marketing-task-assign')).toBeNull()
  })

  it('the leader picks a member; the window then shows them', async () => {
    let assigned = false
    serve({ task: () => ({ data: { ...TASK, assigned_to: assigned ? { id: 11, name: 'روان' } : null }, canAssign: true }) })
    http.post.mockImplementation(() => {
      assigned = true

      return ok({})
    })
    mount()
    expect(await screen.findByTestId('marketing-readonly-note')).toHaveTextContent('للاطلاع، ويمكنك من هنا إسنادها لعضو من إدارتك.')
    fireEvent.click(screen.getByRole('button', { name: 'إسناد لعضو' }))
    const dialog = await screen.findByTestId('task-reassign-modal')
    fireEvent.change(await within(dialog).findByLabelText(/توجيه المهمة إلى عضو جديد/), { target: { value: '11' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الإسناد للعضو' }))

    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/admin/tasks/88/reassign', { assigned_to: 11, notes: undefined }, { skipErrorToast: true }))
    expect(http.get).toHaveBeenCalledWith(MEMBERS_URL, { skipErrorToast: true })
    await waitFor(() => expect(within(screen.getByTestId('marketing-task-readonly')).getByText('روان')).toBeInTheDocument())
    await waitFor(() => expect(screen.queryByTestId('task-reassign-modal')).toBeNull())
    expect(hot.default.success).toHaveBeenCalledWith('تم إسناد المهمة بنجاح')
    expect(screen.getByRole('button', { name: 'إعادة إسناد' })).toBeInTheDocument()
  })

  it('the answer of the assignment may omit the description and notes: the window keeps them (it reads its task again)', async () => {
    let assigned = false
    const full = { ...TASK, description: 'صمّم إعلان الورشة' }
    serve({ task: () => ({ data: assigned ? { ...full, assigned_to: { id: 11, name: 'روان' } } : full, canAssign: true }) })
    http.post.mockImplementation(() => {
      assigned = true

      return ok({ id: 88, title: TASK.title, assigned_to: { id: 11, name: 'روان' } })
    })
    mount()
    expect(await screen.findByText('صمّم إعلان الورشة')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('marketing-task-assign'))
    fireEvent.change(await screen.findByLabelText(/توجيه المهمة إلى عضو جديد/), { target: { value: '11' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الإسناد للعضو' }))
    await waitFor(() => expect(within(screen.getByTestId('marketing-task-readonly')).getByText('روان')).toBeInTheDocument())
    expect(screen.getByText('صمّم إعلان الورشة')).toBeInTheDocument()
  })

  // The leader by appointment (no tasks.assign): the server drops their note silently. A holder's note is saved.
  const CARD = { key: 'task:88', kind: 'task', id: 88, title: 'تجهيز مواد النشر', column: 'planning', status: 'planning', priority: 'medium', assignee: { id: 12, name: 'سارة' }, acceptance: 'pending', department: { id: 3, name: 'الإعلام' }, capabilities: { can_open: true, can_edit: false, can_reassign: true } }
  const openFrom = {
    'the marketing window': async () => {
      serve({ task: () => ({ data: { ...TASK, assigned_to: { id: 12, name: 'سارة' } }, canAssign: true }) })
      mount()
      fireEvent.click(await screen.findByTestId('marketing-task-assign'))
    },
    'the board card': async () => {
      serve({ cards: [CARD] })
      mount('/dashboard/operations/board')
      fireEvent.click(await screen.findByRole('button', { name: /إسناد|إعادة توجيه/ }))
    },
  }
  const NOTES = /ملاحظات أو تعديلات توجيهية/

  it.each([
    ['the marketing window', []],
    ['the marketing window', undefined],
    ['the board card', ['tasks.create', 'tasks.update']],
    ['the board card', undefined],
  ] as const)('%s, permissions %j (no tasks.assign): no notes field, and no notes sent', async (place, permissions) => {
    who.permissions = permissions && [...permissions]
    http.post.mockImplementation(() => ok({}))
    await openFrom[place]()
    const dialog = await screen.findByTestId('task-reassign-modal')
    await within(dialog).findByRole('option', { name: /روان/ })
    expect(within(dialog).queryByLabelText(NOTES)).toBeNull()
    expect(within(dialog).getByTestId('reassign-confirm-note')).not.toHaveTextContent('ملاحظات')
    fireEvent.change(within(dialog).getByLabelText(/توجيه المهمة إلى عضو جديد/), { target: { value: '11' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الإسناد للعضو' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/admin/tasks/88/reassign', { assigned_to: 11, notes: undefined }, { skipErrorToast: true }))
  })

  it.each([['the marketing window'], ['the board card']] as const)('%s, a holder of tasks.assign: the note is offered and sent', async (place) => {
    who.permissions = ['tasks.assign']
    http.post.mockImplementation(() => ok({}))
    await openFrom[place]()
    const dialog = await screen.findByTestId('task-reassign-modal')
    await within(dialog).findByRole('option', { name: /روان/ })
    expect(within(dialog).getByTestId('reassign-confirm-note')).toHaveTextContent('تحلّ محل ملاحظات المهمة الحالية.')
    fireEvent.change(within(dialog).getByLabelText(/توجيه المهمة إلى عضو جديد/), { target: { value: '11' } })
    fireEvent.change(within(dialog).getByLabelText(NOTES), { target: { value: ' ابدأ بالإعلان ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الإسناد للعضو' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/admin/tasks/88/reassign', { assigned_to: 11, notes: 'ابدأ بالإعلان' }, { skipErrorToast: true }))
  })

  it('a department without members says so and cannot be confirmed; a refused list shows the server\'s reason', async () => {
    serve({ canAssign: true, members: () => ok([]) })
    const first = mount()
    fireEvent.click(await screen.findByTestId('marketing-task-assign'))
    expect(await screen.findByTestId('reassign-members-empty')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'تأكيد الإسناد للعضو' })).toBeDisabled()
    first.unmount()

    serve({ canAssign: true, members: () => refuse(403, 'هذه الإدارة خارج نطاق الإدارات التي تقودها.') })
    mount()
    fireEvent.click(await screen.findByTestId('marketing-task-assign'))
    expect(await screen.findByTestId('reassign-members-error')).toHaveTextContent('خارج نطاق الإدارات التي تقودها')
  })

  it.each([
    [403, 'لا يمكنك إسناد هذه المهمة.'],
    [409, 'أُسندت المهمة لغيره في الأثناء.'],
    [422, 'هذا العضو لديه مهام مفتوحة.'],
    [423, 'هذه المهمة مقفلة ولا يمكن إعادة إسنادها.'],
  ])('%i: the server\'s Arabic reason is shown and the task is read again', async (status, message) => {
    serve({ canAssign: true })
    http.post.mockImplementation(() => refuse(status, message))
    mount()
    fireEvent.click(await screen.findByTestId('marketing-task-assign'))
    fireEvent.change(await screen.findByLabelText(/توجيه المهمة إلى عضو جديد/), { target: { value: '11' } })
    const reads = () => http.get.mock.calls.filter(([u]) => u === '/marketing/tasks/88').length
    const before = reads()
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الإسناد للعضو' }))
    await waitFor(() => expect(hot.default.error).toHaveBeenCalledWith(message))
    await waitFor(() => expect(reads()).toBe(before + 1))
    expect(screen.getByTestId('task-reassign-modal')).toBeInTheDocument()
  })

  it('no longer assignable after a refusal: the dialog closes and the window is read-only again', async () => {
    let locked = false
    serve({ task: () => ({ data: TASK, canAssign: !locked }) })
    http.post.mockImplementation(() => {
      locked = true

      return refuse(423, 'هذه المهمة مقفلة ولا يمكن إعادة إسنادها.')
    })
    mount()
    fireEvent.click(await screen.findByTestId('marketing-task-assign'))
    fireEvent.change(await screen.findByLabelText(/توجيه المهمة إلى عضو جديد/), { target: { value: '11' } })
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الإسناد للعضو' }))
    await waitFor(() => expect(screen.queryByTestId('task-reassign-modal')).toBeNull())
    expect(screen.getByTestId('marketing-readonly-note')).toHaveTextContent('للعرض فقط')
  })

  it('the board offers the assign action on a card with can_reassign alone (no can_create / can_update / can_assign)', async () => {
    const item = { key: 'task:88', kind: 'task', id: 88, title: 'تجهيز مواد النشر', column: 'planning', status: 'planning', priority: 'medium', assignee: null, department: { id: 3, name: 'الإعلام' }, capabilities: { can_open: true, can_edit: false, can_reassign: true } }
    serve({ cards: [item] })
    mount('/dashboard/operations/board')
    fireEvent.click(await screen.findByRole('button', { name: /إسناد|إعادة توجيه/ }))
    expect(await screen.findByTestId('task-reassign-modal')).toBeInTheDocument()
    await waitFor(() => expect(http.get).toHaveBeenCalledWith(MEMBERS_URL, { skipErrorToast: true }))
  })
})

describe('d2. the reassign window: member titles and keyboard focus', () => {
  const task = { id: 5, title: 'مهمة', priority: 'medium', status: 'planning', department: { id: 3, name: 'الإعلام' }, assigned_to: null } as unknown as BoardTask
  const show = (t = task) => <TaskReassignModal task={t} open onClose={vi.fn()} onReassigned={vi.fn()} />

  it('shows the title, else the Arabic name of the role, never a raw key', async () => {
    http.get.mockImplementation(() => ok([
      { id: 1, name: 'ريم', role: 'department_member', role_title: null, kind: 'team' },
      { id: 2, name: 'روان', role: 'department_member', role_title: 'كاتبة محتوى', kind: 'team' },
      { id: 3, name: 'هدى', role: 'department_member', role_title: 'marketing_manager', kind: 'leader' },
      { id: 4, name: 'سارة', role: 'some_new_role', role_title: ' ', kind: 'team' },
      { id: 5, name: 'لمى', role: null, role_title: 'Design Lead', kind: 'team' },
      { id: 60, user_id: 6, name: 'نور', role: 'student', job_title: 'مصممة' },
    ]))
    render(show())
    await screen.findByRole('option', { name: 'ريم (عضو إدارة / فريق)' })
    expect(screen.getAllByRole('option').slice(1).map((o) => o.textContent)).toEqual([
      'ريم (عضو إدارة / فريق)', 'روان (كاتبة محتوى)', 'هدى (مدير التسويق)', 'سارة (عضو)', 'لمى (Design Lead)', 'نور (مصممة)',
    ])
  })

  it('the focus is on the member field while it loads, when it is ready and when the task is read again', async () => {
    const first = deferred<unknown>()
    http.get.mockImplementation(() => first.promise)
    const { rerender } = render(show())
    const select = screen.getByLabelText(/توجيه المهمة إلى عضو جديد/)
    await waitFor(() => expect(select).toHaveFocus())
    expect(select).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('option', { name: 'جاري تحميل الأعضاء...' })).toBeInTheDocument()
    await act(async () => first.resolve(await ok([{ id: 11, name: 'روان', role: 'student' }])))
    expect(screen.getByRole('option', { name: /روان/ })).toBeInTheDocument()
    expect(select).toHaveFocus()

    const second = deferred<unknown>()
    http.get.mockImplementation(() => second.promise)
    rerender(show({ ...task }))
    await waitFor(() => expect(select).toHaveAttribute('aria-busy', 'true'))
    expect(select).toHaveFocus()
    await act(async () => second.reject(await refuse(403, 'خارج نطاقك.').catch((e: unknown) => e)))
    expect(select).toHaveFocus()
    expect(select).toHaveAccessibleDescription('خارج نطاقك.')
  })

  it('a refused assignment brings the focus back to the member field', async () => {
    http.get.mockImplementation(() => ok([{ id: 11, name: 'روان', role: 'student' }]))
    const answer = deferred<unknown>()
    http.post.mockImplementation(() => answer.promise)
    render(show())
    await screen.findByRole('option', { name: /روان/ })
    const select = screen.getByLabelText(/توجيه المهمة إلى عضو جديد/)
    fireEvent.change(select, { target: { value: '11' } })
    const confirm = screen.getByRole('button', { name: 'تأكيد الإسناد للعضو' })
    confirm.focus()
    fireEvent.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    dropFocus()
    await act(async () => answer.reject(await refuse(422, 'مرفوض').catch((e: unknown) => e)))
    await waitFor(() => expect(select).toHaveFocus())
    expect(select).toHaveValue('11')
  })
})

describe('e. «إضافة محتوى»: the owner of a member\'s piece', () => {
  function open(can: Raw) {
    http.get.mockImplementation(() => ok({ id: 3, title: 'حملة', status: 'active', pieces: [], can: { createPieces: true } }))

    return render(
      <AddContentDialog campaigns={[]} defaultCampaign={3} members={[]} can={normalizeModuleCan({ createPiece: true, ...can })} onClose={vi.fn()} onCreated={vi.fn()} onOpenPiece={vi.fn()} />,
    )
  }

  it('a member is told they become the content owner, and has no owner field', async () => {
    open({})
    expect(await screen.findByText(/وتكون أنت مسؤول محتواها/)).toBeInTheDocument()
    expect(screen.queryByLabelText('مسؤول المحتوى')).toBeNull()
  })

  it('a member delegated to assign: they own it unless they pick someone else', async () => {
    open({ assign: true })
    expect(await screen.findByText(/وتكون أنت مسؤول محتواها ما لم تختر غيرك/)).toBeInTheDocument()
    expect(within(screen.getByLabelText('مسؤول المحتوى')).getByRole('option', { name: 'أنت (تلقائيًا)' })).toBeInTheDocument()
  })

  it('the manager picks the owner («غير مُسنَد» stays) and is told nothing of the kind', async () => {
    open({ assign: true, planPieces: true })
    expect(await screen.findByLabelText('مسؤول المحتوى')).toBeInTheDocument()
    expect(screen.queryByText(/وتكون أنت مسؤول محتواها/)).toBeNull()
  })
})
