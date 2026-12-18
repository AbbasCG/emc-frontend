import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Campaign } from '@/api/marketingContentApi'
import { CampaignStrip } from '@/components/marketingContent/planner/CampaignStrip'
import { distinctProgramTitle, publishedLine, shownCampaigns } from '@/components/marketingContent/planner/campaignStripModel'
import { axeCheck } from './axe'

/**
 * «الحملات» on «مخطط المحتوى»: a heading with the count, a grid of cards (name → program when it adds something → pieces →
 * «نُشر X من N»), «نتائج الحملة» at the bottom of every card that may view results, «عرض المزيد» for many campaigns with the
 * selected one always shown. Fake data only.
 */

const camp = (id: number, over: Partial<Campaign> = {}): Campaign =>
  ({
    id,
    title: `حملة ${id}`,
    status: 'active',
    item: null,
    occurrence_id: null,
    workshop_request_id: null,
    external_code: null,
    on_hold: false,
    on_hold_reasons: [],
    pieces_count: 5,
    progress: { published: 0, active: 18, label: '' },
    program: null,
    can: { createPieces: true, workshopPlan: false, viewResults: true },
    created_by: null,
    created_at: null,
    ...over,
  }) as Campaign

const program = (title: string) => ({ title, starts_at: '2026-12-20T18:00:00Z' }) as Campaign['program']

function renderStrip(campaigns: Campaign[], over: Partial<Parameters<typeof CampaignStrip>[0]> = {}) {
  const props = { campaigns, selected: null, onSelect: vi.fn(), onWorkshopPlan: vi.fn(), onResults: vi.fn(), loading: false, ...over }

  return { ...render(<CampaignStrip {...props} />), props }
}

describe('distinctProgramTitle', () => {
  it('hides a program name that repeats or contains the campaign title; keeps one that adds information', () => {
    expect(distinctProgramTitle(camp(1, { title: 'فيتامين د', program: program('فيتامين د') }))).toBe('')
    expect(distinctProgramTitle(camp(1, { title: 'فيتامين د', program: program('  فيتامين  د ') }))).toBe('')
    expect(distinctProgramTitle(camp(1, { title: 'عندما تخدعنا الرياضيات', program: program('عندما تخدعنا الرياضيات- مفارقات تتحدى المنطق') }))).toBe('مفارقات تتحدى المنطق')
    expect(distinctProgramTitle(camp(1, { title: 'فيتامين د للأطفال', program: program('فيتامين د') }))).toBe('')
    expect(distinctProgramTitle(camp(1, { title: 'حملة ديسمبر', program: program('ورشة الذكاء الاصطناعي') }))).toBe('ورشة الذكاء الاصطناعي')
    expect(distinctProgramTitle(camp(1, { title: 'حملة', program: null }))).toBe('')
  })

  it('«نُشر X من N»', () => {
    expect(publishedLine(0, 18)).toBe('نُشر 0 من 18 نسخة')
    expect(publishedLine(1, 2)).toBe('نُشر 1 من نسختين')
    expect(publishedLine(0, 0)).toBe('لا نسخ بعد')
  })
  it('a program name that differs from the title only in punctuation is shown whole, not hidden', () => {
    expect(distinctProgramTitle(camp(1, { title: 'ورشة: الذكاء', program: program('ورشة الذكاء - أساسيات') }))).toBe('ورشة الذكاء - أساسيات')
  })
})

describe('CampaignStrip', () => {
  it('a heading with the count; each card: name, distinct program only, pieces, «نُشر»; on hold stays visible; no WCAG violations', async () => {
    const { container } = renderStrip([
      camp(1, { title: 'فيتامين د', program: program('فيتامين د'), pieces_count: 2, progress: { published: 0, active: 6, label: '' } }),
      camp(2, { title: 'حملة ديسمبر', program: program('ورشة الذكاء الاصطناعي'), on_hold: true }),
    ])
    expect(screen.getByRole('heading', { name: 'الحملات (2)' })).toBeInTheDocument()
    const first = screen.getByTestId('campaign-card-1')
    expect(within(first).getAllByText('فيتامين د')).toHaveLength(1)
    expect(within(first).getByText('قطعتان')).toBeInTheDocument()
    expect(within(first).getByText('نُشر 0 من 6 نسخ')).toBeInTheDocument()
    const second = screen.getByTestId('campaign-card-2')
    expect(within(second).getByText('ورشة الذكاء الاصطناعي')).toBeInTheDocument()
    expect(within(second).getByText('5 قطع')).toBeInTheDocument()
    expect(within(second).getByText('معلّقة')).toBeInTheDocument()
    expect(await axeCheck(container)).toHaveNoViolations()
  })

  it('a click on the card toggles the campaign filter (aria-pressed); «نتائج الحملة» calls onResults', () => {
    const { props, rerender } = renderStrip([camp(1), camp(2, { can: { createPieces: true, workshopPlan: true, viewResults: false } })])
    const card = screen.getByRole('button', { name: /^حملة 1/, pressed: false })
    fireEvent.click(card)
    expect(props.onSelect).toHaveBeenCalledWith(1)

    rerender(<CampaignStrip {...props} selected={1} />)
    fireEvent.click(screen.getByRole('button', { name: /^حملة 1/, pressed: true }))
    expect(props.onSelect).toHaveBeenLastCalledWith(null)

    fireEvent.click(screen.getByRole('button', { name: 'نتائج الحملة: حملة 1' }))
    expect(props.onResults).toHaveBeenCalledWith(1)
    expect(props.onSelect).toHaveBeenCalledTimes(2)
    // No results right → no button; the workshop plan stays where the server allows it.
    expect(screen.queryByRole('button', { name: 'نتائج الحملة: حملة 2' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء خطة الورشة: حملة 2' }))
    expect(props.onWorkshopPlan).toHaveBeenCalledWith(2)
  })

  it('many campaigns: a first set + «عرض المزيد (+N)» / «عرض أقل»', () => {
    const list = Array.from({ length: 10 }, (_, i) => camp(i + 1))
    renderStrip(list)
    expect(screen.getByRole('heading', { name: 'الحملات (10)' })).toBeInTheDocument()
    const shown = screen.getAllByRole('listitem').length
    expect(shown).toBeLessThan(10)
    const more = screen.getByRole('button', { name: `عرض المزيد (+${10 - shown})` })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(more)
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: 'عرض أقل' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(shown)
  })

  it('the selected campaign stays visible even beyond the first set', () => {
    const list = Array.from({ length: 10 }, (_, i) => camp(i + 1))
    renderStrip(list, { selected: 10 })
    expect(screen.getByRole('button', { name: /^حملة 10/, pressed: true })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').length).toBeLessThan(10)

    expect(shownCampaigns(list, 9, 4).map((c) => c.id)).toEqual([1, 2, 3, 9])
    expect(shownCampaigns(list, 2, 4).map((c) => c.id)).toEqual([1, 2, 3, 4])
    expect(shownCampaigns(list.slice(0, 3), 3, 4)).toHaveLength(3)
  })

  it('loading: skeleton cards; empty: nothing', () => {
    const { rerender, container, props } = renderStrip([], { loading: true })
    expect(screen.getByRole('status', { name: 'جارٍ تحميل الحملات' })).toBeInTheDocument()
    rerender(<CampaignStrip {...props} loading={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})
