// @vitest-environment node
import path from 'node:path'
import os from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canUseMusaed, isMusaedDevPreviewEnabled } from '@/features/musaed/eligibility'
import { MUSAED_PERMISSION } from '@/features/musaed/musaedConfig'
import { sectionForPath } from '@/features/musaed/sections'
import { normalizeAuthUser } from '@/utils/userIdentity'

/**
 * «مساعد» eligibility: fail-closed. Logged in, not impersonating, never a student, and either the server permission
 * `assistant.use` or the dev-only preview flag (internal staff roles only, and dead in a production build).
 */

const staff = (role: string, permissions: string[] = []) => ({ user: { role, permissions }, isImpersonating: false })

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('canUseMusaed — permission path', () => {
  it('lets a staff role with assistant.use in', () => {
    expect(MUSAED_PERMISSION).toBe('assistant.use')
    for (const role of ['marketing_manager', 'hr_manager', 'finance_manager', 'super_admin', 'department_member']) {
      expect(canUseMusaed(staff(role, ['assistant.use']))).toBe(true)
    }
  })

  it('never lets a student in, even with assistant.use or the dev flag (aliases included)', () => {
    vi.stubEnv('DEV', true)
    vi.stubEnv('MODE', 'development')
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', 'true')
    expect(canUseMusaed(staff('student', ['assistant.use']))).toBe(false)
    expect(canUseMusaed(staff(' Student ', ['assistant.use']))).toBe(false)
  })

  it('never lets an impersonated session in (client marker or the server flag from /auth/me)', () => {
    expect(canUseMusaed({ user: { role: 'super_admin', permissions: ['assistant.use'] }, isImpersonating: true })).toBe(false)
    expect(
      canUseMusaed({ user: { role: 'super_admin', permissions: ['assistant.use'], is_impersonating: true }, isImpersonating: false }),
    ).toBe(false)
    expect(normalizeAuthUser({ user: { id: 1, name: 'x', role: 'hr_manager' }, permissions: [], is_impersonating: true }).is_impersonating).toBe(true)
    expect(normalizeAuthUser({ user: { id: 1, name: 'x', role: 'hr_manager' }, is_impersonating: false }).is_impersonating).toBeUndefined()
  })

  it('refuses a staff role without the permission while the dev flag is off', () => {
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', '')
    expect(canUseMusaed(staff('super_admin'))).toBe(false)
    expect(canUseMusaed({ user: { role: 'hr_manager' }, isImpersonating: false })).toBe(false)
    expect(canUseMusaed(staff('hr_manager', ['assistant.view', 'ai.use']))).toBe(false)
  })

  it('refuses no user and a user without a role', () => {
    expect(canUseMusaed({ user: null, isImpersonating: false })).toBe(false)
    expect(canUseMusaed({ user: { role: null, permissions: ['assistant.use'] }, isImpersonating: false })).toBe(false)
  })
})

