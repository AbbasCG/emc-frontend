import { test, expect, type Locator, type Page } from '@playwright/test'
import { mockApi, loginAs, USERS } from './support/mocks'

/**
 * «مساعد» phase 1 — the internal staff assistant (UI + local mock adapter; no chat API exists, nothing is called).
 *
 *  - a staff session whose /auth/me carries `assistant.use` gets the «مساعد» launcher instead of the /ai button; the panel
 *    opens with the field focused, a question gets a synthetic answer, Escape closes and focus returns to the launcher;
 *  - nothing covers the launcher or the message field (checked with elementFromPoint), on desktop and on a phone;
 *  - asking sends no network request whose URL mentions assistant / musaed / chat (the mock adapter is local);
 *  - a student, an admin and a super_admin WITHOUT `assistant.use` never see it (nor download its chunk): the /ai button stays;
 *  - on a phone (390×844) the «نقاط الأثر» button + bubble and the PWA install banner never cover the launcher or the
 *    message field, and from sm up the PWA banner (bottom-left in RTL = the launcher's corner) is kept clear of it.
 *
 * Everything is served from fixtures (no backend), like the other specs.
 */

const STAFF_ROLE = 'super_admin' as const
const PERMISSIONS = ['assistant.use']
const CORS = { 'Access-Control-Allow-Origin': 'http://localhost:4173', 'Access-Control-Allow-Credentials': 'true' }

async function seedCookieConsent(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'emc_cookie_consent_v1',
      JSON.stringify({ version: 1, necessary: true, analytics: false, marketing: false, updatedAt: '2026-01-01T00:00:00Z' }),
    )
  })
}

/** Staff login whose cached user AND /auth/me both carry `assistant.use` (permissions travel beside `user` in /auth/me). */
async function serveStaffWithAssistant(page: Page): Promise<void> {
  await mockApi(page, { role: STAFF_ROLE })
  await loginAs(page, STAFF_ROLE)
  const user = { ...USERS[STAFF_ROLE], permissions: PERMISSIONS }
  await page.addInitScript((json) => window.localStorage.setItem('emc_user', json), JSON.stringify(user))
  // registered after mockApi, so it runs first; preflights fall through to mockApi's handler
  await page.route('**/api/auth/me', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback()
    return route.fulfill({ status: 200, headers: CORS, json: { success: true, data: { user, permissions: PERMISSIONS } } })
  })
  await seedCookieConsent(page)
}

/** The element painted at the centre of `target` is `target` itself or inside it, i.e. nothing covers it. */
async function expectUncovered(target: Locator, what = 'target'): Promise<void> {
  const probe = await target.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const x = Math.round(r.left + r.width / 2)
    const y = Math.round(r.top + r.height / 2)
    const hit = document.elementFromPoint(x, y)
    const describe = (n: Element | null) =>
      n ? `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}.${String(n.getAttribute('class') ?? '').split(/\s+/).slice(0, 4).join('.')}` : 'null'
    return { x, y, uncovered: hit != null && (hit === el || el.contains(hit)), hit: describe(hit) }
  })
  expect(probe.uncovered, `${what} at (${probe.x}, ${probe.y}) is covered by ${probe.hit}`).toBe(true)
}

/**
 * The two elements' layout rectangles do not intersect (deterministic: also catches a partial overlap away from the centre, and
 * a cover that elementFromPoint would miss because it has pointer-events: none).
 */
async function expectApart(a: Locator, b: Locator, what: string): Promise<void> {
  const [ra, rb] = await Promise.all([a.boundingBox(), b.boundingBox()])
  expect(ra, `${what}: first element has no box`).not.toBeNull()
  expect(rb, `${what}: second element has no box`).not.toBeNull()
  const A = ra!
  const B = rb!
  const intersects = A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height
  const fmt = (r: typeof A) => `(${Math.round(r.x)},${Math.round(r.y)})→(${Math.round(r.x + r.width)},${Math.round(r.y + r.height)})`
  expect(intersects, `${what} intersect: ${fmt(A)} vs ${fmt(B)}`).toBe(false)
}

