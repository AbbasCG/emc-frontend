import { useId, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import EmcDateTimePicker from '@/components/ui/EmcDateTimePicker'
import { useModalGuard } from '@/components/ui/modalGuard'
import {
  localInputToUtcIso,
  logPublication,
  nowUtcIso,
  POST_URL_HOSTS,
  postUrlHint,
  scheduleVersion,
  utcIsoToLocalInput,
  type Piece,
  type Version,
} from '@/api/marketingContentApi'
import { dualClock } from '../contentDisplay'
import { groupedReasons } from './cardModel'
import type { PieceDetail } from './usePieceDetail'

/**
 * Scheduling and publish logging of ONE platform version.
 *
 *  - The planned publish time is picked in the viewer's own zone, shown back in that zone and in Mecca time, and sent as ISO UTC.
 *  - A publication is logged with the post URL (a per-platform hint while typing; the server decides) and the actual time; «الآن»
 *    fills the current instant. Publications are an insert-only log; a row migrated from the old board without a link says so.
 *  - Everything is enabled strictly from `can.schedule[platform]` / `can.logPublish[platform]`; a piece on hold shows why.
 */

function Clock({ iso }: { iso: string | null }) {
  const c = dualClock(iso)
  if (!c.local) return <span className="text-ink-300">لم يُحدَّد</span>

  return (
    <span>
      <span className="font-black text-navy">{c.local}</span> <span className="text-ink-400">(بتوقيت جهازك)</span>
      {c.mecca && (
        <span className="block text-[12px] text-ink-500">
          {c.mecca} <span className="text-ink-400">(بتوقيت مكة)</span>
        </span>
      )}
    </span>
  )
}

/** Why a held piece cannot be scheduled or logged, in one line (shown once, in the schedule panel, not again under publishing). */
function HoldNote({ piece }: { piece: Piece }) {
  if (!piece.on_hold) return null
  const reasons = groupedReasons(piece.on_hold_reasons.map((r) => r.label))

  return (
    <p role="note" className="max-w-[70ch] rounded-xl bg-accent-50 px-3 py-2 text-[14px] font-bold leading-relaxed text-accent-900">
      القطعة معلّقة، فلا تُجدوَل ولا يُسجَّل نشرها حتى يزول السبب{reasons ? `: ${reasons}` : '.'}
    </p>
  )
}

export function SchedulePanel({ piece, version, detail }: { piece: Piece; version: Version; detail: PieceDetail }) {
  const can = piece.can.schedule[version.platform] === true
  const [value, setValue] = useState(() => utcIsoToLocalInput(version.planned_publish_at))
  const [seen, setSeen] = useState(version.planned_publish_at)
  if (seen !== version.planned_publish_at) {
    setSeen(version.planned_publish_at)
    setValue(utcIsoToLocalInput(version.planned_publish_at))
  }
  const iso = value ? localInputToUtcIso(value) : null
  const dirty = value !== utcIsoToLocalInput(version.planned_publish_at)
  const busy = detail.busy === `schedule-${version.id}`
  useModalGuard(`mkt-schedule-${version.id}`, { dirty: can && dirty, busy })
  if (version.status !== 'approved' && !version.planned_publish_at) return null

  const save = () => {
    if (!iso) return
    void detail.run(`schedule-${version.id}`, () => scheduleVersion(version.id, iso, version.lock_version), `حُدِّد موعد نشر ${version.platform_label}.`)
  }

  return (
    <section aria-label={`موعد نشر ${version.platform_label}`} className="space-y-2 rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-200">
      <h4 className="text-[13px] font-black text-navy">موعد النشر المخطط</h4>
      <p className="text-[13px] font-bold"><Clock iso={version.planned_publish_at} /></p>
      <HoldNote piece={piece} />
      {can && version.status === 'approved' && (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <EmcDateTimePicker label="موعد جديد (بتوقيت جهازك)" value={value} onChange={setValue} showDatePresets={false} />
          <EmcButton variant="dark" disabled={!dirty || !iso} loading={busy} onClick={save}>
            {version.planned_publish_at ? 'تغيير موعد النشر' : 'تحديد موعد النشر'}
          </EmcButton>
          {iso && dirty && (
            <p className="text-[12px] font-bold text-ink-500 sm:col-span-2">
              سيُحفظ: <Clock iso={iso} />
            </p>
          )}
        </div>
      )}
    </section>
  )
}

const HINTS: Record<ReturnType<typeof postUrlHint>, string | null> = {
  empty: null,
  ok: null,
  not_https: 'الرابط يجب أن يبدأ بـ https://',
  invalid: 'الرابط غير صالح.',
  wrong_platform: 'يبدو أن الرابط لا يتبع هذه المنصة.',
}

export function PublishPanel({ piece, version, detail }: { piece: Piece; version: Version; detail: PieceDetail }) {
  const uid = useId()
  const can = piece.can.logPublish[version.platform] === true
  const [url, setUrl] = useState('')
  const [at, setAt] = useState('')
  const [nowIso, setNowIso] = useState<string | null>(null)
  const [revisionId, setRevisionId] = useState<number | ''>('')
  const busy = detail.busy === `publish-${version.id}`
  useModalGuard(`mkt-publish-${version.id}`, { dirty: can && (url.trim() !== '' || at !== ''), busy })
  // Approved revisions not yet logged as published: each one is a re-publication of the platform text.
  const logged = new Set(version.publications.map((p) => p.revision_id).filter((x): x is number => x !== null))
  const republishable = version.revisions.filter((r) => r.status === 'approved' && !logged.has(r.id))
  const showForm = can && (version.status === 'approved' || (version.status === 'published' && republishable.length > 0))
  if (!showForm && version.publications.length === 0) return null

  const hint = HINTS[postUrlHint(url, version.platform)]
  const publishedAt = nowIso ?? (at ? localInputToUtcIso(at) : null)

  const submit = async () => {
    if (!url.trim() || !publishedAt) return
    const fresh = await detail.run(
      `publish-${version.id}`,
      () => logPublication(version.id, { post_url: url.trim(), published_at: publishedAt, revision_id: revisionId === '' ? null : revisionId }, version.lock_version),
      `سُجّل نشر ${version.platform_label}.`,
    )
    if (fresh) {
      setUrl('')
      setAt('')
      setNowIso(null)
      setRevisionId('')
    }
  }

  return (
    <section aria-label={`نشر ${version.platform_label}`} className="space-y-3 rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-100">
      <h4 className="text-[13px] font-black text-navy">بعد النشر اليدوي</h4>
      {showForm && <p className="max-w-[70ch] text-[13px] font-bold text-ink-500">«رابط المنشور» هو عنوان المنشور نفسه على {version.platform_label} بعد نشره، وليس رابط التسجيل.</p>}
      {showForm && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
          noValidate
        >
          <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-url`}>
            رابط المنشور
            <input
              id={`${uid}-url`}
              type="url"
              dir="ltr"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={`https://${POST_URL_HOSTS[version.platform][0]}/…`}
              aria-describedby={`${uid}-url-hint`}
              className="min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-left font-latin text-sm text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
            <span id={`${uid}-url-hint`} className={hint ? 'text-[12px] font-bold text-danger' : 'text-[12px] font-bold text-ink-400'}>
              {hint ?? `روابط ${version.platform_label} المقبولة: ${POST_URL_HOSTS[version.platform].join('، ')}`}
            </span>
          </label>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            {nowIso ?
              <p className="text-[13px] font-bold text-navy">
                وقت النشر الفعلي: <Clock iso={nowIso} />
              </p>
            : <EmcDateTimePicker label="وقت النشر الفعلي (بتوقيت جهازك)" value={at} onChange={setAt} showDatePresets={false} />}
            {nowIso ?
              <EmcButton variant="ghost" size="sm" onClick={() => setNowIso(null)}>اختيار وقت آخر</EmcButton>
            : <EmcButton variant="secondary" size="sm" onClick={() => setNowIso(nowUtcIso())}>الآن</EmcButton>}
          </div>
          {republishable.length > 0 && (
            <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-rev`}>
              {version.status === 'published' ? 'إعادة نشر مراجعة معتمدة' : 'المراجعة المنشورة (اختياري)'}
              <select
                id={`${uid}-rev`}
                value={revisionId}
                onChange={(e) => setRevisionId(e.target.value ? Number(e.target.value) : '')}
                className="min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-bold text-navy"
              >
                {version.status !== 'published' && <option value="">النص المعتمد للنسخة</option>}
                {version.status === 'published' && <option value="">اختر المراجعة</option>}
                {republishable.map((r) => <option key={r.id} value={r.id}>مراجعة اعتُمدت {r.reviewed_at ? dualClock(r.reviewed_at).local : ''}</option>)}
              </select>
            </label>
          )}
          <div className="flex justify-end">
            <EmcButton
              type="submit"
              variant="dark"
              loading={busy}
              disabled={!url.trim() || !publishedAt || (version.status === 'published' && revisionId === '')}
            >
              تسجيل النشر
            </EmcButton>
          </div>
        </form>
      )}

      {version.publications.length > 0 && (
        <div>
          <h5 className="text-[12px] font-black text-ink-500">سجل النشر</h5>
          <ul className="mt-1.5 space-y-1.5">
            {[...version.publications]
              .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''))
              .map((p) => (
                <li key={p.id} className="rounded-xl bg-white px-3 py-2 text-[13px] ring-1 ring-ink-100">
                  {p.migrated_without_link || !p.post_url ?
                    <span className="font-bold text-ink-500">مرحّل بلا رابط</span>
                  : <a href={p.post_url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 break-all font-latin font-bold text-brand-600 underline emc-focus-ring">
                      {p.post_url}
                      <ExternalLink size={12} aria-hidden="true" />
                      <span className="sr-only">(يفتح في نافذة جديدة)</span>
                    </a>
                  }
                  <p className="mt-0.5 text-[12px] text-ink-500">
                    <Clock iso={p.published_at} />
                    {p.published_by && <> · سجّله {p.published_by.name}</>}
                    {p.revision_id !== null && <> · إعادة نشر لمراجعة</>}
                  </p>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  )
}
