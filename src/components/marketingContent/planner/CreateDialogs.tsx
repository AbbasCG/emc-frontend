import { useId, useState } from 'react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import {
  createCampaign,
  createPiece,
  PIECE_TYPES,
  PIECE_TYPE_LABELS,
  PLATFORMS,
  PLATFORM_LABELS,
  toContentError,
  type Campaign,
  type Piece,
  type PieceType,
  type Platform,
} from '@/api/marketingContentApi'
import { successToast } from '@/lib/toast'

const inputClass =
  'min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

function ErrorLine({ message }: { message: string | null }) {
  return message ? <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">{message}</p> : null
}

/**
 * «قطعة جديدة»: the minimum to start a piece (campaign, title, type, whether it needs a design, platforms). Everything else —
 * texts, owners, dates — is filled in its card. Shown only when the server's `can.createPiece` is true.
 */
export function NewPieceDialog({
  open,
  onClose,
  campaigns,
  defaultCampaign,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  campaigns: Campaign[]
  defaultCampaign: number | null
  onCreated: (piece: Piece) => void
}) {
  const uid = useId()
  const active = campaigns.filter((c) => c.status === 'active')
  const [campaignId, setCampaignId] = useState<number | ''>(defaultCampaign ?? '')
  const [title, setTitle] = useState('')
  const [type, setType] = useState<PieceType>('post')
  const [requiresDesign, setRequiresDesign] = useState(true)
  const [platforms, setPlatforms] = useState<Platform[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const dirty = title.trim() !== '' || platforms.length > 0

  const toggle = (p: Platform) => setPlatforms((list) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p]))

  const submit = async () => {
    if (campaignId === '' || title.trim() === '') {
      setFieldErrors({ ...(campaignId === '' ? { campaign_id: 'اختر الحملة.' } : {}), ...(title.trim() === '' ? { title: 'اكتب عنوان القطعة.' } : {}) })

      return
    }
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      const piece = await createPiece({ campaign_id: campaignId, title: title.trim(), type, requires_design: requiresDesign, platforms })
      successToast(`أُضيفت القطعة «${piece.title}».`)
      onCreated(piece)
    } catch (e) {
      const err = toContentError(e)
      setError(err.message)
      setFieldErrors(err.fieldErrors)
    } finally {
      setBusy(false)
    }
  }

  return (
    <CenteredDialog
      open={open}
      onClose={onClose}
      title="قطعة جديدة"
      eyebrow="مخطط المحتوى"
      size="md"
      busy={busy}
      dirty={dirty}
      footer={(requestClose) => (
        <div className="flex flex-wrap justify-end gap-2">
          <EmcButton variant="secondary" onClick={requestClose} disabled={busy}>إلغاء</EmcButton>
          <EmcButton variant="dark" onClick={() => void submit()} loading={busy}>إضافة القطعة</EmcButton>
        </div>
      )}
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit() }} noValidate>
        <ErrorLine message={error} />
        {active.length === 0 && <p className="rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900">لا توجد حملة نشطة بعد؛ أنشئ حملة أولًا ثم أضف قطعها.</p>}
        <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-camp`}>
          الحملة
          <select id={`${uid}-camp`} className={inputClass} value={campaignId} onChange={(e) => setCampaignId(e.target.value ? Number(e.target.value) : '')} aria-invalid={Boolean(fieldErrors.campaign_id)} aria-describedby={fieldErrors.campaign_id ? `${uid}-camp-e` : undefined}>
            <option value="">اختر الحملة</option>
            {active.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          {fieldErrors.campaign_id && <span id={`${uid}-camp-e`} className="text-[12px] font-bold text-danger">{fieldErrors.campaign_id}</span>}
        </label>
        <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-title`}>
          عنوان القطعة
          <input id={`${uid}-title`} className={inputClass} value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} aria-invalid={Boolean(fieldErrors.title)} aria-describedby={fieldErrors.title ? `${uid}-title-e` : undefined} />
          {fieldErrors.title && <span id={`${uid}-title-e`} className="text-[12px] font-bold text-danger">{fieldErrors.title}</span>}
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-type`}>
            نوع القطعة
            <select id={`${uid}-type`} className={inputClass} value={type} onChange={(e) => setType(e.target.value as PieceType)}>
              {PIECE_TYPES.map((t) => <option key={t} value={t}>{PIECE_TYPE_LABELS[t]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-[13px] font-bold text-navy">
            <input type="checkbox" checked={requiresDesign} onChange={(e) => setRequiresDesign(e.target.checked)} className="h-4 w-4 accent-navy" />
            تحتاج تصميمًا (بدونه تنتقل من الكتابة إلى المراجعة مباشرة)
          </label>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-[13px] font-black text-navy">المنصات</legend>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => (
              <label key={p} className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl bg-ink-50 px-3 text-[13px] font-bold text-navy ring-1 ring-ink-100 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-600">
                <input type="checkbox" checked={platforms.includes(p)} onChange={() => toggle(p)} className="h-4 w-4 accent-navy" />
                {PLATFORM_LABELS[p]}
              </label>
            ))}
          </div>
          {fieldErrors.platforms && <span className="text-[12px] font-bold text-danger">{fieldErrors.platforms}</span>}
        </fieldset>
      </form>
    </CenteredDialog>
  )
}

/** «حملة جديدة» (title only here; linking to a program comes with the full form). Shown only when `can.createCampaign` is true. */
export function NewCampaignDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: Campaign) => void }) {
  const uid = useId()
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (title.trim() === '') {
      setError('اكتب اسم الحملة.')

      return
    }
    setBusy(true)
    setError(null)
    try {
      const campaign = await createCampaign({ title: title.trim() })
      successToast(`أُنشئت الحملة «${campaign.title}».`)
      onCreated(campaign)
    } catch (e) {
      setError(toContentError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <CenteredDialog
      open={open}
      onClose={onClose}
      title="حملة جديدة"
      eyebrow="مخطط المحتوى"
      size="sm"
      busy={busy}
      dirty={title.trim() !== ''}
      footer={(requestClose) => (
        <div className="flex flex-wrap justify-end gap-2">
          <EmcButton variant="secondary" onClick={requestClose} disabled={busy}>إلغاء</EmcButton>
          <EmcButton variant="dark" onClick={() => void submit()} loading={busy}>إنشاء الحملة</EmcButton>
        </div>
      )}
    >
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit() }} noValidate>
        <ErrorLine message={error} />
        <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-t`}>
          اسم الحملة
          <input id={`${uid}-t`} className={inputClass} value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} />
        </label>
      </form>
    </CenteredDialog>
  )
}
