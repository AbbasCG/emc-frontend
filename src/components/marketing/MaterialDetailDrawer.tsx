import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import axios from 'axios'
import { CalendarDays, ClipboardList, ExternalLink, Loader2, RotateCcw, X } from 'lucide-react'
import {
  fetchMaterial,
  NO_ABILITIES,
  type MaterialAbilities,
  type MaterialItem,
  type MaterialLink,
  type MaterialPlatform,
  type MaterialType,
} from '@/api/marketingMaterialsApi'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import RegistrationSourceReport from './RegistrationSourceReport'
import MaterialImageSection from './MaterialImageSection'
import MaterialLinksSection from './MaterialLinksSection'
import MaterialPresenterSection from './MaterialPresenterSection'
import { materialDateLabel, registrationTone, TYPE_LABEL } from './materialFormat'

type Props = {
  target: { type: MaterialType; id: number }
  /** The row the list already holds (shown at once while the fresh detail loads). */
  initial: MaterialItem | null
  /** From the list's meta, until the detail answers with its own. */
  fallbackPlatforms: MaterialPlatform[]
  fallbackAbilities: MaterialAbilities | null
  onClose: () => void
  /** The item changed here (image, links): the list keeps the same row in step. */
  onItemChange: (item: MaterialItem) => void
}

type Load = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string }

const FALLBACK_PLATFORMS: MaterialPlatform[] = [
  { key: 'whatsapp', label: 'واتساب' },
  { key: 'instagram', label: 'إنستغرام' },
  { key: 'telegram', label: 'تيليجرام' },
  { key: 'linkedin', label: 'لينكدإن' },
  { key: 'tiktok', label: 'تيك توك' },
]

/** One item of «مواد النشر والروابط»: presenter, cover, platform links, and the registration-source report for those allowed. */
export default function MaterialDetailDrawer({ target, initial, fallbackPlatforms, fallbackAbilities, onClose, onItemChange }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [item, setItem] = useState<MaterialItem | null>(initial)
  const [platforms, setPlatforms] = useState<MaterialPlatform[]>(fallbackPlatforms)
  const [abilities, setAbilities] = useState<MaterialAbilities | null>(fallbackAbilities)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useFocusTrap(panelRef, { active: true, onEscape: onClose })

  useEffect(() => {
    let alive = true
    fetchMaterial(target.type, target.id).then(
      (res) => {
        if (!alive) return
        setItem(res.data)
        if (res.meta.platforms.length > 0) setPlatforms(res.meta.platforms)
        setAbilities(res.meta.abilities)
        setLoad({ status: 'ready' })
      },
      (error: unknown) => {
        if (!alive) return
        const status = axios.isAxiosError(error) ? error.response?.status : undefined
        setLoad({
          status: 'error',
          message:
            status === 404 ? 'العنصر غير موجود أو حُذف.'
            : status === 403 ? 'لا تملك صلاحية عرض هذا العنصر.'
            : 'تعذّر تحميل تفاصيل العنصر.',
        })
      },
    )

    return () => {
      alive = false
    }
  }, [target.type, target.id, attempt])

  // the page behind stays put while the panel is open
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  function change(next: MaterialItem) {
    setItem(next)
    onItemChange(next)
  }

  function saveLink(link: MaterialLink) {
    if (!item) return
    const links = item.links.some((l) => l.platform === link.platform)
      ? item.links.map((l) => (l.platform === link.platform ? link : l))
      : [...item.links, link]
    change({ ...item, links })
  }

  function markNoPublicRegistration() {
    if (!item) return
    change({ ...item, registration: { state: 'none', label: item.registration?.label || 'لا يوجد تسجيل عام' } })
  }

  function retry() {
    setLoad({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  const can = abilities ?? NO_ABILITIES
  const headingId = 'material-detail-heading'
  const shownPlatforms = platforms.length > 0 ? platforms : FALLBACK_PLATFORMS

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-detail-ink/40" onClick={onClose} data-testid="material-drawer-backdrop">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-detail-canvas shadow-2xl outline-none"
      >
        <header className="flex items-start gap-3 border-b border-detail-rule bg-white px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            {item ?
              <span className="inline-flex rounded-full bg-customBlue/10 px-2.5 py-0.5 text-[11px] font-black text-customBlue">
                {TYPE_LABEL[item.type] ?? item.type_label}
              </span>
            : null}
            <h2 id={headingId} className="mt-1.5 break-words text-lg font-black leading-snug text-deepBlue">
              {item?.title ?? 'تفاصيل المادة'}
            </h2>
            {item ?
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="size-3.5 text-customBlue" aria-hidden />
                  {materialDateLabel(item.date)}
                </span>
                <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-black ${registrationTone(item.registration?.state ?? 'none')}`}>
                  {item.registration?.label || 'لا يوجد تسجيل عام'}
                </span>
              </div>
            : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-deepBlue focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
          >
            <X className="size-5" aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
          {load.status === 'error' ?
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-200 bg-accent-50 px-4 py-3">
              <p className="text-sm font-bold text-accent-800">{load.message}</p>
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center gap-1.5 rounded-xl border border-accent-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-accent-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                إعادة المحاولة
              </button>
            </div>
          : null}

          {!item ?
            load.status === 'loading' ?
              <div className="flex items-center justify-center gap-2 py-16 text-sm font-bold text-slate-500" role="status">
                <Loader2 className="size-5 animate-spin text-customBlue" aria-hidden />
                جارٍ تحميل التفاصيل…
              </div>
            : null
          : <div key={item.key} className="space-y-6">
              {load.status === 'loading' ?
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500" role="status">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  جارٍ تحديث التفاصيل…
                </p>
              : null}

              <nav aria-label="روابط العنصر" className="flex flex-wrap gap-2">
                {item.public_url ?
                  <a
                    href={item.public_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    الصفحة العامة
                  </a>
                : null}
                {item.workshop_request_id ?
                  <Link
                    to={`/dashboard/admin/workshop-requests/${item.workshop_request_id}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-deepBlue hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-customBlue"
                  >
                    <ClipboardList className="size-3.5" aria-hidden />
                    طلب الورشة
                  </Link>
                : null}
              </nav>

              <MaterialPresenterSection item={item} />
              <MaterialImageSection item={item} canManageImages={can.manage_images && load.status === 'ready'} onUploaded={change} />
              <MaterialLinksSection
                item={item}
                platforms={shownPlatforms}
                canManageLinks={can.manage_links && load.status === 'ready'}
                onLinkSaved={saveLink}
                onNoPublicRegistration={markNoPublicRegistration}
              />
              {can.view_registration_sources && load.status === 'ready' ?
                <RegistrationSourceReport type={item.type} id={item.id} />
              : null}
            </div>}
        </div>
      </div>
    </div>
  )
}
