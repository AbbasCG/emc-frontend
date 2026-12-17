import { useState } from 'react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import { EMC_COURSE_COVER_PLACEHOLDER } from '@/utils/publicCourseDisplay'
import { coverImageCandidates, type CoverImageVariant } from '@/utils/coverImage'

type CoverImageProps = {
  /** The detail / original image (`image_url`). */
  src?: string | null
  /** The smaller card image (`image_card_url`); falls back to `src`. */
  cardSrc?: string | null
  /** `card` prefers `cardSrc`, `detail` prefers `src`. Default: card. */
  variant?: CoverImageVariant
  alt: string
  /**
   * Width / height of the frame. Default 16/9. The frame keeps this size whatever the image is. Pass `'fill'` when the parent
   * already sets the box (the frame then fills it).
   */
  ratio?: number | 'fill'
  /** Classes of the frame (rounded corners, width, borders…). */
  className?: string
  /** Extra classes of the image itself (e.g. a hover zoom). */
  imgClassName?: string
  /** `lazy` by default; heroes above the fold pass `eager`. */
  loading?: 'lazy' | 'eager'
  fetchPriority?: 'high' | 'low' | 'auto'
  /**
   * `surface` (default): a quiet neutral surface around a contained image. `blur`: a soft, blurred copy of the same image behind it —
   * one per page, for detail heroes.
   */
  backdrop?: 'surface' | 'blur'
  /** Shown when there is no image or it failed to load. Default: the EMC cover placeholder. */
  fallbackSrc?: string
  style?: CSSProperties
  'data-testid'?: string
  /** data-testid of the shown image itself (the real cover or the placeholder). */
  imgTestId?: string
}

/**
 * A program / workshop / learning-path / library cover shown WHOLE: a fixed-ratio frame (its size never depends on the image), the
 * image contained and centred inside it, the empty space a calm surface. No overlays belong inside — badges and buttons sit outside
 * the frame so they never hide the title or the logo printed on the cover.
 */
export default function CoverImage({
  src,
  cardSrc,
  variant = 'card',
  alt,
  ratio = 16 / 9,
  className,
  imgClassName,
  loading = 'lazy',
  fetchPriority,
  backdrop = 'surface',
  fallbackSrc = EMC_COURSE_COVER_PLACEHOLDER,
  style,
  'data-testid': testId,
  imgTestId,
}: CoverImageProps) {
  const candidates = coverImageCandidates(src, cardSrc, variant)
  const key = candidates.join('|')
  // index of the candidate being tried; reset when the URLs change (adjusted during render, no effect flash)
  const [state, setState] = useState({ key, index: 0 })
  const index = state.key === key ? state.index : 0
  if (state.key !== key) setState({ key, index: 0 })

  const current = candidates[index] ?? null
  const showingFallback = current == null

  const frameStyle: CSSProperties = ratio === 'fill' ? { ...style } : { aspectRatio: String(ratio), ...style }

  return (
    <div
      className={cn(
        'relative isolate w-full overflow-hidden bg-[var(--emc-surface-sunk)]',
        ratio === 'fill' && 'h-full',
        className,
      )}
      style={frameStyle}
      data-testid={testId}
      data-cover-state={showingFallback ? 'fallback' : 'image'}
    >
      {showingFallback ?
        <img
          src={fallbackSrc}
          alt={alt}
          loading={loading}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          data-cover-fallback=""
          data-testid={imgTestId}
        />
      : <>
          {backdrop === 'blur' ?
            <img
              src={current}
              alt=""
              aria-hidden="true"
              loading={loading}
              decoding="async"
              className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-110 object-cover opacity-40 blur-2xl"
            />
          : null}
          <img
            key={current}
            src={current}
            alt={alt}
            loading={loading}
            decoding="async"
            fetchPriority={fetchPriority}
            onError={() => setState({ key, index: index + 1 })}
            data-testid={imgTestId}
            className={cn('absolute inset-0 h-full w-full object-contain object-center', imgClassName)}
          />
        </>}
    </div>
  )
}
