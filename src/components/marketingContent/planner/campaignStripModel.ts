import type { Campaign } from '@/api/marketingContentApi'
import { countLabel, NOUNS } from '../contentDisplay'

/** Folds a title for comparison: trimmed, one space, no dashes / colons / dots, lower case. */
const fold = (s: string) =>
  s
    .replace(/[–—:|·.،,()«»"'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/**
 * The program's name under a campaign card, only when it tells something the campaign's own title does not: '' when it is empty,
 * the same title, or contained in the campaign's title. A program name that starts with the campaign's title shows only what it
 * adds («عندما تخدعنا الرياضيات- مفارقات…» under «عندما تخدعنا الرياضيات» → «مفارقات…»).
 */
export function distinctProgramTitle(c: Pick<Campaign, 'title' | 'item' | 'program'>): string {
  const raw = (c.item?.title || c.program?.title || '').trim()
  const program = fold(raw)
  const title = fold(c.title)
  if (!program || !title) return program ? raw : ''
  if (program === title || title.includes(program)) return ''
  if (program.startsWith(title)) {
    const own = c.title.trim()
    // Cut only when the raw name really starts with the raw title; when they differ in punctuation alone, show the whole name.
    if (!raw.startsWith(own)) return raw

    return raw.slice(own.length).replace(/^[\s–—:|·.،,()«»"'-]+/, '').trim()
  }

  return raw
}

/** «نُشر 0 من 18 نسخة», «لا نسخ بعد». */
export function publishedLine(published: number, active: number): string {
  if (active <= 0) return 'لا نسخ بعد'

  return `نُشر ${published} من ${countLabel(active, NOUNS.version, 'acc')}`
}

/**
 * The cards shown before «عرض المزيد»: the first `limit` (two rows of the grid), and the selected campaign is always one of them:
 * when it sits beyond the first rows it takes the last shown place (the others keep their order).
 */
export function shownCampaigns(campaigns: Campaign[], selected: number | null, limit: number): Campaign[] {
  if (campaigns.length <= limit) return campaigns
  const first = campaigns.slice(0, limit)
  if (selected === null || first.some((c) => c.id === selected)) return first
  const chosen = campaigns.find((c) => c.id === selected)

  return chosen ? [...first.slice(0, limit - 1), chosen] : first
}
