import { useEffect, useState } from 'react'
import axios from 'axios'
import { Copy, Link2, Loader2, Plus, Power, PowerOff, RotateCcw } from 'lucide-react'
import {
  createMaterialLink,
  fetchMaterialLinks,
  setMaterialLinkActive,
  type MaterialItem,
  type MaterialLink,
  type MaterialLinksResponse,
  type MaterialPlatform,
} from '@/api/marketingMaterialsApi'
import type { ResultsBlock } from '@/api/marketingResultsApi'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { countLabel, meccaNlAt, NOUNS } from '@/components/marketingContent/contentDisplay'
import { PlatformMark } from '@/components/marketingContent/ContentBits'
import { PLATFORMS } from '@/api/marketingContentApi'
import { errorToast, successToast } from '@/lib/toast'
import { formatEnglishCount } from '@/utils/formatEnglishNumber'
import { formatRate, LINK_UNAVAILABLE_LABEL, linksAvailable } from './materialFormat'

type Props = {
  item: MaterialItem
  platforms: MaterialPlatform[]
  /** From the item's abilities until the links list answers with its own `can`. */
  canManageLinks: boolean
  canActivateLinks: boolean
  /** The detail is loaded (the list's row alone never offers actions). */
  ready: boolean
  /** A link was created, activated or deactivated: the parent keeps the item in step. */
  onLinkSaved: (link: MaterialLink) => void
  /** The server said the item has no public registration page (422 NO_PUBLIC_REGISTRATION). */
  onNoPublicRegistration: () => void
}

type Row = { platform: string; label: string; link: MaterialLink | null }
type ListLoad = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: MaterialLinksResponse }

const hasLink = (l: MaterialLink | null | undefined): l is MaterialLink => Boolean(l && (l.exists ?? Boolean(l.code)) && l.url)

/** One row per platform, in the server's order; a platform the meta does not name but a link carries still shows. */
function rowsOf(links: MaterialLink[], platforms: MaterialPlatform[]): Row[] {
  const byPlatform = new Map(links.map((l) => [l.platform, l]))
  const rows: Row[] = platforms.map((p) => ({ platform: p.key, label: p.label, link: byPlatform.get(p.key) ?? null }))
  for (const l of links) {
    if (!rows.some((r) => r.platform === l.platform)) rows.push({ platform: l.platform, label: l.platform_label, link: l })
  }

  return rows
}

function errorMessage(error: unknown, fallback: string): { code: string | null; message: string } {
  const data = axios.isAxiosError(error) ? (error.response?.data as { code?: string; message?: string } | undefined) : undefined
  const status = axios.isAxiosError(error) ? error.response?.status : undefined
  const code = data?.code ?? null
  if (code === 'LINKS_ACTIVATE_FORBIDDEN') return { code, message: 'تفعيل الروابط وإيقافها لمدير الإعلام والتسويق فقط.' }
  if (code === 'LINKS_MANAGE_FORBIDDEN') return { code, message: 'لا تملك صلاحية إنشاء روابط المنصات.' }
  if (code === 'LINK_NOT_FOUND') return { code, message: 'لا يوجد رابط لهذه المنصة بعد.' }
  if (status === 403 && !data?.message) return { code, message: 'لا تملك صلاحية هذا الإجراء.' }

  return { code, message: data?.message || fallback }
}

const chip = 'inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-black'

