import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import type { SidebarNavGroup, SidebarNavItem } from '@/layouts/dashboardSidebar'
import { sidebarOrderErrorMessage } from '@/api/sidebarOrderApi'

/**
 * «ترتيب القائمة» — the account reorders the pages INSIDE each section of its own menu.
 *
 * Every section is shown expanded with its heading; only items that have a stable page id move, and only among their own
 * slots in their own section (the same rule applySidebarOrder uses), so what is saved is exactly what is shown. Nothing
 * here navigates. Drag (mouse, touch with a short press, keyboard) or the «نقل لأعلى» / «نقل لأسفل» buttons.
 *
 * Keyboard focus survives a button move: the moved row is re-inserted by React (which blurs the button), so after the draft
 * updates the same arrow of the moved row is focused again — or the opposite arrow when the row reached that edge. Arrows at
 * an edge are `aria-disabled` (still focusable, click ignored) rather than `disabled`, so focus is never dropped there.
 */

type Direction = 'up' | 'down'

type Props = {
  groups: readonly SidebarNavGroup[]
  onSave: (order: string[]) => Promise<unknown>
  onRestore: () => Promise<unknown>
  onClose: () => void
}

/** The ids of the movable items of each group, in displayed order. */
function idLists(groups: readonly SidebarNavGroup[]): string[][] {
  return groups.map((g) => g.items.flatMap((item) => (item.id ? [item.id] : [])))
}

/** A group's items with its movable slots filled from `ids`. */
function itemsInOrder(group: SidebarNavGroup, ids: readonly string[]): SidebarNavItem[] {
  const byId = new Map(group.items.filter((i) => i.id).map((i) => [i.id!, i]))
  let next = 0
  return group.items.map((item) => (item.id ? (byId.get(ids[next++]) ?? item) : item))
}

const handleBase =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/60 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customOrange/70 aria-disabled:cursor-not-allowed aria-disabled:opacity-30 aria-disabled:hover:bg-transparent'

function SortableRow({
  item,
  index,
  count,
  onMove,
}: {
  item: SidebarNavItem
  index: number
  count: number
  onMove: (from: number, to: number, direction: Direction) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id! })
  const style = { transform: CSS.Transform.toString(transform), transition }
  const atTop = index <= 0
  const atBottom = index >= count - 1

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-testid={`sidebar-order-item-${item.id}`}
      data-sidebar-order-id={item.id}
      className={[
        'flex items-center gap-1 rounded-xl border px-1 py-0.5 text-[13px] font-semibold text-white/85',
        isDragging ? 'relative z-10 border-customOrange/50 bg-white/[0.14] shadow-lg' : 'border-white/[0.06] bg-white/[0.04]',
      ].join(' ')}
    >
      <button
        type="button"
        data-move="handle"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`اسحب لنقل «${item.label}»`}
        className={`${handleBase} cursor-grab touch-none active:cursor-grabbing`}
      >
        <GripVertical size={16} aria-hidden />
      </button>
      <item.icon size={15} className="shrink-0 text-white/55" aria-hidden />
      <span className="min-w-0 flex-1 truncate px-1">{item.label}</span>
      <button
        type="button"
        className={handleBase}
        data-move="up"
        aria-label={`نقل «${item.label}» لأعلى`}
        aria-disabled={atTop}
        onClick={() => {
          if (!atTop) onMove(index, index - 1, 'up')
        }}
      >
        <ArrowUp size={15} aria-hidden />
      </button>
      <button
        type="button"
        className={handleBase}
        data-move="down"
        aria-label={`نقل «${item.label}» لأسفل`}
        aria-disabled={atBottom}
        onClick={() => {
          if (!atBottom) onMove(index, index + 1, 'down')
        }}
      >
        <ArrowDown size={15} aria-hidden />
      </button>
    </li>
  )
}

