import { useEffect, useId, useState } from 'react'
import { Sparkles } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import { useModalGuard } from '@/components/ui/modalGuard'
import {
  addComment,
  approveReady,
  fetchActivity,
  fetchComments,
  requestVersionChanges,
  revisionAction,
  toContentError,
  type ActivityEntry,
  type ApproveReadySummary,
  type Comment,
  type Piece,
  type Revision,
  type Version,
} from '@/api/marketingContentApi'
import { errorToast, successToast } from '@/lib/toast'
import { PlatformMark, RevisionStatusChip, VersionStatusChip } from '../ContentBits'
import { formatAt, PLATFORM_ORDER } from '../contentDisplay'
import { ACTIVITY_LABELS, ALL_OWN_WORK_NOTE, approveSummaryText, OWN_WORK_NOTE, revisionIsOwnWork, versionIsOwnWork } from './cardModel'
import type { PieceDetail } from './usePieceDetail'
import AutoGrowTextarea from '../AutoGrowTextarea'
import ReadableText, { Linkified, READING_TEXT } from '../ReadableText'
import { cn } from '@/lib/utils'

/**
 * «المراجعة»: the status of every platform text, «اعتماد النسخ الجاهزة» (approves ONLY texts waiting for review that this reviewer
 * did not write — the answer says how many were approved, how many remain, and how many were left for another reviewer), a
 * required note for every «طلب تعديل» (per version and per revision), the comment thread and the activity log.
 */

function ChangesForm({ label, busy, onSubmit, onCancel }: { label: string; busy: boolean; onSubmit: (note: string) => void; onCancel: () => void }) {
  const uid = useId()
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  useModalGuard(`mkt-changes-${uid}`, { dirty: note.trim() !== '', busy })

  return (
    <form
      className="mt-2 space-y-2 rounded-xl bg-white p-3 ring-1 ring-ink-200"
      onSubmit={(e) => {
        e.preventDefault()
        if (note.trim().length < 2) {
          setError('اكتب ما المطلوب تعديله.')

          return
        }
        onSubmit(note.trim())
      }}
      noValidate
    >
      <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-n`}>
        {label}
        <AutoGrowTextarea
          id={`${uid}-n`}
          required
          aria-required="true"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${uid}-e` : undefined}
          value={note}
          maxLength={2000}
          onChange={(e) => setNote(e.target.value)}
          className="min-h-[80px] w-full rounded-xl border border-ink-200 px-3 py-2.5 text-[15px] font-medium leading-[1.8] text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200"
        />
      </label>
      {error && <p id={`${uid}-e`} className="text-[12px] font-bold text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <EmcButton size="sm" variant="ghost" onClick={onCancel} disabled={busy}>تراجع</EmcButton>
        <EmcButton size="sm" type="submit" variant="danger" loading={busy}>طلب التعديل</EmcButton>
      </div>
    </form>
  )
}

function OwnWorkNote({ text, testId }: { text: string; testId: string }) {
  return <p className="mt-1 text-[13px] font-bold text-ink-500" data-testid={testId}>{text}</p>
}

function VersionRow({ piece, version, detail, canReview }: { piece: Piece; version: Version; detail: PieceDetail; canReview?: boolean }) {
  const [asking, setAsking] = useState<'version' | number | null>(null)
  const pendingRevisions = version.revisions.filter((r) => r.status === 'pending')
  const canAsk = piece.can.requestChanges[version.platform] === true && version.status === 'pending'

  const askVersion = (note: string) =>
    void detail.run(`changes-${version.id}`, () => requestVersionChanges(version.id, note, version.lock_version), `طُلب تعديل نص ${version.platform_label}.`).then((p) => p && setAsking(null))
  const askRevision = (r: Revision, note: string) =>
    void detail.run(`rev-changes-${r.id}`, () => revisionAction(r.id, 'request-changes', r.lock_version, note), `طُلب تعديل مراجعة ${version.platform_label}.`).then((p) => p && setAsking(null))

  return (
    <li className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <PlatformMark platform={version.platform} muted={!version.is_active} decorative />
          <span className="text-[13px] font-black text-navy">{version.platform_label}</span>
          <VersionStatusChip status={version.status} />
          {!version.is_active && <span className="text-[12px] font-bold text-ink-400">غير مفعّلة</span>}
        </div>
        {canAsk && asking === null && (
          <EmcButton size="sm" variant="outline" onClick={() => setAsking('version')}>طلب تعديل</EmcButton>
        )}
      </div>
      {versionIsOwnWork(piece, version, canReview) && <OwnWorkNote text={OWN_WORK_NOTE} testId={`own-work-${version.platform}`} />}
      {version.status === 'changes' && version.changes_note && <p className="mt-2 max-w-[70ch] whitespace-pre-wrap text-[14px] font-bold leading-relaxed text-danger">ملاحظة التعديل: {version.changes_note}</p>}
      {asking === 'version' && (
        <ChangesForm label={`ما المطلوب تعديله في نص ${version.platform_label}؟`} busy={detail.busy === `changes-${version.id}`} onSubmit={askVersion} onCancel={() => setAsking(null)} />
      )}

      {pendingRevisions.map((r) => (
        <div key={r.id} className="mt-2 rounded-xl bg-ink-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-black text-ink-500">مراجعة للنص المنشور <RevisionStatusChip status={r.status} /></p>
            <div className="flex gap-2">
              {r.can.approve && (
                <EmcButton size="sm" variant="dark" loading={detail.busy === `rev-approve-${r.id}`} onClick={() => void detail.run(`rev-approve-${r.id}`, () => revisionAction(r.id, 'approve', r.lock_version), `اعتُمدت مراجعة ${version.platform_label}.`)}>
                  اعتماد المراجعة
                </EmcButton>
              )}
              {r.can.requestChanges && asking !== r.id && <EmcButton size="sm" variant="outline" onClick={() => setAsking(r.id)}>طلب تعديل</EmcButton>}
            </div>
          </div>
          {revisionIsOwnWork(piece, r, canReview) && <OwnWorkNote text={OWN_WORK_NOTE} testId={`own-work-revision-${r.id}`} />}
          <ReadableText text={r.text} className="mt-2" />
          {asking === r.id && (
            <ChangesForm label="ما المطلوب تعديله في هذه المراجعة؟" busy={detail.busy === `rev-changes-${r.id}`} onSubmit={(note) => askRevision(r, note)} onCancel={() => setAsking(null)} />
          )}
        </div>
      ))}
    </li>
  )
}

