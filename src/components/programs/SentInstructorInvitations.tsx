import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, MailOpen, RefreshCw, Send, X } from 'lucide-react'
import toast from '@/lib/toast'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { formatDateTime } from '@/utils/dateTime'
import {
  INVITATION_STATE_LABEL_AR,
  cancelInstructorInvitation,
  listStandaloneInstructorInvitations,
  resendInstructorInvitation,
  type InvitationListFilter,
  type InvitationPage,
  type InvitationPanel,
  type InvitationState,
} from '@/api/instructorInvitationApi'
import { MiniSelect } from '@/pages/super-admin/crud/shared/FilterBar'
import { InvitationStateBadge } from '@/components/programs/InstructorInvitationPanelCard'
import { MAIL_TEXT, announceMail, describeError } from '@/components/programs/instructorInvitationShared'

const FILTERS: { value: InvitationListFilter; labelAr: string }[] = [
  { value: 'all', labelAr: 'كل الحالات' },
  ...(['pending', 'needs_review', 'completed', 'expired', 'cancelled'] as InvitationState[]).map((s) => ({ value: s, labelAr: INVITATION_STATE_LABEL_AR[s] })),
]

type Confirm = { kind: 'resend' | 'cancel'; panel: InvitationPanel } | null

type Props = {
  /** Bumped by the page (its «تحديث», or an action in the invitation dialog): the list reloads. */
  refreshKey: number
  /** Every page that loads: the page tells from it whether an invitation completed (and reloads the instructors). */
  onLoaded: (page: InvitationPage) => void
}

/**
 * «الدعوات المرسلة»: the invitations sent from the instructors page (no course), newest first, filtered by state, one page at a time.
 * Each row shows the invitation state and the message state apart, who sent it and when, when the link expires, and resend / cancel
 * (each confirmed first) only when the server says `can`. The list reloads after every action.
 */
