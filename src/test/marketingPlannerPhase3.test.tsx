import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { axeCheck } from './axe'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * «مخطط المحتوى» phase 3: «إضافة محتوى», «إنشاء خطة الورشة», the Excel import (preview / decisions / confirm) and the export
 * button — routed windows over the planner, every action from the server's `can`, browser Back with unsaved input kept.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const api = await import('@/api/marketingContentApi')
const helpers = await import('@/components/marketingContent/planner/plannerHelpers')
const display = await import('@/components/marketingContent/contentDisplay')
const planModel = await import('@/components/marketingContent/workshopPlan/planModel')
const addModel = await import('@/components/marketingContent/addContent/addContentModel')
const importModel = await import('@/components/marketingContent/import/importModel')
const { resetMembersCache } = await import('@/components/marketingContent/useMarketingMembers')
const { default: MarketingPlannerPage } = await import('@/pages/marketing/MarketingPlannerPage')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const page = (data: unknown[], can: Raw = {}) => ok(data, { current_page: 1, last_page: 1, total: data.length, per_page: 50, can })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const program = { title: 'عندما تخدعنا الرياضيات', starts_at: '2026-12-20T18:00:00Z', start_confirmed: true, duration_minutes: 120, is_free: true, price: null, trainer: 'عاصم هيج', link_available: true }
const campaign = (over: Raw = {}): Raw => ({ id: 3, title: 'عندما تخدعنا الرياضيات', status: 'active', pieces_count: 0, program, can: { createPieces: true, workshopPlan: true }, ...over })
const PLAN_ITEMS = [
  { slot: 'announcement', type: 'announcement', title: 'الإعلان الرئيسي', platforms: ['instagram', 'facebook', 'linkedin', 'whatsapp'], planned_publish_at: '2026-12-15T16:00:00Z', content_due_at: '2026-12-13T09:00:00Z' },
  { slot: 'carousel', type: 'carousel', title: 'كاروسيل تعليمي', platforms: ['instagram', 'facebook'], planned_publish_at: '2026-12-18T16:00:00Z', content_due_at: '2026-12-16T09:00:00Z' },
  { slot: 'morning_reminder', type: 'post', title: 'تذكير صباح الورشة', platforms: ['instagram'], planned_publish_at: '2026-12-20T06:00:00Z', content_due_at: '2026-12-18T09:00:00Z' },
  { slot: 'reminder_30m', type: 'story', title: 'تنبيه قبل البدء بـ30 دقيقة', platforms: ['instagram', 'whatsapp'], planned_publish_at: '2026-12-20T17:30:00Z', content_due_at: '2026-12-18T09:00:00Z' },
  { slot: 'live_now', type: 'story', title: 'بدأت الآن', platforms: ['instagram'], planned_publish_at: '2026-12-20T18:00:00Z', content_due_at: '2026-12-18T09:00:00Z' },
]

/** GETs by path: list, campaigns, members, one campaign, its workshop plan. */
function serve({ moduleCan = {}, camp = campaign(), plan = PLAN_ITEMS }: { moduleCan?: Raw; camp?: Raw; plan?: Raw[] } = {}) {
  http.get.mockImplementation((url: string) => {
    if (url === '/marketing/content/pieces') return page([], moduleCan)
    if (url === '/marketing/content/campaigns') return page([camp])
    if (url === '/marketing/content/members') return ok([{ id: 11, name: 'روان' }])
    if (url === '/marketing/content/campaigns/3') return ok({ ...camp, pieces: [] }, { can: moduleCan })
    if (url === '/marketing/content/campaigns/3/workshop-plan') return ok({ program, items: plan })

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
        <Route path="/dashboard/marketing/planner/new" element={<MarketingPlannerPage />} />
        <Route path="/dashboard/marketing/planner/import" element={<MarketingPlannerPage />} />
        <Route path="/dashboard/marketing/planner/campaigns/:campaignId/workshop-plan" element={<MarketingPlannerPage />} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  )
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  resetMembersCache()
})