describe('canUseMusaed — dev preview flag', () => {
  it('applies to internal staff roles only, in dev, when set to "true"', () => {
    vi.stubEnv('DEV', true)
    vi.stubEnv('MODE', 'development')
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', 'true')
    expect(isMusaedDevPreviewEnabled()).toBe(true)
    expect(canUseMusaed(staff('marketing_manager'))).toBe(true)
    expect(canUseMusaed(staff('volunteer'))).toBe(true)
    for (const role of ['student', 'instructor', 'teacher', 'partner', 'ambassador', 'some_unknown_role']) {
      expect(canUseMusaed(staff(role)), role).toBe(false)
    }
  })

  it('ignores any other value', () => {
    vi.stubEnv('DEV', true)
    vi.stubEnv('MODE', 'development')
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', '1')
    expect(canUseMusaed(staff('marketing_manager'))).toBe(false)
  })

  it('is off outside dev even when the variable is "true"', () => {
    vi.stubEnv('DEV', false)
    vi.stubEnv('MODE', 'production')
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', 'true')
    expect(isMusaedDevPreviewEnabled()).toBe(false)
    expect(canUseMusaed(staff('marketing_manager'))).toBe(false)
  })

  it('is off in any mode but development (a test run, or a build with NODE_ENV=development)', () => {
    vi.stubEnv('DEV', true)
    vi.stubEnv('VITE_MUSAED_DEV_PREVIEW', 'true')
    for (const mode of ['test', 'production', 'staging']) {
      vi.stubEnv('MODE', mode)
      expect(isMusaedDevPreviewEnabled(), mode).toBe(false)
    }
  })

  it('a real Vite build runs it as false in production, even with VITE_MUSAED_DEV_PREVIEW=true at build time', async () => {
    const { build } = await import('vite')
    const root = path.resolve(__dirname, '../..')
    const envDir = mkdtempSync(path.join(os.tmpdir(), 'musaed-env-')) // empty: no .env file of the repo can interfere
    const saved = { flag: process.env.VITE_MUSAED_DEV_PREVIEW, nodeEnv: process.env.NODE_ENV }
    process.env.VITE_MUSAED_DEV_PREVIEW = 'true'

    /** Builds src/features/musaed/devPreview.ts (import-free) and runs the bundled function. */
    async function builtFlag(mode: 'production' | 'development', nodeEnv: string): Promise<boolean> {
      process.env.NODE_ENV = nodeEnv
      const result = await build({
        root,
        envDir,
        mode,
        configFile: false,
        logLevel: 'silent',
        build: {
          write: false,
          minify: true,
          lib: { entry: path.resolve(root, 'src/features/musaed/devPreview.ts'), formats: ['cjs'], fileName: 'devPreview' },
        },
      })
      const outputs = (Array.isArray(result) ? result : [result]) as Array<{ output: Array<{ type: string; code?: string }> }>
      const code = outputs.flatMap((o) => o.output).find((c) => c.type === 'chunk')?.code ?? ''
      expect(code).not.toContain('import.meta')
      const mod: { exports: { isMusaedDevPreviewEnabled?: () => boolean } } = { exports: {} }
      new Function('module', 'exports', code)(mod, mod.exports)
      expect(typeof mod.exports.isMusaedDevPreviewEnabled).toBe('function')
      return mod.exports.isMusaedDevPreviewEnabled!()
    }

    try {
      // a normal `npm run build`, and the worst case: NODE_ENV=development makes DEV true, MODE stays production
      expect(await builtFlag('production', 'production')).toBe(false)
      expect(await builtFlag('production', 'development')).toBe(false)
      // control: the same build in development mode does read the variable, so the two lines above are not vacuous
      expect(await builtFlag('development', 'development')).toBe(true)
    } finally {
      if (saved.flag === undefined) delete process.env.VITE_MUSAED_DEV_PREVIEW
      else process.env.VITE_MUSAED_DEV_PREVIEW = saved.flag
      process.env.NODE_ENV = saved.nodeEnv
      rmSync(envDir, { recursive: true, force: true })
    }
  }, 30_000)
})

describe('sectionForPath', () => {
  it('maps real dashboard routes to sections, longest prefix first, whole segments only', () => {
    expect(sectionForPath('/dashboard/marketing/planner/overview')).toBe('marketing')
    expect(sectionForPath('/dashboard/operations/board')).toBe('tasks')
    expect(sectionForPath('/dashboard/admin/tasks/my')).toBe('tasks')
    expect(sectionForPath('/dashboard/hr/tasks')).toBe('tasks')
    expect(sectionForPath('/dashboard/hr/volunteer-requests/12')).toBe('hr')
    expect(sectionForPath('/dashboard/finance/payments')).toBe('finance')
    expect(sectionForPath('/dashboard/tickets/admin')).toBe('tickets')
    expect(sectionForPath('/dashboard/programs-manager/learning-paths')).toBe('programs')
    expect(sectionForPath('/dashboard/quality/incidents')).toBe('quality')
    expect(sectionForPath('/dashboard/hrx')).toBe('general')
    expect(sectionForPath('/dashboard/profile')).toBe('general')
    expect(sectionForPath('/dashboard/marketing/')).toBe('marketing')
  })
})