/** The page-access manifest (GET /auth/me/page-access): `canAccessKey` reads `pages[*].allowed`, not `allowed_keys`. */
async function grantImpactPointsPage(page: Page): Promise<void> {
  await page.route('**/api/auth/me/page-access', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback()
    return route.fulfill({
      status: 200,
      headers: CORS,
      json: {
        success: true,
        data: {
          user: { id: USERS[STAFF_ROLE].id, name: USERS[STAFF_ROLE].name, email: USERS[STAFF_ROLE].email, role: STAFF_ROLE },
          allowed_keys: ['operations.impact_points'],
          pages: {
            'operations.impact_points': {
              key: 'operations.impact_points',
              allowed: true,
              primary_source: 'root_authority',
              primary_route: '/dashboard/operations/impact-points',
              route_patterns: ['/dashboard/operations/impact-points'],
            },
          },
        },
      },
    })
  })
}

/** Chrome's install prompt, synthesised: src/lib/pwa.ts listens for `beforeinstallprompt` and the banner then shows. */
async function offerPwaInstall(page: Page): Promise<Locator> {
  await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })))
  const banner = page.getByRole('complementary', { name: 'تثبيت تطبيق مركز ماستر التعليمي' })
  await expect(banner).toBeVisible()
  await expect.poll(() => banner.evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
  return banner
}

/**
 * «نقاط الأثر» picks its first spark with Math.random (ImpactSparkWidget: seed = floor(random × 25), then +1). Pinning random to
 * 0.9 seeds 22 so the first spark is SPARKS[23], the longest text (56 chars), i.e. the tallest bubble.
 */
async function pinLongestSpark(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Math.random = () => 0.9
  })
}

/**
 * After a fake-clock jump, framer-motion schedules its opacity tweens (real WAAPI timeline) from the jumped clock, so they sit
 * still for about the jump in REAL time. Finish the element's running animations (they end at their target values). Enough for
 * an entrance; an AnimatePresence exit still waits on framer's own bookkeeping, so tests do not wait for one after a jump.
 */
async function finishAnimations(target: Locator): Promise<void> {
  await target.evaluate((el) => el.getAnimations({ subtree: true }).forEach((a) => a.finish()))
}

/** Requests for the lazy «مساعد» chunk, recorded from the first navigation on. */
function recordMusaedChunk(page: Page): string[] {
  const urls: string[] = []
  page.on('request', (request) => {
    if (/\/MusaedAssistant-[^/]*\.js/.test(request.url())) urls.push(request.url())
  })
  return urls
}

test('staff with assistant.use: open, ask, get a synthetic answer, Escape returns focus', async ({ page }, testInfo) => {
  await serveStaffWithAssistant(page)
  const chunk = recordMusaedChunk(page)
  await page.goto('/dashboard/super-admin')

  const launcher = page.getByRole('button', { name: 'فتح مساعد' })
  await expect(launcher).toBeVisible()
  // control for the negative checks below: an eligible session does fetch the lazy chunk
  expect(chunk.length).toBeGreaterThan(0)
  await expect(page.locator('a.fixed[href="/ai"]')).toHaveCount(0)
  await expectUncovered(launcher)

  await launcher.click()
  const dialog = page.getByRole('dialog', { name: 'مساعد' })
  await expect(dialog).toBeVisible()
  if (testInfo.project.name === 'mobile') await expect(dialog).toHaveAttribute('aria-modal', 'true')
  else await expect(dialog).not.toHaveAttribute('aria-modal', /.*/)

  const field = dialog.getByRole('textbox', { name: 'اكتب سؤالك إلى مساعد' })
  await expect(field).toBeFocused()
  await expect(dialog.getByTestId('musaed-welcome')).toBeVisible()
  await expectUncovered(field)

  // phase 1 has no chat API: asking must not send any request at all about an assistant/chat
  // (the lazy «مساعد» chunk is fetched at page load, before this window opens)
  const askRequests: string[] = []
  const recordRequest = (request: { url: () => string }) => askRequests.push(request.url())
  page.on('request', recordRequest)
  await field.fill('ما أهم ما ينتظرني اليوم؟')
  await field.press('Enter')
  const answer = dialog.getByTestId('musaed-entry-assistant')
  await expect(answer).toBeVisible()
  page.off('request', recordRequest)
  expect(askRequests.filter((url) => /assistant|musaed|chat/i.test(url))).toEqual([])
  await expect(answer.getByText('بيانات تجريبية')).toBeVisible()
  await expect(answer.getByTestId('musaed-sources')).toBeVisible()
  await expect(field).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(launcher).toBeFocused()
})