describe('pure helpers', () => {
  it('planner window addresses', () => {
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner')).toBeNull()
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner/new/')).toEqual({ kind: 'new' })
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner/import')).toEqual({ kind: 'import' })
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner/pieces/7')).toEqual({ kind: 'piece', id: 7 })
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner/campaigns/3/workshop-plan')).toEqual({ kind: 'plan', id: 3 })
    expect(helpers.plannerWindowOf('/dashboard/marketing/planner/pieces/x')).toBeNull()
    expect(helpers.plannerWindowOf('/dashboard/marketing')).toBeNull()
    expect(helpers.windowKey({ kind: 'plan', id: 3 })).toBe('plan:3')
    expect(helpers.windowKey(null)).toBeNull()
    expect(helpers.parseWindowKey('piece:7')).toEqual({ kind: 'piece', id: 7 })
    expect(helpers.parseWindowKey('import')).toEqual({ kind: 'import' })
    expect(helpers.parseWindowKey('plan:x')).toBeNull()
    expect(helpers.parseWindowKey(null)).toBeNull()
    expect(helpers.workshopPlanHref(3, '?view=list')).toBe('/dashboard/marketing/planner/campaigns/3/workshop-plan?view=list')
  })

  it('Mecca | Netherlands clocks, duration and price', () => {
    expect(display.meccaNlTime('2026-12-20T18:00:00Z')).toMatch(/^.+ مكة \| .+ هولندا$/)
    expect(display.meccaNlTime('2026-12-20T18:00:00Z')).not.toBe(display.meccaNlTime('2026-12-20T19:00:00Z'))
    expect(display.meccaNlAt('2026-12-20T18:00:00Z')).toContain('ديسمبر')
    expect(display.meccaNlTime(null)).toBe('')
    expect(display.meccaNlTime('nope')).toBe('')
    expect(display.meccaNlAt(undefined)).toBe('')
    expect([60, 120, 180, 720, 90, 0].map(display.durationLabel)).toEqual(['ساعة', 'ساعتان', '3 ساعات', '12 ساعة', '90 دقيقة', ''])
    expect(display.priceLabel({ is_free: true, price: '10' })).toBe('مجاني')
    expect(display.priceLabel({ is_free: false, price: null })).toBe('مدفوع')
    expect(display.priceLabel({ is_free: false, price: '25', currency: 'EUR' })).toBe('25 EUR')
  })

  it('workshop plan model: seeded drafts, validation, payload, label', () => {
    const items = PLAN_ITEMS.map(api.normalizePlanItem).filter((x): x is NonNullable<typeof x> => x !== null)
    items[4] = { ...items[4], exists: true }
    const drafts = planModel.draftsOf(items)
    expect(drafts.map((d) => d.checked)).toEqual([true, true, true, true, false])
    expect(planModel.plansDiffer(drafts, planModel.draftsOf(items))).toBe(false)
    const broken = drafts.map((d, i) => (i === 0 ? { ...d, title: ' ' } : i === 1 ? { ...d, platforms: [] } : i === 2 ? { ...d, publishAt: 'soon' } : i === 3 ? { ...d, dueAt: '2026-12-21T10:00', publishAt: '2026-12-20T10:00' } : d))
    expect(planModel.planErrors(broken)).toEqual({
      announcement: 'اكتب عنوان المسودة.',
      carousel: 'اختر منصة واحدة على الأقل.',
      morning_reminder: 'موعد النشر غير صالح.',
      reminder_30m: 'موعد التسليم يجب أن يسبق موعد النشر.',
    })
    expect(planModel.planErrors([{ ...drafts[0], dueAt: 'x' }])).toEqual({ announcement: 'موعد التسليم غير صالح.' })
    const body = planModel.planPayload(drafts)
    expect(body).toHaveLength(4)
    expect(body[0]).toMatchObject({ slot: 'announcement', planned_publish_at: '2026-12-15T16:00:00.000Z', content_due_at: '2026-12-13T09:00:00.000Z', design_due_at: '2026-12-13T09:00:00.000Z' })
    expect(planModel.planPayload([{ ...drafts[0], publishAt: '', dueAt: '' }])[0]).toMatchObject({ planned_publish_at: null, content_due_at: null })
    expect([1, 2, 5].map(planModel.createDraftsLabel)).toEqual(['إنشاء مسودة واحدة', 'إنشاء مسودتين', 'إنشاء 5 مسودات'])
  })

  it('add-content model: suggestion, validation, payload (assign only with can.assign)', () => {
    const items = PLAN_ITEMS.map(api.normalizePlanItem).filter((x): x is NonNullable<typeof x> => x !== null)
    const d = addModel.withSuggestion(addModel.emptyAdd(3), items)
    expect(d.platforms).toEqual(['instagram', 'facebook', 'linkedin', 'whatsapp'])
    expect(d.publishAt).not.toBe('')
    expect(addModel.withSuggestion({ ...d, slot: 'other' }, items).publishAt).toBe('')
    expect(addModel.withSuggestion({ ...d, slot: 'other', manualTimes: true }, items).publishAt).toBe(d.publishAt)
    expect(addModel.withSuggestion({ ...d, slot: 'carousel', manualTimes: true, publishAt: '2026-12-01T10:00' }, items)).toMatchObject({ platforms: ['instagram', 'facebook'], publishAt: '2026-12-01T10:00' })
    expect(addModel.addErrors(addModel.emptyAdd(null))).toEqual({ campaign_id: 'اختر الحملة.', platforms: 'اختر منصة واحدة على الأقل.' })
    expect(addModel.addErrors({ ...d, contentDueAt: '2026-12-30T10:00', designDueAt: 'bad', publishAt: '2026-12-20T10:00' })).toEqual({ content_due_at: 'موعد التسليم يجب أن يسبق موعد النشر.', design_due_at: 'الموعد غير صالح.' })
    expect(addModel.addErrors({ ...d, publishAt: 'bad' })).toMatchObject({ planned_publish_at: 'موعد النشر غير صالح.' })
    expect(addModel.pieceTitle(d, 'ح')).toBe('الإعلان الرئيسي — ح')
    expect(addModel.pieceTitle(d, '')).toBe('الإعلان الرئيسي')
    expect(addModel.pieceTitle({ ...d, title: ' خاص ' }, 'ح')).toBe('خاص')
    const body = addModel.addPayload({ ...d, caption: ' ك ', ownerId: 11 }, 'ح', 'writing', { assign: true, planPieces: true })
    expect(body).toMatchObject({ campaign_id: 3, type: 'announcement', slot: 'announcement', stage: 'writing', caption: 'ك', audience: null, content_owner_id: 11, designer_id: null })
    const member = addModel.addPayload(d, 'ح', 'writing', { assign: false, planPieces: false })
    expect(Object.keys(member).filter((k) => ['content_owner_id', 'designer_id', 'slot', 'stage', 'planned_publish_at'].includes(k))).toEqual([])
  })

  it('import model: defaults, undecided conflicts, payload with confirmed pieces only, counts', () => {
    const batch = api.normalizeImportBatch({
      id: 1,
      rows: [
        { row: 2, group: 'new' },
        { row: 3, group: 'update', piece_id: 7 },
        { row: 4, group: 'update', piece_id: 8, needs_confirmation: true, published: true },
        { row: 5, group: 'update', piece_id: 9, needs_confirmation: true },
        { row: 6, conflict: { code: 'campaign_multiple', campaign_options: [{ id: 3, title: 'ح' }], can_create_campaign: true } },
        { row: 7, conflict: { code: 'unknown_ref' } },
        { row: 8, group: 'unchanged' },
      ],
    })
    const c = importModel.initialChoices(batch)
    expect(c).toEqual({ 2: 'apply', 3: 'apply', 4: 'skip', 5: 'skip' })
    expect(importModel.undecidedRows(batch, c).map((r) => r.row)).toEqual([6, 7])
    expect(importModel.conflictOptions(batch.rows[4]).map((o) => o.value)).toEqual(['campaign:3', 'create', 'skip'])
    expect(importModel.conflictOptions(batch.rows[5]).map((o) => o.value)).toEqual(['skip'])
    const chosen = { ...c, 4: 'apply' as const, 6: 'campaign:3' as const, 7: 'skip' as const }
    // Every decidable row is spoken for: 'apply' for the ticked ones, 'skip' for the rest (unconfirmed row 5, skipped row 7).
    expect(importModel.confirmPayload(batch, chosen)).toEqual({
      decisions: [
        { row: 2, action: 'apply' },
        { row: 3, action: 'apply' },
        { row: 4, action: 'apply' },
        { row: 5, action: 'skip' },
        { row: 6, action: 'apply', campaign_id: 3 },
        { row: 7, action: 'skip' },
      ],
      confirmPieces: [8],
    })
    expect(importModel.confirmPayload(batch, { ...chosen, 6: 'create' }).decisions[4]).toEqual({ row: 6, action: 'apply', create_campaign: true })
    // An unticked new row and an unticked plain update are sent as 'skip' too.
    expect(importModel.confirmPayload(batch, { ...chosen, 2: 'skip', 3: 'skip' }).decisions.slice(0, 2)).toEqual([{ row: 2, action: 'skip' }, { row: 3, action: 'skip' }])
    expect(importModel.confirmCounts(batch, chosen)).toEqual({ create: 2, update: 2, confirmed: 1, skipped: 2 })
    expect(importModel.confirmationText(batch.rows[2])).toContain('سيُنشأ مسودة تعديل ويبقى سجل النشر الأصلي')
    expect(importModel.confirmationText(batch.rows[3])).toContain('سيعود النص إلى مسودة ويُبلَّغ المعنيون')
    expect(importModel.confirmationText({ ...batch.rows[3], confirmation_reason: 'approved' })).toContain('سيعود النص إلى مسودة ويُبلَّغ المعنيون')
    expect(importModel.confirmationLabel(batch.rows[3])).toBe('أؤكد تحديث هذه القطعة')
  })
})

