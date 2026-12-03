import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { X } from 'lucide-react'
import { isCovered, normalizeBox, type Box, type PrivateFinding } from './privateData'

type Props = {
  /** Object URL of the ORIGINAL image (read-only: it is only displayed). */
  src: string
  /** Natural size of the image in pixels. Rectangles and findings are in these units. */
  width: number
  height: number
  findings: readonly PrivateFinding[]
  rects: readonly Box[]
  onChange: (rects: Box[]) => void
  disabled?: boolean
}

/** Smaller than this (in image pixels) is a stray click, not a rectangle. */
const MIN_SIDE = 6

const pct = (value: number, total: number): string => `${total > 0 ? (value / total) * 100 : 0}%`

/**
 * The review preview: the picture, a dashed highlight over every region flagged as private, and the black boxes
 * the user draws by dragging. The boxes drawn here are only a PREVIEW of the redaction; the real pixels are burned
 * into a new canvas by `burnRedactions` when the final copy is prepared.
 */
export default function RedactionCanvas({ src, width, height, findings, rects, onChange, disabled = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<Box | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)

  /** Pointer position in image pixels, clamped to the picture. */
  const toImage = (e: ReactPointerEvent): { x: number; y: number } | null => {
    const el = wrapRef.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return null
    const x = ((e.clientX - r.left) / r.width) * width
    const y = ((e.clientY - r.top) / r.height) * height

    return { x: Math.min(width, Math.max(0, x)), y: Math.min(height, Math.max(0, y)) }
  }

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || e.button > 0) return
    const p = toImage(e)
    if (!p) return
    startRef.current = p
    setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = startRef.current
    if (!s) return
    const p = toImage(e)
    if (p) setDraft({ x0: s.x, y0: s.y, x1: p.x, y1: p.y })
  }

  const finish = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = startRef.current
    startRef.current = null
    if (!s) return
    const p = toImage(e)
    setDraft(null)
    if (!p) return
    const box = normalizeBox({ x0: s.x, y0: s.y, x1: p.x, y1: p.y })
    if (box.x1 - box.x0 >= MIN_SIDE && box.y1 - box.y0 >= MIN_SIDE) onChange([...rects, box])
  }

  const cancel = () => {
    startRef.current = null
    setDraft(null)
  }

  return (
    <div
      ref={wrapRef}
      data-testid="redaction-surface"
      aria-label="معاينة الصورة. اسحب بالمؤشر لرسم مربع أسود فوق أي بيانات خاصة."
      role="group"
      className={`relative mx-auto block w-fit max-w-full select-none touch-none overflow-hidden rounded-lg border border-slate-300 bg-white ${disabled ? 'cursor-not-allowed opacity-70' : 'cursor-crosshair'}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={finish}
      onPointerCancel={cancel}
    >
      <img src={src} alt="الصورة المحددة قبل الإرسال" draggable={false} className="pointer-events-none block h-auto max-h-[min(40vh,22rem)] w-auto max-w-full" />

      {findings.map((f, i) => {
        const covered = isCovered(f, rects)

        return (
          <div
            key={`f-${i}`}
            data-testid="finding-box"
            data-covered={covered ? 'true' : 'false'}
            className={`pointer-events-none absolute border-2 border-dashed ${covered ? 'border-emerald-500' : 'border-amber-500 bg-amber-300/25'}`}
            style={{ left: pct(f.box.x0, width), top: pct(f.box.y0, height), width: pct(f.box.x1 - f.box.x0, width), height: pct(f.box.y1 - f.box.y0, height) }}
          />
        )
      })}

      {rects.map((r, i) => (
        <div
          key={`r-${i}`}
          data-testid="redaction-rect"
          className="absolute bg-black"
          style={{ left: pct(r.x0, width), top: pct(r.y0, height), width: pct(r.x1 - r.x0, width), height: pct(r.y1 - r.y0, height) }}
        >
          {disabled ? null : (
            <button
              type="button"
              aria-label="إزالة هذا المربع"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onChange(rects.filter((_, j) => j !== i))}
              className="absolute -top-2.5 -end-2.5 grid h-6 w-6 place-items-center rounded-full bg-white text-slate-700 ring-1 ring-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue motion-reduce:transition-none"
            >
              <X size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}

      {draft ? (
        <div
          className="pointer-events-none absolute bg-black/70 ring-2 ring-white"
          style={{
            left: pct(Math.min(draft.x0, draft.x1), width),
            top: pct(Math.min(draft.y0, draft.y1), height),
            width: pct(Math.abs(draft.x1 - draft.x0), width),
            height: pct(Math.abs(draft.y1 - draft.y0), height),
          }}
        />
      ) : null}
    </div>
  )
}
