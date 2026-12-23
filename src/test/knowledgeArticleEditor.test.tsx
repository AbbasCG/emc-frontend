import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The admin article editor against the real contract of Admin\KnowledgeArticleController: POST store and PUT update (no PATCH route),
 * `content` (not `body`), numeric category_id / department_id, the four audiences, and a 422 shown in Arabic.
 */
const { get, post, put, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: { get, post, put, patch } }))

import AdminKnowledgeArticleCreatePage from '@/pages/platform/admin/AdminKnowledgeArticleCreatePage'
import AdminKnowledgeArticleEditPage from '@/pages/platform/admin/AdminKnowledgeArticleEditPage'
import AdminKnowledgeHubPage from '@/pages/platform/admin/AdminKnowledgeHubPage'
import { createKnowledgeArticle, EMPTY_ARTICLE_FORM, fromArticleResource, toArticlePayload } from '@/api/knowledgeApi'

const ok = (data: unknown) => ({ data: { success: true, data } })
const categories = [{ id: 3, name: 'أدلة', slug: 'guides', articles_count: 1, children: [{ id: 4, name: 'أدلة التطوع', slug: 'v', articles_count: 0 }] }]
const departments = [
  { id: 9, name: 'Media', name_ar: 'الإعلام', status: 'active', children: [{ id: 11, name: 'Old', name_ar: 'قسم موقوف', status: 'inactive', children: [] }] },
  { id: 10, name: 'HR', name_ar: 'الموارد البشرية', status: 'active', children: [] },
]
const resource = (over: Record<string, unknown> = {}) => ({
  id: 5,
  title: 'دليل التطوع',
  slug: 'volunteer-guide',
  excerpt: 'ملخص قصير',
  content: '<p>نص المقال</p>',
  type: 'policy',
  visibility: 'internal',
  status: 'published',
  tags: ['تطوع', 'دليل'],
  published_at: '2026-12-01T10:00:00.000000Z',
  category: { id: 3, name: 'أدلة' },
  author: { id: 1, name: 'مدير' },
  created_at: '2026-11-30T10:00:00.000000Z',
  ...over,
})