for (const [role, path] of [
  ['student', '/dashboard/student'],
  ['admin', '/dashboard/admin'],
  ['super_admin', '/dashboard/super-admin'],
] as const) {
  test(`${role} without assistant.use: no «مساعد» launcher, no Musaed chunk, the old /ai button stays`, async ({ page }) => {
    await mockApi(page, { role })
    await loginAs(page, role) // fixture accounts carry `permissions: []`, and /auth/me answers `permissions: []`
    await seedCookieConsent(page)
    const chunk = recordMusaedChunk(page)
    await page.goto(path)

    const aiButton = page.locator('a.fixed[href="/ai"]')
    await expect(aiButton).toBeVisible()
    await expect(aiButton).toHaveAttribute('aria-label', 'المساعد الذكي')
    await expect(page.getByRole('button', { name: 'فتح مساعد' })).toHaveCount(0)
    // the layout renders EITHER the lazy «مساعد» OR this /ai link, so once the link shows the chunk would already be requested
    expect(chunk).toEqual([])
  })
}

test.describe('phone 390×844: «نقاط الأثر» and the PWA install banner next to «مساعد»', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'phone layout')
    await page.setViewportSize({ width: 390, height: 844 })
    await serveStaffWithAssistant(page)
    await grantImpactPointsPage(page)
  })

  test('the impact-points button and its bubble never cover the launcher or the message field', async ({ page }) => {
    await page.goto('/dashboard/super-admin')
    const launcher = page.getByRole('button', { name: 'فتح مساعد' })
    const spark = page.getByRole('link', { name: 'نقاط أثر EMC — كل مساهمة تُحسب' })
    await expect(launcher).toBeVisible()
    await expect(spark).toBeVisible()
    await expectUncovered(launcher, 'launcher')
    await expectUncovered(spark, 'impact-points button')

    // phone: a tap opens the bubble upward; it must not reach the launcher, and its close button stays clickable
    await spark.click()
    const bubble = page.getByTestId('impact-spark-bubble')
    await expect(bubble).toBeVisible()
    await expectUncovered(launcher, 'launcher (bubble open)')
    const bubbleClose = bubble.getByRole('button', { name: 'إغلاق' })
    await expectUncovered(bubbleClose, 'bubble close')
    await bubbleClose.click()
    await expect(bubble).toBeHidden()

    await launcher.click()
    const field = page.getByRole('dialog', { name: 'مساعد' }).getByRole('textbox', { name: 'اكتب سؤالك إلى مساعد' })
    await expect(field).toBeFocused()
    await expectUncovered(field, 'message field')
    await page.keyboard.press('Escape')
    await expect(launcher).toBeFocused()
    await expect(page.getByTestId('musaed-panel')).toHaveCount(0)
    await expect(page.getByTestId('musaed-backdrop')).toHaveCount(0)
    await expectUncovered(spark, 'impact-points button (panel closed)')
    await spark.click()
    await expect(bubble).toBeVisible()
  })

  test('the PWA install banner never covers the launcher or the message field', async ({ page }) => {
    await page.goto('/dashboard/super-admin')
    const launcher = page.getByRole('button', { name: 'فتح مساعد' })
    await expect(launcher).toBeVisible()
    const banner = await offerPwaInstall(page)
    await expectApart(banner, launcher, 'PWA banner and launcher')
    await expectUncovered(launcher, 'launcher')
    await expectUncovered(banner.getByRole('button', { name: 'تثبيت', exact: true }), 'banner install button')
    await expectUncovered(banner.getByRole('button', { name: 'إغلاق إشعار التثبيت' }), 'banner dismiss button')

    await launcher.click()
    const field = page.getByRole('dialog', { name: 'مساعد' }).getByRole('textbox', { name: 'اكتب سؤالك إلى مساعد' })
    await expect(field).toBeFocused()
    await expectUncovered(field, 'message field')
    await page.keyboard.press('Escape')
    await expect(launcher).toBeFocused()
    await expect(page.getByTestId('musaed-panel')).toHaveCount(0)
    await expect(page.getByTestId('musaed-backdrop')).toHaveCount(0)
    const dismiss = banner.getByRole('button', { name: 'إغلاق إشعار التثبيت' })
    await expectUncovered(dismiss, 'banner dismiss button (panel closed)')
    await dismiss.click()
    await expect(banner).toBeHidden()
  })
})

