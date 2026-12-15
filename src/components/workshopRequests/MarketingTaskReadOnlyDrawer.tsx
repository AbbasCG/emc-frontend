import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Eye, X } from 'lucide-react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { hasNestedLayer, isTopModal, registerOpenModal } from '@/components/ui/modalGuard'
import type { OpsTask } from '@/types/operations'
import { TASK_PRIORITY_AR, TASK_STATUS_AR } from '@/data/operationsLabels'
import { formatDateTime } from '@/components/tickets/ops/ticketOpsUi'
import ChecklistEditor from '@/components/operations/ChecklistEditor'
import OpsPriorityBadge from '@/components/operations/OpsPriorityBadge'
import OpsTaskStatusBadge from '@/components/operations/OpsTaskStatusBadge'

const MARKETING_READ_ONLY_NOTE = 'للعرض فقط — يُسند لاحقًا من اللوحة'

const noop = () => {}

type Props = {
  task: OpsTask | null
  open: boolean
  onClose: () => void
}

/**
 * The board drawer of a workshop request's marketing task for a media & marketing member who is neither its assignee nor a
 * manager (GET /marketing/tasks/{id}, `meta.read_only`). It shows the task and offers nothing: no status, priority, checklist,
 * comment or assignment control, because the server has no write route behind this read.
 */
export default function MarketingTaskReadOnlyDrawer({ task, open, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null)
  const stackId = useRef(Symbol('marketing-task-drawer'))
  const active = open && task !== null

  useFocusTrap(panelRef, { active })

  useEffect(() => {
    if (!active) return
    return registerOpenModal(stackId.current)
  }, [active])
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (hasNestedLayer() || !isTopModal(stackId.current)) return
      e.preventDefault()
      closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active])

  return (
    <AnimatePresence>
      {open && task && (
        <>
          <motion.button
            type="button"
            aria-label="إغلاق"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.aside
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={task.title}
            data-testid="marketing-task-readonly"
            initial={{ x: 120, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 120, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 280 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col border-l border-white/20 bg-white shadow-2xl"
            dir="rtl"
          >
            <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="text-right">
                <p className="text-[10px] font-black text-slate-400">مهمة تسويق ورشة</p>
                <h2 className="mt-1 text-lg font-black text-deepBlue">{task.title}</h2>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <OpsTaskStatusBadge status={task.status} />
                  <OpsPriorityBadge p={task.priority} />
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-deepBlue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
              >
                <X size={20} aria-hidden />
              </button>
            </header>

            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              <p
                className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-deepBlue ring-1 ring-sky-100"
                data-testid="marketing-readonly-note"
              >
                <Eye size={14} aria-hidden className="shrink-0 text-customBlue" />
                {MARKETING_READ_ONLY_NOTE}
              </p>

              <section className="text-right">
                <p className="text-xs font-black text-slate-400">الوصف</p>
                <p className="mt-2 whitespace-pre-line text-sm font-medium leading-relaxed text-deepBlue/80">{task.description ?? '—'}</p>
                <dl className="mt-3 grid gap-2 text-xs font-bold text-slate-500">
                  <div className="flex gap-1"><dt>الإدارة:</dt><dd>{task.department_name || '—'}</dd></div>
                  <div className="flex gap-1"><dt>المسؤول:</dt><dd>{task.assignee_name ?? 'غير مُسندة بعد'}</dd></div>
                  <div className="flex gap-1"><dt>الحالة:</dt><dd>{TASK_STATUS_AR[task.status]}</dd></div>
                  <div className="flex gap-1"><dt>الأولوية:</dt><dd>{TASK_PRIORITY_AR[task.priority]}</dd></div>
                </dl>
              </section>

              {task.checklist && task.checklist.length > 0 && (
                <section className="text-right">
                  <h3 className="text-xs font-black text-slate-400">قائمة التحقق</h3>
                  <div className="mt-2">
                    <ChecklistEditor items={task.checklist} onToggle={noop} disabled />
                  </div>
                </section>
              )}

              {(task.comments?.length ?? 0) > 0 && (
                <section className="space-y-3 text-right">
                  <h3 className="text-xs font-black text-slate-400">المناقشات</h3>
                  <ul className="space-y-3">
                    {(task.comments ?? []).map((c) => (
                      <li key={c.id} className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-100">
                        <p className="text-[11px] font-black text-customBlue">{c.author_name}</p>
                        <p className="mt-1 text-sm font-medium text-deepBlue/85">{c.body}</p>
                        <p className="mt-1 text-[10px] text-slate-400">{c.created_at ? formatDateTime(c.created_at) : ''}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