function routeGets(article: Record<string, unknown> = resource(), { categoriesFail = false } = {}) {
  get.mockImplementation((url: string) => {
    if (url === '/admin/knowledge/categories') return categoriesFail ? Promise.reject({ response: { status: 500 } }) : Promise.resolve(ok(categories))
    if (url === '/admin/departments') return Promise.resolve(ok(departments))
    if (url === '/admin/knowledge/articles/5') return Promise.resolve(ok(article))
    if (url === '/admin/knowledge/articles') {
      return Promise.resolve(ok({
        data: [resource(), resource({ id: 6, title: 'مسودة داخلية', status: 'draft', visibility: 'department', published_at: null })],
        links: {},
        meta: { current_page: 1, last_page: 1, total: 2 },
      }))
    }
    return Promise.reject(new Error(`unexpected GET ${url}`))
  })
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard/admin/knowledge" element={<p>قائمة المقالات</p>} />
        <Route path="/dashboard/admin/knowledge/articles/create" element={<AdminKnowledgeArticleCreatePage />} />
        <Route path="/dashboard/admin/knowledge/articles/:id/edit" element={<AdminKnowledgeArticleEditPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => routeGets())
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe('creating an article', () => {
  it('POSTs `content` (never `body`) with numeric ids, the chosen audience, its department and the tags', async () => {
    post.mockResolvedValue({ data: { success: true, data: resource({ id: 7 }) } })
    renderAt('/dashboard/admin/knowledge/articles/create')
    await screen.findByRole('option', { name: '— أدلة التطوع' })

    change('العنوان *', '  دليل الإعلام  ')
    change('المحتوى (HTML) *', '<p>خطوات النشر</p>')
    change('الفئة', '4')
    change('نوع المقال', 'sop')
    change('الجمهور (من يرى المقال)', 'department')
    await screen.findByRole('option', { name: 'الإعلام' })
    expect(screen.queryByRole('option', { name: '— قسم موقوف' })).toBeNull()
    change('القسم *', '9')
    change('الوسوم', 'نشر، إعلام, نشر')
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))

    await screen.findByText('قائمة المقالات')
    expect(post).toHaveBeenCalledTimes(1)
    const [url, body, config] = post.mock.calls[0]
    expect(url).toBe('/admin/knowledge/articles')
    expect(config).toEqual({ skipErrorToast: true })
    expect(body).toEqual({
      title: 'دليل الإعلام',
      content: '<p>خطوات النشر</p>',
      excerpt: null,
      category_id: 4,
      department_id: 9,
      type: 'sop',
      visibility: 'department',
      status: 'draft',
      tags: ['نشر', 'إعلام'],
    })
    expect(body).not.toHaveProperty('body')
    expect(body).not.toHaveProperty('slug')
  })

  it('does not offer the role_based audience it cannot configure, and asks for a department before sending', async () => {
    renderAt('/dashboard/admin/knowledge/articles/create')
    await screen.findByRole('option', { name: 'أدلة' })
    const audience = screen.getByLabelText('الجمهور (من يرى المقال)')
    expect([...(audience as HTMLSelectElement).options].map((o) => o.value)).toEqual(['public', 'internal', 'department'])

    change('العنوان *', 'مقال')
    change('المحتوى (HTML) *', '<p>نص</p>')
    change('الجمهور (من يرى المقال)', 'department')
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))

    expect(await screen.findByText('القسم: اختر القسم الذي يرى المقال.')).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe('ka-department')
  })

  it('marks title and content as required and refuses a typed slug that is not lower-case latin, digits and dashes', async () => {
    renderAt('/dashboard/admin/knowledge/articles/create')
    await screen.findByRole('option', { name: 'أدلة' })
    expect(screen.getByLabelText('العنوان *').getAttribute('aria-required')).toBe('true')
    expect(screen.getByLabelText('المحتوى (HTML) *').getAttribute('aria-required')).toBe('true')
    expect(screen.getByText(/اتركه فارغًا ليُنشئه الخادم/)).toBeTruthy()

    change('العنوان *', 'مقال')
    change('المحتوى (HTML) *', '<p>نص</p>')
    change('المعرّف في الرابط (slug)', 'دليل جديد')
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))

    expect(await screen.findByText(/المعرّف \(slug\): استخدم أحرفًا إنجليزية صغيرة/)).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
    expect(document.activeElement?.id).toBe('ka-slug')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('puts a 422 on a field the form does not have into the banner', async () => {
    post.mockRejectedValue({ response: { status: 422, data: { errors: { published_at: ['The published at field must be a valid date.'] } } } })
    renderAt('/dashboard/admin/knowledge/articles/create')
    await screen.findByRole('option', { name: 'أدلة' })
    change('العنوان *', 'مقال')
    change('المحتوى (HTML) *', '<p>نص</p>')
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))
    expect((await screen.findByRole('alert')).textContent).toBe('لم يُحفظ المقال. تاريخ النشر: تاريخ غير صالح.')
  })

  it('turns 403, 404 and a lost connection into Arabic messages', async () => {
    const form = { ...EMPTY_ARTICLE_FORM, title: 'x', body: '<p>y</p>' }
    post.mockRejectedValueOnce({ response: { status: 403, data: { message: 'Forbidden.' } } })
    await expect(createKnowledgeArticle(form)).rejects.toMatchObject({ status: 403, message: 'لا تملك صلاحية حفظ مقالات المعرفة.' })
    post.mockRejectedValueOnce({ response: { status: 404 } })
    await expect(createKnowledgeArticle(form)).rejects.toMatchObject({ status: 404, message: 'المقال غير موجود؛ ربما حُذف.' })
    post.mockRejectedValueOnce({ message: 'Network Error' })
    await expect(createKnowledgeArticle(form)).rejects.toMatchObject({
      status: null,
      message: 'تعذر الاتصال بالخادم. تحقّق من اتصالك ثم أعد المحاولة.',
    })
    post.mockRejectedValueOnce({ response: { status: 500 } })
    await expect(createKnowledgeArticle(form)).rejects.toMatchObject({ status: 500, fieldErrors: {} })
  })

  it('shows a 422 in Arabic next to each field and stays on the page', async () => {
    post.mockRejectedValue({
      response: {
        status: 422,
        data: {
          message: 'The content field is required. (and 2 more errors)',
          errors: {
            content: ['The content field is required.'],
            slug: ['The slug has already been taken.'],
            category_id: ['The selected category id is invalid.'],
          },
        },
      },
    })
    renderAt('/dashboard/admin/knowledge/articles/create')
    await screen.findByRole('option', { name: 'أدلة' })
    change('العنوان *', 'مقال')
    change('المحتوى (HTML) *', '<p>نص</p>')
    change('المعرّف في الرابط (slug)', 'taken')
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))

    expect(await screen.findByText('لم يُحفظ المقال: راجع الحقول المشار إليها.')).toBeTruthy()
    expect(screen.getByText('المحتوى: هذا الحقل مطلوب.')).toBeTruthy()
    expect(screen.getByText('المعرّف (slug): مستخدم لمقال آخر، اختر قيمة مختلفة.')).toBeTruthy()
    expect(screen.getByText('الفئة: القيمة المختارة غير موجودة أو غير مقبولة.')).toBeTruthy()
    expect(screen.queryByText(/required|taken/)).toBeNull()
    expect(screen.queryByText('قائمة المقالات')).toBeNull()
    expect(post.mock.calls[0][1]).toMatchObject({ slug: 'taken' })
  })
})

