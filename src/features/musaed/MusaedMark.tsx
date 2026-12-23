/**
 * «مساعد»'s own mark: a speech card with two text lines and a solid fire-orange spark (brand law: orange stays solid,
 * never blended with the sea family). Decorative — the button that carries it has the accessible name.
 */
export function MusaedMark({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M6.5 4.5h13a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-7.2l-4.6 3.6a.8.8 0 0 1-1.3-.63V20.5h.1a4 4 0 0 1-4-4v-8a4 4 0 0 1 4-4Z"
        className="fill-white/95"
      />
      <path d="M8.5 10.5h9" className="stroke-ocean" strokeWidth="2" strokeLinecap="round" />
      <path d="M8.5 14.5h5.5" className="stroke-ice" strokeWidth="2" strokeLinecap="round" />
      <circle cx="21.5" cy="6.5" r="3.25" className="fill-customOrange stroke-white" strokeWidth="1.5" />
    </svg>
  )
}
