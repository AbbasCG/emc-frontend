import { test, expect, type Page, type Route } from '@playwright/test'
import { mockApi, loginAs, USERS } from '../support/mocks'

/**
 * «مخطط المحتوى» — the marketing manager opens the planner, opens a content card, opens a platform version («نسخ المنصات»)
 * and approves the texts waiting for review («المراجعة» → «اعتماد النسخ الجاهزة»).
 *
 * Serverless like every journey: /api/marketing/content/** is answered here with the shapes the Laravel API sends
 * (ContentPresenter::piece / campaign, PieceController::index meta, RespondsWithContent::pieceResponse with the approve-ready
 * counts as meta). The approval flips the stored piece, so the card reloads the approved state the server would return.
 * Every fixture is invented.
 */

const MANAGER = USERS.marketing_manager as { id: number; name: string }
const WRITER = { id: 9301, name: 'كاتبة تجريبية' }
const NOW = '2026-12-16T09:00:00+00:00'
const PUBLISH_AT = '2026-12-20T15:00:00+00:00'

const PLATFORM_LABELS: Record<string, string> = { instagram: 'إنستغرام', linkedin: 'لينكدإن' }

const CAMPAIGN = {
  id: 31,
  title: 'حملة ورشة تجريبية',
  status: 'active',
  item: { type: 'course', id: 812, title: 'ورشة تجريبية', kind: 'workshop' },
  occurrence_id: null,
  workshop_request_id: null,
  external_code: null,
  on_hold: false,
  on_hold_reasons: [],
  pieces_count: 1,
  progress: { published: 0, active: 2, label: 'منشور 0 من 2' },
  created_by: { id: MANAGER.id, name: MANAGER.name },
  created_at: '2026-12-01T09:00:00+00:00',
  program_start: null,
  can: { createPieces: true, workshopPlan: true, manageLinks: true, activateLinks: true, viewResults: true },
}

type VersionState = { status: 'pending' | 'approved' | 'draft'; approved: boolean }

function version(id: number, platform: string, text: string, s: VersionState, lock: number, detail: boolean) {
  const base = {
    id,
    platform,
    platform_label: PLATFORM_LABELS[platform],
    platform_role: null,
    is_active: true,
    format: 'post',
    status: s.status,
    planned_publish_at: PUBLISH_AT,
    approved_at: s.approved ? NOW : null,
    approved_by: s.approved ? { id: MANAGER.id, name: MANAGER.name } : null,
    base_changed_since_approval: false,
    platform_link_id: platform === 'instagram' ? 41 : null,
    link:
      platform === 'instagram'
        ? { url: 'https://emc.test/workshops/test-workshop?via=ig7test', kind: 'platform', code: 'ig7test' }
        : { url: 'https://emc.test/workshops/test-workshop', kind: 'public', code: null },
    lock_version: lock,
    open_revision_id: null,
  }

  return detail
    ? {
        ...base,
        text,
        text_author: WRITER,
        last_editor: WRITER,
        submitted_by: s.status === 'pending' ? WRITER : null,
        changes_note: null,
        publications: [],
        revisions: [],
      }
    : base
}

/** The stored piece: in review with Instagram waiting for review and LinkedIn still a draft, until approve-ready runs. */
function makeStore() {
  return { approved: false, lock: 6 }
}

