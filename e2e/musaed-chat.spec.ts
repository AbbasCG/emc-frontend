import { test, expect, type Locator, type Page } from '@playwright/test'
import { mockApi, loginAs, USERS } from './support/mocks'

/**
 * «مساعد» phase 1 — the internal staff assistant (UI + local mock adapter; no chat API exists, nothing is called).
 *
 *  - a staff session whose /auth/me carries `assistant.use` gets the «مساعد» launcher instead of the /ai button; the panel
 *    opens with the field focused, a question gets a synthetic answer, Escape closes and focus returns to the launcher;
 *  - nothing covers the launcher or the message field (checked with elementFromPoint), on desktop and on a phone;
 *  - asking sends no network request whose URL mentions assistant / musaed / chat (the mock adapter is local);
 *  - a student never sees it: the /ai button stays.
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
async function expectUncovered(target: Locator): Promise<void> {
  const uncovered = await target.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit != null && (hit === el || el.contains(hit))
  })
  expect(uncovered).toBe(true)
}

test('staff with assistant.use: open, ask, get a synthetic answer, Escape returns focus', async ({ page }, testInfo) => {
  await serveStaffWithAssistant(page)
  await page.goto('/dashboard/super-admin')

  const launcher = page.getByRole('button', { name: 'فتح مساعد' })
  await expect(launcher).toBeVisible()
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

test('student: no «مساعد» launcher, the /ai button stays', async ({ page }) => {
  await mockApi(page, { role: 'student' })
  await loginAs(page, 'student')
  await seedCookieConsent(page)
  await page.goto('/dashboard/student')

  await expect(page.locator('a.fixed[href="/ai"]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'فتح مساعد' })).toHaveCount(0)
})