export default function SentInstructorInvitations({ refreshKey, onLoaded }: Props) {
  const [filter, setFilter] = useState<InvitationListFilter>('all')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; error: string | null } | null>(null)
  // the last page that loaded: while a reload runs it stays on screen (no flash of an empty list)
  const [shown, setShown] = useState<InvitationPage | null>(null)
  const [acting, setActing] = useState<{ id: number; kind: 'resend' | 'cancel' } | null>(null)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null)
  // the per-state counts stay on screen while another filter loads
  const [counts, setCounts] = useState<InvitationPage['counts']>({})
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => {
    onLoadedRef.current = onLoaded
  })
  const busy = useRef(false)

  const key = `${filter}|${page}|${version}|${refreshKey}`

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const data = await listStandaloneInstructorInvitations({ state: filter, page })
        if (!alive) return
        // the last row of the last page went away (cancelled elsewhere, filtered out): step back to the new last page
        if (data.items.length === 0 && data.currentPage > data.lastPage) {
          setPage(data.lastPage)
          setVersion((v) => v + 1)
          return
        }
        setShown(data)
        setCounts(data.counts)
        setLoaded({ key, error: null })
        onLoadedRef.current(data)
      } catch (e) {
        if (alive) setLoaded({ key, error: describeError(e, 'تعذّر تحميل الدعوات المرسلة.') })
      }
    })()

    return () => {
      alive = false
    }
  }, [filter, page, key])

  const loading = loaded?.key !== key
  const data = shown
  const items = data?.items ?? []
  const error = !loading ? loaded?.error ?? null : null

  function reload() {
    setVersion((v) => v + 1)
  }

  function patchRow(next: InvitationPanel) {
    setShown((cur) => (cur ? { ...cur, items: cur.items.map((p) => (p.id === next.id ? next : p)) } : cur))
  }

  async function act(kind: 'resend' | 'cancel', panel: InvitationPanel) {
    if (busy.current) return
    busy.current = true
    setConfirm(null)
    setRowError(null)
    setActing({ id: panel.id, kind })
    try {
      if (kind === 'resend') {
        const resent = await resendInstructorInvitation(panel.courseId, panel.id)
        patchRow(resent.panel)
        announceMail({ created: false, mailState: resent.mailState, mailQueued: resent.mailQueued, mailPanelState: resent.panel.mail.state }, '', true)
      } else {
        patchRow(await cancelInstructorInvitation(panel.courseId, panel.id))
        toast.success('أُلغيت الدعوة.')
      }
      reload()
    } catch (e) {
      setRowError({ id: panel.id, message: describeError(e, 'تعذّر تنفيذ الإجراء.') })
    } finally {
      busy.current = false
      setActing(null)
    }
  }

  const lastPage = data?.lastPage ?? 1
  const currentPage = data?.currentPage ?? page

  return (
    <section className="space-y-4" aria-labelledby="sent-invitations-title" data-testid="sent-invitations">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="sent-invitations-title" className="text-base font-black text-deepBlue">الدعوات المرسلة</h2>
          <p className="mt-0.5 text-[12px] font-semibold leading-6 text-slate-500">دعوات المدربين الجدد المرسلة من هذه الصفحة (بلا دورة). حالة الدعوة وحالة الرسالة كلٌّ في سطره.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MiniSelect
            label="حالة الدعوة"
            value={filter}
            onChange={(v) => {
              // the previous list stays (dimmed) until the new one arrives: the area keeps its height, the page does not jump
              setFilter(v as InvitationListFilter)
              setPage(1)
            }}
            options={FILTERS.map((f) => {
              const n = f.value === 'all' ? undefined : counts[f.value]

              return n == null ? f : { ...f, labelAr: `${f.labelAr} (${n})` }
            })}
          />
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            data-testid="sent-invitations-refresh"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-black text-deepBlue transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            تحديث
          </button>
        </div>
      </div>

      {error ?
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-50 p-4 text-right text-sm font-bold text-rose-700 ring-1 ring-rose-100" data-testid="sent-invitations-error">
          <span>{error}</span>
          <button type="button" onClick={reload} className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-rose-700 ring-1 ring-rose-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300">
            إعادة المحاولة
          </button>
        </div>
      : !data && loading ?
        <div className="flex min-h-[60vh] items-start justify-center gap-2 rounded-2xl bg-white p-10 text-sm font-bold text-slate-500 ring-1 ring-slate-200" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          جارٍ تحميل الدعوات…
        </div>
      : items.length === 0 ?
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-10 text-center ring-1 ring-slate-200" data-testid="sent-invitations-empty">
          <MailOpen className="h-8 w-8 text-slate-400" aria-hidden />
          <p className="text-sm font-black text-deepBlue">{filter === 'all' ? 'لم تُرسل دعوات بعد' : 'لا دعوات بهذه الحالة'}</p>
          <p className="text-[12px] font-semibold text-slate-500">استخدم «دعوة مدرب جديد» لإرسال رابط يكمل منه المدرب بياناته.</p>
        </div>
      : <ul className={`grid gap-3 transition-opacity lg:grid-cols-2 ${loading ? 'opacity-60' : ''}`} aria-busy={loading || undefined}>
          {items.map((p) => {
            const busyRow = acting?.id === p.id
            const mail = MAIL_TEXT[p.mail.state]

            return (
              <li
                key={p.id}
                className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-right shadow-sm"
                data-testid="sent-invitation-row"
                data-id={p.id}
                data-state={p.state}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-all text-sm font-black text-deepBlue">
                    <bdi dir="ltr">{p.email}</bdi>
                  </p>
                  <InvitationStateBadge panel={p} testId="sent-invitation-state" />
                </div>
                <p className="text-[12px] font-semibold text-slate-600" data-testid="sent-invitation-mail" data-mail-state={p.mail.state}>
                  حالة الرسالة: <span className={`font-black ${mail.tone}`}>{mail.text}</span>
                  {p.mail.state === 'failed' && p.mail.error ? <span className="mt-0.5 block text-[11px] text-rose-600">{p.mail.error}</span> : null}
                </p>
                <dl className="grid gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500 sm:grid-cols-2">
                  {p.createdAt ?
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="inline">أُرسلت: </dt>
                      <dd className="inline">
                        {formatDateTime(p.createdAt)}
                        {p.createdBy ?
                          <>
                            {' · '}
                            <span className="inline-block max-w-[14rem] truncate whitespace-nowrap align-bottom" title={p.createdBy}>{p.createdBy}</span>
                          </>
                        : null}
                      </dd>
                    </div>
                  : null}
                  {p.state === 'pending' && p.expiresAt ?
                    <div>
                      <dt className="inline">تنتهي: </dt>
                      <dd className="inline">{formatDateTime(p.expiresAt)}</dd>
                    </div>
                  : null}
                  {p.completedAt ?
                    <div>
                      <dt className="inline">اكتملت: </dt>
                      <dd className="inline">{formatDateTime(p.completedAt)}</dd>
                    </div>
                  : null}
                  {p.cancelledAt ?
                    <div>
                      <dt className="inline">أُلغيت: </dt>
                      <dd className="inline">{formatDateTime(p.cancelledAt)}</dd>
                    </div>
                  : null}
                </dl>
                {p.state === 'needs_review' && p.review?.reasonAr ? <p className="text-[11px] font-black leading-6 text-orange-800">سبب المراجعة: {p.review.reasonAr}</p> : null}
                {rowError?.id === p.id ?
                  <p role="alert" className="text-[11px] font-bold text-rose-600">{rowError.message}</p>
                : null}
                {p.can.resend || p.can.cancel ?
                  <div className="mt-1 flex flex-wrap gap-2">
                    {p.can.resend ?
                      <button
                        type="button"
                        onClick={() => setConfirm({ kind: 'resend', panel: p })}
                        disabled={acting !== null}
                        aria-label={`إعادة إرسال الدعوة إلى ${p.email}`}
                        data-testid="sent-invitation-resend"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-deepBlue px-3 py-2 text-xs font-black text-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50 disabled:opacity-50"
                      >
                        {busyRow && acting?.kind === 'resend' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
                        إعادة إرسال الدعوة
                      </button>
                    : null}
                    {p.can.cancel ?
                      <button
                        type="button"
                        onClick={() => setConfirm({ kind: 'cancel', panel: p })}
                        disabled={acting !== null}
                        aria-label={`إلغاء الدعوة المرسلة إلى ${p.email}`}
                        data-testid="sent-invitation-cancel"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-700 transition hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-50"
                      >
                        {busyRow && acting?.kind === 'cancel' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
                        إلغاء الدعوة
                      </button>
                    : null}
                  </div>
                : null}
              </li>
            )
          })}
        </ul>
      }

      {data && lastPage > 1 ?
        <nav className="flex items-center justify-center gap-3" aria-label="صفحات الدعوات">
          <button
            type="button"
            onClick={() => setPage((n) => Math.max(1, n - 1))}
            disabled={loading || currentPage <= 1}
            data-testid="sent-invitations-prev"
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-black text-deepBlue focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
            السابق
          </button>
          <span className="text-xs font-bold text-slate-600" aria-live="polite">
            صفحة {currentPage} من {lastPage}
          </span>
          <button
            type="button"
            onClick={() => setPage((n) => Math.min(lastPage, n + 1))}
            disabled={loading || currentPage >= lastPage}
            data-testid="sent-invitations-next"
            className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-black text-deepBlue focus:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40 disabled:opacity-40"
          >
            التالي
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
        </nav>
      : null}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'resend' ? 'إعادة إرسال الدعوة؟' : 'إلغاء الدعوة؟'}
        description={
          confirm?.kind === 'resend' ?
            'يصل المدرب رابط جديد صالح لمدة 72 ساعة، ويتوقف الرابط السابق عن العمل.'
          : 'يتوقف الرابط المُرسل عن العمل فورًا، ولن يُنشأ حساب منه. يمكنك دعوة المدرب من جديد بعد ذلك.'
        }
        confirmLabel={confirm?.kind === 'resend' ? 'إعادة الإرسال' : 'إلغاء الدعوة'}
        cancelLabel="تراجع"
        variant={confirm?.kind === 'resend' ? 'primary' : 'danger'}
        onConfirm={() => confirm && void act(confirm.kind, confirm.panel)}
        onCancel={() => setConfirm(null)}
      />
    </section>
  )
}
