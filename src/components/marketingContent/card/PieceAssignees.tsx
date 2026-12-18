import { useEffect, useId, useRef, useState } from 'react'
import { Info, UserRoundPen } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import { useModalGuard } from '@/components/ui/modalGuard'
import { useOptionalAuth } from '@/contexts/AuthContext'
import { assignPiece, toContentError, type Piece } from '@/api/marketingContentApi'
import { PersonName } from '../ContentBits'
import FilterSelect from '../planner/FilterSelect'
import { useMarketingMembers } from '../useMarketingMembers'
import { assignBlockReason, assignButtonLabel, assigneeLines, assignPanelId, assignPayload, memberOptions, showsDesigner, UNASSIGNED, type AssignChoice } from './assignModel'
import type { PieceDetail } from './usePieceDetail'

/**
 * Who is responsible for a piece, and the one place to change it (content owner and, when the piece needs design, the designer).
 *
 * Wiring in the piece window (PieceDialog), ~5 lines:
 *
 *   const [assignOpen, setAssignOpen] = useState(false)
 *   // header (one short line, also on a phone):
 *   <PieceAssigneesRow piece={piece} editing={assignOpen} onEdit={() => setAssignOpen(true)} />
 *   // body, above the tab content (not a nested modal, so it works on a phone):
 *   {assignOpen && <PieceAssignPanel piece={piece} detail={detail} onClose={() => setAssignOpen(false)} focusRequest={n} />}
 *
 * The «التصميم والتسليم» tab renders the same panel inline (`<PieceAssignPanel piece detail />`, no onClose).
 *
 * The server decides: `piece.can.assign` (assign key holder AND the piece is not published / cancelled). Without it the row shows
 * the names and a short, calm reason instead of the button. Saving goes through `detail.run('assign', …)`, which replaces the shown
 * piece and tells the planner, so the header and the planner card show the new names at once. Only changed fields are sent; the
 * server's Arabic refusal (yourself, not a member, closed, no right) is shown as returned.
 */

