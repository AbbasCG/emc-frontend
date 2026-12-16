import { useMemo, useState, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { GripVertical } from 'lucide-react'
import { FLOW_STAGES, STAGE_LABELS, droppableStages, type ManualStage, type Piece, type Stage } from '@/api/marketingContentApi'
import StatusBoard from '@/components/ui/StatusBoard'
import { errorToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { STAGE_DOT } from '../contentDisplay'
import PieceCard from './PieceCard'
import { columnKeyboardCoordinates, dropDecision, isManual, plannerCollision, stageOf } from './plannerHelpers'

/**
 * The planner's stage board. Drag-and-drop with @dnd-kit (mouse, touch after a short press, and keyboard: Space to pick up, the
 * arrows to move between the accepting columns, Space to drop, Escape to cancel), announced in Arabic. Only the columns present
 * (true) in the dragged piece's `can.move` accept a drop; approved / scheduled / published / cancelled never do (they follow from
 * the versions or from cancelling). The drop target is the column really under the pointer (never the nearest accepting one): a
 * drop on a refused column is refused here with an Arabic reason and sends nothing. Every card also has a visible «الخطوة التالية» button, so dragging is never the only way.
 * Wide screens: every stage in ONE horizontal row that scrolls sideways (the pipeline reads in order). Under 768px the board shows
 * one column at a time with stage tabs (StatusBoard). The whole card opens the piece; dragging starts only from its handle.
 */

const A11Y_INSTRUCTIONS = {
  draggable: 'لنقل القطعة اضغط المسافة لالتقاطها، ثم استخدم الأسهم للتنقل بين المراحل، واضغط المسافة للإفلات أو Escape للإلغاء.',
}

function DraggablePiece({ piece, search, onMove, moving }: { piece: Piece; search: string; onMove: (p: Piece, to: ManualStage) => void; moving: boolean }) {
  const targets = droppableStages(piece)
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `piece:${piece.id}`, data: { piece }, disabled: targets.length === 0 || moving })

  const handle =
    targets.length > 0 ?
      <button
        type="button"
        ref={setNodeRef}
        {...listeners}
        {...attributes}
        aria-label={`اسحب «${piece.title}» إلى مرحلة أخرى`}
        aria-roledescription="قطعة قابلة للسحب"
        className="grid h-8 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-ink-400 hover:bg-ink-50 hover:text-navy active:cursor-grabbing emc-focus-ring"
      >
        <GripVertical size={16} aria-hidden="true" />
      </button>
    : null

  return <PieceCard piece={piece} search={search} onMove={onMove} moving={moving} dragHandle={handle} className={cn(isDragging && 'opacity-40')} />
}

function StageDropZone({ stage, accepting, dragging, children, empty }: { stage: Stage; accepting: boolean; dragging: boolean; children: ReactNode; empty: boolean }) {
  // Never disabled: a disabled column would let the board snap a drop onto the nearest ACCEPTING one. Refused drops are refused
  // in onDragEnd; `accepting` only steers the keyboard and the highlight.
  const { setNodeRef, isOver } = useDroppable({ id: `stage:${stage}`, data: { accepting } })

  return (
    <div
      ref={setNodeRef}
      data-drop-stage={stage}
      data-accepting={accepting || undefined}
      className={cn(
        'min-h-24 space-y-2.5 rounded-xl transition',
        dragging && accepting && 'bg-brand-50/60 ring-2 ring-dashed ring-brand-200',
        dragging && !accepting && 'opacity-50',
        isOver && accepting && 'bg-brand-50 ring-brand-600',
        isOver && !accepting && 'opacity-100 ring-2 ring-danger/40',
      )}
    >
      {children}
      {empty && (
        <p className="rounded-xl border border-dashed border-ink-200 px-3 py-6 text-center text-xs font-bold text-ink-300">
          {dragging && accepting ? 'أفلت القطعة هنا' : dragging ? 'لا تقبل هذه المرحلة القطعة' : 'لا قطع في هذه المرحلة'}
        </p>
      )}
    </div>
  )
}

