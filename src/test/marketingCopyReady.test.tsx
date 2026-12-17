import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { normalizeCampaign, normalizePlanItem, type ProgramContent } from '@/api/marketingContentApi'
import { copyReadyText, hasInternalNote } from '@/components/marketingContent/internalNotesText'
import { platformReadyText, publicPageOf } from '@/components/marketingContent/platformReadyText'
import ProgramContentFacts from '@/components/marketingContent/ProgramContentFacts'
import { missingChipsFor } from '@/components/marketingContent/workshopPlan/planModel'

/**
 * The text a team member copies to publish: the platform's own link in place of the program's (`platformReadyText`), the team's
 * notes left out (`copyReadyText`), and the program's description, axes and audience shown with their source. Fake data only.
 */

const PUBLIC = 'https://emc.test/workshops/ai-basics'
const PLATFORM = 'https://emc.test/workshops/ai-basics?via=wa12'

describe('platformReadyText', () => {
  it('replaces the program\'s public page with the platform link, keeping trailing punctuation', () => {
    const r = platformReadyText(`سجّل: ${PUBLIC}. ونراكم`, { publicUrl: PUBLIC, platformUrl: PLATFORM })
    expect(r).toEqual({ text: `سجّل: ${PLATFORM}. ونراكم`, used: 'platform', url: PLATFORM })
  })

  it('treats every address of the program as its link: www, http, a slash, a query or hash, /courses, the joining page and a meeting', () => {
    for (const link of [
      'http://www.emc.test/workshops/ai-basics/',
      'https://emc.test/workshops/ai-basics?src=wa#enroll',
      'https://emc.test/courses/ai-basics',
      'https://emc.test/programs/ai-basics',
      'https://emc.test/programs/ai-basics/sessions/s1',
    ]) {
      const r = platformReadyText(`انضم ${link}`, { publicUrl: PUBLIC, platformUrl: PLATFORM })
      expect(r.text).toBe(`انضم ${PLATFORM}`)
    }
  })

  it('an alias slug counts too; the unattributed link is never kept beside an appended one', () => {
    const r = platformReadyText('القديم https://emc.test/programs/old-ai', { publicUrl: PUBLIC, platformUrl: PLATFORM, aliases: ['old-ai'] })
    expect(r.text).toBe(`القديم ${PLATFORM}`)
    expect(r.text.match(/https:/g)).toHaveLength(1)
  })

  it('appends the link once, on its own line, when the text has none; never twice', () => {
    const once = platformReadyText('نص الإعلان\n', { publicUrl: PUBLIC, platformUrl: PLATFORM })
    expect(once.text).toBe(`نص الإعلان\n${PLATFORM}`)
    const twice = platformReadyText(`أ ${PUBLIC} ب ${PUBLIC}`, { publicUrl: PUBLIC, platformUrl: PLATFORM })
    expect(twice.text).toBe(`أ ${PLATFORM} ب ${PLATFORM}`)
    expect(platformReadyText('', { publicUrl: PUBLIC, platformUrl: PLATFORM }).text).toBe(PLATFORM)
  })

  it('a paused or missing platform link: the program link stays as written, or the public page is appended', () => {
    expect(platformReadyText(`سجّل ${PUBLIC}?src=x`, { publicUrl: PUBLIC, platformUrl: null })).toEqual({ text: `سجّل ${PUBLIC}?src=x`, used: 'public', url: PUBLIC })
    expect(platformReadyText('بلا رابط', { publicUrl: PUBLIC, platformUrl: null })).toEqual({ text: `بلا رابط\n${PUBLIC}`, used: 'public', url: PUBLIC })
    expect(platformReadyText('بلا صفحة', { publicUrl: null, platformUrl: null })).toEqual({ text: 'بلا صفحة', used: null, url: null })
  })

  it('leaves other addresses alone: another program, another site, another kind', () => {
    const text = 'https://emc.test/workshops/other https://other.test/workshops/ai-basics https://emc.test/learning-paths/ai-basics'
    const r = platformReadyText(text, { publicUrl: PUBLIC, platformUrl: PLATFORM })
    expect(r.text).toBe(`${text}\n${PLATFORM}`)
  })

  it('an address written right before Arabic text stops at the first Arabic letter', () => {
    const r = platformReadyText(`${PUBLIC}سجل الآن`, { publicUrl: PUBLIC, platformUrl: PLATFORM })
    expect(r.text).toBe(`${PLATFORM}سجل الآن`)
  })

  it('strips the team\'s notes before anything else', () => {
    const r = platformReadyText(`المحاور:\n[المحاور غير مسجلة في البرنامج ولا في طلب الورشة — أضفها]\n${PUBLIC}`, { publicUrl: PUBLIC, platformUrl: PLATFORM })
    // the note's line goes; at most one blank line stays
    expect(r.text).toBe(`المحاور:\n\n${PLATFORM}`)
  })

  it('publicPageOf drops the query and the hash', () => {
    expect(publicPageOf(`${PLATFORM}#x`)).toBe(PUBLIC)
    expect(publicPageOf('not a url')).toBeNull()
    expect(publicPageOf(null)).toBeNull()
  })
})

