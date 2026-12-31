import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import Layout from '@/components/Layout'
import i18n, { type LangCode } from '@/i18n'
import { LanguageProvider } from '@/i18n/LanguageProvider'

vi.mock('@/components/Navbar', () => ({ default: () => <header data-testid="navbar" /> }))
vi.mock('@/components/Footer', () => ({ default: () => <footer /> }))
vi.mock('@/components/navigation/MobileBottomNav', () => ({ default: () => null }))
vi.mock('@/components/enrollment/QuickJoinModal', () => ({ default: () => null }))

/** The page area of the public layout at one address; the shell around it is `main.parentElement`. */
function renderAt(path: string) {
  const { container } = render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="*" element={<p>page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  return container.querySelector('main')!
}

async function setLang(lang: LangCode) {
  await act(async () => {
    await i18n.changeLanguage(lang)
  })
}

beforeEach(() => setLang('ar'))

describe('public layout direction', () => {
  it.each(['/terms', '/ambassador', '/join-trainer', '/join-expert', '/instructors', '/departments', '/courses', '/learning-paths', '/learning-paths/data', '/a-page-nobody-classified'])(
    '%s is Arabic text: rtl in English and Dutch, inside an ltr shell',
    async (path) => {
      for (const lang of ['en', 'nl'] as const) {
        await setLang(lang)
        const main = renderAt(path)

        expect(main).toHaveAttribute('dir', 'rtl')
        expect(main).toHaveAttribute('lang', 'ar')
        expect(main.parentElement).toHaveAttribute('dir', 'ltr')
      }
    },
  )

  it.each(['/', '/about', '/about/', '/tracks', '/courses/ai-basics', '/workshops/intro/register', '/login'])('%s is translated: it follows the language', async (path) => {
    await setLang('en')
    const main = renderAt(path)
    expect(main).toHaveAttribute('dir', 'ltr')
    expect(main).toHaveAttribute('lang', 'en')

    await setLang('ar')
    expect(main).toHaveAttribute('dir', 'rtl')
    expect(main).toHaveAttribute('lang', 'ar')
  })
})
