import type { RefObject } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

/** «عرض المزيد (+n)» / «عرض أقل» under a list driven by `useShowMore` (nothing shows when the list fits its first count). */
export default function ShowMoreButtons({ left, onMore, onLess, canLess, moreRef, label }: { left: number; onMore: () => void; onLess: () => void; canLess: boolean; moreRef: RefObject<HTMLButtonElement | null>; label: string }) {
  if (left <= 0 && !canLess) return null
  const cls = 'inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink-50 px-3 text-[13px] font-black text-navy ring-1 ring-ink-100 hover:bg-brand-50 emc-focus-ring'

  return (
    <div className="mt-3 flex gap-2">
      {left > 0 && (
        <button ref={moreRef} type="button" onClick={onMore} aria-label={`عرض المزيد من ${label}: ${left} متبقية`} className={cls}>
          عرض المزيد
          <span className="font-latin text-[12px] text-ink-600">(+{left})</span>
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
      {canLess && (
        <button type="button" onClick={onLess} aria-label={`عرض أقل من ${label}`} className={cls}>
          عرض أقل
          <ChevronUp size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
