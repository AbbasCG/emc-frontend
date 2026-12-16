import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { axeCheck } from './axe'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * «مخطط المحتوى»: URL state, the pure planner helpers, the optimistic move with rollback, the routed card window (open from the
 * planner, close back to the same filters, deep link), actions strictly from `can`, the approve-ready summary and «الآن».
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const api = await import('@/api/marketingContentApi')
const q = await import('@/components/marketingContent/planner/plannerQuery')
const helpers = await import('@/components/marketingContent/planner/plannerHelpers')
const { usePieceMove } = await import('@/components/marketingContent/planner/usePieceMove')
const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { approveSummaryText } = await import('@/components/marketingContent/card/cardModel')
const { default: MarketingPlannerPage } = await import('@/pages/marketing/MarketingPlannerPage')

type Raw = Record<string, unknown>

const rawVersion = (over: Raw = {}): Raw => ({ id: 70, platform: 'instagram', platform_label: 'إنستغرام', is_active: true, status: 'draft', lock_version: 1, publications: [], revisions: [], ...over })
const rawPiece = (over: Raw = {}): Raw => ({
  id: 7,
  title: 'إعلان الورشة',
  type: 'post',
  stage: 'writing',
  requires_design: false,
  lock_version: 4,
  campaign: { id: 3, title: 'حملة الربيع' },
  versions: [rawVersion()],
  can: {},
  ...over,
})

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const page = (data: unknown[], can: Raw = {}) => ok(data, { current_page: 1, last_page: 1, total: data.length, per_page: 50, can })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

/** Routes GETs by path: the list, campaigns, members, one piece (detail), its comments and activity. */
function serve(detail: Raw, list: Raw[] = [detail], moduleCan: Raw = {}) {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/pieces') return page(list, moduleCan)
    if (url === '/marketing/content/campaigns') return page([])
    if (url === '/marketing/content/members') return ok([])
    if (url.endsWith('/comments')) return ok([], { can_comment: false })
    if (url.endsWith('/activity')) return ok([])
    if (url.startsWith('/marketing/content/pieces/')) return ok({ ...detail, audience: '' })

    return ok([])
  })
}

function Probe() {
  const loc = useLocation()
  const navigate = useNavigate()

  return (
    <>
      <output data-testid="loc">{loc.pathname + loc.search}</output>
      <button type="button" data-testid="browser-back" onClick={() => navigate(-1)} />
    </>
  )
}

function renderPlanner(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/dashboard/marketing/planner" element={<MarketingPlannerPage />} />
        <Route path="/dashboard/marketing/planner/pieces/:id" element={<MarketingPlannerPage />} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  resetMembersCache()
})

describe('planner URL state', () => {
  it('round-trips filters and drops defaults and garbage', () => {
    const s = q.parsePlannerParams(new URLSearchParams('view=calendar&campaign=3&platform=tiktok&stage=review&owner=x&on_hold=1&late=0&cancelled=1&month=2026-12'))
    expect(s).toEqual({ view: 'calendar', campaign: 3, platform: 'tiktok', stage: 'review', owner: null, onHold: true, late: false, showCancelled: true, month: '2026-12', reviewerQueue: null, overdue: null, unassigned: null, assignee: null, lateReason: null, pieceIds: [] })
    expect(q.plannerSearch(s)).toBe('?view=calendar&campaign=3&platform=tiktok&stage=review&on_hold=1&late=0&cancelled=1&month=2026-12')
    expect(q.plannerSearch(q.DEFAULT_PLANNER_STATE)).toBe('')
    expect(q.parsePlannerParams(new URLSearchParams('view=bogus&platform=myspace&month=2026-13'))).toEqual(q.DEFAULT_PLANNER_STATE)
  })

  it('hides cancelled pieces unless asked (or filtering by the cancelled stage)', () => {
    expect(q.toPieceFilters(q.DEFAULT_PLANNER_STATE).include_cancelled).toBe(false)
    expect(q.toPieceFilters({ ...q.DEFAULT_PLANNER_STATE, stage: 'cancelled' }).include_cancelled).toBe(true)
    expect(q.activeFilterCount({ ...q.DEFAULT_PLANNER_STATE, campaign: 3, showCancelled: true })).toBe(2)
    expect(q.shiftMonth('2026-12', 1)).toBe('2027-01')
  })
})