describe('«إضافة محتوى»', () => {
  it('opens from the planner only with can.createPiece, validates, and creates the card with the program block shown', async () => {
    serve({ moduleCan: { createPiece: true, assign: true, planPieces: true } })
    renderPlanner('/dashboard/marketing/planner?view=list')
    fireEvent.click(await screen.findByRole('button', { name: 'إضافة محتوى' }))
    const dialog = await screen.findByTestId('add-content-dialog')
    expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/new?view=list')

    // No campaign yet: both create buttons are hidden until the chosen campaign says can.createPieces.
    expect(within(dialog).queryByRole('button', { name: 'إنشاء البطاقة' })).toBeNull()
    fireEvent.change(within(dialog).getByLabelText('الحملة (برنامج EMC)'), { target: { value: '3' } })
    const facts = await within(dialog).findByTestId('program-facts')
    expect(facts.textContent).toMatch(/مكة \| .+ هولندا/)
    expect(facts.textContent).toContain('ساعتان · مجاني')
    expect(facts.textContent).toContain('رابط البرنامج متاح')
    // The server's proposal for «الإعلان الرئيسي» fills the platforms.
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /إنستغرام/, pressed: true })).toBeTruthy())
    expect(within(dialog).queryByRole('button', { name: /مساعد/ })).toBeNull()

    // Validation: no platform → refused locally, nothing sent.
    for (const name of [/إنستغرام/, /فيسبوك/, /لينكدإن/, /واتساب/]) fireEvent.click(within(dialog).getByRole('button', { name, pressed: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء البطاقة' }))
    expect(await within(dialog).findByText('اختر منصة واحدة على الأقل.')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: /تيليجرام/ }))
    fireEvent.change(within(dialog).getByLabelText('الكابشن'), { target: { value: 'هل تثق بحدسك؟' } })
    fireEvent.change(within(dialog).getByLabelText('الحالة عند الإنشاء'), { target: { value: 'writing' } })
    http.post.mockReturnValueOnce(ok({ id: 41, title: 'الإعلان الرئيسي — عندما تخدعنا الرياضيات', stage: 'writing', stage_label: 'كتابة', versions: [], can: {} }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء البطاقة' }))
    await within(dialog).findByText(/أُنشئت البطاقة/)
    const [url, body] = http.post.mock.calls[0]
    expect(url).toBe('/marketing/content/pieces')
    expect(body).toMatchObject({ campaign_id: 3, slot: 'announcement', type: 'announcement', stage: 'writing', platforms: ['telegram'], caption: 'هل تثق بحدسك؟', planned_publish_at: '2026-12-15T16:00:00.000Z', content_owner_id: null })

    // «فتح البطاقة» replaces the window with the card (Back still returns to the planner).
    http.get.mockImplementation((u: string) => (u.startsWith('/marketing/content/pieces/41') ? ok({ id: 41, title: 'ق', stage: 'writing', versions: [], can: {}, audience: '' }) : ok([], { current_page: 1, last_page: 1, total: 0 })))
    fireEvent.click(within(dialog).getByRole('button', { name: 'فتح البطاقة' }))
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/pieces/41?view=list'))
  })

  it('shows the server refusal next to the form and no create button where the campaign refuses pieces', async () => {
    serve({ moduleCan: { createPiece: true }, camp: campaign({ can: { createPieces: false } }) })
    renderPlanner('/dashboard/marketing/planner/new?campaign=3')
    const dialog = await screen.findByTestId('add-content-dialog')
    expect(await within(dialog).findByText('لا تملك إضافة قطع إلى هذه الحملة.')).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'حفظ كفكرة' })).toBeNull()
    expect(within(dialog).queryByLabelText('مسؤول المحتوى')).toBeNull()
  })

  it('a 422 from the server is shown in Arabic', async () => {
    serve({ moduleCan: { createPiece: true, planPieces: true } })
    renderPlanner('/dashboard/marketing/planner/new?campaign=3')
    const dialog = await screen.findByTestId('add-content-dialog')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /إنستغرام/, pressed: true })).toBeTruthy())
    http.post.mockImplementationOnce(() => reject(422, { message: 'الحملة مؤرشفة؛ لا تُضاف إليها قطع جديدة.', code: 'CAMPAIGN_CLOSED' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ كفكرة' }))
    expect(await within(dialog).findByText('الحملة مؤرشفة؛ لا تُضاف إليها قطع جديدة.')).toBeTruthy()
    expect(http.post.mock.calls[0][1]).toMatchObject({ stage: 'idea' })
  })

  it('browser Back with unsaved input keeps the window and asks «تجاهل التغييرات؟»', async () => {
    serve({ moduleCan: { createPiece: true } })
    renderPlanner('/dashboard/marketing/planner')
    fireEvent.click(await screen.findByRole('button', { name: 'إضافة محتوى' }))
    const dialog = await screen.findByTestId('add-content-dialog')
    fireEvent.change(within(dialog).getByLabelText('الجمهور المستهدف'), { target: { value: 'الطلاب' } })
    await act(async () => {
      fireEvent.click(screen.getByTestId('browser-back'))
    })
    expect(await screen.findByText('تجاهل التغييرات؟')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/new'))
    expect((within(dialog).getByLabelText('الجمهور المستهدف') as HTMLInputElement).value).toBe('الطلاب')
  })

  it('no entry button without can.createPiece', async () => {
    serve({ moduleCan: { createPiece: false } })
    renderPlanner('/dashboard/marketing/planner')
    await screen.findByText('لا قطع محتوى بعد.')
    expect(screen.queryByRole('button', { name: 'إضافة محتوى' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'استيراد Excel' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'تصدير Excel' })).toBeNull()
  })
})