describe('editing an article', () => {
  it('loads the API resource into the form (content → body, category.id → category)', async () => {
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    const title = (await screen.findByLabelText('العنوان *')) as HTMLInputElement
    await screen.findByRole('option', { name: 'أدلة' })
    expect(title.value).toBe('دليل التطوع')
    expect((screen.getByLabelText('المعرّف في الرابط (slug)') as HTMLInputElement).value).toBe('volunteer-guide')
    expect((screen.getByLabelText('الملخص') as HTMLTextAreaElement).value).toBe('ملخص قصير')
    expect((screen.getByLabelText('المحتوى (HTML) *') as HTMLTextAreaElement).value).toBe('<p>نص المقال</p>')
    expect((screen.getByLabelText('الفئة') as HTMLSelectElement).value).toBe('3')
    expect((screen.getByLabelText('نوع المقال') as HTMLSelectElement).value).toBe('policy')
    expect((screen.getByLabelText('الجمهور (من يرى المقال)') as HTMLSelectElement).value).toBe('internal')
    expect((screen.getByLabelText('الحالة') as HTMLSelectElement).value).toBe('published')
    expect((screen.getByLabelText('الوسوم') as HTMLInputElement).value).toBe('تطوع، دليل')
    expect(screen.getByText(/تغييره يغيّر الرابط/)).toBeTruthy()
  })

  it.each([
    [404, 'المقال غير موجود'],
    [403, 'لا تملك صلاحية تحرير مقالات المعرفة'],
  ])('says why the article did not load (%i)', async (status, text) => {
    get.mockImplementation((url: string) =>
      url === '/admin/knowledge/articles/5' ? Promise.reject({ response: { status } }) : Promise.resolve(ok([])),
    )
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('keeps the saved category, under its own entry, when the categories fail to load', async () => {
    routeGets(resource(), { categoriesFail: true })
    put.mockResolvedValue({ data: { success: true, data: resource() } })
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    expect(await screen.findByText(/تعذر تحميل الفئات؛ الفئة المحفوظة تبقى كما هي/)).toBeTruthy()
    const select = screen.getByLabelText('الفئة') as HTMLSelectElement
    expect(select.value).toBe('3')
    expect(select.selectedOptions[0].textContent).toBe('الفئة المحفوظة (رقم 3)')
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))
    await screen.findByText('قائمة المقالات')
    expect(put.mock.calls[0][1]).toMatchObject({ category_id: 3 })
  })

  it('an article saved for everyone and moved to a department must name the department', async () => {
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    await screen.findByLabelText('العنوان *')
    change('الجمهور (من يرى المقال)', 'department')
    expect(await screen.findByRole('option', { name: 'اختر القسم' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))
    expect(await screen.findByText('القسم: اختر القسم الذي يرى المقال.')).toBeTruthy()
    expect(put).not.toHaveBeenCalled()
  })

  it('a department article sent to another department sends the new id', async () => {
    routeGets(resource({ visibility: 'department' }))
    put.mockResolvedValue({ data: { success: true, data: resource({ visibility: 'department' }) } })
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    await screen.findByRole('option', { name: 'الموارد البشرية' })
    change('القسم *', '10')
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))
    await screen.findByText('قائمة المقالات')
    expect(put.mock.calls[0][1]).toMatchObject({ visibility: 'department', department_id: 10 })
  })

  it('an unchanged saved slug is not re-checked', async () => {
    routeGets(resource({ slug: 'دليل-قديم' }))
    put.mockResolvedValue({ data: { success: true, data: resource() } })
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    await screen.findByLabelText('العنوان *')
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))
    await screen.findByText('قائمة المقالات')
    expect(put.mock.calls[0][1]).toMatchObject({ slug: 'دليل-قديم' })
  })

  it('PUTs the update (never PATCH) with the new audience', async () => {
    put.mockResolvedValue({ data: { success: true, data: resource({ visibility: 'public' }) } })
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    await screen.findByLabelText('العنوان *')
    change('الجمهور (من يرى المقال)', 'public')
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))

    await screen.findByText('قائمة المقالات')
    expect(patch).not.toHaveBeenCalled()
    expect(put).toHaveBeenCalledTimes(1)
    const [url, body] = put.mock.calls[0]
    expect(url).toBe('/admin/knowledge/articles/5')
    expect(body).toEqual({
      title: 'دليل التطوع',
      content: '<p>نص المقال</p>',
      slug: 'volunteer-guide',
      excerpt: 'ملخص قصير',
      category_id: 3,
      department_id: null,
      type: 'policy',
      visibility: 'public',
      status: 'published',
      tags: ['تطوع', 'دليل'],
    })
  })

  it('keeps the saved department of a department article unless another one is picked', async () => {
    routeGets(resource({ visibility: 'department' }))
    put.mockResolvedValue({ data: { success: true, data: resource({ visibility: 'department' }) } })
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    await screen.findByRole('option', { name: 'القسم المحفوظ (بدون تغيير)' })
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))
    await screen.findByText('قائمة المقالات')
    expect(put.mock.calls[0][1]).not.toHaveProperty('department_id')
    expect(put.mock.calls[0][1]).toMatchObject({ visibility: 'department' })
  })

  it('a role_based article keeps its audience and says only the admin tier reads it', async () => {
    routeGets(resource({ visibility: 'role_based' }))
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    const audience = (await screen.findByLabelText('الجمهور (من يرى المقال)')) as HTMLSelectElement
    expect(audience.value).toBe('role_based')
    expect(screen.getByText(/لا يمكن حاليًا تحديد أدوار بعينها/)).toBeTruthy()
  })

  it('a 422 on update is shown in Arabic', async () => {
    put.mockRejectedValue({ response: { status: 422, data: { errors: { title: ['The title field must not be greater than 255 characters.'] } } } })
    renderAt('/dashboard/admin/knowledge/articles/5/edit')
    await screen.findByLabelText('العنوان *')
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }))
    expect(await screen.findByText('العنوان: النص أطول من المسموح.')).toBeTruthy()
  })
})