describe('planner helpers', () => {
  it('groups planned versions by day, lists the unscheduled, finds the next planned instant', () => {
    const planned = api.normalizePiece(
      rawPiece({
        versions: [
          rawVersion({ id: 1, planned_publish_at: '2026-12-20T09:00:00Z' }),
          rawVersion({ id: 2, platform: 'facebook', planned_publish_at: '2026-12-20T10:00:00Z' }),
          rawVersion({ id: 3, platform: 'tiktok', is_active: false, planned_publish_at: '2026-12-21T10:00:00Z' }),
        ],
      }),
    )
    const bare = api.normalizePiece(rawPiece({ id: 8 }))
    const days = helpers.groupByPlannedDay([planned, bare], 'UTC')
    expect([...days.keys()]).toEqual(['2026-12-20'])
    expect(days.get('2026-12-20')?.[0].platforms).toEqual(['instagram', 'facebook'])
    expect(helpers.unscheduledPieces([planned, bare]).map((p) => p.id)).toEqual([8])
    expect(helpers.nextPlannedAt(planned)).toBe('2026-12-20T09:00:00Z')
    expect(helpers.pieceHref(7, '?stage=review')).toBe('/dashboard/marketing/planner/pieces/7?stage=review')
  })
})

describe('usePieceMove', () => {
  const piece = api.normalizePiece(rawPiece({ can: { move: { review: true } } }))

  function setup(onStale = vi.fn()) {
    const hook = renderHook(() => {
      const [pieces, setPieces] = useState([piece])

      return { pieces, ...usePieceMove(setPieces, onStale) }
    })

    return { hook, onStale }
  }

  it('moves optimistically and keeps the server answer', async () => {
    http.post.mockReturnValueOnce(ok(rawPiece({ stage: 'review', stage_label: 'مراجعة', lock_version: 5 })))
    const { hook } = setup()
    await act(async () => {
      await hook.result.current.move(piece, 'review')
    })
    expect(http.post).toHaveBeenCalledWith('/marketing/content/pieces/7/transition', { to: 'review', lock_version: 4 }, expect.anything())
    expect(hook.result.current.pieces[0]).toMatchObject({ stage: 'review', lock_version: 5 })
    expect(toast.successToast).toHaveBeenCalledWith('نُقلت «إعلان الورشة» إلى مراجعة.')
  })

  it('rolls back on refusal, shows the server reason, and re-reads on STALE_WRITE', async () => {
    let settle: () => void = () => {}
    http.post.mockReturnValueOnce(new Promise((_, rej) => { settle = () => reject(409, { message: 'غيّر شخص آخر القطعة؛ حدّث الصفحة.', code: 'STALE_WRITE' }).catch(rej) }))
    const { hook, onStale } = setup()
    let pending: Promise<boolean> = Promise.resolve(false)
    act(() => {
      pending = hook.result.current.move(piece, 'review')
    })
    expect(hook.result.current.pieces[0].stage).toBe('review')
    await act(async () => {
      settle()
      await pending
    })
    expect(hook.result.current.pieces[0]).toBe(piece)
    expect(toast.errorToast).toHaveBeenCalledWith('غيّر شخص آخر القطعة؛ حدّث الصفحة.')
    expect(onStale).toHaveBeenCalledTimes(1)
  })

  it('never sends a move the server did not allow', async () => {
    const { hook } = setup()
    await act(async () => {
      expect(await hook.result.current.move(piece, 'design')).toBe(false)
    })
    expect(http.post).not.toHaveBeenCalled()
  })
})