describe('«إنشاء خطة الورشة»', () => {
  async function openPlan() {
    serve()
    renderPlanner('/dashboard/marketing/planner')
    fireEvent.click(await screen.findByRole('button', { name: 'إنشاء خطة الورشة: عندما تخدعنا الرياضيات' }))
    const dialog = await screen.findByTestId('workshop-plan-dialog')
    await within(dialog).findByTestId('plan-item-live_now')

    return dialog
  }

  async function setTime(item: HTMLElement, label: string, time: string) {
    const trigger = within(item).getAllByRole('button').find((b) => b.getAttribute('aria-haspopup') === 'dialog' && b.closest('div')?.textContent?.includes(label)) as HTMLElement
    fireEvent.click(trigger)
    const popover = await screen.findByRole('dialog', { name: label })
    fireEvent.change(within(popover).getByPlaceholderText('00:00'), { target: { value: time } })
    fireEvent.click(within(popover).getByRole('button', { name: 'تأكيد' }))
  }

  it('shows the 5 proposed drafts with Mecca | Netherlands times and creates 5', async () => {
    const dialog = await openPlan()
    expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/campaigns/3/workshop-plan')
    expect(within(dialog).getAllByRole('checkbox', { checked: true })).toHaveLength(5)
    expect(within(dialog).getByTestId('plan-item-reminder_30m').textContent).toMatch(/مكة \| .+ هولندا/)
    http.post.mockReturnValueOnce(ok({ created: PLAN_ITEMS.map((_, i) => ({ id: 50 + i, title: 'م', stage: 'idea', versions: [], can: {} })), skipped: [] }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء 5 مسودات' }))
    expect(await within(dialog).findByText('أُنشئت 5 مسودات بحالة «فكرة»')).toBeTruthy()
    const [url, body] = http.post.mock.calls[0]
    expect(url).toBe('/marketing/content/campaigns/3/workshop-plan')
    expect((body as { items: unknown[] }).items).toHaveLength(5)
    expect((body as { items: { slot: string }[] }).items.map((i) => i.slot)).toEqual(['announcement', 'carousel', 'morning_reminder', 'reminder_30m', 'live_now'])
  })

  it('editing a time keeps the window dirty: Back keeps it and asks «تجاهل التغييرات؟»; the edited time is sent', async () => {
    const dialog = await openPlan()
    await setTime(within(dialog).getByTestId('plan-item-carousel'), 'موعد النشر (بتوقيت جهازك)', '10:30')
    await act(async () => {
      fireEvent.click(screen.getByTestId('browser-back'))
    })
    expect(await screen.findByText('تجاهل التغييرات؟')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/campaigns/3/workshop-plan'))
    fireEvent.click(screen.getByRole('button', { name: 'متابعة التحرير' }))

    http.post.mockReturnValueOnce(ok({ created: [], skipped: [] }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء 5 مسودات' }))
    await waitFor(() => expect(http.post).toHaveBeenCalled())
    const carousel = (http.post.mock.calls[0][1] as { items: { slot: string; planned_publish_at: string }[] }).items[1]
    expect(api.utcIsoToLocalInput(carousel.planned_publish_at)).toMatch(/T10:30$/)
  })

  it('unchecking drafts changes the count; a 422 (no confirmed start) shows the server message', async () => {
    const dialog = await openPlan()
    fireEvent.click(within(within(dialog).getByTestId('plan-item-live_now')).getByRole('checkbox'))
    http.post.mockImplementationOnce(() => reject(422, { message: 'لا يوجد موعد مؤكد للبرنامج؛ اعتمد الموعد أولًا.', code: 'PROGRAM_START_UNCONFIRMED' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء 4 مسودات' }))
    expect(await within(dialog).findByText('لا يوجد موعد مؤكد للبرنامج؛ اعتمد الموعد أولًا.')).toBeTruthy()
  })

  it('without can.workshopPlan: no entry on the strip and a read-only window', async () => {
    serve({ camp: campaign({ can: { workshopPlan: false } }) })
    renderPlanner('/dashboard/marketing/planner/campaigns/3/workshop-plan')
    const dialog = await screen.findByTestId('workshop-plan-dialog')
    expect(await within(dialog).findByText(/لا تملك صلاحية إنشاء خطة الورشة/)).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: /إنشاء .*مسود/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^إنشاء خطة الورشة:/ })).toBeNull()
  })
})

describe('Excel import', () => {
  const batch = {
    id: 12,
    status: 'preview',
    file_name: 'plan.xlsx',
    rows: [
      { row: 2, group: 'new', title: 'إعلان التشفير', platforms: ['instagram'], campaign: { id: 3, title: 'ح' } },
      {
        row: 3,
        group: 'update',
        piece_id: 7,
        title: 'إعلان الرياضيات',
        piece_ref: 'MC-7',
        diffs: [
          { field: 'caption', label: 'الكابشن', from: 'قديم', to: 'جديد' },
          { field: 'platforms', label: 'المنصات', from: ['instagram'], to: ['instagram', 'linkedin'] },
          { field: 'planned_publish_at', label: 'موعد النشر', from: null, to: '2026-12-20T15:00:00+00:00' },
        ],
      },
      { row: 4, group: 'update', piece_id: 8, title: 'كاروسيل منشور', needs_confirmation: true, published: true, piece_stage: 'published', diffs: [{ field: 'cta', label: 'CTA', from: 'أ', to: 'ب' }] },
      { row: 5, group: 'update', piece_id: 9, title: 'تذكير معتمد', needs_confirmation: true, piece_stage: 'approved', diffs: [{ field: 'title', label: 'العنوان', from: 'س', to: 'ص' }] },
      { row: 6, title: 'قطعة أخرى', conflict: { code: 'campaign_multiple', message: 'تطابق الورشة أكثر من حملة.', campaign_options: [{ id: 3, title: 'ح' }], can_create_campaign: true }, notes: ['عمود «ملاحظات» حُفظ كملاحظة'] },
      { row: 7, group: 'unchanged', title: 'بلا تغيير' },
    ],
    not_in_file: [{ piece_id: 30, title: 'قطعة ليست في الملف', stage: 'idea' }],
  }

  async function upload(answer: unknown = batch) {
    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner')
    fireEvent.click(await screen.findByRole('button', { name: 'استيراد Excel' }))
    const dialog = await screen.findByTestId('import-dialog')
    http.post.mockReturnValueOnce(ok(answer))
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'plan.xlsx')] } })
    })
    await within(dialog).findByText('تمت القراءة')
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: معاينة ومطابقة' }))

    return dialog
  }

  it('preview renders every group, the diffs and the notes; an ambiguous row blocks until decided', async () => {
    const dialog = await upload()
    expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/import')
    for (const name of ['تحتاج قرارًا', 'قطع ستُحدَّث', 'قطع جديدة']) expect(within(dialog).getByRole('region', { name })).toBeTruthy()
    expect(within(dialog).getByText(/بلا تغيير \(1\)/)).toBeTruthy()
    expect(within(dialog).getByText(/قطع في المخطط ليست في الملف \(1\)/)).toBeTruthy()
    const update = within(dialog).getByTestId('import-row-3')
    expect(within(update).getByText('قديم')).toBeTruthy()
    expect(within(update).getByText('جديد')).toBeTruthy()
    // Lists with their Arabic names, times in Mecca | Netherlands, nothing as «—».
    expect(within(update).getByText('إنستغرام')).toBeTruthy()
    expect(within(update).getByText('إنستغرام، لينكدإن')).toBeTruthy()
    const timeRow = within(update).getByRole('rowheader', { name: 'موعد النشر' }).closest('tr') as HTMLElement
    expect(timeRow.textContent).toMatch(/—.*مكة \| .+ هولندا/)
    expect(timeRow.textContent).not.toContain('2026-12-20T15')
    expect(within(within(dialog).getByTestId('import-row-4')).getByText(/سيُنشأ مسودة تعديل ويبقى سجل النشر الأصلي/)).toBeTruthy()
    expect(within(dialog).getByText('عمود «ملاحظات» حُفظ كملاحظة')).toBeTruthy()

    const next = within(dialog).getByRole('button', { name: 'التالي: تأكيد الاستيراد' }) as HTMLButtonElement
    expect(next.disabled).toBe(true)
    expect(within(dialog).getByText('صفوف تحتاج قرارًا قبل المتابعة: 1')).toBeTruthy()
    fireEvent.change(within(within(dialog).getByTestId('import-row-6')).getByLabelText('القرار'), { target: { value: 'campaign:3' } })
    expect(next.disabled).toBe(false)
  })

  it('the import preview window has no WCAG A/AA violations', async () => {
    const dialog = await upload()
    await within(dialog).findByTestId('import-row-3')
    expect(await axeCheck(dialog)).toHaveNoViolations()
  })

  it('confirm sends a decision for every row (apply for the ticked, skip for the rest) and the confirmed pieces', async () => {
    const dialog = await upload()
    fireEvent.change(within(within(dialog).getByTestId('import-row-6')).getByLabelText('القرار'), { target: { value: 'create' } })
    fireEvent.click(within(within(dialog).getByTestId('import-row-4')).getByLabelText('أؤكد تحديث هذه القطعة'))
    fireEvent.click(within(within(dialog).getByTestId('import-row-2')).getByLabelText('إنشاء هذه القطعة'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: تأكيد الاستيراد' }))

    const confirmStep = within(dialog).getByTestId('import-confirm')
    const go = within(dialog).getByRole('button', { name: 'استيراد 3 مسودات' }) as HTMLButtonElement
    expect(go.disabled).toBe(true)
    fireEvent.click(within(confirmStep).getByLabelText(/فهمت أن المواد ستُحفظ كمسودات/))
    http.post.mockReturnValueOnce(ok({ created: 1, updated: 2, skipped: 3, revisions: 1 }))
    fireEvent.click(go)
    expect(await within(dialog).findByText('تم الاستيراد')).toBeTruthy()
    const [url, body] = http.post.mock.calls[1]
    expect(url).toBe('/marketing/content/imports/12/confirm')
    expect(body).toEqual({
      decisions: [
        { row: 2, action: 'skip' },
        { row: 3, action: 'apply' },
        { row: 4, action: 'apply' },
        { row: 5, action: 'skip' },
        { row: 6, action: 'apply', create_campaign: true },
      ],
      confirm_pieces: [8],
    })
  })

  it('an identical file says «لا تغييرات»; leaving discards the batch', async () => {
    const dialog = await upload({ id: 13, status: 'preview', file_name: 'plan.xlsx', identical: true, rows: [{ row: 2, group: 'unchanged' }] })
    expect(within(dialog).getByTestId('import-identical').textContent).toContain('لا تغييرات')
    expect(within(dialog).queryByRole('button', { name: 'التالي: تأكيد الاستيراد' })).toBeNull()
    http.post.mockReturnValueOnce(ok(null))
    // Nothing to import, so nothing to lose: it closes without «تجاهل التغييرات؟».
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    expect(screen.queryByRole('button', { name: 'تجاهل وإغلاق' })).toBeNull()
    await waitFor(() => expect(http.post).toHaveBeenLastCalledWith('/marketing/content/imports/13/discard', {}, expect.anything()))
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner'))
  })

  it('a refused upload shows the server message; a wrong file type is refused locally', async () => {
    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner/import')
    const dialog = await screen.findByTestId('import-dialog')
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'plan.csv')] } })
    })
    expect(within(dialog).getByText('اختر ملف Excel (‎.xlsx أو ‎.xls).')).toBeTruthy()
    http.post.mockImplementationOnce(() => reject(422, { message: 'الملف لا يحتوي ورقة «خطة المحتوى».', code: 'IMPORT_SHEET_MISSING' }))
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'plan.xlsx')] } })
    })
    expect(await within(dialog).findByText('الملف لا يحتوي ورقة «خطة المحتوى».')).toBeTruthy()
    expect((within(dialog).getByRole('button', { name: 'التالي: معاينة ومطابقة' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('export', () => {
  const created = vi.fn(() => 'blob:plan')
  const revoked = vi.fn()
  beforeAll(() => {
    URL.createObjectURL = created as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = revoked
  })
  afterEach(() => vi.useRealTimers())

  it('downloads the plan with auth for the filtered campaign (month window in the calendar view)', async () => {
    serve({ moduleCan: { export: true } })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    renderPlanner('/dashboard/marketing/planner?view=calendar&campaign=3&month=2026-12')
    const blob = new Blob(['x'])
    const base = http.get.getMockImplementation()
    http.get.mockImplementation((url: string, cfg?: unknown) => (url === '/marketing/content/export.xlsx' ? Promise.resolve({ data: blob, headers: { 'content-disposition': 'attachment; filename="december.xlsx"' } }) : base?.(url, cfg)))
    fireEvent.click(await screen.findByRole('button', { name: 'تصدير Excel' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(http.get).toHaveBeenCalledWith('/marketing/content/export.xlsx', expect.objectContaining({ params: { campaign_id: 3, from: '2026-12-01', to: '2026-12-31' }, responseType: 'blob' }))
    expect(created).toHaveBeenCalledWith(blob)
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('december.xlsx')
    click.mockRestore()
  })

  it('the object URL lives 10 s before it is revoked (browsers that read it after click())', async () => {
    const { saveBlob, REVOKE_AFTER_MS } = await import('@/components/marketingContent/planner/downloadFile')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    vi.useFakeTimers()
    saveBlob(new Blob(['x']), 'a.xlsx')
    expect(REVOKE_AFTER_MS).toBe(10_000)
    vi.advanceTimersByTime(9_999)
    expect(revoked).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(revoked).toHaveBeenCalledWith('blob:plan')
    click.mockRestore()
  })

  it('a refused export is shown as a toast with the server message', async () => {
    serve({ moduleCan: { export: true } })
    renderPlanner('/dashboard/marketing/planner')
    const base = http.get.getMockImplementation()
    http.get.mockImplementation((url: string, cfg?: unknown) => (url === '/marketing/content/export.xlsx' ? reject(403, { message: 'لا تملك صلاحية التصدير.' }) : base?.(url, cfg)))
    fireEvent.click(await screen.findByRole('button', { name: 'تصدير Excel' }))
    await waitFor(() => expect(toast.errorToast).toHaveBeenCalledWith('لا تملك صلاحية التصدير.'))
  })
})

describe('phase 3 follow-ups', () => {
  it('plan 422: field errors by index are shown under their own drafts', () => {
    const sent = [{ slot: 'announcement' as const, title: 'أ', platforms: [], planned_publish_at: null }, { slot: 'live_now' as const, title: 'ب', platforms: [], planned_publish_at: null }]
    expect(planModel.itemErrorsBySlot({ 'items.1.planned_publish_at': 'بعد بدء البرنامج.', 'items.1.title': 'ثانٍ', 'items.9.x': 'ض', items: 'عام' }, sent)).toEqual({ live_now: 'بعد بدء البرنامج.' })
  })

  it('plan window: a cancelled slot is unchecked and locked with its note; a 422 shows per-item messages', async () => {
    serve({ plan: PLAN_ITEMS.map((i) => (i.slot === 'carousel' ? { ...i, cancelled: true } : i)) })
    renderPlanner('/dashboard/marketing/planner/campaigns/3/workshop-plan')
    const dialog = await screen.findByTestId('workshop-plan-dialog')
    const carousel = await within(dialog).findByTestId('plan-item-carousel')
    expect(within(carousel).getByText('القطعة ملغاة — لن تُعاد')).toBeTruthy()
    const box = within(carousel).getByRole('checkbox') as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.disabled).toBe(true)
    http.post.mockImplementationOnce(() => reject(422, { code: 'VALIDATION_FAILED', message: 'x', errors: { 'items.3.planned_publish_at': ['موعد النشر بعد بدء البرنامج.'] } }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء 4 مسودات' }))
    // Sent order: announcement, morning_reminder, reminder_30m, live_now → index 3 is «بدأت الآن».
    expect(await within(within(dialog).getByTestId('plan-item-live_now')).findByText('موعد النشر بعد بدء البرنامج.')).toBeTruthy()
    expect(within(dialog).getByText('راجع المواعيد المشار إليها تحت المسودات.')).toBeTruthy()
  })

  it('add content without can.planPieces: no slot / stage / publish time sent, no stage picker', async () => {
    serve({ moduleCan: { createPiece: true } })
    renderPlanner('/dashboard/marketing/planner/new?campaign=3')
    const dialog = await screen.findByTestId('add-content-dialog')
    await within(dialog).findByTestId('program-facts')
    // The workshop plan is the manager's: a member never asks for it (no 403), and no platform is preselected.
    expect(http.get.mock.calls.some(([url]) => String(url).endsWith('/workshop-plan'))).toBe(false)
    expect(within(dialog).queryByRole('button', { name: /إنستغرام/, pressed: true })).toBeNull()
    expect(within(dialog).queryByText('اختر منصة واحدة على الأقل.')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: /إنستغرام/ }))
    expect(within(dialog).queryByLabelText('الحالة عند الإنشاء')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'حفظ كفكرة' })).toBeNull()
    expect(within(dialog).getByText(/يحدّدهما مدير الإعلام والتسويق/)).toBeTruthy()
    http.post.mockImplementationOnce(() => reject(403, { code: 'PLANNING_FIELDS_FORBIDDEN' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء البطاقة' }))
    expect(await within(dialog).findByText('تحديد موعد النشر والمرحلة لمدير الإعلام والتسويق.')).toBeTruthy()
    const body = http.post.mock.calls[0][1] as Raw
    expect(['slot', 'stage', 'planned_publish_at'].filter((k) => k in body)).toEqual([])
  })

  const followBatch = {
    id: 21,
    status: 'preview',
    file_name: 'plan.xlsx',
    rows: [
      { row: 2, group: 'conflict', piece_id: 7, title: 'إعلان', conflict: { code: 'edited_in_app', message: 'عُدّل الكابشن في التطبيق وفي الملف.' }, diffs: [{ field: 'caption', label: 'الكابشن', from: 'نص التطبيق', to: 'نص الملف' }] },
      { row: 3, title: 'ملغاة', conflict: { code: 'piece_cancelled', message: 'القطعة ملغاة — لن تُعاد' } },
      { row: 4, group: 'update', piece_id: 9, title: 'بانتظار الموافقة', needs_confirmation: true, piece_stage: 'review', diffs: [{ field: 'cta', label: 'CTA', from: 'أ', to: 'ب' }] },
    ],
  }

  async function openImport(answer: unknown) {
    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner/import')
    const dialog = await screen.findByTestId('import-dialog')
    http.post.mockReturnValueOnce(ok(answer))
    await act(async () => {
      fireEvent.change(dialog.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'plan.xls')] } })
    })
    await within(dialog).findByText('تمت القراءة')

    return dialog
  }

  it('edited in app: both values shown, applied only when confirmed; cancelled rows are informational; pending note', async () => {
    const dialog = await openImport(followBatch)
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: معاينة ومطابقة' }))
    const edited = within(dialog).getByTestId('import-row-2')
    expect(within(edited).getByRole('columnheader', { name: 'في التطبيق' })).toBeTruthy()
    expect(within(edited).getByText('نص التطبيق')).toBeTruthy()
    expect(within(edited).getByText('نص الملف')).toBeTruthy()
    expect(within(within(dialog).getByRole('region', { name: 'لن تُستورد' })).getByText('القطعة ملغاة — لن تُعاد')).toBeTruthy()
    expect(within(within(dialog).getByTestId('import-row-4')).getByText(/سيعود النص إلى مسودة ويُبلَّغ المعنيون/)).toBeTruthy()
    // No campaign decision is needed, so the user can go on; nothing is applied until confirmed.
    const next = within(dialog).getByRole('button', { name: 'التالي: تأكيد الاستيراد' }) as HTMLButtonElement
    expect(next.disabled).toBe(false)
    fireEvent.click(within(edited).getByLabelText('أؤكد استبدال قيم التطبيق بقيم الملف'))
    fireEvent.click(next)
    fireEvent.click(within(within(dialog).getByTestId('import-confirm')).getByLabelText(/فهمت أن المواد/))
    http.post.mockReturnValueOnce(
      ok({ created: 0, updated: 0, skipped: 1, revisions: 0, rows: [{ row: 2, piece_id: 7, result: 'stale', message: 'تغيّرت القطعة بعد المعاينة.' }] }),
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'استيراد مسودة واحدة' }))
    const attention = await within(dialog).findByTestId('import-attention')
    expect(http.post.mock.calls[1][1]).toEqual({ decisions: [{ row: 2, action: 'apply' }, { row: 4, action: 'skip' }], confirm_pieces: [7] })
    expect(within(attention).getByText(/الصف 2 · تغيّرت القطعة منذ المعاينة: تغيّرت القطعة بعد المعاينة./)).toBeTruthy()

    // «إعادة المعاينة» uploads the same file again.
    http.post.mockReturnValueOnce(ok({ ...followBatch, id: 22 }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إعادة المعاينة' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(3))
    expect(http.post.mock.calls[2][0]).toBe('/marketing/content/imports')
    expect(await within(dialog).findByText('تمت القراءة')).toBeTruthy()
  })

  it('an expired preview (410) offers «إعادة المعاينة»; formula cells are listed', async () => {
    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner/import')
    const dialog = await screen.findByTestId('import-dialog')
    http.post.mockImplementationOnce(() => reject(422, { code: 'IMPORT_FORMULAS', message: 'الملف يحتوي صيغًا.', cells: ['C7', 'D9'] }))
    await act(async () => {
      fireEvent.change(dialog.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'plan.xlsx')] } })
    })
    expect(await within(dialog).findByText('C7، D9')).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'إعادة المعاينة' })).toBeNull()

    http.post.mockReturnValueOnce(ok({ id: 30, status: 'preview', rows: [{ row: 2, group: 'new', title: 'ج' }] }))
    await act(async () => {
      fireEvent.change(dialog.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'plan.xlsx')] } })
    })
    await within(dialog).findByText('تمت القراءة')
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: معاينة ومطابقة' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: تأكيد الاستيراد' }))
    fireEvent.click(within(within(dialog).getByTestId('import-confirm')).getByLabelText(/فهمت أن المواد/))
    http.post.mockImplementationOnce(() => reject(410, { code: 'IMPORT_EXPIRED', message: 'انتهت صلاحية المعاينة.' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'استيراد مسودة واحدة' }))
    expect(await within(dialog).findByText('انتهت صلاحية المعاينة.')).toBeTruthy()
    http.post.mockReturnValueOnce(ok({ id: 31, status: 'preview', rows: [{ row: 2, group: 'new', title: 'ج' }] }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إعادة المعاينة' }))
    await within(dialog).findByText('تمت القراءة')
    expect(within(dialog).queryByText('انتهت صلاحية المعاينة.')).toBeNull()
  })

  it('import model: an edit conflict is a confirmation, not a decision; skipped rows never apply', () => {
    const b = api.normalizeImportBatch(followBatch)
    const c = importModel.initialChoices(b)
    expect(c).toEqual({ 2: 'skip', 4: 'skip' })
    expect(importModel.undecidedRows(b, c)).toEqual([])
    expect(importModel.isApplied(b.rows[1], 'apply')).toBe(false)
    expect(importModel.confirmPayload(b, { ...c, 2: 'apply', 4: 'apply' })).toEqual({ decisions: [{ row: 2, action: 'apply' }, { row: 4, action: 'apply' }], confirmPieces: [7, 9] })
    expect(importModel.confirmPayload(b, c).decisions).toEqual([{ row: 2, action: 'skip' }, { row: 4, action: 'skip' }])
    expect(importModel.confirmCounts(b, { ...c, 2: 'apply' })).toEqual({ create: 0, update: 1, confirmed: 1, skipped: 1 })
    expect(importModel.confirmationLabel(b.rows[0])).toBe('أؤكد استبدال قيم التطبيق بقيم الملف')
    expect(importModel.confirmationText(b.rows[0])).toContain('يستبدل قيم التطبيق')
    expect(importModel.attentionRows({ rows: [{ result: 'stale' }, { result: 'failed' }, { result: 'needs_confirmation' }, { result: 'conflict' }, { result: 'updated' }, { result: 'skipped' }] })).toBe(4)
    expect(importModel.CONFIRMATION_CHIPS[b.rows[2].confirmation_reason ?? 'approved']).toBe('بانتظار الموافقة أو التعديل')
    expect(importModel.diffText('platforms', [])).toBe('—')
    expect(importModel.diffText('platforms', ['whatsapp', 'other'])).toBe('واتساب، other')
    expect(importModel.diffText('content_due_at', 'not a date')).toBe('not a date')
    expect(importModel.diffText('caption', 'نص')).toBe('نص')
  })

  it('the card shows the slot, the proposed publish time in Mecca | Netherlands and the import notes', async () => {
    http.get.mockImplementation((url: string) => {
      if (url === '/marketing/content/pieces') return page([])
      if (url === '/marketing/content/campaigns') return page([])
      if (url.endsWith('/comments')) return ok([], { can_comment: false })
      if (url.endsWith('/activity')) return ok([])
      if (url.startsWith('/marketing/content/pieces/')) {
        return ok({ id: 7, title: 'ق', stage: 'idea', versions: [], can: {}, audience: '', slot: 'reminder_30m', proposed_publish_at: '2026-12-20T17:30:00Z', import_notes: { source: 'من عمود الملاحظات', formats: { instagram: 'Reel' } } })
      }

      return ok([])
    })
    renderPlanner('/dashboard/marketing/planner/pieces/7')
    const facts = await screen.findByTestId('planning-facts')
    expect(facts.textContent).toContain('تنبيه قبل البدء بـ30 دقيقة')
    expect(facts.textContent).toContain('موعد النشر المقترح')
    expect(facts.textContent).toMatch(/مكة \| .+ هولندا/)
    expect(within(facts).getByText('ملاحظات الاستيراد (2)')).toBeTruthy()
    expect(within(facts).getByText('المصدر/ملاحظات التحقق:')).toBeTruthy()
    expect(within(facts).getByText('من عمود الملاحظات')).toBeTruthy()
    expect(within(facts).getByText('المقاسات المقترحة:')).toBeTruthy()
    expect(within(facts).getByText('إنستغرام: Reel')).toBeTruthy()
  })
})

