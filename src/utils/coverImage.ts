/** Which cover URL a frame tries first: cards the smaller `image_card_url`, details the full `image_url`. */
export type CoverImageVariant = 'card' | 'detail'

function clean(raw: string | null | undefined): string | null {
  if (raw == null) return null
  const s = String(raw).trim()
  return s === '' || s === '—' ? null : s
}

/** Candidate URLs in the order this variant wants them (duplicates dropped). */
export function coverImageCandidates(src: string | null | undefined, cardSrc: string | null | undefined, variant: CoverImageVariant): string[] {
  const detail = clean(src)
  const card = clean(cardSrc)
  const ordered = variant === 'card' ? [card, detail] : [detail, card]
  return ordered.filter((u, i, all): u is string => Boolean(u) && all.indexOf(u) === i)
}