describe('the routed card window', () => {
  it('opens from the planner and closes back to the same filters', async () => {
    serve(rawPiece())
    renderPlanner('/dashboard/marketing/planner?stage=writing')
    const links = await screen.findAllByRole('link', { name: 'إعلان الورشة' })
    fireEvent.click(links[0])
    const dialog = await screen.findByRole('dialog')
    expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/pieces/7?stage=writing')
    await within(dialog).findByRole('tab', { name: 'المحتوى', selected: true })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق النافذة' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner?stage=writing')
  })

  it('opens on a deep link and closes to the planner with the link filters', async () => {
    serve(rawPiece())
    renderPlanner('/dashboard/marketing/planner/pieces/7?view=list&tab=review')
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('tab', { name: 'المراجعة', selected: true })
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق النافذة' }))
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner?view=list'))
  })

  it('shows actions strictly from can', async () => {
    serve(rawPiece({ can: { move: { review: true, idea: false }, cancel: false } }))
    renderPlanner('/dashboard/marketing/planner/pieces/7')
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByRole('button', { name: 'الخطوة التالية: مراجعة' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'إلغاء القطعة…' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'إعادة إلى مرحلة سابقة…' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'حفظ المحتوى' })).toBeNull()
  })

  it('a viewer without rights gets no action at all', async () => {
    // A text waiting for review: «طلب تعديل» would show if can.requestChanges allowed it.
    serve(rawPiece({ stage: 'review', can: { requestChanges: { instagram: false } }, versions: [rawVersion({ status: 'pending' })] }))
    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=review')
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('نصوص المنصات')
    expect(within(dialog).queryByRole('button', { name: /الخطوة التالية/ })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'اعتماد النسخ الجاهزة' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'طلب تعديل' })).toBeNull()
    // not a reviewer: no reason is made up
    expect(within(dialog).queryByTestId('own-work-instagram')).toBeNull()
    expect(within(dialog).queryByTestId('own-work-all')).toBeNull()
  })

  it('a reviewer sees why a text waiting for review has no approve action: they took part in writing it', async () => {
    const own = rawVersion({ status: 'pending' })
    const other = rawVersion({ id: 71, platform: 'x', platform_label: 'إكس', status: 'pending' })
    const revision = { id: 90, text: 'نص مراجعة', status: 'pending', lock_version: 1, can: { approve: false, requestChanges: false, edit: false, submit: false, discard: false } }
    serve(
      rawPiece({ stage: 'review', can: { approve: true, requestChanges: { instagram: false, x: true } }, versions: [{ ...own, revisions: [revision] }, other] }),
      undefined,
      { review: true },
    )
    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=review')
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('own-work-instagram')).toHaveTextContent('لا يمكنك اعتماد نص شاركت في كتابته أو أنت مسؤول محتواه؛ يعتمده مراجع آخر.')
    expect(within(dialog).getByTestId('own-work-revision-90')).toHaveTextContent('يعتمده مراجع آخر')
    expect(within(dialog).queryByTestId('own-work-x')).toBeNull()
    // another text can still be approved, so the approve-ready button stays and no «everything is yours» note
    expect(within(dialog).getByRole('button', { name: 'اعتماد النسخ الجاهزة' })).toBeTruthy()
    expect(within(dialog).queryByTestId('own-work-all')).toBeNull()
  })

  it('a reviewer whose every waiting text is their own work gets one note instead of the missing approve button', async () => {
    serve(rawPiece({ stage: 'review', can: { approve: false, requestChanges: { instagram: false } }, versions: [rawVersion({ status: 'pending' })] }), undefined, { review: true })
    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=review')
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('own-work-all')).toHaveTextContent('يعتمده مراجع آخر')
    expect(within(dialog).queryByRole('button', { name: 'اعتماد النسخ الجاهزة' })).toBeNull()
    // the row itself says it too
    expect(within(dialog).getByTestId('own-work-instagram')).toBeTruthy()
  })

  it('the content card window has no WCAG A/AA violations (content and review tabs)', async () => {
    serve(rawPiece({ stage: 'review', can: { approve: true, requestChanges: { instagram: false } }, versions: [rawVersion({ status: 'pending' })] }), undefined, { review: true })
    const { unmount } = renderPlanner('/dashboard/marketing/planner/pieces/7')
    let dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('tab', { name: 'المحتوى', selected: true })
    expect(await axeCheck(dialog)).toHaveNoViolations()
    unmount()

    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=review')
    dialog = await screen.findByRole('dialog')
    await within(dialog).findByTestId('own-work-instagram')
    expect(await axeCheck(dialog)).toHaveNoViolations()
  })

  it('approve-ready shows approved / remaining / left-for-another-reviewer counts', async () => {
    serve(rawPiece({ stage: 'review', can: { approve: true }, versions: [rawVersion({ status: 'pending' })] }))
    http.post.mockReturnValueOnce(ok(rawPiece({ stage: 'review', versions: [rawVersion({ status: 'approved' })] }), { approved_count: 1, remaining_count: 1, skipped_own_count: 1 }))
    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=review')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'اعتماد النسخ الجاهزة' }))
    const summary = approveSummaryText({ approved_count: 1, remaining_count: 1, skipped_own_count: 1 })
    expect(await within(dialog).findByText(summary)).toBeTruthy()
    expect(summary).toContain('اعتُمد 1')
    expect(summary).toContain('لمراجع آخر')
    expect(http.post).toHaveBeenCalledWith('/marketing/content/pieces/7/approve-ready', { lock_version: 4 }, expect.anything())
  })

  it('«الآن» logs the publication at the current instant in ISO UTC', async () => {
    serve(rawPiece({ stage: 'approved', can: { logPublish: { instagram: true } }, versions: [rawVersion({ status: 'approved', lock_version: 3 })] }))
    http.post.mockReturnValueOnce(ok(rawPiece({ stage: 'published', versions: [rawVersion({ status: 'published' })] })))
    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=versions')
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(await within(dialog).findByLabelText(/رابط المنشور/), { target: { value: 'https://www.instagram.com/p/abc' } })
    const before = Date.now()
    fireEvent.click(within(dialog).getByRole('button', { name: 'الآن' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'تسجيل النشر' }))
    await waitFor(() => expect(http.post).toHaveBeenCalled())
    const [path, body] = http.post.mock.calls[0] as [string, { post_url: string; published_at: string; lock_version: number }]
    expect(path).toBe('/marketing/content/versions/70/publications')
    expect(body.post_url).toBe('https://www.instagram.com/p/abc')
    expect(body.lock_version).toBe(3)
    expect(body.published_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    expect(Math.abs(Date.parse(body.published_at) - before)).toBeLessThan(5000)
  })
})