describe('review fixes', () => {
  const PAST = '2020-01-06T09:00:00Z'

  it('Arabic counts, the published-of label, past instants, campaign switch and hand-picked platforms', () => {
    const { countLabel, NOUNS, publishedOfLabel, isPast } = display
    expect([0, 1, 2, 3, 10, 11, 100, 103, 111].map((n) => countLabel(n, NOUNS.piece))).toEqual([
      'لا قطع', 'قطعة واحدة', 'قطعتان', '3 قطع', '10 قطع', '11 قطعة', '100 قطعة', '103 قطع', '111 قطعة',
    ])
    expect(countLabel(2, NOUNS.piece, 'acc')).toBe('قطعتين')
    expect(countLabel(2, NOUNS.platform)).toBe('منصتان')
    expect(countLabel(2, NOUNS.draft, 'acc')).toBe('مسودتين')
    expect(countLabel(5, NOUNS.draft)).toBe('5 مسودات')
    expect(countLabel(1, NOUNS.row)).toBe('صف واحد')
    expect(countLabel(12, NOUNS.row)).toBe('12 صفًا')
    expect(countLabel(1, NOUNS.revision)).toBe('مسودة تعديل واحدة')
    expect(countLabel(2, NOUNS.campaign)).toBe('حملتان')
    expect(countLabel(8, NOUNS.campaign)).toBe('8 حملات')
    expect(publishedOfLabel(2, 5)).toBe('منشور 2 من 5 نسخ')
    expect(publishedOfLabel(1, 2)).toBe('منشور 1 من نسختين')
    expect(publishedOfLabel(0, 1)).toBe('منشور 0 من نسخة واحدة')
    expect(publishedOfLabel(0, 0)).toBe('لا نسخ بعد')
    expect(planModel.createdDraftsLabel(1)).toBe('أُنشئت مسودة واحدة')
    expect(planModel.createdDraftsLabel(2)).toBe('أُنشئت مسودتان')
    expect(planModel.createdDraftsLabel(0)).toBe('لم تُنشأ مسودات')
    expect(planModel.createDraftsLabel(0)).toBe('إنشاء المسودات')
    // The import result: only the clauses that count something, each number agreeing with its noun and case.
    expect(importModel.resultSentence({ created: 2, updated: 0, revisions: 1, campaigns_created: 8, skipped: 1 })).toBe(
      'أُنشئت قطعتان، وأُنشئت مسودة تعديل واحدة لقطع منشورة، وأُنشئت 8 حملات من أسماء الورش في الملف، وتُخطّي صف واحد. كل ما استُورد محفوظ كمسودات.',
    )
    expect(importModel.resultSentence({ created: 1, updated: 11, revisions: 0, campaigns_created: 0, skipped: 0 })).toBe('أُنشئت قطعة واحدة، وحُدِّثت 11 قطعة. كل ما استُورد محفوظ كمسودات.')
    expect(importModel.resultSentence({ created: 0, updated: 0, revisions: 0, campaigns_created: 0, skipped: 3 })).toBe('لم تُطبَّق أي قطعة، وتُخطّي 3 صفوف.')
    expect(api.normalizeImportRow({ row: 2 }).platforms_not_removed).toEqual([])
    expect(api.normalizeImportRow({ row: 2, platforms_not_removed: ['facebook', 'nope', 'whatsapp'] }).platforms_not_removed).toEqual(['facebook', 'whatsapp'])
    expect(isPast(PAST)).toBe(true)
    expect(isPast('2999-01-01T00:00:00Z')).toBe(false)
    expect(isPast(null)).toBe(false)
    expect(isPast('soon')).toBe(false)
    expect(planModel.createDraftsLabel(12)).toBe('إنشاء 12 مسودة')

    const items = PLAN_ITEMS.map(api.normalizePlanItem).filter((x): x is NonNullable<typeof x> => x !== null)
    const suggested = addModel.withSuggestion(addModel.emptyAdd(3), items)
    expect(suggested.publishAt).not.toBe('')
    // Another campaign: the previous campaign's suggested times go; typed times and members' due dates stay.
    expect(addModel.withCampaign(suggested, 4, true)).toMatchObject({ campaignId: 4, publishAt: '', contentDueAt: '', designDueAt: '' })
    expect(addModel.withCampaign({ ...suggested, manualTimes: true }, 4, true).publishAt).toBe(suggested.publishAt)
    expect(addModel.withCampaign(suggested, 4, false).publishAt).toBe(suggested.publishAt)
    // Platforms picked by hand survive a new suggestion; untouched ones follow it.
    const mine = { ...suggested, platforms: ['telegram' as const], manualPlatforms: true, slot: 'carousel' as const }
    expect(addModel.withSuggestion(mine, items).platforms).toEqual(['telegram'])
    expect(addModel.withSuggestion({ ...mine, manualPlatforms: false }, items).platforms).toEqual(['instagram', 'facebook'])
  })

  it('add content: suggestions follow the campaign, hand-picked platforms stay, a past time is flagged, the planner refreshes', async () => {
    const other = { id: 4, title: 'حملة بلا برنامج', status: 'active', pieces_count: 0, program: null, can: { createPieces: true, workshopPlan: false } }
    const pastPlan = PLAN_ITEMS.map((i) => (i.slot === 'announcement' ? { ...i, planned_publish_at: PAST, content_due_at: PAST } : i))
    http.get.mockImplementation((url: string) => {
      if (url === '/marketing/content/pieces') return page([], { createPiece: true, planPieces: true })
      if (url === '/marketing/content/campaigns') return page([campaign(), other])
      if (url === '/marketing/content/members') return ok([])
      if (url === '/marketing/content/campaigns/3') return ok({ ...campaign(), pieces: [] })
      if (url === '/marketing/content/campaigns/4') return ok({ ...other, pieces: [] })
      if (url === '/marketing/content/campaigns/3/workshop-plan') return ok({ program, items: pastPlan })

      return ok([])
    })
    renderPlanner('/dashboard/marketing/planner/new?campaign=3')
    const dialog = await screen.findByTestId('add-content-dialog')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /إنستغرام/, pressed: true })).toBeTruthy())
    const times = within(dialog).getByTestId('add-times')
    expect(within(times).getAllByText('الموعد مضى').length).toBeGreaterThan(0)

    // Hand-picked platforms are not overwritten by another slot's suggestion.
    fireEvent.click(within(dialog).getByRole('button', { name: /فيسبوك/, pressed: true }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'كاروسيل تعليمي' }))
    expect(within(dialog).getByRole('button', { name: /فيسبوك/, pressed: false })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: /لينكدإن/, pressed: true })).toBeTruthy()

    // Another campaign (no program, no plan): the suggested times are cleared, never carried over.
    fireEvent.change(within(dialog).getByLabelText('الحملة (برنامج EMC)'), { target: { value: '4' } })
    await waitFor(() => expect(within(within(dialog).getByTestId('add-times')).getAllByText('حدّد يدويًا')).toHaveLength(3))
    expect(http.get.mock.calls.some(([u]) => u === '/marketing/content/campaigns/4/workshop-plan')).toBe(false)

    const before = http.get.mock.calls.filter(([u]) => u === '/marketing/content/pieces').length
    http.post.mockReturnValueOnce(ok({ id: 42, title: 'ك', stage: 'idea', stage_label: 'فكرة', versions: [], can: {} }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إنشاء البطاقة' }))
    await within(dialog).findByText(/أُنشئت البطاقة/)
    await waitFor(() => expect(http.get.mock.calls.filter(([u]) => u === '/marketing/content/pieces').length).toBeGreaterThan(before))
    expect(http.post.mock.calls[0][1]).toMatchObject({ campaign_id: 4, planned_publish_at: null })
  })

  it('plan: an existing slot is locked; opening it with edited drafts asks first; a past time is flagged', async () => {
    serve({ plan: PLAN_ITEMS.map((i) => (i.slot === 'live_now' ? { ...i, exists: true, existing_piece_id: 77 } : i.slot === 'announcement' ? { ...i, planned_publish_at: PAST } : i)) })
    renderPlanner('/dashboard/marketing/planner/campaigns/3/workshop-plan')
    const dialog = await screen.findByTestId('workshop-plan-dialog')
    const live = await within(dialog).findByTestId('plan-item-live_now')
    const box = within(live).getByRole('checkbox') as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.disabled).toBe(true)
    expect(within(live).getByText(/لا تُنشأ مرة أخرى/)).toBeTruthy()
    expect(within(within(dialog).getByTestId('plan-item-announcement')).getByText('الموعد مضى')).toBeTruthy()

    // Edited drafts: «فتح القطعة الموجودة» asks first; «متابعة التحرير» stays.
    fireEvent.change(within(within(dialog).getByTestId('plan-item-carousel')).getByLabelText('عنوان المسودة'), { target: { value: 'كاروسيل معدّل' } })
    fireEvent.click(within(live).getByRole('button', { name: 'فتح القطعة الموجودة' }))
    fireEvent.click(await screen.findByRole('button', { name: 'متابعة التحرير' }))
    expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/campaigns/3/workshop-plan')
    fireEvent.click(within(live).getByRole('button', { name: 'فتح القطعة الموجودة' }))
    fireEvent.click(await screen.findByRole('button', { name: 'تجاهل وفتح القطعة' }))
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner/pieces/77'))
  })

  it('import: read-only without can.import; a drop while uploading is ignored; a failed batch and a failed upload close without a prompt', async () => {
    serve({ moduleCan: { createPiece: true } })
    const first = renderPlanner('/dashboard/marketing/planner/import')
    const ro = await screen.findByTestId('import-dialog')
    expect(await within(ro).findByTestId('import-read-only')).toBeTruthy()
    expect(within(ro).getByText(/الاستيراد لمدير الإعلام والتسويق/)).toBeTruthy()
    expect(ro.querySelector('input[type="file"]')).toBeNull()
    first.unmount()

    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner/import')
    const dialog = await screen.findByTestId('import-dialog')
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/marketing/content/pieces', expect.anything()))
    let answer: (v: unknown) => void = () => undefined
    http.post.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'one.xlsx')] } })
    })
    const zone = input.closest('label') as HTMLElement
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['y'], 'two.xlsx')] } })
    expect(http.post).toHaveBeenCalledTimes(1)
    await act(async () => {
      answer({ data: { success: true, data: { id: 50, status: 'failed', rows: [] }, meta: {} } })
    })
    expect(await within(dialog).findByText(/تعذّر تجهيز المعاينة لهذا الملف/)).toBeTruthy()

    // Nothing was read: «إلغاء» closes at once (no «تجاهل التغييرات؟»).
    fireEvent.click(within(dialog).getByRole('button', { name: 'إلغاء' }))
    expect(screen.queryByRole('button', { name: 'تجاهل وإغلاق' })).toBeNull()
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner'))
  })

  it('import result: unconfirmed and undecided rows are listed with the stale ones', async () => {
    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner/import')
    const dialog = await screen.findByTestId('import-dialog')
    http.post.mockReturnValueOnce(ok({ id: 60, status: 'preview', rows: [{ row: 2, group: 'new', title: 'ج' }] }))
    await act(async () => {
      fireEvent.change(dialog.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'plan.xlsx')] } })
    })
    await within(dialog).findByText('تمت القراءة')
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: معاينة ومطابقة' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: تأكيد الاستيراد' }))
    fireEvent.click(within(within(dialog).getByTestId('import-confirm')).getByLabelText(/فهمت أن المواد/))
    http.post.mockReturnValueOnce(
      ok({ created: 0, rows: [{ row: 2, result: 'needs_confirmation', message: 'أكّد القطعة.' }, { row: 3, result: 'conflict', message: null }, { row: 4, result: 'created' }] }),
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'استيراد مسودة واحدة' }))
    const box = await within(dialog).findByTestId('import-attention')
    expect(box.textContent).toContain('صفوف لم تُطبَّق: 2')
    expect(within(box).getByText('الصف 2 · يحتاج تأكيد القطعة: أكّد القطعة.')).toBeTruthy()
    expect(within(box).getByText('الصف 3 · يحتاج قرارًا')).toBeTruthy()
  })
})