export default function PlannerKanban({
  pieces,
  search,
  showCancelled,
  onMove,
  movingId,
}: {
  pieces: Piece[]
  search: string
  showCancelled: boolean
  onMove: (piece: Piece, to: ManualStage) => void
  movingId: number | null
}) {
  const [active, setActive] = useState<Piece | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates }),
  )

  const stages = useMemo<Stage[]>(() => (showCancelled ? [...FLOW_STAGES, 'cancelled'] : [...FLOW_STAGES]), [showCancelled])
  const byStage = useMemo(() => {
    const map = new Map<Stage, Piece[]>()
    for (const s of stages) map.set(s, [])
    for (const p of pieces) map.get(p.stage)?.push(p)

    return map
  }, [pieces, stages])
  const allowed = active ? droppableStages(active) : []
  const titleOf = (id: string | number) => pieces.find((p) => `piece:${p.id}` === id)?.title ?? 'القطعة'
  const stageName = (id: string | number | undefined) => {
    const s = stageOf(id)

    return s ? STAGE_LABELS[s] : ''
  }

  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `التُقطت «${titleOf(a.id)}». المراحل المتاحة: ${allowedNames(pieces, a.id)}.`,
    onDragOver: ({ active: a, over }) => (over ? `«${titleOf(a.id)}» فوق مرحلة ${stageName(over.id)}.` : `«${titleOf(a.id)}» ليست فوق مرحلة تقبلها.`),
    onDragEnd: ({ active: a, over }) => (over ? `أُفلتت «${titleOf(a.id)}» في مرحلة ${stageName(over.id)}.` : `أُفلتت «${titleOf(a.id)}» في مكانها دون نقل.`),
    onDragCancel: ({ active: a }) => `أُلغي سحب «${titleOf(a.id)}».`,
  }

  const onDragStart = (e: DragStartEvent) => setActive((e.active.data.current as { piece?: Piece } | undefined)?.piece ?? null)
  const onDragEnd = (e: DragEndEvent) => {
    const piece = (e.active.data.current as { piece?: Piece } | undefined)?.piece ?? null
    setActive(null)
    if (!piece) return
    const decision = dropDecision(piece, e.over?.id)
    if (decision.kind === 'refuse') errorToast(decision.message)
    if (decision.kind === 'move') onMove(piece, decision.to)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={plannerCollision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActive(null)}
      accessibility={{ announcements, screenReaderInstructions: A11Y_INSTRUCTIONS }}
    >
      <StatusBoard
        ariaLabel="مراحل القطع"
        testId="planner-board"
        layout="row"
        minColumn="16rem"
        columns={stages.map((s) => {
          const list = byStage.get(s) ?? []

          return {
            key: s,
            label: STAGE_LABELS[s],
            count: list.length,
            // A light header tint and the stage's calm EMC status dot (the same as its chip).
            headerClassName: 'rounded-t-2xl bg-ink-100/60',
            marker: STAGE_DOT[s],
            renderWhenEmpty: true,
            children: (
              <StageDropZone stage={s} accepting={isManual(s) && allowed.includes(s)} dragging={active !== null} empty={list.length === 0}>
                {list.map((p) => (
                  <DraggablePiece key={p.id} piece={p} search={search} onMove={onMove} moving={movingId === p.id} />
                ))}
              </StageDropZone>
            ),
          }
        })}
      />
      <DragOverlay dropAnimation={null}>
        {active ? <PieceCard piece={active} search={search} className="w-64 rotate-1 shadow-emc-md" /> : null}
      </DragOverlay>
    </DndContext>
  )
}

function allowedNames(pieces: Piece[], id: string | number): string {
  const piece = pieces.find((p) => `piece:${p.id}` === id)
  const list = piece ? droppableStages(piece) : []

  return list.length ? list.map((s) => STAGE_LABELS[s]).join('، ') : 'لا توجد'
}
