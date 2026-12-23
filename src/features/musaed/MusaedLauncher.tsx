import type { PointerEvent as ReactPointerEvent, Ref } from 'react'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { MusaedMark } from './MusaedMark'
import { MUSAED_CONFIG } from './musaedConfig'

/** Largest tilt the pointer can give the button, in degrees. */
const MAX_TILT_DEG = 8
const TILT_SPRING = { stiffness: 320, damping: 26, mass: 0.6 }

/**
 * The floating «مساعد» button, bottom-left of the dashboard: same position, size and safe-area offset as the `/ai` button it
 * replaces, so it never meets ImpactSparkWidget (bottom-right) and sits inside the phone fab-dock band.
 *
 * Depth: stacked shadows + an inner top highlight; on hover a small pointer-following tilt (≤ 8°, perspective) with the mark
 * lifted on Z; pressed = sinks (smaller shadow, slight scale). Reduced motion: no tilt, no 3D, no transform at all.
 * While the panel is open the button steps aside (`inert`, transparent): the panel covers its corner, and focus comes back
 * to it on close.
 */
export function MusaedLauncher({
  ref,
  expanded,
  controlsId,
  onActivate,
}: {
  ref?: Ref<HTMLButtonElement>
  expanded: boolean
  controlsId: string
  onActivate: () => void
}) {
  const reduced = useReducedMotion() ?? false
  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [MAX_TILT_DEG, -MAX_TILT_DEG]), TILT_SPRING)
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-MAX_TILT_DEG, MAX_TILT_DEG]), TILT_SPRING)

  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.pointerType === 'touch') return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    px.set(Math.min(0.5, Math.max(-0.5, (e.clientX - rect.left) / rect.width - 0.5)))
    py.set(Math.min(0.5, Math.max(-0.5, (e.clientY - rect.top) / rect.height - 0.5)))
  }

  function resetTilt() {
    px.set(0)
    py.set(0)
  }

  return (
    <motion.button
      ref={ref}
      type="button"
      data-testid="musaed-launcher"
      data-motion={reduced ? 'reduced' : 'full'}
      aria-label={MUSAED_CONFIG.launcher.openLabel}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      // the panel exists only while open
      aria-controls={expanded ? controlsId : undefined}
      inert={expanded}
      onClick={onActivate}
      onPointerMove={reduced ? undefined : onPointerMove}
      onPointerLeave={reduced ? undefined : resetTilt}
      onBlur={reduced ? undefined : resetTilt}
      style={reduced ? undefined : { rotateX, rotateY, transformPerspective: 600, transformStyle: 'preserve-3d' }}
      whileTap={reduced ? undefined : { scale: 0.95, y: 1 }}
      className={[
        'group fixed bottom-[calc(env(safe-area-inset-bottom,0px)+0.625rem)] left-3 z-30 flex h-12 w-12 items-center justify-center rounded-2xl sm:bottom-6 sm:left-6 sm:h-14 sm:w-14',
        'bg-gradient-to-br from-ocean via-navy to-night text-white ring-4 ring-white',
        // depth: inner highlight + inner base shade + three stacked drop shadows (contact, mid, ambient)
        'shadow-[inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-3px_6px_-2px_rgba(6,24,44,0.55),0_1px_2px_rgba(6,24,44,0.30),0_8px_16px_-6px_rgba(6,24,44,0.40),0_22px_44px_-14px_rgba(12,42,75,0.55)]',
        'hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.32),inset_0_-3px_6px_-2px_rgba(6,24,44,0.55),0_2px_3px_rgba(6,24,44,0.28),0_12px_22px_-8px_rgba(6,24,44,0.42),0_30px_56px_-16px_rgba(0,119,182,0.50)]',
        'active:shadow-[inset_0_2px_5px_rgba(6,24,44,0.45),inset_0_-1px_0_rgba(255,255,255,0.12),0_1px_2px_rgba(6,24,44,0.30),0_4px_10px_-6px_rgba(6,24,44,0.40)]',
        'transition-[box-shadow,opacity] duration-300 ease-emc-out',
        'focus-visible:outline-none focus-visible:ring-customBlue/60',
        expanded ? 'pointer-events-none opacity-0' : 'opacity-100',
      ].join(' ')}
    >
      {/* the sheen sits on the face, the mark floats above it on Z */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-1.5 top-1 h-1/2 rounded-t-xl bg-gradient-to-b from-white/[0.14] to-transparent"
      />
      <span
        aria-hidden
        className="relative flex items-center justify-center"
        style={reduced ? undefined : { transform: 'translateZ(14px)' }}
      >
        <MusaedMark className="h-6 w-6 drop-shadow-[0_2px_2px_rgba(6,24,44,0.45)] sm:h-7 sm:w-7" />
      </span>
    </motion.button>
  )
}
