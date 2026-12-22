import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import Instructors from '@/pages/Instructors'
import * as api from '@/api/instructorsApi'
import type { InstructorPublic } from '@/api/instructorsApi'
import { specializationChip } from '@/utils/instructorTrack'

/**
 * /instructors «تعرّف على مدربينا»: the English-institute badge comes ONLY from `is_english_instructor` (never from the free-text
 * specialization, which is the title or the department); الكل / الإنجليزي / باقي المدربين with counts kept in ?track=; separate
 * «N دورة» / «N ورشة» / «N مسار» (hidden at zero, «مدرب معتمد» when all are zero); facts from loaded data only.
 */
vi.mock('@/api/instructorsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/instructorsApi')>()),
  fetchAllInstructors: vi.fn(),
}))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))

const fetchAll = vi.mocked(api.fetchAllInstructors)

const dir = (rows: InstructorPublic[], partial = false) => ({ rows, partial })
const ins = (over: Partial<InstructorPublic>): InstructorPublic => ({ id: 1, name: 'مدرب', slug: 'trainer', ...over })

const ROWS: InstructorPublic[] = [
  // free text says «المعهد الانجليزي» but the server says not English: no badge, no chip
  ins({ id: 1, name: 'سارة العامة', slug: 'sara', title: null, specialization: 'المعهد الانجليزي', expertise: 'المعهد الانجليزي', is_english_instructor: false, courses_count: 2, workshops_count: 0 }),
  ins({ id: 2, name: 'John English', slug: 'john', title: 'IELTS coach', specialization: 'IELTS coach', is_english_instructor: true, courses_count: 1, workshops_count: 3, learning_paths_count: 1 }),
  ins({ id: 3, name: 'منى الورش', slug: 'mona', title: 'مدربة تصميم', specialization: 'مدربة تصميم', is_english_instructor: false, courses_count: 0, workshops_count: 4 }),
  ins({ id: 4, name: 'خالد الجديد', slug: 'khaled', is_english_instructor: false, courses_count: 0, workshops_count: 0, learning_paths_count: 0 }),
]

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.search}</output>
}

function mount(url = '/instructors') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/instructors" element={<><Instructors /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )
}

const card = (name: string) => screen.getByText(name).closest('[data-testid="instructor-card"]') as HTMLElement

beforeEach(() => {
  fetchAll.mockReset()
  fetchAll.mockResolvedValue(dir(ROWS))
})

