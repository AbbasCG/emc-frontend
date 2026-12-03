import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import i18n from '@/i18n'
import InstructorInvitation from '@/pages/InstructorInvitation'
import apiClient from '@/api/axios'

/** The instructor invitation page is Arabic whatever the app language is: the shared consent block must not switch to English. */
vi.mock('@/api/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), defaults: { baseURL: 'http://localhost/api' } } }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
const post = apiClient.post as unknown as ReturnType<typeof vi.fn>

describe('/instructor-invitation consent wording', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en')
  })
  afterAll(async () => {
    await i18n.changeLanguage('ar')
  })

  it('stays Arabic when the app language is English, keeps the terms and privacy links, and sits in an RTL box', async () => {
    post.mockResolvedValueOnce({ data: { success: true, data: { state: 'valid', course_title: 'x', email_masked: 'd***@emc.test', required_fields: [] } } })
    window.history.replaceState(null, '', `/instructor-invitation#t=${'Q'.repeat(64)}`)
    render(<MemoryRouter><InstructorInvitation /></MemoryRouter>)

    const box = await screen.findByTestId('registration-consent')
    expect(i18n.language).toBe('en')
    expect(box).toHaveTextContent('أوافق على')
    expect(box).toHaveTextContent('الشروط والأحكام')
    expect(box).toHaveTextContent('أؤكد أن عمري 16 سنة فأكثر')
    expect(box.textContent).not.toMatch(/I agree|I confirm/)
    expect(Array.from(box.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual(['/terms', '/privacy'])
    expect(box.closest('[dir="rtl"][lang="ar"]')).not.toBeNull()
  })
})
