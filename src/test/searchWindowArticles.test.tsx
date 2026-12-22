import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

/**
 * The search window (Ctrl K) finds knowledge articles: POST /ai/search for a signed-in account, GET /search for a visitor or when the
 * AI search fails. A result opens the article's own page, which reads GET /knowledge/{slug}.
 */
const { get, post, auth } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), auth: { user: null as object | null } }))
vi.mock('@/api/axios', () => ({ default: { get, post } }))
vi.mock('@/api/coursesApi.public', () => ({ fetchCoursesFromApi: () => Promise.resolve([]) }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))
vi.mock('@/i18n/useLanguage', () => ({ useLanguage: () => ({ dir: 'rtl', language: 'ar' }) }))

import GlobalCommandPalette from '@/components/navigation/GlobalCommandPalette'
import KnowledgeArticlePublicPage from '@/pages/platform/KnowledgeArticlePublicPage'
import { fetchKnowledgeArticleBySlug, fetchKnowledgeArticles } from '@/api/knowledgeApi'

const QUIET = { skipErrorToast: true, skipAuthRedirect: true }
const passage = (id: number, slug: string | null, text: string) => ({
  id: null, score: 0.5, chunk_text: text, metadata: { title: `مقال ${id}` }, type: 'App\\Models\\KnowledgeArticle', entity_id: id, slug,
})
const aiAnswer = (...results: object[]) => ({ data: { success: true, data: { query: '', count: results.length, results, grouped: {} } } })
const generalAnswer = (...knowledge: object[]) => ({ data: { success: true, query: '', data: { courses: [], knowledge } } })

async function type(value: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value } })
  await act(async () => { await vi.advanceTimersByTimeAsync(600) })
}

function open() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<GlobalCommandPalette open onClose={() => {}} />} />
        <Route path="/knowledge/:slug" element={<p>صفحة المقال</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.scrollIntoView = vi.fn()
  auth.user = { id: 1 }
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe('articles in the search window', () => {
  it('asks POST /ai/search once typing stops, lists each article once and opens its page', async () => {
    post.mockResolvedValue(aiAnswer(passage(7, 'دليل', 'مقطع أول'), passage(7, 'دليل', 'مقطع ثان'), passage(8, null, 'بلا صفحة')))
    open()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'زم' } })
    await type(' زمردة ')

    expect(post.mock.calls).toEqual([['/ai/search', { query: 'زمردة', top_k: 10 }, QUIET]])
    expect(get).not.toHaveBeenCalled()
    expect(screen.getAllByText('مقال 7')).toHaveLength(1)
    expect(screen.queryByText('مقال 8')).toBeNull()

    fireEvent.click(screen.getByText('مقال 7'))
    expect(screen.getByText('صفحة المقال')).toBeTruthy()
  })

  it('does not ask for one letter', async () => {
    open()
    await type('ز')
    expect(post).not.toHaveBeenCalled()
    expect(get).not.toHaveBeenCalled()
  })

  it('uses the general search for a visitor', async () => {
    auth.user = null
    get.mockResolvedValue(generalAnswer({ id: 3, title: 'مقال عام', slug: 'public-one' }))
    open()
    await type('زمردة')
    expect(post).not.toHaveBeenCalled()
    expect(get).toHaveBeenCalledWith('/search', { params: { q: 'زمردة' }, ...QUIET })
    expect(screen.getByText('مقال عام')).toBeTruthy()
  })

  it.each([
    ['fails', () => post.mockRejectedValue(new Error('429'))],
    ['finds nothing', () => post.mockResolvedValue(aiAnswer())],
  ])('falls back to the general search when the AI search %s', async (_, prepare) => {
    prepare()
    get.mockResolvedValue(generalAnswer({ id: 3, title: 'مقال عام', slug: 'public-one' }))
    open()
    await type('زمردة')
    expect(screen.getByText('مقال عام')).toBeTruthy()
  })

  it('never shows the answer of an older search', async () => {
    let answerFirst: (value: unknown) => void = () => {}
    post.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve })).mockResolvedValueOnce(aiAnswer(passage(2, 'second', '')))
    open()
    await type('الأول')
    expect(screen.getByRole('status')).toBeTruthy()
    await type('الثاني')
    await act(async () => { answerFirst(aiAnswer(passage(1, 'first', ''))) })
    expect(screen.queryByText('مقال 1')).toBeNull()
    expect(screen.getByText('مقال 2')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('the article page', () => {
  it('opens a good article after a missing one', async () => {
    vi.useRealTimers()
    get.mockImplementation((url: string) => {
      if (url === '/knowledge/missing') return Promise.reject(Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404 } }))
      if (url === '/knowledge') return Promise.resolve({ data: { data: { data: [] } } })
      return Promise.resolve({ data: { data: { id: 1, slug: 'good', title: 'مقال جيد', content: '', visibility: 'public', status: 'published' } } })
    })
    render(
      <MemoryRouter initialEntries={['/knowledge/missing']}>
        <Link to="/knowledge/good">افتح</Link>
        <Routes><Route path="/knowledge/:slug" element={<KnowledgeArticlePublicPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('المقال غير موجود أو غير متاح لحسابك')).toBeTruthy()
    fireEvent.click(screen.getByText('افتح'))
    expect(await screen.findByRole('heading', { name: 'مقال جيد' })).toBeTruthy()
    expect(screen.queryByText('المقال غير موجود أو غير متاح لحسابك')).toBeNull()
  })
})

describe('the article page contract', () => {
  const row = { id: 1, slug: 'دليل', title: 'دليل', content: '<p>نص</p>', category: { id: 4, name: 'أدلة' }, visibility: 'public', status: 'published', published_at: '2026-12-01T10:00:00Z' }

  it('reads one article from GET /knowledge/{slug}', async () => {
    get.mockResolvedValue({ data: { success: true, data: row } })
    expect(await fetchKnowledgeArticleBySlug('دليل')).toMatchObject({ body: '<p>نص</p>', category_id: 'أدلة', updated_at: '2026-12-01' })
    expect(get).toHaveBeenCalledWith(`/knowledge/${encodeURIComponent('دليل')}`)
  })

  it('reads the list from GET /knowledge', async () => {
    get.mockResolvedValue({ data: { success: true, data: { data: [row], meta: {} } } })
    expect(await fetchKnowledgeArticles({ q: 'دليل' })).toHaveLength(1)
    expect(get).toHaveBeenCalledWith('/knowledge', { params: { q: 'دليل' } })
  })
})