describe('copyReadyText / hasInternalNote', () => {
  it('finds and removes exactly the legacy placeholders (with or without the shadda), tidying the gaps', () => {
    const text = 'وصف\n\n[الوصف غير مسجل في البرنامج ولا في طلب الورشة — أضفه]\n\n\nالفئة: [الفئة المستهدفة غير مسجّلة في البرنامج ولا في طلب الورشة — أضفها] نهاية'
    expect(hasInternalNote(text)).toBe(true)
    expect(copyReadyText(text)).toBe('وصف\n\nالفئة: نهاية')
  })

  it('keeps legitimate bracketed copy and plain text untouched', () => {
    for (const text of ['[مجاني لغير مسجلي العضوية]', 'المقاعد [غير مسجل بعد] محدودة', 'نص عادي']) {
      expect(hasInternalNote(text)).toBe(false)
      expect(copyReadyText(text)).toBe(text)
    }
    expect(hasInternalNote(null)).toBe(false)
  })
})

describe('program.content: description, axes and audience with their source', () => {
  const content = (raw: Record<string, unknown>): ProgramContent => {
    const c = normalizeCampaign({ id: 1, title: 'حملة', program: { content: raw } }).program?.content
    if (!c) throw new Error('no content')

    return c
  }

  it('shows each value with «من سجل البرنامج» / «من طلب الورشة»', () => {
    render(
      <ProgramContentFacts
        content={content({
          description: { value: ' ورشة عملية ', source: 'program' },
          axes: { value: ['المحور الأول', ' ', 'المحور الثاني'], source: 'workshop_request' },
          audience: { value: 'المعلمون', source: 'workshop_request' },
        })}
      />,
    )
    const facts = screen.getByTestId('program-content-facts')
    const row = (label: string) => within(facts).getByText(label).closest('div') as HTMLElement
    expect(row('الوصف')).toHaveTextContent('من سجل البرنامج')
    expect(row('الوصف')).toHaveTextContent('ورشة عملية')
    expect(within(row('المحاور')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['المحور الأول', 'المحور الثاني'])
    expect(row('المحاور')).toHaveTextContent('من طلب الورشة')
    expect(row('الفئة المستهدفة')).toHaveTextContent('من طلب الورشة')
    expect(facts).not.toHaveTextContent('غير مسجّل')
  })

  it('a field neither record has is marked missing, with no source badge; nothing renders without content', () => {
    const c = content({ description: { value: 'وصف', source: 'program' }, axes: { value: [] }, audience: { value: '' }, missing: ['axes'] })
    expect(c.missing).toEqual(['axes', 'audience'])
    render(<ProgramContentFacts content={c} />)
    const facts = screen.getByTestId('program-content-facts')
    const row = (label: string) => within(facts).getByText(label).closest('div') as HTMLElement
    expect(row('المحاور')).toHaveTextContent('غير مسجّل في البرنامج ولا في طلب الورشة')
    expect(row('المحاور')).not.toHaveTextContent('من ')
    expect(row('الفئة المستهدفة')).toHaveTextContent('غير مسجّل في البرنامج ولا في طلب الورشة')

    const empty = render(<ProgramContentFacts content={null} />)
    expect(empty.container).toBeEmptyDOMElement()
  })
})

describe('workshop plan: «ناقص» chips per draft', () => {
  const item = (slot: string, missing?: unknown) => {
    const i = normalizePlanItem({ slot, ...(missing === undefined ? {} : { missing }) })
    if (!i) throw new Error('bad slot')

    return i
  }
  const all = ['description', 'axes', 'audience'] as const

  it('without a per-proposal list: axes on the carousel, the description on the announcement, the audience everywhere', () => {
    expect(missingChipsFor(item('carousel'), all)).toEqual(['المحاور ناقصة', 'الفئة المستهدفة ناقصة'])
    expect(missingChipsFor(item('announcement'), all)).toEqual(['الوصف ناقص', 'الفئة المستهدفة ناقصة'])
    expect(missingChipsFor(item('reminder_30m'), all)).toEqual(['الفئة المستهدفة ناقصة'])
    expect(missingChipsFor(item('carousel'), ['description'])).toEqual([])
    expect(missingChipsFor(item('live_now'), [])).toEqual([])
  })

  it('the server\'s per-proposal list wins (unknown keys dropped)', () => {
    expect(item('carousel', ['axes', 'bogus']).missing).toEqual(['axes'])
    expect(missingChipsFor(item('carousel', ['axes']), all)).toEqual(['المحاور ناقصة'])
    expect(missingChipsFor(item('announcement', []), all)).toEqual([])
    expect(item('announcement').missing).toBeNull()
  })
})