function BlockReason({ reason }: { reason: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      {/* Wide screens: the reason as a quiet line. */}
      <span className="hidden min-w-0 shrink items-center gap-1 text-[12px] font-bold text-ink-500 sm:inline-flex" data-testid="assign-reason">
        <Info size={13} aria-hidden="true" className="shrink-0 text-ink-400" />
        <span className="truncate" title={reason}>{reason}</span>
      </span>
      {/* Phone: an info button keeps the row on one line; tapping it shows the reason under the row. */}
      <button
        type="button"
        aria-label={`لماذا لا يمكنك تغيير الإسناد؟ ${reason}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-500 hover:bg-ink-50 emc-focus-ring sm:hidden"
      >
        <Info size={15} aria-hidden="true" />
      </button>
      {open && <p className="basis-full text-[12px] font-bold text-ink-500 sm:hidden">{reason}</p>}
    </>
  )
}

/**
 * The compact header row: «مسؤول المحتوى: X · المصمم: Y», then «إسناد» / «تغيير الإسناد» for whoever may assign, or the reason.
 */
export function PieceAssigneesRow({ piece, onEdit, editing = false }: { piece: Piece; onEdit: () => void; editing?: boolean }) {
  const reason = assignBlockReason(piece)
  const lines = assigneeLines(piece)
  const title = lines.map((l) => `${l.label}: ${l.person?.name ?? UNASSIGNED}`).join(' · ')

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap" data-testid="piece-assignees-row">
      {/* On a phone the names wrap (a touch screen never shows `title`); from `sm` up they share one line. */}
      <p className="min-w-0 flex-1 break-words text-[12px] text-ink-500 sm:truncate" title={title}>
        {lines.map((l, i) => (
          <span key={l.role}>
            {i > 0 && <span aria-hidden="true" className="mx-1 text-ink-300">·</span>}
            <span className="font-black text-ink-500">{l.label}:</span> <PersonName person={l.person} />
          </span>
        ))}
      </p>
      {reason === null ?
        <button
          type="button"
          onClick={onEdit}
          aria-expanded={editing}
          aria-controls={editing ? assignPanelId(piece.id) : undefined}
          className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 text-[12px] font-black text-navy ring-1 ring-ink-200 transition hover:bg-brand-50 emc-focus-ring"
        >
          <UserRoundPen size={14} aria-hidden="true" />
          {assignButtonLabel(piece)}
        </button>
      : <BlockReason reason={reason} />}
    </div>
  )
}

/**
 * The assignment form: searchable member pickers, Save / Cancel. With `onClose` (opened from the header) Cancel and a successful
 * save close it; without (the «التصميم والتسليم» tab) Cancel only drops the unsaved choice. Without `can.assign` it shows the names
 * and the reason, read only.
 */
// A new `focusRequest` (a counter the header button raises) moves focus to the form; a mount or a tab switch alone never does.
export function PieceAssignPanel({ piece, detail, onClose, focusRequest = 0 }: { piece: Piece; detail: PieceDetail; onClose?: () => void; focusRequest?: number }) {
  const uid = useId()
  const reason = assignBlockReason(piece)
  const canAssign = reason === null
  const selfId = useOptionalAuth()?.user?.id ?? null
  const { members, loading, error: membersError } = useMarketingMembers(canAssign)
  const [owner, setOwner] = useState<AssignChoice>(piece.content_owner?.id ?? null)
  const [designer, setDesigner] = useState<AssignChoice>(piece.designer?.id ?? null)
  const [error, setError] = useState<string | null>(null)
  const [seen, setSeen] = useState(piece)
  // A fresh piece re-seeds a picker only when the user has not touched it; a pending choice is kept.
  if (seen !== piece) {
    setSeen(piece)
    if (owner === (seen.content_owner?.id ?? null)) setOwner(piece.content_owner?.id ?? null)
    if (designer === (seen.designer?.id ?? null)) setDesigner(piece.designer?.id ?? null)
  }
  const payload = assignPayload(piece, owner, designer)
  const dirty = canAssign && Object.keys(payload).length > 0
  const busy = detail.busy === 'assign'
  useModalGuard(`mkt-assign-${uid}`, { dirty, busy })

  const rootRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!focusRequest) return
    rootRef.current?.focus()
    rootRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [focusRequest])

  const reset = () => {
    setOwner(piece.content_owner?.id ?? null)
    setDesigner(piece.designer?.id ?? null)
    setError(null)
  }
  const cancel = () => {
    reset()
    onClose?.()
  }
  const save = async () => {
    if (!dirty || busy) return
    setError(null)
    const fresh = await detail.run(
      'assign',
      () =>
        assignPiece(piece.id, payload, piece.lock_version).catch((e: unknown) => {
          const err = toContentError(e)
          // A stale write is shown by the window («حدّث القطعة»); any other refusal also stays next to the form.
          if (!err.isStale) setError(err.message)
          throw e
        }),
      'حُفظ الإسناد.',
    )
    if (fresh) onClose?.()
  }

  const headingId = `${uid}-h`
  const pick = (v: string | null): AssignChoice => (v ? Number(v) : null)

  return (
    <section
      ref={rootRef}
      id={onClose ? assignPanelId(piece.id) : undefined}
      tabIndex={-1}
      aria-labelledby={headingId}
      className={onClose ? 'space-y-3 rounded-2xl bg-ink-50 p-3 outline-none ring-1 ring-ink-100 sm:p-4' : 'space-y-3 outline-none'}
      data-testid="piece-assign-panel"
    >
      <h3 id={headingId} className="text-sm font-black text-navy">الإسناد</h3>
      {canAssign ?
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {membersError && <p role="alert" className="rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900">تعذّر تحميل أعضاء الإدارة: {membersError}</p>}
          <div className="grid gap-3 md:grid-cols-2">
            <FilterSelect
              label="مسؤول المحتوى"
              value={owner === null ? null : String(owner)}
              options={memberOptions(members, piece.content_owner, selfId)}
              onChange={(v) => {
                setOwner(pick(v))
                setError(null)
              }}
              allLabel={UNASSIGNED}
              searchable
              searchPlaceholder="ابحث باسم العضو…"
              loading={loading}
              disabled={loading || busy}
            />
            {showsDesigner(piece) && (
              <FilterSelect
                label="المصمم"
                value={designer === null ? null : String(designer)}
                options={memberOptions(members, piece.designer, selfId)}
                onChange={(v) => {
                  setDesigner(pick(v))
                  setError(null)
                }}
                allLabel={UNASSIGNED}
                searchable
                searchPlaceholder="ابحث باسم العضو…"
                loading={loading}
                disabled={loading || busy}
              />
            )}
          </div>
          {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {(onClose || dirty) && (
              <EmcButton type="button" variant="ghost" onClick={cancel} disabled={busy}>
                إلغاء
              </EmcButton>
            )}
            <EmcButton type="submit" variant="dark" disabled={!dirty} loading={busy}>
              حفظ الإسناد
            </EmcButton>
          </div>
        </form>
      : <>
          <dl className="grid gap-3 md:grid-cols-2">
            {assigneeLines(piece).map((l) => (
              <div key={l.role} className="rounded-xl bg-white p-3 ring-1 ring-ink-100">
                <dt className="text-[12px] font-black text-ink-500">{l.label}</dt>
                <dd className="mt-1 text-sm"><PersonName person={l.person} /></dd>
              </div>
            ))}
          </dl>
          <p className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-500">
            <Info size={13} aria-hidden="true" className="shrink-0 text-ink-400" />
            {reason}
          </p>
          {onClose && (
            <div className="flex justify-end">
              <EmcButton type="button" variant="ghost" onClick={onClose}>إغلاق</EmcButton>
            </div>
          )}
        </>
      }
    </section>
  )
}
