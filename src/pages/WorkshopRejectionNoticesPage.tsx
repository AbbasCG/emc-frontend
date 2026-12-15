import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Eye, Inbox, Loader2, MailCheck, RefreshCw, Send, ShieldOff } from 'lucide-react'
import {
  fetchRejectionNoticeQueue,
  REJECTION_QUEUE_FORBIDDEN,
  SEND_REJECTION_FORBIDDEN,
  sendWorkshopRejectionNotice,
  WorkshopFlowError,
  type RejectionQueueItem,
  type RejectionQueuePage,
} from '@/api/workshopRequestsApi'
import { cn } from '@/lib/utils'
import {
  formatFlowDateTime,
  REJECTION_SEND_READ_ONLY_NOTICE as READ_ONLY_NOTICE,
  workshopRequestPath,
  WORKSHOP_REQUESTS_PATH,
} from '@/components/workshopRequests/flowFormat'
import { BTN_PRIMARY, BTN_SECONDARY, FLOW_CARD, FOCUS, HINT } from '@/components/workshopRequests/flowUi'
import { NoticeChip, SentNotice } from '@/components/workshopRequests/RejectionPanel'
import { RejectionNoticeEditor } from '@/components/workshopRequests/RejectionNoticeEditor'

type Tab = 'open' | 'sent'

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'open', label: 'بانتظار الإبلاغ' },
  { key: 'sent', label: 'تم الإبلاغ' },
]

type Load =
  | { state: 'loading' }
  | { state: 'ready'; page: RejectionQueuePage }
  | { state: 'forbidden'; code: string | null; message: string }
  | { state: 'error'; message: string }

const FORBIDDEN_TITLE: Record<string, string> = {
  [REJECTION_QUEUE_FORBIDDEN]: 'لا تملك صلاحية عرض قائمة الرفض بانتظار الإبلاغ',
  // older servers refused the list itself with the send code
  [SEND_REJECTION_FORBIDDEN]: 'لا تملك صلاحية إبلاغ مقدمي الطلبات بالرفض',
}

