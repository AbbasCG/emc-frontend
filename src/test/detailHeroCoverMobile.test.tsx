import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { PropsWithChildren } from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import PremiumHero from '@/components/public/course-detail/premium/PremiumHero'
import WorkshopDetailView from '@/components/public/workshop-detail/WorkshopDetailView'
import { deriveCourseDetail } from '@/utils/courseDetailDerived'
import type { Course } from '@/types'
import type { PublicWorkshop } from '@/api/workshopsApi.public'
import i18n from '@/i18n'
import { LanguageProvider } from '@/i18n/LanguageProvider'

/**
 * The visitor course / workshop hero shows the cover WHOLE on phones too (it used to be `hidden … lg:flex`). jsdom applies no
 * Tailwind, so the check is on the classes that decide it: nothing hides the block below lg, it leads the hero on phones, it is
 * full width there, and it is ONE element (one eager, high-priority download) serving every width.
 */
beforeAll(async () => {
  await i18n.changeLanguage('ar')
})

vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, initial: _i, animate: _a, transition: _t, ...props }: PropsWithChildren<Record<string, unknown>>) => (
      <div {...props}>{children}</div>
    ),
  },
}))

function expectVisibleOnPhones(block: HTMLElement): HTMLImageElement {
  const classes = block.className.split(/\s+/)
  expect(classes).not.toContain('hidden')
  expect(classes).toContain('flex')
  expect(classes).toContain('order-first')
  expect(classes).toContain('w-full')
  expect(classes).toContain('lg:order-none')
  const covers = block.querySelectorAll('[data-cover-state] img[fetchpriority="high"], [data-cover-state] img[fetchPriority="high"]')
  expect(covers.length).toBeLessThanOrEqual(1)
  // the cover itself (the blurred backdrop behind it is decoration): contained, so nothing is cropped
  const img = block.querySelector('[data-cover-state] img.object-contain') as HTMLImageElement
  expect(img).not.toBeNull()
  return img
}

describe('visitor detail hero cover on a phone (375px)', () => {
  it('the course page shows the whole cover in the hero, once', () => {
    const course = { id: 9, title: 'المهارات الناعمة', slug: 'soft-skills', type: 'paid', price: 120, is_online: true, registration_open: true } as Course
    render(
      <MemoryRouter>
        <PremiumHero
          course={course}
          derived={deriveCourseDetail(course)}
          coverUrl="/cover.jpg"
          gallery={[]}
          videoUrl={null}
          category={null}
          level={null}
          rating={null}
          reviewCount={0}
          wishlisted={false}
          onToggleWishlist={() => {}}
          onShare={() => {}}
          cta={<button type="button">التسجيل</button>}
        />
      </MemoryRouter>,
    )
    const blocks = screen.getAllByTestId('detail-hero-cover')
    expect(blocks).toHaveLength(1)
    expect(expectVisibleOnPhones(blocks[0])).toHaveAttribute('src', '/cover.jpg')
  })

  it('the workshop page shows the whole cover in the hero, once', () => {
    const workshop = { id: 4, title: 'ورشة الذكاء الاصطناعي', slug: 'ai-workshop', is_free: true, price: 0 } as unknown as PublicWorkshop
    render(
      <LanguageProvider>
        <MemoryRouter>
          <WorkshopDetailView
            workshop={workshop}
            coverUrl="/workshop.jpg"
            isEnded={false}
            registrationOpen
            seatsFull={false}
            renderCta={() => <button type="button">سجّل</button>}
          />
        </MemoryRouter>
      </LanguageProvider>,
    )
    const blocks = screen.getAllByTestId('detail-hero-cover')
    expect(blocks).toHaveLength(1)
    expect(expectVisibleOnPhones(blocks[0])).toHaveAttribute('src', '/workshop.jpg')
  })
})