function piece(store: ReturnType<typeof makeStore>, detail: boolean) {
  // LinkedIn is still a draft, so PieceStages::derive keeps the piece in review after Instagram is approved
  const stage = 'review'
  const ig: VersionState = store.approved ? { status: 'approved', approved: true } : { status: 'pending', approved: false }
  const byPlatform = (rule: (p: string) => boolean) => ({ instagram: rule('instagram'), linkedin: rule('linkedin') })
  const data: Record<string, unknown> = {
    id: 7,
    public_ref: 'MC-7',
    campaign: { id: CAMPAIGN.id, title: CAMPAIGN.title, linked_to_program: true },
    type: 'post',
    title: 'إعلان الورشة التجريبية',
    requires_design: false,
    stage,
    stage_label: 'مراجعة',
    content_owner: WRITER,
    designer: null,
    content_due_at: null,
    design_due_at: null,
    proposed_publish_at: PUBLISH_AT,
    slot: null,
    on_hold: false,
    on_hold_reasons: [],
    late: false,
    late_reasons: [],
    progress: { published: 0, active: 2, label: 'منشور 0 من 2' },
    lock_version: store.lock,
    updated_at: NOW,
  }
  if (detail) {
    Object.assign(data, {
      audience: 'المهتمون بالبرمجة',
      message: 'ورشة تمهيدية مجانية',
      caption: 'انضم إلى الورشة التجريبية',
      cta: 'سجّل الآن',
      design_text: null,
      base_changed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      cancelled_by: null,
      import_key: null,
      import_notes: null,
      created_by: { id: MANAGER.id, name: MANAGER.name },
      created_at: '2026-12-02T09:00:00+00:00',
    })
  }
  data.versions = [
    version(71, 'instagram', 'نص إنستغرام للورشة التجريبية', ig, store.approved ? 3 : 2, detail),
    version(72, 'linkedin', 'مسودة لينكدإن', { status: 'draft', approved: false }, 1, detail),
  ]
  // MarketingAccess::pieceCan for the marketing manager (a reviewer who did not write these texts)
  data.can = {
    view: true,
    editBase: true,
    editDesignText: false,
    editPlanning: true,
    changeRequiresDesign: true,
    addPlatforms: true,
    editVersion: byPlatform((p) => p === 'linkedin' || !store.approved),
    toggleVersion: byPlatform(() => true),
    submitVersion: byPlatform((p) => p === 'linkedin'),
    requestChanges: byPlatform((p) => p === 'instagram' && !store.approved),
    // scheduling needs the approved / scheduled stage (SCHEDULE_STAGES); the piece is still in review
    schedule: byPlatform(() => false),
    logPublish: byPlatform(() => false),
    createRevision: byPlatform(() => false),
    move: { idea: false, writing: true, design: false, review: false },
    approve: !store.approved,
    cancel: true,
    assign: true,
    comment: true,
    assist: { base: false, design_text: false, versions: byPlatform(() => false) },
  }

  return data
}

const MODULE_CAN = {
  createCampaign: true,
  createPiece: true,
  assign: true,
  review: true,
  managePlatformOwners: true,
  import: true,
  export: true,
  planPieces: true,
  overview: true,
  overviewTeam: true,
  assist: false,
}

/** The consent banner is a fixed overlay outside this journey; pre-seed the necessary-only choice (keys mirror src/lib/cookieConsent.ts). */
async function seedCookieConsent(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'emc_cookie_consent_v1',
      JSON.stringify({ version: 1, necessary: true, analytics: false, marketing: false, updatedAt: '2026-01-01T00:00:00Z' }),
    )
  })
}

const pageMeta = (total: number) => ({ current_page: 1, last_page: 1, per_page: 20, total })

