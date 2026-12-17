import { useId, useState } from 'react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import { createCampaign, toContentError, type Campaign } from '@/api/marketingContentApi'
import { successToast } from '@/lib/toast'

const inputClass =
  'min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

function ErrorLine({ message }: { message: string | null }) {
  return message ? <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">{message}</p> : null
}

/** «حملة جديدة» (a piece is added with «إضافة محتوى», the routed window /dashboard/marketing/planner/new).
 *  (title only here; linking to a program comes with the full form). Shown only when `can.createCampaign` is true. */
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