function QueueItem({
  item,
  pageCanSend,
  refused,
  onSent,
  onRefused,
}: {
  item: RejectionQueueItem
  pageCanSend: boolean
  /** The server refused a send for this row (403, e.g. the delegation was revoked meanwhile): kept by the page across the reload. */
  refused: string | null
  onSent: (message: string) => void
  onRefused: (id: number, message: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState<string | null>(item.notice.status === 'failed' ? item.notice.error : null)
  const inFlight = useRef(false)
  const awaiting = item.notice.status === 'pending' || item.notice.status === 'failed'
  // both server flags must say yes (missing → false), and a refused send closes the row
  const sendable = awaiting && pageCanSend && item.can_send && refused === null

  async function send(finalText: string): Promise<string | null> {
    if (inFlight.current) return null
    inFlight.current = true
    setBusy(true)
    try {
      const res = await sendWorkshopRejectionNotice(item.id, finalText)
      onSent(res.message || 'تم إرسال قرار الرفض لمقدم الطلب')
      return null
    } catch (e) {
      const err = e instanceof WorkshopFlowError ? e : null
      if (err && (err.status === 403 || err.code === SEND_REJECTION_FORBIDDEN)) {
        setEditing(false)
        // only the server's Arabic message, else the rule — then the page reloads so its own flags (or its 403) take over
        onRefused(item.id, err.serverMessage ?? READ_ONLY_NOTICE)
        return null
      }
      // already sent / in progress elsewhere: the list is refreshed instead of repeating the send
      if (err && (err.code === 'REJECTION_ALREADY_SENT' || err.code === 'REJECTION_NOTICE_IN_PROGRESS' || err.code === 'NOT_PENDING_REJECTION_NOTICE')) {
        onSent(`${err.message} تم تحديث القائمة.`)
        return null
      }
      const message = err?.message ?? 'تعذّر إرسال الرفض لمقدم الطلب.'
      if (err?.code === 'REJECTION_NOTICE_FAILED') setLastError(err.detail?.flow?.rejection?.notice.error ?? message)
      return message
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
    <li className={cn(FLOW_CARD, 'space-y-3')} data-testid="rejection-queue-item">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to={workshopRequestPath(item.id)} className={cn('break-words text-[15px] font-black text-customBlue hover:underline', FOCUS)}>
            {item.program_name}
          </Link>
          <p className="break-words text-[12px] font-semibold text-slate-500">
            #{item.id} · {item.requester_name}
            {item.requester_email ? <span dir="ltr"> · {item.requester_email}</span> : null}
          </p>
        </div>
        <NoticeChip notice={item.notice} />
      </div>

      <dl className="grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="font-black text-slate-500">المرحلة / الإدارة</dt>
          <dd className="break-words font-bold text-deepBlue">
            {item.rejected_step ? `المرحلة ${item.rejected_step}` : '—'}
            {item.rejected_department_label ? ` · ${item.rejected_department_label}` : ''}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-black text-slate-500">رفضه</dt>
          <dd className="break-words font-bold text-deepBlue">
            {item.rejected_by?.name ?? '—'}
            {item.rejected_at ? <> — <time dateTime={item.rejected_at} className="tabular-nums">{formatFlowDateTime(item.rejected_at)}</time></> : null}
          </dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-black text-slate-500">السبب الأصلي (داخلي)</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words rounded-xl bg-slate-50 px-3 py-2 font-semibold text-slate-700 ring-1 ring-slate-200">{item.reason || '—'}</dd>
        </div>
      </dl>

      <SentNotice notice={item.notice} />

      {sendable && !editing ?
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BTN_PRIMARY} onClick={() => setEditing(true)}>
            <Send className="h-4 w-4" aria-hidden="true" />
            {item.notice.status === 'failed' ? 'إعادة الإرسال إلى مقدم الطلب' : 'إرسال إلى مقدم الطلب'}
          </button>
          {lastError ? <p className="text-[12px] font-bold text-red-700">تعذّر الإرسال: {lastError}</p> : null}
        </div>
      : null}
      {!sendable && awaiting && lastError ? <p className="text-[12px] font-bold text-red-700">تعذّر الإرسال: {lastError}</p> : null}
      {refused ?
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800 ring-1 ring-amber-200" role="alert" data-testid="queue-send-refused">
          {refused}
        </p>
      : pageCanSend && !item.can_send && awaiting ?
        <p className={HINT} data-testid="queue-row-read-only">الإرسال غير متاح لك في هذا الطلب حاليًا.</p>
      : null}
      {item.notice.status === 'sending' ? <p className={HINT}>جارٍ الإرسال…</p> : null}

      {sendable && editing ?
        <RejectionNoticeEditor
          initialText={item.notice.text || item.reason || ''}
          busy={busy}
          failedError={lastError}
          onCancel={() => setEditing(false)}
          onSend={send}
        />
      : null}
    </li>
  )
}

/**
 * «الرفض بانتظار الإبلاغ»: rejected workshop requests whose requester has not been told yet (and, on the second tab, those already
 * told). Only the Quality & Governance manager and the active member he delegated send (server flags `can_send`, page and row); the
 * support viewers (super_admin, tech_admin, admin) see the list read-only; anyone else gets a clear 403 explanation.
 */
export default function WorkshopRejectionNoticesPage() {
  const [tab, setTab] = useState<Tab>('open')
  const [page, setPage] = useState(1)
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [flash, setFlash] = useState<string | null>(null)
  const [refusedRows, setRefusedRows] = useState<Record<number, string>>({})

  // Re-arm the loading state during render when what is asked changes; the effect then only does I/O.
  const ask = `${tab}:${page}:${reloadKey}`
  const [seenAsk, setSeenAsk] = useState(ask)
  if (seenAsk !== ask) {
    setSeenAsk(ask)
    setLoad({ state: 'loading' })
  }

  useEffect(() => {
    const ctrl = new AbortController()
    void fetchRejectionNoticeQueue(tab, page, ctrl.signal).then((res) => {
      if (ctrl.signal.aborted) return
      if (res.ok) setLoad({ state: 'ready', page: res.page })
      else if (res.status === 403) setLoad({ state: 'forbidden', code: res.code, message: res.message })
      else setLoad({ state: 'error', message: res.message })
    })
    return () => ctrl.abort()
  }, [tab, page, reloadKey])

  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  const onSent = useCallback(
    (message: string) => {
      setFlash(message)
      reload()
    },
    [reload],
  )

  const onRefused = useCallback(
    (id: number, message: string) => {
      setRefusedRows((rows) => ({ ...rows, [id]: message }))
      reload()
    },
    [reload],
  )

  const switchTab = (next: Tab) => {
    if (next === tab) return
    setTab(next)
    setPage(1)
    setFlash(null)
    setRefusedRows({})
  }

  return (
    <main dir="rtl" className="min-h-screen bg-gradient-to-br from-slate-100 via-white to-customBlue/[0.05] pb-20 pt-[5.25rem]">
      <div className="mx-auto max-w-4xl space-y-5 px-4 sm:px-6 lg:px-8">
        <header className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200/60 sm:p-6">
          <nav aria-label="مسار الصفحة" className="flex flex-wrap items-center gap-1.5 text-[12px] font-bold text-slate-500">
            <Link to={WORKSHOP_REQUESTS_PATH} className={cn('hover:text-customBlue', FOCUS)}>طلبات البرامج</Link>
            <ChevronLeft className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
            <span className="text-deepBlue">الرفض بانتظار الإبلاغ</span>
          </nav>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-black text-deepBlue">الرفض بانتظار الإبلاغ</h1>
              <p className={cn(HINT, 'mt-1')}>طلبات الورش المرفوضة التي لم يُبلَّغ أصحابها بعد. يصل مقدم الطلب قرار الرفض والنص الذي تعتمده هنا فقط.</p>
            </div>
            <button type="button" className={BTN_SECONDARY} onClick={reload} aria-label="تحديث القائمة">
              <RefreshCw className={cn('h-4 w-4', load.state === 'loading' && 'animate-spin')} aria-hidden="true" />
              تحديث
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="حالة الإبلاغ">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => switchTab(t.key)}
                className={cn(
                  'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-[13px] font-black transition-colors',
                  FOCUS,
                  tab === t.key ? 'bg-deepBlue text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50',
                )}
              >
                {t.key === 'sent' ? <MailCheck className="h-4 w-4" aria-hidden="true" /> : <Inbox className="h-4 w-4" aria-hidden="true" />}
                {t.label}
                {tab === t.key && load.state === 'ready' ?
                  <span className="rounded-full bg-white/20 px-1.5 text-[11px]">{load.page.meta.total.toLocaleString('en-US')}</span>
                : null}
              </button>
            ))}
          </div>
        </header>

        <div aria-live="polite">
          {flash ? <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-[13px] font-bold text-emerald-800 ring-1 ring-emerald-200" data-testid="queue-flash">{flash}</p> : null}
        </div>

        {load.state === 'loading' ?
          <div className="flex justify-center py-16" role="status" aria-label="جارٍ التحميل">
            <Loader2 className="h-8 w-8 animate-spin text-customBlue" aria-hidden="true" />
          </div>
        : load.state === 'forbidden' ?
          <div className={cn(FLOW_CARD, 'flex flex-col items-center gap-3 py-10 text-center')} data-testid="queue-forbidden">
            <ShieldOff className="h-10 w-10 text-amber-600" aria-hidden="true" />
            <p className="text-[15px] font-black text-deepBlue">{(load.code ? FORBIDDEN_TITLE[load.code] : undefined) ?? 'لا تملك صلاحية عرض هذه القائمة'}</p>
            <p className={cn(HINT, 'max-w-md')}>{load.message}</p>
            <Link to={WORKSHOP_REQUESTS_PATH} className={BTN_SECONDARY}>العودة إلى طلبات البرامج</Link>
          </div>
        : load.state === 'error' ?
          <div className={cn(FLOW_CARD, 'flex flex-col items-center gap-3 py-10 text-center')} role="alert">
            <p className="text-[14px] font-bold text-red-700">{load.message}</p>
            <button type="button" className={BTN_SECONDARY} onClick={reload}>إعادة المحاولة</button>
          </div>
        : load.page.items.length === 0 ?
          <div className={cn(FLOW_CARD, 'py-10 text-center')} data-testid="queue-empty">
            <p className="text-[14px] font-bold text-slate-500">{tab === 'open' ? 'لا توجد حالات رفض بانتظار الإبلاغ.' : 'لا توجد حالات رفض مُبلَّغ عنها بعد.'}</p>
          </div>
        : <>
            {!load.page.can_send ?
              <p className="flex items-start gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-[13px] font-bold text-slate-700 ring-1 ring-slate-200" data-testid="queue-read-only">
                <Eye className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                {READ_ONLY_NOTICE}
              </p>
            : null}
            <ul className="space-y-4" aria-label={tab === 'open' ? 'حالات بانتظار الإبلاغ' : 'حالات تم الإبلاغ عنها'}>
              {load.page.items.map((item) => (
                <QueueItem
                  key={`${item.id}-${item.notice.status}`}
                  item={item}
                  pageCanSend={load.page.can_send}
                  refused={refusedRows[item.id] ?? null}
                  onSent={onSent}
                  onRefused={onRefused}
                />
              ))}
            </ul>
            {load.page.meta.last_page > 1 ?
              <nav className="flex items-center justify-center gap-3" aria-label="الصفحات">
                <button type="button" className={BTN_SECONDARY} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  السابق
                </button>
                <span className="text-[12px] font-bold tabular-nums text-slate-500">
                  {page} / {load.page.meta.last_page}
                </span>
                <button type="button" className={BTN_SECONDARY} disabled={page >= load.page.meta.last_page} onClick={() => setPage((p) => p + 1)}>
                  التالي
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            : null}
          </>
        }
      </div>
    </main>
  )
}