describe('/instructors tracks', () => {
  it('groups English instructors first in «الكل» and counts each track', async () => {
    mount()
    expect(await screen.findByText('John English')).toBeInTheDocument()

    expect(screen.getByRole('tab', { name: /الكل/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('track-tab-all')).toHaveTextContent('4')
    expect(screen.getByTestId('track-tab-english')).toHaveTextContent('1')
    expect(screen.getByTestId('track-tab-general')).toHaveTextContent('3')

    const english = screen.getByTestId('group-english')
    const general = screen.getByTestId('group-general')
    expect(within(english).getByText('John English')).toBeInTheDocument()
    expect(within(general).getByText('سارة العامة')).toBeInTheDocument()
    expect(english.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('keeps the track in ?track= and filters by it; search works inside the track', async () => {
    mount()
    await screen.findByText('John English')

    await userEvent.click(screen.getByTestId('track-tab-general'))
    expect(screen.getByTestId('where')).toHaveTextContent('?track=general')
    expect(screen.queryByText('John English')).not.toBeInTheDocument()
    expect(screen.getByText('منى الورش')).toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox', { name: 'ابحث عن مدرب' }), 'John')
    expect(screen.getByTestId('instructors-empty')).toHaveTextContent('لا نتائج مطابقة للبحث في هذا القسم')
    // the match in the other track still shows in its tab count
    expect(screen.getByTestId('track-tab-english')).toHaveTextContent('1')

    await userEvent.click(screen.getByTestId('track-tab-all'))
    expect(screen.getByTestId('where')).toHaveTextContent('')
  })

  it('opens on ?track=english and shows a per-track empty state', async () => {
    fetchAll.mockResolvedValue(dir(ROWS.filter((r) => !r.is_english_instructor)))
    mount('/instructors?track=english')
    expect(await screen.findByTestId('instructors-empty')).toHaveTextContent('لا يوجد مدربون في المعهد الإنجليزي حالياً')
    expect(screen.getByRole('button', { name: 'عرض باقي المدربين' })).toBeInTheDocument()
  })

  it('fits a 390 px phone: the tabs share the width with short labels below sm, never a scroller', async () => {
    mount()
    await screen.findByText('John English')
    const list = screen.getByTestId('instructors-track-tablist')
    expect(list.className).toContain('grid-cols-3')
    expect(list.className).not.toContain('overflow-x-auto')
    expect(screen.getByTestId('track-short-english')).toHaveTextContent('الإنجليزي')
    expect(screen.getByTestId('track-short-general')).toHaveTextContent('الآخرون')
    expect(screen.getByTestId('track-short-english')).toHaveClass('sm:hidden')
  })

  it('two quick arrow presses move two tabs (RTL: left = forward)', async () => {
    mount()
    await screen.findByText('John English')
    const all = screen.getByTestId('track-tab-all')
    all.focus()
    const press = () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    // both presses before React re-renders
    act(() => {
      press()
      press()
    })
    expect(screen.getByTestId('track-tab-general')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('track-tab-general')).toHaveFocus()
    expect(screen.getByTestId('where')).toHaveTextContent('?track=general')
  })

  it('treats an unknown ?track= as «الكل» and rewrites the address', async () => {
    mount('/instructors?track=bogus&utm=x')
    await screen.findByText('John English')
    expect(screen.getByTestId('track-tab-all')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('where')).toHaveTextContent('?utm=x')
  })

  it('an empty directory shows the general empty text on any track', async () => {
    fetchAll.mockResolvedValue(dir([]))
    mount('/instructors?track=english')
    expect(await screen.findByTestId('instructors-empty')).toHaveTextContent('لا يوجد مدربون متاحون حالياً')
    expect(screen.queryByRole('button', { name: 'عرض باقي المدربين' })).not.toBeInTheDocument()
  })
})

describe('/instructors cards', () => {
  it('shows the English badge only from is_english_instructor, never from the specialization text', async () => {
    mount()
    await screen.findByText('John English')
    expect(within(card('John English')).getByTestId('english-institute-badge')).toHaveTextContent('المعهد الإنجليزي')
    expect(within(card('سارة العامة')).queryByTestId('english-institute-badge')).not.toBeInTheDocument()
    // the department text is not a specialization chip either
    expect(within(card('سارة العامة')).queryByText('المعهد الانجليزي')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('english-institute-badge')).toHaveLength(1)
  })

  it('shows courses, workshops and paths separately, hidden at zero, «مدرب معتمد» when all are zero', async () => {
    mount()
    await screen.findByText('John English')

    const john = card('John English')
    expect(within(john).getByTestId('count-courses')).toHaveTextContent('1 دورة')
    expect(within(john).getByTestId('count-workshops')).toHaveTextContent('3 ورشة')
    expect(within(john).getByTestId('count-paths')).toHaveTextContent('1 مسار')

    // only workshops: still shows its numbers (courses_count no longer includes workshops)
    const mona = card('منى الورش')
    expect(within(mona).queryByTestId('count-courses')).not.toBeInTheDocument()
    expect(within(mona).getByTestId('count-workshops')).toHaveTextContent('4 ورشة')
    expect(within(mona).queryByTestId('count-none')).not.toBeInTheDocument()

    expect(within(card('خالد الجديد')).getByTestId('count-none')).toHaveTextContent('مدرب معتمد')
  })

  it('makes the whole card one link to the profile', async () => {
    mount()
    await screen.findByText('John English')
    const link = within(card('John English')).getByRole('link')
    expect(link).toHaveAttribute('href', '/instructors/john')
    expect(within(card('John English')).getAllByRole('link')).toHaveLength(1)
  })

  it('builds the facts row from loaded data and hides zero tiles', async () => {
    fetchAll.mockResolvedValue(dir([ROWS[2], ROWS[3]])) // no courses, no English instructors
    mount()
    expect(await screen.findByTestId('fact-instructors')).toHaveTextContent('2')
    expect(screen.getByTestId('fact-workshops')).toHaveTextContent('4')
    expect(screen.queryByTestId('fact-courses')).not.toBeInTheDocument()
    expect(screen.queryByTestId('fact-english')).not.toBeInTheDocument()
  })
})

describe('/instructors partial directory', () => {
  it('shows the rows read, a soft notice and no totals', async () => {
    fetchAll.mockResolvedValue(dir(ROWS.slice(0, 2), true))
    mount()
    expect(await screen.findByText('John English')).toBeInTheDocument()
    expect(screen.getByTestId('instructors-partial')).toHaveTextContent('فقد لا تكون القائمة كاملة')
    expect(screen.queryByTestId('fact-instructors')).not.toBeInTheDocument()
  })
})

describe('/instructors on an older server', () => {
  it('reads courses_count as one programs total and shows no separate workshops count', async () => {
    // no is_english_instructor: the old shape, whose courses_count included the workshops
    fetchAll.mockResolvedValue(dir([ins({ id: 8, name: 'قديم', slug: 'old', courses_count: 5, workshops_count: 2 })]))
    mount()
    await screen.findByText('قديم')
    expect(within(card('قديم')).getByTestId('count-courses')).toHaveTextContent('5 برنامج')
    expect(within(card('قديم')).queryByTestId('count-workshops')).not.toBeInTheDocument()
    expect(screen.getByTestId('fact-courses')).toHaveTextContent('برنامج منشور')
    expect(screen.queryByTestId('fact-workshops')).not.toBeInTheDocument()
  })
})

describe('/instructors when the English flag is unknown', () => {
  const OLD = [
    ins({ id: 8, name: 'قديم', slug: 'old', courses_count: 2 }),
    ins({ id: 9, name: 'قديم آخر', slug: 'old-2', courses_count: 1 }),
  ]

  it('shows one plain list: no tabs, no English group, no English tile', async () => {
    fetchAll.mockResolvedValue(dir(OLD))
    mount()
    await screen.findByText('قديم')
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('group-english')).not.toBeInTheDocument()
    expect(screen.queryByTestId('fact-english')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('instructor-card')).toHaveLength(2)
    // the search still works
    expect(screen.getByRole('searchbox', { name: 'ابحث عن مدرب' })).toBeInTheDocument()
  })

  it('ignores ?track=english instead of showing «no English instructors»', async () => {
    fetchAll.mockResolvedValue(dir(OLD))
    mount('/instructors?track=english')
    await screen.findByText('قديم')
    expect(screen.queryByTestId('instructors-empty')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('instructor-card')).toHaveLength(2)
  })
})

describe('specializationChip', () => {
  it('drops the title copy and the department text', () => {
    expect(specializationChip({ title: 'IELTS coach', specialization: 'IELTS coach' })).toBeNull()
    expect(specializationChip({ title: null, specialization: 'المعهد الانجليزي' })).toBeNull()
    expect(specializationChip({ title: 'مدرب', specialization: 'تحليل بيانات' })).toBe('تحليل بيانات')
  })
})