describe('last fixes', () => {
  async function preview(answer: Raw) {
    serve({ moduleCan: { import: true } })
    renderPlanner('/dashboard/marketing/planner/import')
    const dialog = await screen.findByTestId('import-dialog')
    http.post.mockReturnValueOnce(ok(answer))
    await act(async () => {
      fireEvent.change(dialog.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(['x'], 'plan.xlsx')] } })
    })
    await within(dialog).findByText('تمت القراءة')
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: معاينة ومطابقة' }))

    return dialog
  }

  it('an all-unchanged preview (not marked identical) closes with «إغلاق» and no prompt; kept platforms are explained', async () => {
    const dialog = await preview({
      id: 70,
      status: 'preview',
      identical: false,
      rows: [
        { row: 2, group: 'unchanged', title: 'إعلان', platforms_not_removed: ['facebook', 'linkedin'] },
        { row: 3, title: 'ملغاة', conflict: { code: 'piece_cancelled' } },
      ],
    })
    expect(within(dialog).getByTestId('import-nothing')).toBeTruthy()
    expect(within(dialog).getByTestId('import-platforms-kept')).toBeTruthy()
    expect(within(dialog).getByTestId('import-row-2-kept').textContent).toContain('حذف منصة من ملف Excel لا يحذفها من البطاقة — تبقى: فيسبوك، لينكدإن')
    expect(within(dialog).queryByRole('button', { name: 'التالي: تأكيد الاستيراد' })).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'رجوع' })).toBeNull()
    http.post.mockReturnValueOnce(ok(null))
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    expect(screen.queryByRole('button', { name: 'تجاهل وإغلاق' })).toBeNull()
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/dashboard/marketing/planner'))
    expect(http.post).toHaveBeenLastCalledWith('/marketing/content/imports/70/discard', {}, expect.anything())
  })

  it('a preview with a row to apply still asks before closing; update rows show the kept platforms; the button reads «استيراد مسودتين»', async () => {
    const dialog = await preview({
      id: 71,
      status: 'preview',
      rows: [
        { row: 2, group: 'new', title: 'ج' },
        { row: 3, group: 'update', piece_id: 7, title: 'ت', platforms_not_removed: ['whatsapp'], diffs: [{ field: 'caption', label: 'الكابشن', from: 'أ', to: 'ب' }] },
      ],
    })
    expect(within(dialog).getByTestId('import-row-3-kept').textContent).toContain('تبقى: واتساب')
    expect(within(dialog).queryByTestId('import-nothing')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'التالي: تأكيد الاستيراد' }))
    expect(within(dialog).getByRole('button', { name: 'استيراد مسودتين' })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق النافذة' }))
    expect(await screen.findByRole('button', { name: 'تجاهل وإغلاق' })).toBeTruthy()
  })
})
