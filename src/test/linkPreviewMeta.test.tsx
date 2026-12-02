import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter } from 'react-router'
import PublicSeo from '@/components/public/PublicSeo'
import { LanguageProvider } from '@/i18n/LanguageProvider'

/**
 * Link preview (WhatsApp, Telegram, X, Facebook ...): those crawlers read the static HTML only, so the default card (OG title,
 * OG description, a 1200x360 OG image and the small logo) must be in index.html, and PublicSeo must describe the same card.
 */
const root = join(__dirname, '..', '..')
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8')

function pngSize(file: string): { width: number; height: number } {
  const head = readFileSync(join(root, file)).subarray(0, 24)
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
}

function metaIn(html: string, attr: 'property' | 'name', key: string): string[] {
  const out: string[] = []
  for (const tag of html.match(/<meta\b[^>]*>/g) ?? []) {
    if (new RegExp(`${attr}="${key}"`).test(tag)) out.push(/content="([^"]*)"/.exec(tag)?.[1] ?? '')
  }
  return out
}

describe('the default link-preview card in index.html', () => {
  it('has the OG title, description, 1200x360 image and the small logo, each exactly once', () => {
    for (const key of ['og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height', 'og:logo']) {
      expect(metaIn(indexHtml, 'property', key), key).toHaveLength(1)
    }
    expect(metaIn(indexHtml, 'property', 'og:title')[0]).toContain('مركز ماستر التعليمي')
    expect(metaIn(indexHtml, 'property', 'og:description')[0].length).toBeGreaterThan(40)
    expect(metaIn(indexHtml, 'property', 'og:image')[0]).toBe('https://edumc.nl/brand/og-banner.png')
    expect(metaIn(indexHtml, 'property', 'og:image:width')[0]).toBe('1200')
    expect(metaIn(indexHtml, 'property', 'og:image:height')[0]).toBe('360')
    expect(metaIn(indexHtml, 'property', 'og:logo')[0]).toBe('https://edumc.nl/brand/logos/pwa-icon-192.png')
    expect(metaIn(indexHtml, 'name', 'twitter:card')[0]).toBe('summary_large_image')
  })

  it('points at image files that exist with the declared size', () => {
    expect(pngSize('public/brand/og-banner.png')).toEqual({ width: 1200, height: 360 })
    expect(pngSize('public/brand/logos/pwa-icon-192.png')).toEqual({ width: 192, height: 192 })
  })

  it('marks every card tag data-og-default so PublicSeo can remove it instead of duplicating it', () => {
    const tags = (indexHtml.match(/<meta\b[^>]*>/g) ?? []).filter((t) => /(property="og:|name="twitter:)/.test(t))
    expect(tags.length).toBeGreaterThan(10)
    for (const tag of tags) expect(tag, tag).toContain('data-og-default')
  })
})

describe('PublicSeo describes the same card', () => {
  const renderSeo = (props: Parameters<typeof PublicSeo>[0]) =>
    render(<LanguageProvider><HelmetProvider><MemoryRouter><PublicSeo {...props} /></MemoryRouter></HelmetProvider></LanguageProvider>)
  const metaContent = (key: string) => document.head.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content')

  it('uses the 1200x360 banner and the small logo by default', async () => {
    renderSeo({ title: 'الصفحة', description: 'وصف', path: '/about' })

    await waitFor(() => expect(metaContent('og:image')).toMatch(/\/brand\/og-banner\.png$/))
    expect(metaContent('og:image:width')).toBe('1200')
    expect(metaContent('og:image:height')).toBe('360')
    expect(metaContent('og:logo')).toMatch(/\/brand\/logos\/pwa-icon-192\.png$/)
    expect(metaContent('twitter:image')).toMatch(/\/brand\/og-banner\.png$/)
  })

  it('replaces the default card of index.html: one og:title / og:image in the live document', async () => {
    for (const [attr, key, content] of [['property', 'og:title', 'default'], ['property', 'og:image', 'https://edumc.nl/brand/og-banner.png'], ['name', 'twitter:title', 'default']]) {
      const meta = document.createElement('meta')
      meta.setAttribute(attr, key)
      meta.setAttribute('content', content)
      meta.setAttribute('data-og-default', '')
      document.head.appendChild(meta)
    }
    renderSeo({ title: 'عن المركز', description: 'وصف', path: '/about' })

    await waitFor(() => expect(document.head.querySelectorAll('meta[property="og:title"]')).toHaveLength(1))
    expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toContain('عن المركز')
    expect(document.head.querySelectorAll('meta[property="og:image"]')).toHaveLength(1)
    expect(document.head.querySelectorAll('meta[name="twitter:title"]')).toHaveLength(1)
    expect(document.head.querySelector('[data-og-default]')).toBeNull()
  })

  it('declares no size for an image the page brings itself', async () => {
    renderSeo({ title: 'دورة', description: 'وصف', image: 'https://cdn.example.test/course.jpg' })

    await waitFor(() => expect(metaContent('og:image')).toBe('https://cdn.example.test/course.jpg'))
    expect(metaContent('og:image:width')).toBeUndefined()
    expect(metaContent('og:image:height')).toBeUndefined()
  })
})
