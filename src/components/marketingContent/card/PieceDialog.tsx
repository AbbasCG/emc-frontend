import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { CalendarDays, Copy, RefreshCw } from 'lucide-react'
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
import CloseRequest from '../CloseRequest'
import { PieceFlags, PlatformMark, ProgressLabel, StageChip } from '../ContentBits'
import { formatAt, PLATFORM_ORDER } from '../contentDisplay'
import { cardDate } from '../planner/plannerHelpers'
import { CARD_TABS, groupedReasons, hasContentSaveBar, headerDateLabel, isTab, type CardTab } from './cardModel'
import { PieceAssigneesRow, PieceAssignPanel } from './PieceAssignees'
import ContentTab from './ContentTab'
import DesignTab from './DesignTab'
import PieceStepper from './PieceStepper'
import ReviewTab from './ReviewTab'
import { usePieceDetail, type PieceDetail } from './usePieceDetail'
import VersionsTab from './VersionsTab'
import AutoGrowTextarea from '../AutoGrowTextarea'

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
        <AutoGrowTextarea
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

function Tabs({ tab, onTab, uid, counts }: { tab: CardTab; onTab: (t: CardTab) => void; uid: string; counts: Partial<Record<CardTab, number>> }) {
  const stripRef = useRef<HTMLDivElement>(null)
  // On a phone the strip scrolls sideways inside itself: on open and on every tab change, bring the selected tab fully into the strip
  // (only the strip moves — never the page or the window's body).
  useLayoutEffect(() => {
    const strip = stripRef.current
    const button = strip?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    if (!strip || !button || strip.scrollWidth <= strip.clientWidth) return
    const s = strip.getBoundingClientRect()
    const b = button.getBoundingClientRect()
    const pad = 12
    if (b.left < s.left + pad) strip.scrollLeft += b.left - s.left - pad
    else if (b.right > s.right - pad) strip.scrollLeft += b.right - s.right + pad
  }, [tab])
  const keys = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    // RTL: ArrowLeft moves to the next tab.
    const n = CARD_TABS.length
    const target = e.key === 'ArrowLeft' ? (i + 1) % n : e.key === 'ArrowRight' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (target < 0) return
    e.preventDefault()
    onTab(CARD_TABS[target].id)
    // No browser scroll-into-view: the strip brings the new tab into view itself, so the page and the body never move.
    document.getElementById(`${uid}-tab-${CARD_TABS[target].id}`)?.focus({ preventScroll: true })
  }

  return (
    // One row: on a phone it scrolls sideways if needed (never a second line eating the body's height); wraps from 640px.
    <div ref={stripRef} role="tablist" aria-label="أقسام القطعة" className="relative -mb-px flex gap-x-1 overflow-x-auto overscroll-x-contain sm:flex-wrap sm:overflow-visible">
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
              'min-h-[36px] shrink-0 whitespace-nowrap border-b-2 px-2 text-[12px] font-black transition emc-focus-ring sm:min-h-[40px] sm:px-3 sm:text-[13px]',
              on ? 'border-navy text-navy' : 'border-transparent text-ink-400 hover:text-navy',
            )}
          >
            {t.label}
            {counts[t.id] !== undefined && (
              // A visual count (the tab's name stays its label; the panel lists the items).
              <span aria-hidden="true" className={cn('ms-1.5 rounded-full px-1.5 py-0.5 text-[10px]', on ? 'bg-navy text-white' : 'bg-ink-100 text-ink-500')}>
                {counts[t.id]}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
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
    <p className="inline-flex items-center gap-1 text-[11px] font-bold text-ink-400">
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
  canReview,
}: {
  id: number
  onClose: () => void
  onChange?: (piece: Piece) => void
  /** The window's busy / unsaved-input state (the planner holds browser Back while there is unsaved input). */
  onGuardChange?: (state: { busy: boolean; dirty: boolean }) => void
  /** Bump to ask the window to close (through its unsaved-input confirmation). */
  closeSignal?: number
  /** The module's `can.review` (the viewer reviews texts): lets the review tab say why a text has no approve action (own work). */
  canReview?: boolean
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
  // «إسناد» / «تغيير الإسناد» from the header opens the panel at the top of the body (per piece). Like the tabs, it stays mounted
  // (hidden on «التصميم والتسليم», which shows the same form inline) so a tab switch never drops a pending choice; it takes focus
  // only when the button asks (`assignFocus`), never on a tab switch.
  const [assignFor, setAssignFor] = useState<number | null>(null)
  const [assignFocus, setAssignFocus] = useState(0)
  const assignOpen = assignFor === id
  const openAssign = () => {
    if (tab === 'design') {
      // The form is already on this tab: take the user to it.
      const inline = document.getElementById(`${uid}-panel-design`)?.querySelector<HTMLElement>('[data-testid="piece-assign-panel"]')
      inline?.focus()
      inline?.scrollIntoView?.({ block: 'nearest' })
      return
    }
    setAssignFor(id)
    setAssignFocus((n) => n + 1)
  }
  const date = piece ? cardDate(piece) : null
  const versions = piece ? [...piece.versions].sort((a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform)) : []
  const eyebrow = piece ? [piece.type ? PIECE_TYPE_LABELS[piece.type] : null, piece.campaign ? `الحملة: ${piece.campaign.title}` : null].filter(Boolean).join(' · ') : ''

  return (
    <CenteredDialog
      open
      onClose={onClose}
      onGuardChange={onGuardChange}
      busy={detail.busy !== null}
      size="xl"
      fixedHeight
      compactMobileHeader
      centerInContent
      // A tab switch (and another piece) shows the new tab from its top (the body is one scroller for every tab).
      scrollResetKey={`${id}:${tab}`}
      // The content tab ends with a sticky «حفظ المحتوى» bar (~61px): every control the keyboard focuses (fields, «تحسين النص»
      // buttons, date pickers) scrolls clear of it. On the scroller itself, so it covers controls of any kind. On that tab the body has
      // no bottom padding, so the bar meets the window's footer with no strip of the scrolled fields under it. A read-only viewer has no
      // bar: the body keeps its bottom padding so the last field never touches the footer.
      bodyClassName={cn('scroll-pb-[5.5rem]', tab === 'content' && piece && hasContentSaveBar(piece) && 'pb-0 sm:pb-0')}
      testId="piece-dialog"
      eyebrow={eyebrow || 'مخطط المحتوى'}
      title={piece ? piece.title || 'قطعة بلا عنوان' : detail.status === 'error' ? 'تعذّر فتح القطعة' : 'جارٍ تحميل القطعة…'}
      returnFocusTo={() => document.querySelector<HTMLElement>(`[data-piece-link="${id}"]`)}
      headerExtra={
        piece ?
          <div className="space-y-1.5 sm:space-y-2.5">
            {/* On a phone the facts above the tabs are two single rows that scroll sideways (status line, step strip), capped as a
                whole, so the header stays short (~160px at 390×844) and the body keeps most of the height. */}
            <div className="max-h-[22dvh] space-y-1.5 overflow-y-auto overscroll-contain sm:max-h-none sm:space-y-2.5 sm:overflow-visible" data-testid="piece-header-meta">
            {/* The design's status line: stage and its flags, the date, the platforms, «منشور X من N», the reference. */}
            <div className="relative flex items-center gap-x-3 gap-y-1.5 overflow-x-auto whitespace-nowrap sm:flex-wrap sm:overflow-visible sm:whitespace-normal" data-testid="piece-status-line">
              <span className="inline-flex shrink-0 items-center gap-1.5 sm:flex-wrap">
                <StageChip stage={piece.stage} label={piece.stage_label} />
                <PieceFlags onHold={piece.on_hold} holdReasons={piece.on_hold_reasons} late={piece.late} lateReasons={piece.late_reasons} compact />
              </span>
              {date && (
                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-bold text-ink-500">
                  <CalendarDays size={14} aria-hidden="true" className="text-ink-400" />
                  {headerDateLabel(date.label)}: {formatAt(date.iso)}
                </span>
              )}
              {versions.length > 0 && (
                <span className="inline-flex shrink-0 gap-1 sm:flex-wrap" role="group" aria-label="المنصات">
                  {versions.map((v) => <PlatformMark key={v.id} platform={v.platform} muted={!v.is_active} />)}
                </span>
              )}
              <ProgressLabel {...piece.progress} />
              {piece.public_ref && <PublicRef value={piece.public_ref} />}
            </div>
            {((piece.on_hold && piece.on_hold_reasons.length > 0) || (piece.late && piece.late_reasons.length > 0)) && (
              // The reasons in words, one line per kind («متأخر: تجاوز موعد تسليم المحتوى، وموعد تسليم التصميم»). The flags beside the
              // stage chip carry them for screen readers and as a tooltip, so this line is hidden from them (and on a phone).
              <ul aria-hidden="true" className="hidden flex-wrap gap-x-4 gap-y-0.5 text-[13px] font-bold text-ink-600 sm:flex" data-testid="piece-flag-reasons">
                {piece.on_hold && piece.on_hold_reasons.length > 0 && <li>معلّقة: {groupedReasons(piece.on_hold_reasons.map((r) => r.label))}</li>}
                {piece.late && piece.late_reasons.length > 0 && <li className="text-danger">متأخر: {groupedReasons(piece.late_reasons.map((r) => r.label))}</li>}
              </ul>
            )}
            {piece.stage === 'cancelled' && piece.cancel_reason && (
              <p className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">
                أُلغيت{piece.cancelled_by ? ` بواسطة ${piece.cancelled_by.name}` : ''}: {piece.cancel_reason}
              </p>
            )}
            {/* «المسؤولون»: who writes and who designs, and the way to change it (inside the capped block, under the alerts). */}
            <PieceAssigneesRow piece={piece} editing={assignOpen && tab !== 'design'} onEdit={openAssign} />
            </div>
            {/* The stage strip on its own row, apart from the status line (logos, date, reference) and the alerts above it. */}
            <div className="border-t border-ink-100 pt-2.5 sm:pt-3" data-testid="piece-stage-row">
              <PieceStepper piece={piece} />
            </div>
            <Tabs tab={tab} onTab={setTab} uid={uid} counts={{ versions: piece.versions.filter((v) => v.is_active).length }} />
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
      {piece && assignOpen && (
        <div hidden={tab === 'design'}>
          <PieceAssignPanel key={piece.id} piece={piece} detail={detail} onClose={() => setAssignFor(null)} focusRequest={assignFocus} />
        </div>
      )}
      {piece &&
        CARD_TABS.filter((t) => visited.has(t.id)).map((t) => (
          <div key={t.id} id={`${uid}-panel-${t.id}`} role="tabpanel" aria-labelledby={`${uid}-tab-${t.id}`} hidden={t.id !== tab}>
            {t.id === 'content' && <ContentTab key={piece.id} piece={piece} detail={detail} />}
            {t.id === 'versions' && <VersionsTab key={piece.id} piece={piece} detail={detail} />}
            {t.id === 'design' && <DesignTab key={piece.id} piece={piece} detail={detail} />}
            {t.id === 'review' && <ReviewTab key={piece.id} piece={piece} detail={detail} canReview={canReview} />}
          </div>
        ))}
    </CenteredDialog>
  )
}