describe('stale write (409) in the content tab', () => {
  it('«تحديث القطعة» keeps the user\'s edit and takes a colleague\'s change, and only the edit is sent', async () => {
    const base = rawPiece({ can: { editBase: true }, caption: 'نص قديم', lock_version: 4 })
    let current: Raw = base
    http.get.mockImplementation((url: string) => {
      if (url === '/marketing/content/pieces') return page([base])
      if (url === '/marketing/content/campaigns') return page([])
      if (url.endsWith('/comments') || url.endsWith('/activity')) return ok([])
      if (url.startsWith('/marketing/content/pieces/')) return ok({ ...current, audience: '' })

      return ok([])
    })
    http.patch.mockImplementationOnce(() => reject(409, { message: 'غيّر شخص آخر القطعة؛ حدّثها ثم أعد المحاولة.', code: 'STALE_WRITE', current_lock_version: 5 }))
    renderPlanner('/dashboard/marketing/planner/pieces/7')
    const dialog = await screen.findByRole('dialog')
    const title = await within(dialog).findByLabelText(/^العنوان/)
    fireEvent.change(title, { target: { value: 'عنوان جديد' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ المحتوى' }))
    const refresh = await within(dialog).findByRole('button', { name: 'تحديث القطعة' })
    expect(http.patch).toHaveBeenLastCalledWith('/marketing/content/pieces/7', { title: 'عنوان جديد', lock_version: 4 }, expect.anything())

    // A colleague changed the caption meanwhile.
    current = { ...base, caption: 'نص الزميل', lock_version: 5 }
    fireEvent.click(refresh)
    await waitFor(() => expect((within(dialog).getByLabelText('النص المرافق (الكابشن)') as HTMLTextAreaElement).value).toBe('نص الزميل'))
    expect((within(dialog).getByLabelText(/^العنوان/) as HTMLInputElement).value).toBe('عنوان جديد')

    http.patch.mockReturnValueOnce(ok({ ...current, title: 'عنوان جديد', lock_version: 6, audience: '' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ المحتوى' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(2))
    // The colleague's caption is never sent back over; only the title, with the fresh lock_version.
    expect(http.patch).toHaveBeenLastCalledWith('/marketing/content/pieces/7', { title: 'عنوان جديد', lock_version: 5 }, expect.anything())
  })

  it('rebaseDraft: untouched fields follow the fresh piece, touched ones keep the user value', async () => {
    const { rebaseDraft, draftOf, contentPatch } = await import('@/components/marketingContent/card/cardModel')
    const old = api.normalizePiece(rawPiece({ can: { editBase: true }, caption: 'أ', title: 'ت', audience: '' }))
    const fresh = api.normalizePiece(rawPiece({ can: { editBase: true }, caption: 'ب', title: 'ت', audience: '', lock_version: 5 }))
    const d = { ...draftOf(old), title: 'تعديلي' }
    const r = rebaseDraft(old, fresh, d)
    expect(r.caption).toBe('ب')
    expect(r.title).toBe('تعديلي')
    expect(contentPatch(fresh, r)).toEqual({ title: 'تعديلي' })
  })

  it('an emptied title is refused with «العنوان مطلوب.» and nothing is sent', async () => {
    serve(rawPiece({ can: { editBase: true } }))
    renderPlanner('/dashboard/marketing/planner/pieces/7')
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(await within(dialog).findByLabelText(/^العنوان/), { target: { value: '  ' } })
    expect(within(dialog).getByText('العنوان مطلوب.')).toBeTruthy()
    expect((within(dialog).getByRole('button', { name: 'حفظ المحتوى' }) as HTMLButtonElement).disabled).toBe(true)
    expect(http.patch).not.toHaveBeenCalled()
  })
})

describe('drop target (QA D1)', () => {
  const piece = api.normalizePiece(rawPiece({ stage: 'writing', can: { move: { review: true } } }))

  it('a drop on a refused column is refused locally with an Arabic reason, never moved elsewhere', () => {
    expect(helpers.dropDecision(piece, 'stage:published')).toEqual({ kind: 'refuse', message: expect.stringContaining('منشورة') })
    expect(helpers.dropDecision(piece, 'stage:design')).toEqual({ kind: 'refuse', message: 'لا يمكنك نقل «إعلان الورشة» إلى مرحلة تصميم.' })
    expect(helpers.dropDecision(piece, 'stage:review')).toEqual({ kind: 'move', to: 'review' })
    expect(helpers.dropDecision(piece, 'stage:writing')).toEqual({ kind: 'none' })
    expect(helpers.dropDecision(piece, null)).toEqual({ kind: 'none' })
  })

  it('the target is the column under the pointer, not the nearest accepting one', () => {
    const rect = (left: number) => ({ left, right: left + 100, top: 0, bottom: 400, width: 100, height: 400 })
    const container = (id: string, accepting: boolean) => ({ id, key: id, disabled: false, data: { current: { accepting } }, node: { current: null }, rect: { current: null } })
    const droppableRects = new Map([['stage:published', rect(0)], ['stage:review', rect(110)]])
    const args = {
      active: { id: 'piece:7', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
      collisionRect: { ...rect(60), width: 100 },
      droppableRects,
      droppableContainers: [container('stage:published', false), container('stage:review', true)],
      pointerCoordinates: { x: 40, y: 200 },
    } as unknown as Parameters<typeof helpers.plannerCollision>[0]
    expect(helpers.plannerCollision(args)[0]?.id).toBe('stage:published')
    // No pointer (keyboard): the column the card overlaps most.
    const keyboard = { ...args, pointerCoordinates: null, collisionRect: { ...rect(130) } } as typeof args
    expect(helpers.plannerCollision(keyboard)[0]?.id).toBe('stage:review')
  })
})

describe('comments', () => {
  it('load newest first, show oldest → newest, and page back with «تعليقات أقدم»', async () => {
    const c = (id: number, body: string) => ({ id, body, user: { id: 1, name: 'م' }, created_at: `2026-12-1${id}T10:00:00Z` })
    http.get.mockImplementation((url: string, cfg?: { params?: Raw }) => {
      if (url === '/marketing/content/pieces') return page([rawPiece()])
      if (url === '/marketing/content/campaigns') return page([])
      if (url.endsWith('/comments')) {
        return cfg?.params?.page === 2 ?
            ok([c(1, 'أول')], { current_page: 2, last_page: 2, can_comment: false })
          : ok([c(3, 'ثالث'), c(2, 'ثاني')], { current_page: 1, last_page: 2, can_comment: false })
      }
      if (url.endsWith('/activity')) return ok([])
      if (url.startsWith('/marketing/content/pieces/')) return ok({ ...rawPiece(), audience: '' })

      return ok([])
    })
    renderPlanner('/dashboard/marketing/planner/pieces/7?tab=review')
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('ثالث')
    const order = () => [...dialog.querySelectorAll('li p.whitespace-pre-wrap')].map((n) => n.textContent).filter((t) => ['أول', 'ثاني', 'ثالث'].includes(t ?? ''))
    expect(order()).toEqual(['ثاني', 'ثالث'])
    fireEvent.click(within(dialog).getByRole('button', { name: 'تعليقات أقدم' }))
    await within(dialog).findByText('أول')
    expect(order()).toEqual(['أول', 'ثاني', 'ثالث'])
    expect(within(dialog).queryByRole('button', { name: 'تعليقات أقدم' })).toBeNull()
  })
})

describe('browser Back on the card with unsaved input', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
  })

  it('keeps the card mounted, steps forward to it again and asks before discarding', async () => {
    serve(rawPiece({ can: { editBase: true } }))
    renderPlanner('/dashboard/marketing/planner?stage=writing')
    fireEvent.click((await screen.findAllByRole('link', { name: 'إعلان الورشة' }))[0])
    const dialog = await screen.findByRole('dialog', { name: 'إعلان الورشة' })
    fireEvent.change(await within(dialog).findByLabelText(/^العنوان/), { target: { value: 'عنوان لم يُحفظ' } })
    await act(async () => {
      fireEvent.click(screen.getByTestId('browser-back'))
    })
    expect(await screen.findByText('تجاهل التغييرات؟')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/pieces/7?stage=writing'))
    expect((within(dialog).getByLabelText(/^العنوان/) as HTMLInputElement).value).toBe('عنوان لم يُحفظ')
  })
})

describe('planner count wording', () => {
  it('says the count in Arabic («قطعتان», not «2 قطعة») when opened from an overview filter', async () => {
    serve(rawPiece(), [rawPiece({ id: 7 }), rawPiece({ id: 8, title: 'ثانية' })])
    renderPlanner('/dashboard/marketing/planner?view=list&overdue=1')
    expect(await screen.findByText('قطعتان')).toBeInTheDocument()
    expect(screen.queryByText('2 قطعة')).toBeNull()
  })
})
