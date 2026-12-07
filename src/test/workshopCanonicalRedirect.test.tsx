import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import WorkshopDetails from '@/pages/WorkshopDetails'
import * as workshopsApi from '@/api/workshopsApi.public'

/** `/workshops/:slug`: an old (alias) slug moves, once, to the canonical address the API names, keeping the query and the hash. */
vi.mock('@/api/workshopsApi.public', async (orig) => ({ ...(await orig<typeof import('@/api/workshopsApi.public')>()), fetchPublicWorkshopBySlug: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, isAuthenticated: false }) }))
vi.mock('@/i18n/useLanguage', () => ({ useLanguage: () => ({ dir: 'rtl', lang: 'ar', language: 'ar' }) }))
vi.mock('@/components/public/PublicSeo', () => ({ default: () => null }))
vi.mock('@/api/studentApi', () => ({ fetchStudentRegistrations: vi.fn().mockResolvedValue([]) }))

const fetchBySlug = workshopsApi.fetchPublicWorkshopBySlug as unknown as ReturnType<typeof vi.fn>

const CANONICAL = 'ورشة-القيادة'

function Where() {
  const l = useLocation()

  return <output data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</output>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/workshops/:slug" element={<><WorkshopDetails /><Where /></>} />
        <Route path="/courses/:slug" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

function workshop(slug: string): workshopsApi.PublicWorkshop {
  return { id: 5, title: 'ورشة القيادة', slug, description: null, short_description: null, status: 'upcoming' } as unknown as workshopsApi.PublicWorkshop
}

beforeEach(() => fetchBySlug.mockReset())

describe('WorkshopDetails: canonical address', () => {
  it('moves an old slug to the canonical one, keeping ?src=wa and the hash, once', async () => {
    fetchBySlug.mockResolvedValue({ workshop: workshop(CANONICAL), ok: true, canonicalSlug: CANONICAL })
    renderAt('/workshops/old-leadership?src=wa#enroll')

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/workshops/${encodeURIComponent(CANONICAL)}?src=wa#enroll`))
    expect(fetchBySlug).toHaveBeenNthCalledWith(1, 'old-leadership')
    await waitFor(() => expect(fetchBySlug).toHaveBeenNthCalledWith(2, CANONICAL))
    expect(fetchBySlug).toHaveBeenCalledTimes(2)
  })

  it('stays on the canonical (encoded) address, and never moves without a canonical slug from the API', async () => {
    fetchBySlug.mockResolvedValue({ workshop: workshop(CANONICAL), ok: true, canonicalSlug: CANONICAL })
    renderAt(`/workshops/${encodeURIComponent(CANONICAL)}`)
    await waitFor(() => expect(fetchBySlug).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('where')).toHaveTextContent(`/workshops/${encodeURIComponent(CANONICAL)}`)
    expect(fetchBySlug).toHaveBeenCalledTimes(1)
  })

  it('an answer without canonical_slug leaves the address alone', async () => {
    fetchBySlug.mockResolvedValue({ workshop: workshop('other-slug'), ok: true })
    renderAt('/workshops/legacy')
    await waitFor(() => expect(fetchBySlug).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('where')).toHaveTextContent('/workshops/legacy')
  })
})

describe('WorkshopDetails: a one-session workshop lives on its program page', () => {
  it('moves /workshops/{slug} of a one_session program to /courses/{slug}, keeping the query and #enroll', async () => {
    fetchBySlug.mockResolvedValue({ workshop: { ...workshop(CANONICAL), program_type: 'one_session' }, ok: true, canonicalSlug: CANONICAL })
    renderAt(`/workshops/${encodeURIComponent(CANONICAL)}?src=wa#enroll`)

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/courses/${encodeURIComponent(CANONICAL)}?src=wa#enroll`))
  })

  it('a legacy workshop row stays on /workshops', async () => {
    fetchBySlug.mockResolvedValue({ workshop: { ...workshop(CANONICAL), program_type: 'workshop' }, ok: true, canonicalSlug: CANONICAL })
    renderAt(`/workshops/${encodeURIComponent(CANONICAL)}`)
    await waitFor(() => expect(fetchBySlug).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('where')).toHaveTextContent(`/workshops/${encodeURIComponent(CANONICAL)}`)
  })
})