/** «روابط المنصات»: one stable registration link per platform, its state, and (for those allowed) what came through it. */
export default function MaterialLinksSection({ item, platforms, canManageLinks, canActivateLinks, ready, onLinkSaved, onNoPublicRegistration }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ platform: string; message: string } | null>(null)
  const [confirmOff, setConfirmOff] = useState<Row | null>(null)
  const [list, setList] = useState<ListLoad>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!ready) return
    let alive = true
    fetchMaterialLinks(item.type, item.id).then(
      (data) => alive && setList({ status: 'ready', data }),
      () => alive && setList({ status: 'error' }),
    )

    return () => {
      alive = false
    }
  }, [ready, item.type, item.id, attempt])

  const fresh = list.status === 'ready' ? list.data : null
  // The list's own rows win for the state and counts; the item's rows (kept in step on every change) stand in until it answers.
  const merged: MaterialLink[] = (() => {
    const base = fresh?.links ?? []
    const out = item.links.map((l) => {
      const f = base.find((x) => x.platform === l.platform)
      // the list's row wins (state, deactivation, counts); the item's row only fills what an older list answer lacks
      return f ? { ...l, ...f } : l
    })
    for (const f of base) if (!out.some((l) => l.platform === f.platform)) out.push(f)

    return out
  })()
  const rows = rowsOf(merged, platforms)
  const available = linksAvailable(item)
  const mayCreate = ready && (fresh?.can ? fresh.can.manageLinks : canManageLinks)
  const mayActivate = ready && (fresh?.can ? fresh.can.activateLinks : canActivateLinks)

  function save(link: MaterialLink) {
    onLinkSaved(link)
    setList((s) => (s.status === 'ready' ? { status: 'ready', data: { ...s.data, links: s.data.links.map((l) => (l.platform === link.platform ? { ...l, ...link, registrations: l.registrations, attendees: l.attendees, attendance_rate: l.attendance_rate } : l)) } } : s))
  }

  async function create(row: Row) {
    setBusy(row.platform)
    setRowError(null)
    try {
      const { created, link } = await createMaterialLink(item.type, item.id, row.platform)
      save(link)
      successToast(created ? `تم إنشاء رابط ${link.platform_label || row.label}` : `رابط ${link.platform_label || row.label} موجود مسبقًا`)
    } catch (error) {
      const { code, message } = errorMessage(error, 'تعذّر إنشاء الرابط. حاول مرة أخرى.')
      // the banner above says it once for every platform
      if (code === 'NO_PUBLIC_REGISTRATION') onNoPublicRegistration()
      else setRowError({ platform: row.platform, message })
    } finally {
      setBusy(null)
    }
  }

  async function setActive(row: Row, active: boolean) {
    setConfirmOff(null)
    setBusy(row.platform)
    setRowError(null)
    try {
      const { link } = await setMaterialLinkActive(item.type, item.id, row.platform, active)
      save(link)
      successToast(active ? `تم تفعيل رابط ${row.label}` : `تم إيقاف رابط ${row.label}`)
    } catch (error) {
      setRowError({ platform: row.platform, message: errorMessage(error, active ? 'تعذّر تفعيل الرابط. حاول مرة أخرى.' : 'تعذّر إيقاف الرابط. حاول مرة أخرى.').message })
    } finally {
      setBusy(null)
    }
  }

  async function copy(row: Row) {
    const url = row.link?.url
    if (!url) return
    if (await copyText(url)) successToast(`تم نسخ رابط ${row.label}`)
    else errorToast('تعذّر النسخ. انسخ الرابط يدويًا.')
  }

  const days = fresh?.attributionWindowDays ?? 30

  return (
    <section aria-labelledby="material-links-heading" className="space-y-3">
      <div className="space-y-1.5">
        <h3 id="material-links-heading" className="text-[15px] font-black text-deepBlue">روابط التسجيل حسب المنصة</h3>
        <p className="max-w-[70ch] text-[13px] font-semibold leading-relaxed text-ink-600">
          «رابط التسجيل للمنصة» ثابت تشترك فيه كل منشوراتها. يُحتسب للتسجيل أول رابط يفتحه الزائر خلال {countLabel(days, NOUNS.day, 'acc')}. أما «رابط المنشور» فيسجّله المسؤول في بطاقة المحتوى بعد النشر.
        </p>
      </div>

      {!available ?
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-[13px] font-bold text-ink-600" data-testid="links-unavailable">
          {LINK_UNAVAILABLE_LABEL}
        </p>
      : null}

      {ready && list.status === 'loading' ?
        <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink-600" role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          جارٍ تحميل حالة الروابط ونتائجها…
        </p>
      : null}
      {list.status === 'error' ?
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent-50 px-3 py-2">
          <p className="text-[13px] font-bold text-accent-800">تعذّر تحميل حالة الروابط ونتائجها.</p>
          <button
            type="button"
            onClick={() => {
              setList({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-accent-200 bg-white px-3 py-1 text-xs font-black text-deepBlue hover:bg-accent-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
          >
            <RotateCcw className="size-3" aria-hidden />
            إعادة المحاولة
          </button>
        </div>
      : null}

      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {rows.map((row) => {
          const link = hasLink(row.link) ? row.link : null
          const inactive = link?.active === false
          const rowBusy = busy === row.platform
          const error = rowError?.platform === row.platform ? rowError.message : null

          return (
            <li key={row.platform} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:gap-3" data-testid={`platform-row-${row.platform}`}>
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                {(PLATFORMS as readonly string[]).includes(row.platform) ?
                  <PlatformMark platform={row.platform} decorative className="mt-0.5 size-8 rounded-xl" />
                : <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-customBlue/10 text-customBlue" aria-hidden>
                    <Link2 className="size-4" />
                  </span>
                }
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-black text-deepBlue">{row.label}</span>
                    {link ?
                      inactive ?
                        <span className={`${chip} border-accent-200 bg-accent-50 text-accent-800`}>موقوف</span>
                      : <span className="emc-chip-success shrink-0 px-2 py-0.5 text-[11px]">مفعّل</span>
                    : null}
                    {link?.code ?
                      <span className="text-[12px] font-bold text-ink-600">
                        الرمز: <span className="font-latin" dir="ltr">{link.code}</span>
                      </span>
                    : null}
                  </p>
                  {link ?
                    <p className={`break-all font-latin text-[13px] font-semibold ${inactive ? 'text-ink-500 line-through decoration-slate-300' : 'text-ink-700'}`} dir="ltr">
                      {link.url}
                    </p>
                  : <p className="text-[13px] font-semibold text-ink-600">{available ? 'لم يُنشأ الرابط بعد' : 'لا يوجد رابط'}</p>}
                  {inactive ?
                    <p className="max-w-[70ch] text-[13px] font-bold leading-relaxed text-accent-800" data-testid={`link-inactive-note-${row.platform}`}>
                      {link?.deactivated_at ? `أُوقف ${meccaNlAt(link.deactivated_at)}` : 'أُوقف'}
                      {link?.deactivated_by ? ` بواسطة ${link.deactivated_by.name}` : ''}. ما زال يفتح الصفحة، لكن التسجيلات الجديدة عبره تُحسب «الرابط العام».
                    </p>
                  : null}
                  {link && link.registrations !== null && link.registrations !== undefined ?
                    <p className="text-[13px] font-bold text-ink-700" data-testid={`link-counts-${row.platform}`}>
                      المسجلون <span className="tabular-nums" dir="ltr">{formatEnglishCount(link.registrations)}</span>
                      {' · '}الحاضرون <span className="tabular-nums" dir="ltr">{formatEnglishCount(link.attendees ?? 0)}</span>
                      {' · '}نسبة الحضور <span className="tabular-nums" dir="ltr">{formatRate(link.attendance_rate)}</span>
                    </p>
                  : null}
                  {error ?
                    <p role="alert" className="text-[13px] font-bold text-accent-800">{error}</p>
                  : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                {link && !inactive ?
                  <button
                    type="button"
                    onClick={() => void copy(row)}
                    aria-label={`نسخ رابط ${row.label}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-customBlue/30 bg-customBlue/[0.08] px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-customBlue/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
                  >
                    <Copy className="size-3.5" aria-hidden />
                    نسخ الرابط
                  </button>
                : null}
                {link && mayActivate ?
                  <button
                    type="button"
                    onClick={() => (inactive ? void setActive(row, true) : setConfirmOff(row))}
                    disabled={busy !== null}
                    aria-label={inactive ? `تفعيل رابط ${row.label}` : `إيقاف رابط ${row.label}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
                  >
                    {rowBusy ?
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    : inactive ?
                      <Power className="size-3.5" aria-hidden />
                    : <PowerOff className="size-3.5" aria-hidden />}
                    {inactive ? 'تفعيل' : 'إيقاف'}
                  </button>
                : null}
                {!link && available && mayCreate ?
                  <button
                    type="button"
                    onClick={() => void create(row)}
                    disabled={busy !== null}
                    aria-label={`إنشاء رابط ${row.label}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-deepBlue px-3 py-1.5 text-xs font-black text-white hover:bg-customBlue disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
                  >
                    {rowBusy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
                    {rowBusy ? 'جارٍ الإنشاء…' : 'إنشاء الرابط'}
                  </button>
                : null}
              </div>
            </li>
          )
        })}
      </ul>

      {fresh?.results ? <OtherSources results={fresh.results} /> : null}

      <ConfirmDialog
        open={confirmOff !== null}
        title={confirmOff ? `إيقاف رابط ${confirmOff.label}؟` : 'إيقاف الرابط؟'}
        description="سيبقى الرابط يفتح صفحة البرنامج، لكن التسجيلات الجديدة عبره تُحسب «الرابط العام». التسجيلات السابقة تبقى لمنصتها، ويمكنك تفعيله لاحقًا."
        confirmLabel="إيقاف الرابط"
        cancelLabel="إلغاء"
        variant="danger"
        onConfirm={() => confirmOff && void setActive(confirmOff, false)}
        onCancel={() => setConfirmOff(null)}
      />
    </section>
  )
}

/** Under the platform rows: what did not come through a platform link («الرابط العام», «غير معروف») and the program's totals. */
function OtherSources({ results }: { results: ResultsBlock }) {
  const others = results.rows.filter((r) => r.kind !== 'platform')

  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] font-bold text-ink-700" data-testid="links-other-sources">
      {others.map((r) => (
        <div key={r.source} className="flex gap-1">
          <dt>{r.label}:</dt>
          <dd className="tabular-nums" dir="ltr">{formatEnglishCount(r.registrations)}</dd>
        </div>
      ))}
      <div className="flex gap-1 text-deepBlue">
        <dt>كل المسجلين:</dt>
        <dd className="tabular-nums" dir="ltr">{formatEnglishCount(results.totals.registrations)}</dd>
      </div>
      <div className="flex gap-1 text-deepBlue">
        <dt>الحاضرون:</dt>
        <dd className="tabular-nums" dir="ltr">
          {formatEnglishCount(results.totals.attendees)} ({formatRate(results.totals.attendanceRate)})
        </dd>
      </div>
    </dl>
  )
}