export default function SidebarOrderEditor({ groups, onSave, onRestore, onClose }: Props) {
  const defaults = useMemo(() => idLists(groups), [groups])
  const signature = useMemo(() => defaults.map((l) => l.join(',')).join('|'), [defaults])
  // The draft belongs to the menu it was made on: when the menu itself changes (restored default, new access) it resets.
  const [draft, setDraft] = useState<{ signature: string; lists: string[][] } | null>(null)
  const lists = draft !== null && draft.signature === signature ? draft.lists : defaults

  const [announcement, setAnnouncement] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null)

  // Mouse + Touch (not Pointer): a touch drag starts only after a short press, so a swipe still scrolls the list.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // The last button move, to give focus back to the moved row once the draft has re-rendered.
  const listRef = useRef<HTMLDivElement>(null)
  const lastMove = useRef<{ id: string; direction: Direction } | null>(null)
  useLayoutEffect(() => {
    const pending = lastMove.current
    if (!pending) return
    lastMove.current = null
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-sidebar-order-id]') ?? []).find(
      (el) => el.dataset.sidebarOrderId === pending.id,
    )
    if (!row) return
    const opposite: Direction = pending.direction === 'up' ? 'down' : 'up'
    const button = (kind: Direction | 'handle') => row.querySelector<HTMLButtonElement>(`button[data-move="${kind}"]`)
    const usable = (b: HTMLButtonElement | null) => (b && b.getAttribute('aria-disabled') !== 'true' ? b : null)
    // Same arrow again; at the edge the opposite one; a single-row section the drag handle.
    const target = usable(button(pending.direction)) ?? usable(button(opposite)) ?? button('handle')
    target?.focus()
  }, [lists])

  const labelOf = (id: string) => groups.flatMap((g) => g.items).find((i) => i.id === id)?.label ?? id

  function move(groupIndex: number, from: number, to: number, direction?: Direction) {
    const list = lists[groupIndex]
    if (!list || from === to || to < 0 || to >= list.length) return
    if (direction) lastMove.current = { id: list[from], direction }
    const nextList = arrayMove(list, from, to)
    setDraft({ signature, lists: lists.map((l, i) => (i === groupIndex ? nextList : l)) })
    const title = groups[groupIndex]?.title
    setAnnouncement(`نُقل «${labelOf(list[from])}» إلى الموضع ${to + 1} من ${list.length}${title ? ` في «${title}»` : ''}.`)
  }

  function onDragEnd(groupIndex: number, event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const list = lists[groupIndex] ?? []
    move(groupIndex, list.indexOf(String(active.id)), list.indexOf(String(over.id)))
  }

  async function save() {
    setBusy('save')
    setError(null)
    try {
      await onSave(lists.flat())
      onClose()
    } catch (e) {
      setError(sidebarOrderErrorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  async function restore() {
    setBusy('restore')
    setError(null)
    try {
      await onRestore()
      setDraft(null)
      setAnnouncement('استُعيد الترتيب الافتراضي للقائمة.')
    } catch (e) {
      setError(sidebarOrderErrorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col font-[Cairo,Tajawal,sans-serif]" role="region" aria-label="ترتيب القائمة">
      <div className="shrink-0 border-b border-white/[0.08] px-4 py-2.5">
        <p className="text-[13px] font-black text-white">ترتيب القائمة</p>
        <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-white/55">اسحب الصفحة أو استخدم الأسهم لترتيبها داخل قسمها.</p>
      </div>

      <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto emc-scroll px-3 py-3">
        {groups.map((group, gi) => {
          const items = itemsInOrder(group, lists[gi] ?? [])
          const list = lists[gi] ?? []

          return (
            <section key={`${gi}-${group.title ?? ''}`} className={gi > 0 ? 'mt-4' : ''} aria-label={group.title || 'القسم الرئيسي'}>
              {group.title ? <h3 className="mb-1 px-2 text-xs font-bold text-white/60">{group.title}</h3> : null}
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={(event) => onDragEnd(gi, event)}
                accessibility={{
                  screenReaderInstructions: {
                    draggable: 'لنقل الصفحة: اضغط المسافة لالتقاطها، ثم السهمين لأعلى ولأسفل، ثم المسافة لإفلاتها، أو Escape للإلغاء.',
                  },
                  announcements: {
                    onDragStart: ({ active }) => `التُقطت «${labelOf(String(active.id))}».`,
                    onDragOver: ({ active, over }) => (over ? `«${labelOf(String(active.id))}» فوق «${labelOf(String(over.id))}».` : undefined),
                    onDragEnd: ({ active, over }) => (over ? `أُفلتت «${labelOf(String(active.id))}».` : undefined),
                    onDragCancel: ({ active }) => `أُلغي نقل «${labelOf(String(active.id))}».`,
                  },
                }}
              >
                <SortableContext items={list} strategy={verticalListSortingStrategy}>
                  <ul className="space-y-1">
                    {items.map((item) =>
                      item.id ?
                        <SortableRow
                          key={item.id}
                          item={item}
                          index={list.indexOf(item.id)}
                          count={list.length}
                          onMove={(from, to, direction) => move(gi, from, to, direction)}
                        />
                      : <li key={item.href} className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold text-white/50">
                          <item.icon size={15} className="shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        </li>,
                    )}
                  </ul>
                </SortableContext>
              </DndContext>
            </section>
          )
        })}
      </div>

      <p aria-live="polite" role="status" className="sr-only">
        {announcement}
      </p>

      <div className="shrink-0 space-y-2 border-t border-white/[0.08] px-3 py-2.5">
        {error ?
          <p role="alert" className="rounded-lg border border-customOrange/30 bg-customOrange/10 px-2.5 py-1.5 text-[12px] font-semibold text-white/90">
            {error}
          </p>
        : null}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy !== null}
            className="min-h-9 flex-1 rounded-lg bg-customBlue px-3 text-[12px] font-black text-white transition hover:bg-customBlue/85 disabled:opacity-50"
          >
            {busy === 'save' ? 'جارٍ الحفظ…' : 'حفظ الترتيب'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy !== null}
            className="min-h-9 rounded-lg bg-white/10 px-3 text-[12px] font-black text-white transition hover:bg-white/20 disabled:opacity-50"
          >
            إلغاء
          </button>
        </div>
        <button
          type="button"
          onClick={() => void restore()}
          disabled={busy !== null}
          className="min-h-9 w-full rounded-lg px-3 text-[12px] font-bold text-white/65 underline-offset-4 transition hover:bg-white/[0.06] hover:text-white hover:underline disabled:opacity-50"
        >
          {busy === 'restore' ? 'جارٍ الاستعادة…' : 'استعادة الترتيب الافتراضي'}
        </button>
      </div>
    </div>
  )
}