describe('the admin list', () => {
  it('reads GET /admin/knowledge/articles (drafts included), not the public list', async () => {
    render(
      <MemoryRouter>
        <AdminKnowledgeHubPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('مسودة داخلية')).toBeTruthy()
    expect(screen.getByText('دليل التطوع')).toBeTruthy()
    expect(screen.getByText('قسم محدد')).toBeTruthy()
    expect(get).toHaveBeenCalledWith('/admin/knowledge/articles', { params: { page: 1 }, skipErrorToast: true })
    expect(get.mock.calls.some(([url]) => url === '/knowledge')).toBe(false)
  })

  it('says why it is empty when the server refuses', async () => {
    get.mockRejectedValue({ isAxiosError: true, response: { status: 403 } })
    render(
      <MemoryRouter>
        <AdminKnowledgeHubPage />
      </MemoryRouter>,
    )
    expect((await screen.findByRole('alert')).textContent).toBe('لا تملك صلاحية إدارة مقالات المعرفة.')
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).toBeNull()
  })

  it('pages through the list, and a failed later page keeps the pager and offers a retry', async () => {
    const pageOf = (n: number) =>
      ok({ data: [resource({ id: n, title: `مقال الصفحة ${n}` })], links: {}, meta: { current_page: n, last_page: 2, total: 21 } })
    get.mockResolvedValueOnce(pageOf(1)).mockRejectedValueOnce({ isAxiosError: true, response: { status: 500 } }).mockResolvedValueOnce(pageOf(2))
    render(
      <MemoryRouter>
        <AdminKnowledgeHubPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('مقال الصفحة 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(get).toHaveBeenLastCalledWith('/admin/knowledge/articles', { params: { page: 2 }, skipErrorToast: true })
    expect(screen.getByText('مقال الصفحة 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'التالي' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }))
    expect(await screen.findByText('مقال الصفحة 2')).toBeTruthy()
    expect(get).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('toArticlePayload / fromArticleResource', () => {
  it('round-trips a resource and leaves an empty slug out', () => {
    const form = fromArticleResource(resource() as never)
    expect(form.department_id).toBeUndefined()
    expect(toArticlePayload({ ...form, slug: ' ' })).not.toHaveProperty('slug')
    expect(toArticlePayload({ ...EMPTY_ARTICLE_FORM, title: 'x', body: '<p>y</p>' })).toEqual({
      title: 'x', content: '<p>y</p>', excerpt: null, category_id: null, department_id: null,
      type: 'guide', visibility: 'internal', status: 'draft', tags: [],
    })
  })
})
