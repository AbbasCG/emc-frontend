import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { Copy, RefreshCw } from 'lucide-react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import { useModalGuard } from '@/components/ui/modalGuard'
import {
  backTargets,
  cancelPiece,
  nextManualStage,
  PIECE_TYPE_LABELS,
  STAGE_LABELS,
  transitionPiece,
  type ManualStage,
  type Piece,
} from '@/api/marketingContentApi'
import { errorToast, successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { PieceFlags, ProgressLabel, StageChip } from '../ContentBits'
import { CARD_TABS, isTab, type CardTab } from './cardModel'
import ContentTab from './ContentTab'
import DesignTab from './DesignTab'
import PieceStepper from './PieceStepper'
import ReviewTab from './ReviewTab'
import { usePieceDetail, type PieceDetail } from './usePieceDetail'
import VersionsTab from './VersionsTab'

/**
 * The content card: a routed, centered window over the planner (/dashboard/marketing/planner/pieces/:id). Closing returns to the planner
 * with its filters; a deep link opens it directly. The open tab lives in `?tab=`. Every action comes from the server's `can`.
 */

function CancelForm({ piece, detail, onDone }: { piece: Piece; detail: PieceDetail; onDone: () => void }) {
  const uid = useId()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const busy = detail.busy === 'cancel'
  useModalGuard('mkt-cancel', { dirty: reason.trim() !== '', busy })

  return (
    <form
      className="w-full space-y-2 rounded-xl bg-danger/5 p-3 ring-1 ring-danger/25"
      onSubmit={(e) => {
        e.preventDefault()
        if (reason.trim().length < 3) {
          setError('اكتب سبب الإلغاء.')

          return
        }
        void detail.run('cancel', () => cancelPiece(piece.id, reason.trim(), piece.lock_version), 'أُلغيت القطعة.').then((p) => p && onDone())
      }}
      noValidate
    >
      <label htmlFor={`${uid}-r`} className="grid gap-1.5 text-[13px] font-black text-navy">
        سبب إلغاء القطعة (يظهر في سجلها)
        <textarea
          id={`${uid}-r`}
          value={reason}
          maxLength={2000}
          aria-required="true"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${uid}-e` : undefined}
          onChange={(e) => setReason(e.target.value)}
          className="min-h-[64px] w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm text-navy"
        />
      </label>
      {error && <p id={`${uid}-e`} className="text-[12px] font-bold text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <EmcButton size="sm" variant="ghost" onClick={onDone} disabled={busy}>تراجع</EmcButton>
        <EmcButton size="sm" type="submit" variant="danger" loading={busy}>إلغاء القطعة</EmcButton>
      </div>
    </form>
  )
}

function Footer({ piece, detail }: { piece: Piece; detail: PieceDetail }) {
  const [panel, setPanel] = useState<'back' | 'cancel' | null>(null)
  const next = nextManualStage(piece)
  const canNext = next !== null && piece.can.move[next] === true
  const back = backTargets(piece)
  const move = (to: ManualStage, verb: string) =>
    void detail.run(`move-${to}`, () => transitionPiece(piece.id, to, piece.lock_version), (p) => `${verb} القطعة إلى ${p.stage_label || STAGE_LABELS[to]}.`).then((p) => p && setPanel(null))

  const derivedHint =
    piece.stage === 'review' ? 'تصبح «معتمدة» تلقائيًا عند اعتماد نصوص كل المنصات المفعّلة.'
    : piece.stage === 'approved' ? 'تصبح «مجدولة» تلقائيًا عند تحديد موعد نشر لكل منصة مفعّلة.'
    : piece.stage === 'scheduled' ? 'تصبح «منشورة» تلقائيًا بعد تسجيل نشر كل المنصات المفعّلة.'
    : null

  return (
    <div className="space-y-2">
      {panel === 'cancel' && <CancelForm piece={piece} detail={detail} onDone={() => setPanel(null)} />}
      {panel === 'back' && (
        <div className="space-y-2 rounded-xl bg-ink-50 p-3 ring-1 ring-ink-200">
          <p className="text-[12px] font-bold text-ink-500">إعادة القطعة إلى ما قبل المراجعة تُلغي اعتمادات نصوصها.</p>
          <div className="flex flex-wrap gap-2">
            {back.map((s) => (
              <EmcButton key={s} size="sm" variant="outline" loading={detail.busy === `move-${s}`} onClick={() => move(s, 'أُعيدت')}>
                إعادة إلى {STAGE_LABELS[s]}
              </EmcButton>
            ))}
            <EmcButton size="sm" variant="ghost" onClick={() => setPanel(null)}>تراجع</EmcButton>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {piece.can.cancel && panel === null && <EmcButton size="sm" variant="ghost" className="text-danger" onClick={() => setPanel('cancel')}>إلغاء القطعة…</EmcButton>}
          {back.length > 0 && panel === null && <EmcButton size="sm" variant="outline" onClick={() => setPanel('back')}>إعادة إلى مرحلة سابقة…</EmcButton>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!canNext && derivedHint && <p className="text-[12px] font-bold text-ink-400">{derivedHint}</p>}
          {canNext && next && (
            <EmcButton variant="dark" loading={detail.busy === `move-${next}`} onClick={() => move(next, 'نُقلت')}>
              الخطوة التالية: {STAGE_LABELS[next]}
            </EmcButton>
          )}
        </div>
      </div>
    </div>
  )
}

function Tabs({ tab, onTab, uid }: { tab: CardTab; onTab: (t: CardTab) => void; uid: string }) {
  const keys = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    // RTL: ArrowLeft moves to the next tab.
    const n = CARD_TABS.length
    const target = e.key === 'ArrowLeft' ? (i + 1) % n : e.key === 'ArrowRight' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (target < 0) return
    e.preventDefault()
    onTab(CARD_TABS[target].id)
    document.getElementById(`${uid}-tab-${CARD_TABS[target].id}`)?.focus()
  }

  return (
    // Wraps instead of scrolling: on a 390px phone all four tabs stay visible.
    <div role="tablist" aria-label="أقسام القطعة" className="-mb-px flex flex-wrap gap-x-1">
      {CARD_TABS.map((t, i) => {
        const on = t.id === tab

        return (
          <button
            key={t.id}
            id={`${uid}-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={`${uid}-panel-${t.id}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onTab(t.id)}
            onKeyDown={(e) => keys(e, i)}
            className={cn(
              'min-h-[40px] whitespace-nowrap border-b-2 px-3 text-[13px] font-black transition emc-focus-ring',
              on ? 'border-navy text-navy' : 'border-transparent text-ink-400 hover:text-navy',
            )}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}

/** Asks the window to close (with its own busy / unsaved-input questions) each time `signal` CHANGES after mount. */
function CloseRequest({ signal, requestClose }: { signal: number; requestClose: () => void }) {
  const [mountedWith] = useState(signal)
  useEffect(() => {
    if (signal !== mountedWith) requestClose()
    // requestClose changes with the window's state; only a new signal asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal])

  return null
}

function PublicRef({ value }: { value: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      successToast('نُسخ مرجع القطعة.')
    } catch {
      errorToast('تعذّر نسخ المرجع.')
    }
  }

  return (
    <p className="flex items-center gap-1 text-[11px] font-bold text-ink-400">
      مرجع القطعة:
      <span dir="ltr" className="font-latin">{value}</span>
      <button type="button" onClick={() => void copy()} aria-label="نسخ مرجع القطعة" className="grid h-6 w-6 place-items-center rounded-md hover:bg-ink-50 hover:text-navy emc-focus-ring">
        <Copy size={12} aria-hidden="true" />
      </button>
    </p>
  )
}

export default function PieceDialog({
  id,
  onClose,
  onChange,
  onGuardChange,
  closeSignal = 0,
}: {
  id: number
  onClose: () => void
  onChange?: (piece: Piece) => void
  /** The window's busy / unsaved-input state (the planner holds browser Back while there is unsaved input). */
  onGuardChange?: (state: { busy: boolean; dirty: boolean }) => void
  /** Bump to ask the window to close (through its unsaved-input confirmation). */
  closeSignal?: number
}) {
  const uid = useId()
  const detail = usePieceDetail(id, onChange)
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: CardTab = isTab(raw) ? raw : 'content'
  const setTab = (t: CardTab) => {
    const p = new URLSearchParams(params)
    if (t === 'content') p.delete('tab')
    else p.set('tab', t)
    // The entry's state (fromPlanner) is kept, so closing after a tab switch still steps back to the planner.
    setParams(p, { replace: true, preventScrollReset: true, state: location.state })
  }
  const piece = detail.piece
  // A tab, once opened, stays mounted (hidden) so switching tabs never drops unsaved input; its guard still asks on close.
  const [visited, setVisited] = useState<ReadonlySet<CardTab>>(() => new Set([tab]))
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]))

  return (
    <CenteredDialog
      open
      onClose={onClose}
      onGuardChange={onGuardChange}
      busy={detail.busy !== null}
      size="xl"
      testId="piece-dialog"
      eyebrow={piece?.campaign?.title ?? 'مخطط المحتوى'}
      title={piece ? piece.title || 'قطعة بلا عنوان' : detail.status === 'error' ? 'تعذّر فتح القطعة' : 'جارٍ تحميل القطعة…'}
      subtitle={piece?.type ? PIECE_TYPE_LABELS[piece.type] : undefined}
      returnFocusTo={() => document.querySelector<HTMLElement>(`[data-piece-link="${id}"]`)}
      headerExtra={
        piece ?
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StageChip stage={piece.stage} label={piece.stage_label} />
              <ProgressLabel {...piece.progress} />
            </div>
            <PieceStepper piece={piece} />
            <PieceFlags onHold={piece.on_hold} holdReasons={piece.on_hold_reasons} late={piece.late} lateReasons={piece.late_reasons} />
            {piece.stage === 'cancelled' && piece.cancel_reason && (
              <p className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">
                أُلغيت{piece.cancelled_by ? ` بواسطة ${piece.cancelled_by.name}` : ''}: {piece.cancel_reason}
              </p>
            )}
            {piece.public_ref && <PublicRef value={piece.public_ref} />}
            <Tabs tab={tab} onTab={setTab} uid={uid} />
          </div>
        : null
      }
      footer={(requestClose) => (
        <>
          <CloseRequest signal={closeSignal} requestClose={requestClose} />
          {piece && piece.stage !== 'cancelled' && <Footer piece={piece} detail={detail} />}
          {piece && piece.stage === 'cancelled' && <p className="text-[12px] font-bold text-ink-400">القطعة ملغاة؛ لا خطوات بعد الإلغاء.</p>}
        </>
      )}
    >
      {detail.status === 'error' && piece && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-danger/10 px-3 py-2">
          <p className="text-[13px] font-bold text-danger">تعذّر تحديث القطعة: {detail.loadError}</p>
          <EmcButton size="sm" variant="secondary" onClick={detail.reload}>إعادة المحاولة</EmcButton>
        </div>
      )}
      {detail.stale && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent-50 px-3 py-2 ring-1 ring-accent-200">
          <p className="text-[13px] font-bold text-accent-900">{detail.stale}</p>
          <EmcButton size="sm" variant="secondary" leadingIcon={<RefreshCw size={14} aria-hidden="true" />} onClick={detail.reload}>
            تحديث القطعة
          </EmcButton>
        </div>
      )}
      {detail.status === 'loading' && !piece && (
        <div role="status" aria-live="polite" className="space-y-3 py-6">
          <span className="sr-only">جارٍ تحميل القطعة…</span>
          <div className="h-5 w-1/3 animate-pulse rounded bg-ink-100" />
          <div className="h-24 animate-pulse rounded-xl bg-ink-50" />
          <div className="h-24 animate-pulse rounded-xl bg-ink-50" />
        </div>
      )}
      {detail.status === 'error' && !piece && (
        <div role="alert" className="space-y-3 py-6 text-center">
          <p className="text-sm font-bold text-danger">{detail.loadError}</p>
          <EmcButton variant="secondary" onClick={detail.reload}>إعادة المحاولة</EmcButton>
        </div>
      )}
      {piece &&
        CARD_TABS.filter((t) => visited.has(t.id)).map((t) => (
          <div key={t.id} id={`${uid}-panel-${t.id}`} role="tabpanel" aria-labelledby={`${uid}-tab-${t.id}`} hidden={t.id !== tab}>
            {t.id === 'content' && <ContentTab key={piece.id} piece={piece} detail={detail} />}
            {t.id === 'versions' && <VersionsTab key={piece.id} piece={piece} detail={detail} />}
            {t.id === 'design' && <DesignTab key={piece.id} piece={piece} detail={detail} />}
            {t.id === 'review' && <ReviewTab key={piece.id} piece={piece} detail={detail} />}
          </div>
        ))}
    </CenteredDialog>
  )
}