async function serveContent(page: Page, store: ReturnType<typeof makeStore>, approvals: unknown[], unmatched: string[]) {
  const handler = async (route: Route) => {
    const req = route.request()
    const method = req.method().toUpperCase()
    if (method === 'OPTIONS') return route.fallback()
    const url = new URL(req.url())
    const path = url.pathname.slice(url.pathname.indexOf('/api/') + 4)
    // the same CORS answer as the shared mocks (the build calls the baked-in API origin with credentials)
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: { 'Access-Control-Allow-Origin': 'http://localhost:4173', 'Access-Control-Allow-Credentials': 'true', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

    if (method === 'GET' && path === '/marketing/content/pieces') {
      return json({
        success: true,
        data: [piece(store, false)],
        meta: {
          ...pageMeta(1),
          can: MODULE_CAN,
          stages: ['idea', 'writing', 'design', 'review', 'approved', 'scheduled', 'published', 'cancelled'].map((key) => ({ key, label: key })),
          platforms: Object.entries(PLATFORM_LABELS).map(([key, label]) => ({ key, label })),
        },
      })
    }
    if (method === 'GET' && path === '/marketing/content/campaigns') {
      return json({ success: true, data: [CAMPAIGN], meta: { ...pageMeta(1), can: MODULE_CAN } })
    }
    // The card reads its campaign once for «إدارة روابط الورشة» (the program's page in «مواد النشر والروابط»).
    if (method === 'GET' && path === `/marketing/content/campaigns/${CAMPAIGN.id}`) return json({ success: true, data: CAMPAIGN, meta: { can: MODULE_CAN } })
    // A version without an active platform link says which (paused / never created): one read of the program's links per campaign.
    if (method === 'GET' && path === `/marketing/materials/${CAMPAIGN.item.kind}/${CAMPAIGN.item.id}/links`) {
      return json({ success: true, data: [{ platform: 'instagram', platform_label: PLATFORM_LABELS.instagram, code: 'ig7test', url: 'https://emc.test/workshops/test-workshop?via=ig7test', exists: true, active: true }], meta: {} })
    }
    if (method === 'GET' && path === '/marketing/content/pieces/7') return json({ success: true, data: piece(store, true), meta: {} })
    if (method === 'GET' && path === '/marketing/content/pieces/7/comments') {
      return json({ success: true, data: [], meta: { ...pageMeta(0), can_comment: true } })
    }
    if (method === 'GET' && path === '/marketing/content/pieces/7/activity') return json({ success: true, data: [], meta: pageMeta(0) })
    if (method === 'GET' && path === '/marketing/content/members') {
      return json({ success: true, data: [{ id: MANAGER.id, name: MANAGER.name, is_manager: true }, { ...WRITER, is_manager: false }], meta: {} })
    }
    if (method === 'GET' && path === '/marketing/content/platform-owners') return json({ success: true, data: [], meta: { can_manage: true } })
    if (method === 'POST' && path === '/marketing/content/pieces/7/approve-ready') {
      approvals.push(req.postDataJSON())
      store.approved = true
      store.lock += 1

      return json({ success: true, data: piece(store, true), meta: { approved_count: 1, remaining_count: 1, skipped_own_count: 0 } })
    }

    unmatched.push(`${method} ${path}`)

    return json({ success: true, data: [], meta: pageMeta(0) })
  }
  await page.route('**/api/marketing/**', handler)
  await page.route('http://127.0.0.1:8000/api/marketing/**', handler)
}

test('the marketing manager opens a card, opens a platform version and approves it', async ({ page }) => {
  await mockApi(page, { role: 'marketing_manager' })
  await loginAs(page, 'marketing_manager')
  await seedCookieConsent(page)
  const store = makeStore()
  const approvals: unknown[] = []
  const unmatched: string[] = []
  await serveContent(page, store, approvals, unmatched)

  await page.goto('/dashboard/marketing/planner')
  await page.getByRole('link', { name: 'إعلان الورشة التجريبية' }).first().click()

  const card = page.getByTestId('piece-dialog')
  await expect(card).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard\/marketing\/planner\/pieces\/7/)

  // «نسخ المنصات»: the Instagram text waiting for review, with the platform's own ?via= link
  await card.getByRole('tab', { name: 'نسخ المنصات' }).click()
  // The registration-link block links to the program's page in «مواد النشر والروابط».
  await expect(card.getByRole('link', { name: 'إدارة روابط الورشة' }).filter({ visible: true }).first()).toHaveAttribute('href', '/dashboard/marketing/materials?item=workshop:812')
  const picker = card.getByRole('group', { name: 'اختر المنصة' })
  await picker.getByRole('button', { name: /إنستغرام/ }).click()
  await expect(picker.getByRole('button', { name: /إنستغرام/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(card.getByRole('heading', { name: 'إنستغرام' })).toBeVisible()
  await expect(card.getByText('بانتظار المراجعة').first()).toBeVisible()
  await expect(card.getByTestId('version-link').filter({ visible: true })).toContainText('?via=ig7test')

  // «المراجعة» → «اعتماد النسخ الجاهزة»
  await card.getByRole('tab', { name: 'المراجعة' }).click()
  await card.getByRole('button', { name: 'اعتماد النسخ الجاهزة' }).click()
  await expect(card.getByText('اعتُمد 1 · بقي 1 غير معتمد')).toBeVisible()
  expect(approvals).toEqual([{ lock_version: 6 }])
  await expect(card.getByRole('button', { name: 'اعتماد النسخ الجاهزة' })).toHaveCount(0)

  // the version now reads approved, by the manager
  await card.getByRole('tab', { name: 'نسخ المنصات' }).click()
  await expect(card.getByText(`اعتمدها ${MANAGER.name}`)).toBeVisible()

  expect(unmatched, `unmatched marketing routes: ${unmatched.join(', ')}`).toEqual([])
})
