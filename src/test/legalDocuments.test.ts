import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALL_LEGAL_DOCUMENTS } from '@/data/legal'
import type { LegalBlock, LegalDocument } from '@/data/legal'

/**
 * What the public legal pages say. A page must never show an unfilled «[PLACEHOLDER]» to visitors; the owner-supplied facts come from
 * environment variables; and the retention / rights / minors text matches what the product really does.
 */
function textOf(doc: LegalDocument): string {
  const out: string[] = [doc.title, doc.subtitle]
  const walk = (block: LegalBlock) => {
    for (const value of Object.values(block)) {
      if (typeof value === 'string') out.push(value)
      else if (Array.isArray(value)) out.push(...value.filter((v): v is string => typeof v === 'string'))
    }
  }
  for (const section of doc.sections) {
    out.push(section.title)
    section.blocks.forEach(walk)
  }

  return out.join('\n')
}

const byRoute = (route: string) => ALL_LEGAL_DOCUMENTS.find((d) => d.route === route) as LegalDocument

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('legal documents without the owner-supplied facts', () => {
  it('contain no «[PLACEHOLDER» text and no placeholder block at all', () => {
    for (const doc of ALL_LEGAL_DOCUMENTS) {
      expect(textOf(doc), doc.route).not.toContain('PLACEHOLDER')
      for (const section of doc.sections) {
        expect(section.blocks.some((b) => b.type === 'placeholder'), `${doc.route} ${section.id}`).toBe(false)
      }
    }
  })

  it('still identify the controller without inventing a registered name, address or KvK number', () => {
    const text = textOf(byRoute('/privacy'))

    expect(text).toContain('Educational Mastar Central (EMC)')
    expect(text).not.toMatch(/KvK \d/)
  })
})

describe('legal documents with the owner-supplied facts', () => {
  it('show exactly the values that were configured, in the right documents', async () => {
    vi.stubEnv('VITE_LEGAL_ENTITY_NAME', 'EMC B.V.')
    vi.stubEnv('VITE_LEGAL_KVK', '12345678')
    vi.stubEnv('VITE_LEGAL_ADDRESS', 'Damrak 1, Amsterdam')
    vi.stubEnv('VITE_LEGAL_DPO', 'privacy@example.test')
    vi.stubEnv('VITE_LEGAL_JURISDICTION', 'Rechtbank Amsterdam')
    vi.stubEnv('VITE_LEGAL_WITHDRAWAL_NOTE', 'نص السماح المعتمد')
    vi.stubEnv('VITE_LEGAL_A11Y_AUDIT', '2026-10-01')
    vi.resetModules()
    const { ALL_LEGAL_DOCUMENTS: docs } = await import('@/data/legal')
    const get = (route: string) => textOf(docs.find((d) => d.route === route) as LegalDocument)

    expect(get('/privacy')).toContain('EMC B.V.')
    expect(get('/privacy')).toContain('Damrak 1, Amsterdam')
    expect(get('/privacy')).toContain('KvK 12345678')
    expect(get('/privacy')).toContain('مسؤول حماية البيانات: privacy@example.test')
    expect(get('/terms')).toContain('Rechtbank Amsterdam')
    expect(get('/refund-policy')).toContain('نص السماح المعتمد')
    expect(get('/accessibility')).toContain('2026-10-01')
    for (const doc of docs) expect(textOf(doc)).not.toContain('PLACEHOLDER')
  })

  it('ignore a value that is only whitespace', async () => {
    vi.stubEnv('VITE_LEGAL_KVK', '   ')
    vi.resetModules()
    const { ALL_LEGAL_DOCUMENTS: docs } = await import('@/data/legal')

    expect(textOf(docs.find((d) => d.route === '/privacy') as LegalDocument)).not.toContain('KvK')
  })
})

describe('what the policies promise matches the product', () => {
  it('says financial records are kept seven years (AWR / BW) and that erasing anonymizes', () => {
    const privacy = textOf(byRoute('/privacy'))

    expect(privacy).toContain('سبع سنوات')
    expect(privacy).toContain('AWR')
    expect(privacy).toContain('BW 2:10')
    expect(privacy).toContain('المادة 17(3)')
    expect(privacy).toContain('عند حذف حسابك نُزيل ما يعرّف بك')
  })

  it('tells people where to export their data and delete their account', () => {
    const privacy = textOf(byRoute('/privacy'))

    expect(privacy).toContain('بياناتي')
    expect(privacy).toContain('حذف الحساب')
  })

  it('states the age rule in both the privacy policy and the terms', () => {
    expect(textOf(byRoute('/privacy'))).toContain('16 سنة فأكثر')
    expect(textOf(byRoute('/terms'))).toContain('16 سنة فأكثر')
  })

  it('discloses error monitoring and that session replay needs the analytics consent', () => {
    expect(textOf(byRoute('/privacy'))).toContain('Sentry')
    expect(textOf(byRoute('/cookies'))).toContain('Replay')
  })

  it('carries the same «last updated» date as the version the server records at registration', () => {
    for (const route of ['/privacy', '/terms']) expect(byRoute(route).lastUpdated).toBe('2 ديسمبر 2026')
  })
})
