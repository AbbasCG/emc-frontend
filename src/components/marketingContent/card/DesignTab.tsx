import { useId } from 'react'
import type { Piece } from '@/api/marketingContentApi'
import { dualClock } from '../contentDisplay'
import { PieceAssignPanel } from './PieceAssignees'
import type { PieceDetail } from './usePieceDetail'

/**
 * «التصميم والتسليم»: who writes the content (content owner) and who designs it, and the two due dates. The assignment is the
 * shared PieceAssignPanel (the same form the window header opens): searchable pickers when the server's `can.assign` is true,
 * otherwise the names and the reason. File delivery is not part of this phase.
 */

function Due({ label, iso }: { label: string; iso: string | null }) {
  const c = dualClock(iso)

  return (
    <div className="rounded-xl bg-ink-50 p-3">
      <p className="text-[12px] font-black text-ink-400">{label}</p>
      {c.local ?
        <p className="mt-1 text-[13px] font-bold text-navy">
          {c.local} <span className="text-ink-400">(بتوقيت جهازك)</span>
          {c.mecca && <span className="block text-[12px] text-ink-500">{c.mecca} (بتوقيت مكة)</span>}
        </p>
      : <p className="mt-1 text-[13px] font-bold text-ink-300">لم يُحدَّد</p>}
    </div>
  )
}

export default function DesignTab({ piece, detail }: { piece: Piece; detail: PieceDetail }) {
  const uid = useId()

  return (
    <div className="space-y-6">
      <PieceAssignPanel piece={piece} detail={detail} />

      <section aria-labelledby={`${uid}-due`} className="space-y-3">
        <h3 id={`${uid}-due`} className="text-sm font-black text-navy">مواعيد التسليم</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <Due label="تسليم المحتوى" iso={piece.content_due_at} />
          {piece.requires_design ? <Due label="تسليم التصميم" iso={piece.design_due_at} /> : <p className="rounded-xl bg-ink-50 p-3 text-[13px] font-bold text-ink-400">قطعة نصية لا تحتاج تصميمًا.</p>}
        </div>
        {piece.can.editPlanning && <p className="text-[12px] font-bold text-ink-400">تُغيَّر المواعيد من تبويب «المحتوى» (التخطيط).</p>}
      </section>

      {piece.requires_design && (
        <section aria-labelledby={`${uid}-files`} className="space-y-2">
          <h3 id={`${uid}-files`} className="text-sm font-black text-navy">ملفات التصميم</h3>
          <p className="rounded-xl border border-dashed border-ink-200 px-3 py-4 text-[13px] font-bold text-ink-400">رفع ملفات التصميم يأتي في مرحلة لاحقة؛ نص التصميم في تبويب «المحتوى».</p>
        </section>
      )}
    </div>
  )
}
