import { useState } from 'react'
import axios from 'axios'
import { Copy, Link2, Loader2, Plus } from 'lucide-react'
import {
  createMaterialLink,
  type MaterialItem,
  type MaterialLink,
  type MaterialPlatform,
} from '@/api/marketingMaterialsApi'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { errorToast, successToast } from '@/lib/toast'
import { LINK_UNAVAILABLE_LABEL, linksAvailable } from './materialFormat'

type Props = {
  item: MaterialItem
  platforms: MaterialPlatform[]
  canManageLinks: boolean
  /** A link was created (or the existing one returned): the parent keeps the item in step. */
  onLinkSaved: (link: MaterialLink) => void
  /** The server said the item has no public registration page (422 NO_PUBLIC_REGISTRATION). */
  onNoPublicRegistration: () => void
}

type Row = { platform: string; label: string; link: MaterialLink | null }

/** One row per platform, in the server's order; a platform the meta does not name but a link carries still shows. */
function rowsOf(item: MaterialItem, platforms: MaterialPlatform[]): Row[] {
  const byPlatform = new Map(item.links.map((l) => [l.platform, l]))
  const rows: Row[] = platforms.map((p) => ({ platform: p.key, label: p.label, link: byPlatform.get(p.key) ?? null }))
  for (const l of item.links) {
    if (!rows.some((r) => r.platform === l.platform)) rows.push({ platform: l.platform, label: l.platform_label, link: l })
  }

  return rows
}

/** «روابط المنصات»: one stable registration link per platform, created once and copied as often as needed. */
export default function MaterialLinksSection({ item, platforms, canManageLinks, onLinkSaved, onNoPublicRegistration }: Props) {
  const [creating, setCreating] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ platform: string; message: string } | null>(null)
  const available = linksAvailable(item)
  const rows = rowsOf(item, platforms)

  async function create(row: Row) {
    setCreating(row.platform)
    setRowError(null)
    try {
      const { created, link } = await createMaterialLink(item.type, item.id, row.platform)
      onLinkSaved(link)
      successToast(created ? `تم إنشاء رابط ${link.platform_label || row.label}` : `رابط ${link.platform_label || row.label} موجود مسبقًا`)
    } catch (error) {
      const data = axios.isAxiosError(error) ? (error.response?.data as { code?: string; message?: string } | undefined) : undefined
      if (data?.code === 'NO_PUBLIC_REGISTRATION') {
        // the banner above says it once for every platform
        onNoPublicRegistration()
      } else {
        setRowError({ platform: row.platform, message: data?.message || 'تعذّر إنشاء الرابط. حاول مرة أخرى.' })
      }
    } finally {
      setCreating(null)
    }
  }

  async function copy(row: Row) {
    const url = row.link?.url
    if (!url) return
    if (await copyText(url)) successToast(`تم نسخ رابط ${row.label}`)
    else errorToast('تعذّر النسخ. انسخ الرابط يدويًا.')
  }

  return (
    <section aria-labelledby="material-links-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="material-links-heading" className="text-sm font-black text-deepBlue">روابط المنصات</h3>
        <p className="text-[11px] font-semibold text-slate-500">رابط ثابت لكل منصة يُحتسب به مصدر التسجيل.</p>
      </div>

      {!available ?
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600" data-testid="links-unavailable">
          {LINK_UNAVAILABLE_LABEL}
        </p>
      : null}

      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {rows.map((row) => {
          const url = row.link?.url ?? null
          const busy = creating === row.platform
          const error = rowError?.platform === row.platform ? rowError.message : null

          return (
            <li key={row.platform} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3" data-testid={`platform-row-${row.platform}`}>
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-customBlue/10 text-customBlue" aria-hidden>
                  <Link2 className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-deepBlue">{row.label}</p>
                  {url ?
                    <p className="break-all text-[11px] font-semibold text-slate-500" dir="ltr">{url}</p>
                  : <p className="text-[11px] font-semibold text-slate-500">{available ? 'لم يُنشأ الرابط بعد' : 'لا يوجد رابط'}</p>}
                  {error ?
                    <p role="alert" className="mt-1 text-[11px] font-bold text-accent-800">{error}</p>
                  : null}
                </div>
              </div>

              <div className="flex shrink-0 justify-end">
                {url ?
                  <button
                    type="button"
                    onClick={() => void copy(row)}
                    aria-label={`نسخ رابط ${row.label}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-customBlue/30 bg-customBlue/[0.08] px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-customBlue/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
                  >
                    <Copy className="size-3.5" aria-hidden />
                    نسخ الرابط
                  </button>
                : available && canManageLinks ?
                  <button
                    type="button"
                    onClick={() => void create(row)}
                    disabled={creating !== null}
                    aria-label={`إنشاء رابط ${row.label}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-deepBlue px-3 py-1.5 text-xs font-black text-white hover:bg-customBlue disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
                  >
                    {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
                    {busy ? 'جارٍ الإنشاء…' : 'إنشاء الرابط'}
                  </button>
                : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
