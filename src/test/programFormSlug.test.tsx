import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { CourseProgramFormModal } from '@/pages/super-admin/crud/programs/CourseProgramFormModal'
import * as courses from '@/api/adminCoursesApi'
import * as instructors from '@/api/adminInstructorsApi'
import type { Course } from '@/types'

/**
 * The program address field: the server makes the slug from the name; the screen previews it only when it knows it exactly, a typed slug
 * with nothing usable is an error, and a local draft never moves the program back to an older slug.
 */
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, name: 'مسؤول', role: 'programs_manager', permissions: [] } }) }))
vi.mock('@/lib/toast', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() } }))
vi.mock('@/api/adminInstructorsApi', () => ({ fetchAdminInstructors: vi.fn() }))
vi.mock('@/api/adminCoursesApi', async (orig) => ({ ...(await orig<typeof import('@/api/adminCoursesApi')>()), upsertCourse: vi.fn() }))

const upsert = courses.upsertCourse as unknown as ReturnType<typeof vi.fn>

beforeAll(() => {
  Element.prototype.scrollTo ??= function () {} as unknown as typeof Element.prototype.scrollTo
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  upsert.mockReset()
  ;(instructors.fetchAdminInstructors as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([])
  localStorage.clear()
})

function mount(initial: Course | null = null) {
  return render(
    <MemoryRouter>
      <CourseProgramFormModal open initial={initial} tracks={[]} departments={[]} existingCourses={[]} onClose={vi.fn()} onSaved={vi.fn()} />
    </MemoryRouter>,
  )
}

const slugField = () => document.querySelector('input[aria-describedby="program-slug-preview program-slug-hint"]') as HTMLInputElement

describe('program address preview', () => {
  it('previews the name-based slug, and says «سيُولَّد عند الحفظ» when the server transliterates', async () => {
    mount()
    const title = await screen.findByLabelText('العنوان')
    await userEvent.type(title, 'ورشة Excel للمبتدئين')
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('/courses/orsh-excel-llmbtdyyn')
    expect(screen.getByTestId('program-slug-hint')).toHaveTextContent('يُولَّد تلقائيًا من الاسم')
    // Arabic letters must join: no monospace font on the field or the preview
    expect(slugField().className).not.toMatch(/font-mono/)
    expect(screen.getByTestId('program-slug-preview').innerHTML).not.toMatch(/font-mono/)

    // a one-session workshop is shared under /workshops
    const kindSelect = screen.getAllByRole('combobox').find((el) => Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'workshop')) as HTMLSelectElement
    await userEvent.selectOptions(kindSelect, 'workshop')
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('/workshops/orsh-excel-llmbtdyyn')
    await userEvent.selectOptions(kindSelect, 'course')

    await userEvent.clear(title)
    await userEvent.type(title, 'Курс Excel')
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('سيُولَّد عند الحفظ')
  })

  it('a typed slug with nothing usable is a field error, never silently dropped', async () => {
    mount()
    await userEvent.type(await screen.findByLabelText('العنوان'), 'ورشة التصميم')
    await userEvent.type(slugField(), '!!! ؟؟')
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('لا يصلح هذا المختصر رابطًا')
    await userEvent.click(screen.getByRole('button', { name: 'التالي' }))
    expect((await screen.findAllByText(/هذا المختصر لا يصلح رابطًا: اكتب حروفًا/)).length).toBeGreaterThan(0)
    expect(screen.queryByPlaceholderText('ابحث بالاسم أو البريد…')).not.toBeInTheDocument()
    expect(upsert).not.toHaveBeenCalled()
  })

  it('on edit, changing the slug says the old link keeps working', async () => {
    mount({ id: 91, title: 'دورة قائمة', slug: 'existing-course', status: 'draft', type: 'free', is_free: true } as unknown as Course)
    await waitFor(() => expect(slugField().value).toBe('existing-course'))
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('/courses/existing-course')
    await userEvent.clear(slugField())
    await userEvent.type(slugField(), 'التسويق الرقمي')
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('/courses/altsoyk-alrkmy')
    expect(screen.getByTestId('program-slug-hint')).toHaveTextContent('الرابط القديم يبقى يعمل ويحوِّل إلى الجديد')
  })
})

describe('restoring a local draft', () => {
  const KEY = 'emc-wizard-course-draft-v2-new'

  it('an older draft without a typed slug does not bring its slug back', async () => {
    localStorage.setItem(KEY, JSON.stringify({ title: 'ورشة قديمة', slug: 'old-auto-slug' }))
    mount()
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    expect(screen.getByLabelText('العنوان')).toHaveValue('ورشة قديمة')
    expect(slugField().value).toBe('')
    expect(screen.getByTestId('program-slug-preview')).toHaveTextContent('/courses/orsh-kdym')
  })

  it('a slug the admin typed in the draft is restored', async () => {
    localStorage.setItem(KEY, JSON.stringify({ title: 'ورشة', slug: 'my-link', slugTyped: true, slugBase: '' }))
    mount()
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    expect(slugField().value).toBe('my-link')
  })

  it('a typed slug equal to the slug saved at draft time is not restored', async () => {
    localStorage.setItem(KEY, JSON.stringify({ title: 'ورشة', slug: 'same', slugTyped: true, slugBase: 'same' }))
    mount()
    await userEvent.click(await screen.findByRole('button', { name: 'استعادة' }))
    expect(slugField().value).toBe('')
  })
})
