import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('@/api/learningPathsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/learningPathsApi')>()),
  createLearningPath: vi.fn(),
  updateLearningPath: vi.fn(),
  fetchInstructorOptions: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/components/learning-paths/CourseSelector', () => ({ default: () => <div data-testid="course-selector-stub" /> }))

import { createLearningPath } from '@/api/learningPathsApi'
import { FormModal } from '@/pages/super-admin/crud/LearningPathsManagementPage'

const createMock = createLearningPath as unknown as ReturnType<typeof vi.fn>

const END_MESSAGE = 'حقل تاريخ انتهاء المسار مطلوب في هذه البيئة'

function reject422(errors: Record<string, string[]>) {
  createMock.mockRejectedValueOnce({ response: { status: 422, data: { message: Object.values(errors)[0][0], errors } } })
}

async function submitEmptyDates() {
  render(
    <MemoryRouter>
      <FormModal editPath={null} onClose={() => {}} onSaved={() => {}} />
    </MemoryRouter>,
  )
  fireEvent.change(screen.getByPlaceholderText('مسار مهندس الذكاء الاصطناعي'), { target: { value: 'مسار تجريبي' } })
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'التالي' }))
  fireEvent.click(screen.getByRole('button', { name: /إنشاء المسار/u }))
  // back on step 1, where the date fields are
  await screen.findByLabelText('تاريخ انتهاء المسار')
}

beforeEach(() => createMock.mockReset())

describe('learning path form — optional dates and the server date error', () => {
  it('sends empty dates (both optional) and shows the hints', async () => {
    reject422({ end_date: [END_MESSAGE] })
    await submitEmptyDates()
    const sent = createMock.mock.calls[0][0] as FormData
    expect(sent.get('start_date')).toBe('')
    expect(sent.get('end_date')).toBe('')
    expect(screen.getByText('اتركه فارغًا لينتهي المسار بانتهاء آخر دورة فيه')).toBeInTheDocument()
    expect(screen.getByText('اتركه فارغًا ليبدأ المسار مع أول دورة فيه')).toBeInTheDocument()
  })

  it('a 422 on end_date: the message appears once, under the field, and not in the banner', async () => {
    reject422({ end_date: [END_MESSAGE] })
    await submitEmptyDates()
    expect(screen.getAllByText(END_MESSAGE)).toHaveLength(1)
    const field = screen.getByLabelText('تاريخ انتهاء المسار')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    const fieldError = screen.getByText(END_MESSAGE)
    expect(fieldError.id).toBe('path-end-date-error')
    expect(field.getAttribute('aria-describedby')).toContain('path-end-date-error')
  })

  it('a 422 on end_date and another field: the banner keeps only the other field', async () => {
    reject422({ end_date: [END_MESSAGE], slug: ['الرابط المختصر مستخدم'] })
    await submitEmptyDates()
    expect(screen.getAllByText(END_MESSAGE)).toHaveLength(1)
    const banner = screen.getByText('الرابط المختصر مستخدم')
    expect(within(banner).queryByText(END_MESSAGE)).toBeNull()
    expect(banner.id).not.toBe('path-end-date-error')
  })
})