test.describe('sm+ (the PWA banner\'s corner is the launcher\'s corner in RTL)', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'tablet / desktop layout')
    await serveStaffWithAssistant(page)
  })

  for (const width of [640, 768, 1280]) {
    test(`${width}px: the PWA install banner never covers the launcher, the message field or the «نقاط الأثر» bubble`, async ({ page }) => {
      // sm+: «نقاط الأثر» (bottom-right in RTL) pops its bubble inline and leftwards; below ~800px it reaches the banner's column
      await grantImpactPointsPage(page)
      await pinLongestSpark(page)
      // fake clock (runs at the natural pace until we jump it): the first spark, 6 s after load, is reached without waiting
      await page.clock.install()
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/dashboard/super-admin')
      const launcher = page.getByRole('button', { name: 'فتح مساعد' })
      await expect(launcher).toBeVisible()
      const banner = await offerPwaInstall(page)
      await expectApart(banner, launcher, 'PWA banner and launcher')
      await expectUncovered(launcher, 'launcher')
      const dismiss = banner.getByRole('button', { name: 'إغلاق إشعار التثبيت' })
      await expectUncovered(banner.getByRole('button', { name: 'تثبيت', exact: true }), 'banner install button')
      await expectUncovered(dismiss, 'banner dismiss button')

      // the panel first, before any clock jump (see finishAnimations): open, the field is reachable, Escape closes
      await launcher.click()
      const field = page.getByRole('dialog', { name: 'مساعد' }).getByRole('textbox', { name: 'اكتب سؤالك إلى مساعد' })
      await expect(field).toBeFocused()
      await expectUncovered(field, 'message field')
      await page.keyboard.press('Escape')
      await expect(launcher).toBeFocused()
      await expect(page.getByTestId('musaed-panel')).toHaveCount(0)
      await expect(page.getByTestId('musaed-backdrop')).toHaveCount(0)
      await expectUncovered(dismiss, 'banner dismiss button (panel closed)')

      const spark = page.getByRole('link', { name: 'نقاط أثر EMC — كل مساهمة تُحسب' })
      await expect(spark).toBeVisible()
      await expectApart(spark, banner, 'impact-points button and PWA banner')
      await expectApart(spark, launcher, 'impact-points button and launcher')
      await expectUncovered(spark, 'impact-points button')
      // sm+: the bubble pops by itself 6 s after the widget mounted (before now) and sits inline next to the button. Hold the
      // clock, jump past that and run its 0.3 s entrance; it stays up for 8 s of clock time, which is never reached.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 6_000)
      await page.clock.runFor(500)
      const bubble = page.getByTestId('impact-spark-bubble')
      await expect(bubble).toBeVisible()
      await finishAnimations(bubble)
      await expect.poll(() => bubble.evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
      const lines = await bubble.locator('p').last().evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)))
      test.info().annotations.push({ type: 'spark lines', description: `${width}px: ${lines}` })
      await expectApart(bubble, banner, 'impact-points bubble and PWA banner')
      await expectApart(bubble, launcher, 'impact-points bubble and launcher')
      await expectUncovered(launcher, 'launcher (bubble open)')
      await expectUncovered(dismiss, 'banner dismiss button (bubble open)')
      await expectUncovered(bubble.getByRole('link'), 'bubble text link')
      const mute = bubble.getByRole('button', { name: 'إخفاء ومضات الأثر لهذه الجلسة' })
      await expectUncovered(mute, 'bubble mute button')

      // both close buttons work. After the jump, exits are held ~6 real seconds (finishAnimations), so the clicks are proven by
      // the session flag each widget writes rather than by waiting for the element to leave.
      await mute.click()
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('emc_impact_spark_muted'))).toBe('1')
      await dismiss.click()
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('emc_pwa_banner_dismissed'))).toBe('true')
    })
  }
})