function Comments({ piece }: { piece: Piece }) {
  const uid = useId()
  // Shown oldest → newest; the server pages newest first, so page 1 is the latest ones and «تعليقات أقدم» goes back in time.
  const [list, setList] = useState<Comment[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [pages, setPages] = useState({ loaded: 0, last: 1 })
  const [olderBusy, setOlderBusy] = useState(false)
  const [olderError, setOlderError] = useState<string | null>(null)
  const [canComment, setCanComment] = useState(piece.can.comment)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  useModalGuard('mkt-comment', { dirty: body.trim() !== '', busy })

  useEffect(() => {
    const ctrl = new AbortController()
    fetchComments(piece.id, 1, ctrl.signal).then(
      (res) => {
        setList([...res.data].reverse())
        setPages({ loaded: 1, last: res.meta.last_page })
        setCanComment(res.meta.can_comment)
        setStatus('ready')
      },
      () => !ctrl.signal.aborted && setStatus('error'),
    )

    return () => ctrl.abort()
  }, [piece.id])

  const loadOlder = async () => {
    setOlderBusy(true)
    setOlderError(null)
    try {
      const res = await fetchComments(piece.id, pages.loaded + 1)
      setList((l) => {
        const have = new Set(l.map((c) => c.id))

        return [...[...res.data].reverse().filter((c) => !have.has(c.id)), ...l]
      })
      setPages({ loaded: pages.loaded + 1, last: res.meta.last_page })
    } catch (e) {
      setOlderError(toContentError(e).message)
    } finally {
      setOlderBusy(false)
    }
  }

  const send = async () => {
    if (!body.trim()) return
    setBusy(true)
    try {
      const c = await addComment(piece.id, body.trim())
      setList((l) => [...l, c])
      setBody('')
      successToast('أُضيف التعليق.')
    } catch (e) {
      errorToast(toContentError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-3">
      <h3 id={`${uid}-h`} className="text-base font-black text-navy">التعليقات</h3>
      {status === 'loading' && <p role="status" className="text-[13px] font-bold text-ink-400">جارٍ تحميل التعليقات…</p>}
      {status === 'error' && <p role="alert" className="text-[13px] font-bold text-danger">تعذّر تحميل التعليقات.</p>}
      {status === 'ready' && list.length === 0 && <p className="text-[13px] font-bold text-ink-400">لا تعليقات بعد{canComment ? '؛ اكتب أول تعليق.' : '.'}</p>}
      {status === 'ready' && pages.loaded < pages.last && (
        <div className="flex flex-wrap items-center gap-2">
          <EmcButton size="sm" variant="ghost" loading={olderBusy} onClick={() => void loadOlder()}>تعليقات أقدم</EmcButton>
          {olderError && <span role="alert" className="text-[12px] font-bold text-danger">{olderError}</span>}
        </div>
      )}
      <ul className="space-y-2">
        {list.map((c) => (
          <li key={c.id} className={c.mine ? 'rounded-xl bg-brand-50 p-3' : 'rounded-xl bg-ink-50 p-3'}>
            <p className="text-[13px] font-black text-ink-500">{c.user?.name ?? 'مستخدم'} · <span className="font-bold text-ink-500">{formatAt(c.created_at)}</span></p>
            <p className={cn(READING_TEXT, 'mt-1 whitespace-pre-wrap break-words')}><Linkified text={c.body} /></p>
          </li>
        ))}
      </ul>
      {canComment && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
          <label htmlFor={`${uid}-c`} className="sr-only">تعليق جديد</label>
          <AutoGrowTextarea id={`${uid}-c`} value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} placeholder="اكتب تعليقك" className="min-h-[72px] w-full rounded-xl border border-ink-200 px-3 py-2.5 text-[15px] font-medium leading-[1.8] text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200" />
          <div className="flex justify-end">
            <EmcButton size="sm" type="submit" variant="dark" loading={busy} disabled={!body.trim()}>إضافة التعليق</EmcButton>
          </div>
        </form>
      )}
    </section>
  )
}

function Activity({ piece }: { piece: Piece }) {
  const uid = useId()
  const [list, setList] = useState<ActivityEntry[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // Re-read after every write of the piece (its lock_version moves), so the log shows what was just done.
  const stamp = `${piece.id}:${piece.lock_version}:${piece.updated_at ?? ''}`

  useEffect(() => {
    const ctrl = new AbortController()
    fetchActivity(piece.id, 1, ctrl.signal).then(
      (res) => {
        setList(res.data)
        setStatus('ready')
      },
      () => !ctrl.signal.aborted && setStatus('error'),
    )

    return () => ctrl.abort()
  }, [piece.id, stamp])

  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-3">
      <h3 id={`${uid}-h`} className="text-base font-black text-navy">سجل النشاط</h3>
      {status === 'loading' && <p role="status" className="text-[13px] font-bold text-ink-400">جارٍ تحميل السجل…</p>}
      {status === 'error' && <p role="alert" className="text-[13px] font-bold text-danger">تعذّر تحميل سجل النشاط.</p>}
      {status === 'ready' && list.length === 0 && <p className="text-[13px] font-bold text-ink-400">لا نشاط مسجّل بعد.</p>}
      <ol className="space-y-1.5">
        {list.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink-100 pb-1.5 text-[13px]">
            <span className="font-bold text-navy">
              {ACTIVITY_LABELS[a.action] ?? a.action}{a.user ? ` · ${a.user.name}` : ''}
              {/* The saved text came from «استخدام الاقتراح» (provenance recorded by the server): the reviewer can see it. */}
              {a.details.ai_assisted === true && (
                <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 align-middle text-[11px] font-black text-brand-700 ring-1 ring-brand-200" data-testid="activity-ai-assisted">
                  <Sparkles size={12} aria-hidden="true" />
                  بمساعدة مساعد المحتوى
                </span>
              )}
            </span>
            <span className="text-[12px] text-ink-500">{formatAt(a.created_at)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function ReviewTab({ piece, detail, canReview }: { piece: Piece; detail: PieceDetail; canReview?: boolean }) {
  const [summary, setSummary] = useState<ApproveReadySummary | null>(null)
  // a reviewer without «اعتماد النسخ الجاهزة» while texts wait for review: every one of them is their own work
  const allOwn =
    !piece.can.approve && piece.stage !== 'cancelled'
    && piece.versions.some((v) => versionIsOwnWork(piece, v, canReview) || v.revisions.some((r) => revisionIsOwnWork(piece, r, canReview)))
  const approving = detail.busy === 'approve-ready'
  const versions = [...piece.versions].sort((a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform))

  // Through the card's single write path: shared busy state (the window refuses to close meanwhile), stale handling, toast.
  const approve = () =>
    void detail.run(
      'approve-ready',
      async () => {
        const res = await approveReady(piece.id, piece.lock_version)
        setSummary(res.summary)

        return res.piece
      },
      'اعتُمدت النصوص الجاهزة.',
    )

  return (
    <div className="space-y-6">
      <section aria-label="حالة نصوص المنصات" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-black text-navy">نصوص المنصات</h3>
          {piece.can.approve && (
            <EmcButton variant="dark" loading={approving} onClick={approve}>اعتماد النسخ الجاهزة</EmcButton>
          )}
        </div>
        {piece.can.approve && <p className="max-w-[70ch] text-[13px] font-bold text-ink-500">يعتمد النصوص المرسلة للمراجعة فقط؛ المسودات لا تُعتمد، وما شاركتَ في كتابته يبقى لمراجع آخر.</p>}
        {allOwn && <p className="rounded-xl bg-ink-50 px-3 py-2 text-[12px] font-bold text-ink-500" data-testid="own-work-all">{ALL_OWN_WORK_NOTE}</p>}
        <div role="status" aria-live="polite">
          {summary && <p className="rounded-xl bg-success/10 px-3 py-2 text-[13px] font-bold text-success">{approveSummaryText(summary)}</p>}
        </div>
        {versions.length === 0 ?
          <p className="text-[13px] font-bold text-ink-400">لا منصات لهذه القطعة بعد.</p>
        : <ul className="space-y-2">{versions.map((v) => <VersionRow key={v.id} piece={piece} version={v} detail={detail} canReview={canReview} />)}</ul>}
      </section>
      <Comments piece={piece} />
      <Activity piece={piece} />
    </div>
  )
}
