import { Link } from 'react-router'
import { STAGE_LABELS, nextManualStage, type ManualStage, type Piece } from '@/api/marketingContentApi'
import { PersonName, PieceFlags, PlatformMark, ProgressLabel, StageChip } from '../ContentBits'
import { formatDay, PLATFORM_ORDER } from '../contentDisplay'
import PieceCard from './PieceCard'
import { nextPlannedAt, pieceHref } from './plannerHelpers'

/** The list view: a table from 768px, the same cards as the board below it. */
export default function PlannerList({
  pieces,
  search,
  onMove,
  movingId,
}: {
  pieces: Piece[]
  search: string
  onMove: (piece: Piece, to: ManualStage) => void
  movingId: number | null
}) {
  return (
    <>
      <div className="relative hidden overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-100 md:block">
        <table className="w-full min-w-[56rem] text-right text-sm">
          <caption className="sr-only">قطع المحتوى</caption>
          <thead className="bg-ink-50 text-[12px] font-black text-ink-500">
            <tr>
              <th scope="col" className="px-4 py-3">القطعة</th>
              <th scope="col" className="px-3 py-3">المرحلة</th>
              <th scope="col" className="px-3 py-3">المنصات</th>
              <th scope="col" className="px-3 py-3">التقدّم</th>
              <th scope="col" className="px-3 py-3">مسؤول المحتوى</th>
              <th scope="col" className="px-3 py-3">النشر القادم</th>
              <th scope="col" className="px-3 py-3"><span className="sr-only">الإجراء</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {pieces.map((p) => {
              const next = nextManualStage(p)
              const canNext = next !== null && p.can.move[next] === true
              const planned = nextPlannedAt(p)

              return (
                <tr key={p.id} className="align-top">
                  <td className="px-4 py-3">
                    <Link to={pieceHref(p.id, search)} state={{ fromPlanner: true }} data-piece-link={p.id} className="font-black text-navy hover:underline emc-focus-ring">
                      {p.title || 'قطعة بلا عنوان'}
                    </Link>
                    {p.campaign && <p className="mt-0.5 text-[12px] font-bold text-ink-400">{p.campaign.title}</p>}
                    <div className="mt-1">
                      <PieceFlags onHold={p.on_hold} holdReasons={p.on_hold_reasons} late={p.late} lateReasons={p.late_reasons} compact />
                    </div>
                  </td>
                  <td className="px-3 py-3"><StageChip stage={p.stage} label={p.stage_label} /></td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {[...p.versions]
                        .sort((a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform))
                        .map((v) => <PlatformMark key={v.id} platform={v.platform} muted={!v.is_active} />)}
                    </div>
                  </td>
                  <td className="px-3 py-3"><ProgressLabel {...p.progress} /></td>
                  <td className="px-3 py-3 text-[13px]"><PersonName person={p.content_owner} /></td>
                  <td className="px-3 py-3 text-[13px] font-bold text-ink-500">{planned ? formatDay(planned) : <span className="text-ink-300">غير مجدولة</span>}</td>
                  <td className="px-3 py-3">
                    {canNext && next && (
                      <button
                        type="button"
                        onClick={() => onMove(p, next)}
                        disabled={movingId === p.id}
                        aria-label={`الخطوة التالية: نقل «${p.title}» إلى ${STAGE_LABELS[next]}`}
                        className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-xl bg-ink-50 px-3 text-[12px] font-black text-navy ring-1 ring-ink-200 hover:bg-brand-50 disabled:opacity-60 emc-focus-ring"
                      >
                        الخطوة التالية: {STAGE_LABELS[next]}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2.5 md:hidden">
        {pieces.map((p) => (
          <li key={p.id}>
            <PieceCard piece={p} search={search} onMove={onMove} moving={movingId === p.id} showStage />
          </li>
        ))}
      </ul>
    </>
  )
}
