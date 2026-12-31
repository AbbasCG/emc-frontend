import { useEffect, useId, useState, type ReactNode } from 'react'
import { Check, CheckCircle2, Clock3, Lock, Plus } from 'lucide-react'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import EmcDateTimePicker from '@/components/ui/EmcDateTimePicker'
import {
  createPiece,
  fetchCampaign,
  fetchWorkshopPlan,
  localInputToUtcIso,
  PLAN_SLOTS,
  PLAN_SLOT_LABELS,
  toContentError,
  type Campaign,
  type Member,
  type ModuleCan,
  type Piece,
  type PlanItem,
} from '@/api/marketingContentApi'
import { successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import CloseRequest from '../CloseRequest'
import { PastChip, PlatformPicker } from '../ContentBits'
import { countLabel, meccaNlAt, NOUNS } from '../contentDisplay'
import ProgramFacts from '../ProgramFacts'
import { addErrors, addPayload, emptyAdd, FORMAT_HINTS, pieceTitle, withCampaign, withSuggestion, type AddDraft } from './addContentModel'

const inputClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'
const areaClass = `${inputClass} min-h-0 py-2 leading-7`

type CampaignInfo = { id: number; campaign: Campaign | null; suggestions: PlanItem[]; loading: boolean; error: string | null }

function Section({ n, title, children, action }: { n: number; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-ink-100" aria-labelledby={`add-sec-${n}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`add-sec-${n}`} className="flex items-center gap-2 text-[15px] font-black text-navy">
          <span aria-hidden="true" className="inline-flex size-6 items-center justify-center rounded-full bg-navy text-[12px] text-white">{n}</span>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} className="text-[12px] font-bold text-danger">{message}</span> : null
}

/**
 * «إضافة محتوى» (/dashboard/marketing/planner/new): one card for a campaign — the slot in the workshop sequence, platforms,
 * texts, times and owners. Program facts (date, Mecca | Netherlands time, price, link) are read-only from the EMC record; the
 * suggested times come from the server's workshop-plan proposal for the chosen slot. Saved as a draft («فكرة» or «كتابة»);
 * nothing is approved or published. Create buttons only when the campaign's `can.createPieces` is true.
 */
export default function AddContentDialog({
  campaigns,
  defaultCampaign,
  members,
  can,
  onClose,
  onCreated,
  onOpenPiece,
  onGuardChange,
  closeSignal = 0,
}: {
  campaigns: Campaign[]
  defaultCampaign: number | null
  members: Member[]
  can: ModuleCan
  onClose: () => void
  onCreated: (piece: Piece) => void
  onOpenPiece: (id: number) => void
  onGuardChange?: (state: { busy: boolean; dirty: boolean }) => void
  closeSignal?: number
}) {
  const uid = useId()
  const active = campaigns.filter((c) => c.status === 'active')
  const [draft, setDraft] = useState<AddDraft>(() => emptyAdd(defaultCampaign))
  const [touched, setTouched] = useState(false)
  const [info, setInfo] = useState<CampaignInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [showErrors, setShowErrors] = useState(false)
  const [created, setCreated] = useState<Piece | null>(null)

  // The chosen campaign: its program block + `can`, and — for whoever may plan pieces on a campaign that offers a workshop
  // plan — the server's proposal per slot (best effort: without it, times are typed). Members never ask for it (it is the
  // manager's), so no 403 is provoked.
  const campaignId = draft.campaignId
  const planPieces = can.planPieces
  useEffect(() => {
    if (campaignId === '') return
    const ctrl = new AbortController()
    const id = campaignId
    fetchCampaign(id, ctrl.signal).then(
      ({ campaign }) => {
        setInfo((i) => (i && i.id === id ? { ...i, campaign, loading: false } : i))
        if (!planPieces || !campaign.can.workshopPlan || !campaign.program) return
        fetchWorkshopPlan(id, ctrl.signal).then(
          (plan) => {
            setInfo((i) => (i && i.id === id ? { ...i, suggestions: plan.items } : i))
            setDraft((d) => (d.campaignId === id ? withSuggestion(d, plan.items) : d))
          },
          () => undefined,
        )
      },
      (e) => !ctrl.signal.aborted && setInfo((i) => (i && i.id === id ? { ...i, loading: false, error: toContentError(e).message } : i)),
    )

    return () => ctrl.abort()
  }, [campaignId, planPieces])

  const [seenCampaign, setSeenCampaign] = useState<number | ''>('')
  if (seenCampaign !== campaignId) {
    setSeenCampaign(campaignId)
    setInfo(campaignId === '' ? null : { id: campaignId, campaign: null, suggestions: [], loading: true, error: null })
  }

  const change = (patch: Partial<AddDraft>) => {
    setTouched(true)
    setDraft((d) => ({ ...d, ...patch }))
  }
  const chooseCampaign = (id: number | '') => {
    setTouched(true)
    setDraft((d) => withCampaign(d, id, can.planPieces))
  }
  const chooseSlot = (slot: AddDraft['slot']) => {
    setTouched(true)
    setDraft((d) => withSuggestion({ ...d, slot }, info?.suggestions ?? []))
  }

  const campaign = info?.campaign ?? null
  const campaignTitle = campaign?.title ?? active.find((c) => c.id === campaignId)?.title ?? ''
  const errors = { ...addErrors(draft), ...serverErrors }
  const visibleErrors = showErrors ? errors : serverErrors
  const canCreate = campaign?.can.createPieces === true
  const dirty = touched && created === null
  const publishIso = draft.publishAt ? localInputToUtcIso(draft.publishAt) : null

  const submit = async (stage: 'idea' | 'writing') => {
    setShowErrors(true)
    if (Object.keys(addErrors(draft)).length > 0) return
    setBusy(true)
    setError(null)
    setServerErrors({})
    try {
      const piece = await createPiece(addPayload(draft, campaignTitle, stage, can))
      successToast(`أُنشئت البطاقة «${piece.title}».`)
      setCreated(piece)
      onCreated(piece)
    } catch (e) {
      const err = toContentError(e)
      setError(err.message)
      setServerErrors(err.fieldErrors)
    } finally {
      setBusy(false)
    }
  }

  const again = () => {
    setCreated(null)
    setTouched(false)
    setShowErrors(false)
    setDraft((d) => withSuggestion(emptyAdd(d.campaignId === '' ? null : d.campaignId), info?.suggestions ?? []))
  }

  const describedBy = (key: string) => (visibleErrors[key] ? `${uid}-${key}-e` : undefined)

  return (
    <CenteredDialog
      open
      onClose={onClose}
      title="إضافة محتوى"
      eyebrow="مخطط المحتوى"
      size="xl"
      busy={busy}
      dirty={dirty}
      onGuardChange={onGuardChange}
      testId="add-content-dialog"
      footer={(requestClose) => (
        <>
          <CloseRequest signal={closeSignal} requestClose={requestClose} />
          {!created && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-bold text-ink-400">يمكنك إكمال الحقول لاحقًا من البطاقة.</p>
              <div className="flex flex-wrap gap-2">
                <EmcButton variant="secondary" onClick={requestClose} disabled={busy}>إلغاء</EmcButton>
                {canCreate && (
                  <>
                    {can.planPieces && <EmcButton variant="secondary" onClick={() => void submit('idea')} disabled={busy}>حفظ كفكرة</EmcButton>}
                    <EmcButton variant="dark" leadingIcon={<Plus size={16} aria-hidden="true" />} onClick={() => void submit(draft.stage)} loading={busy}>
                      إنشاء البطاقة
                    </EmcButton>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    >
      {created ? (
        <div className="space-y-3 py-6 text-center">
          <CheckCircle2 size={40} className="mx-auto text-success" aria-hidden="true" />
          <h3 className="text-lg font-black text-navy">أُنشئت البطاقة: {created.title}</h3>
          <p className="text-[13px] font-bold text-ink-500">
            حملة «{campaignTitle}» · {countLabel(created.versions.length || draft.platforms.length, NOUNS.platform)}. أُضيفت إلى عمود «{created.stage_label}» في مخطط المحتوى.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <EmcButton variant="dark" onClick={() => onOpenPiece(created.id)}>فتح البطاقة</EmcButton>
            <EmcButton variant="secondary" onClick={onClose}>مخطط المحتوى</EmcButton>
            <EmcButton variant="ghost" onClick={again}>إضافة قطعة أخرى</EmcButton>
          </div>
        </div>
      ) : (
        <form className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]" onSubmit={(e) => { e.preventDefault(); void submit(draft.stage) }} noValidate>
          <div className="space-y-4">
            {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">{error}</p>}

            <Section n={1} title="الحملة ونوع القطعة">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-camp`}>
                  الحملة (برنامج EMC)
                  <select
                    id={`${uid}-camp`}
                    className={inputClass}
                    value={draft.campaignId}
                    onChange={(e) => chooseCampaign(e.target.value ? Number(e.target.value) : '')}
                    aria-invalid={Boolean(visibleErrors.campaign_id)}
                    aria-describedby={describedBy('campaign_id')}
                  >
                    <option value="">اختر الحملة</option>
                    {active.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select>
                  <FieldError id={`${uid}-campaign_id-e`} message={visibleErrors.campaign_id} />
                </label>
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-title`}>
                  عنوان داخلي للقطعة (اختياري)
                  <input id={`${uid}-title`} className={inputClass} value={draft.title} maxLength={255} placeholder={pieceTitle({ ...draft, title: '' }, campaignTitle)} onChange={(e) => change({ title: e.target.value })} />
                </label>
              </div>
              {active.length === 0 && <p className="rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900">لا توجد حملة نشطة بعد؛ أنشئ حملة أولًا.</p>}
              {info?.loading && <p role="status" className="text-[12px] font-bold text-ink-400">جارٍ تحميل بيانات البرنامج…</p>}
              {info?.error && <p role="alert" className="text-[12px] font-bold text-danger">تعذّر تحميل الحملة: {info.error}</p>}
              {campaign && <ProgramFacts program={campaign.program} />}
              {campaign && !canCreate && <p className="rounded-xl bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-500">لا تملك إضافة قطع إلى هذه الحملة.</p>}
              <div className="space-y-1.5">
                <span className="text-[12px] font-black text-ink-500" id={`${uid}-slot-l`}>نوع القطعة</span>
                <div role="group" aria-labelledby={`${uid}-slot-l`} className="flex flex-wrap gap-2">
                  {PLAN_SLOTS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={draft.slot === s}
                      onClick={() => chooseSlot(s)}
                      className={cn(
                        'min-h-[40px] rounded-xl px-3.5 text-[13px] font-bold transition emc-focus-ring',
                        draft.slot === s ? 'bg-navy text-white' : 'border border-ink-200 bg-white text-navy hover:bg-ink-50',
                      )}
                    >
                      {PLAN_SLOT_LABELS[s]}
                    </button>
                  ))}
                </div>
              </div>
            </Section>

            <Section n={2} title="المنصات والمقاسات">
              <PlatformPicker value={draft.platforms} onChange={(platforms) => change({ platforms, manualPlatforms: true })} />
              <FieldError id={`${uid}-platforms-e`} message={visibleErrors.platforms} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold">
                <span className="text-ink-600"><span className="text-ink-400">المقاسات المقترحة: </span>{FORMAT_HINTS[draft.slot]}</span>
                <span className="text-ink-400">يُنشأ رابط مختصر لكل منصة تلقائيًا</span>
              </div>
            </Section>

            <Section n={3} title="المحتوى">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-aud`}>
                  الجمهور المستهدف
                  <input id={`${uid}-aud`} className={inputClass} value={draft.audience} placeholder="من يخاطب هذا المنشور؟" onChange={(e) => change({ audience: e.target.value })} />
                </label>
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-msg`}>
                  الرسالة الأساسية
                  <input id={`${uid}-msg`} className={inputClass} value={draft.message} placeholder="الفكرة التي يجب أن تصل" onChange={(e) => change({ message: e.target.value })} />
                </label>
              </div>
              <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-cap`}>
                الكابشن
                <textarea id={`${uid}-cap`} rows={6} className={areaClass} value={draft.caption} placeholder="اكتب الكابشن، أو أكمله لاحقًا من البطاقة" onChange={(e) => change({ caption: e.target.value })} />
              </label>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-cta`}>
                  CTA
                  <input id={`${uid}-cta`} className={inputClass} value={draft.cta} placeholder="مثال: سجّل مجانًا" onChange={(e) => change({ cta: e.target.value })} />
                </label>
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-dt`}>
                  نص التصميم / الشرائح
                  <textarea id={`${uid}-dt`} rows={2} className={areaClass} value={draft.designText} placeholder="سطر لكل شريحة أو عنصر في التصميم" onChange={(e) => change({ designText: e.target.value })} />
                </label>
              </div>
            </Section>

            <Section
              n={4}
              title="المواعيد والمسؤولون"
              action={
                can.planPieces && <button type="button" onClick={() => change({ manualTimes: !draft.manualTimes })} className="text-[13px] font-black text-brand-700 underline-offset-2 hover:underline emc-focus-ring" aria-expanded={draft.manualTimes}>
                  {draft.manualTimes ? 'إخفاء التعديل اليدوي' : 'تعديل المواعيد يدويًا'}
                </button>
              }
            >
              {!can.planPieces && <p className="text-[12px] font-bold text-ink-500">موعد النشر والمرحلة يحدّدهما مدير الإعلام والتسويق؛ تُنشأ البطاقة بحالة «فكرة» وتكون أنت مسؤول محتواها{can.assign ? ' ما لم تختر غيرك' : ''}.</p>}
              {can.planPieces && draft.manualTimes ? (
                <div className="grid gap-3 md:grid-cols-3">
                  <TimeField label="موعد النشر (بتوقيت جهازك)" value={draft.publishAt} onChange={(v) => change({ publishAt: v })} error={visibleErrors.planned_publish_at} />
                  <TimeField label="تسليم النص" value={draft.contentDueAt} onChange={(v) => change({ contentDueAt: v })} error={visibleErrors.content_due_at} />
                  <TimeField label="تسليم التصميم" value={draft.designDueAt} onChange={(v) => change({ designDueAt: v })} error={visibleErrors.design_due_at} />
                </div>
              ) : can.planPieces ? (
                <dl className="grid gap-3 md:grid-cols-3" data-testid="add-times">
                  <TimeFact label="موعد النشر · محسوب من موعد الورشة" local={draft.publishAt} />
                  <TimeFact label="تسليم النص" local={draft.contentDueAt} />
                  <TimeFact label="تسليم التصميم" local={draft.designDueAt} />
                </dl>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  <TimeField label="تسليم النص" value={draft.contentDueAt} onChange={(v) => change({ contentDueAt: v })} error={visibleErrors.content_due_at} />
                  <TimeField label="تسليم التصميم" value={draft.designDueAt} onChange={(v) => change({ designDueAt: v })} error={visibleErrors.design_due_at} />
                </div>
              )}
              <div className="grid gap-3 md:grid-cols-3">
                {can.assign && (
                  <>
                    <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-own`}>
                      مسؤول المحتوى
                      <select id={`${uid}-own`} className={inputClass} value={draft.ownerId} onChange={(e) => change({ ownerId: e.target.value ? Number(e.target.value) : '' })}>
                        {/* Without an owner the server makes a member (delegated to assign, not the manager) the owner of what they add. */}
                        <option value="">{can.planPieces ? 'غير مُسنَد' : 'أنت (تلقائيًا)'}</option>
                        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-des`}>
                      مسؤول التصميم
                      <select id={`${uid}-des`} className={inputClass} value={draft.designerId} onChange={(e) => change({ designerId: e.target.value ? Number(e.target.value) : '' })}>
                        <option value="">غير مُسنَد</option>
                        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </label>
                  </>
                )}
                {can.planPieces && (
                <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-stage`}>
                  الحالة عند الإنشاء
                  <select id={`${uid}-stage`} className={inputClass} value={draft.stage} onChange={(e) => change({ stage: e.target.value === 'writing' ? 'writing' : 'idea' })}>
                    <option value="idea">فكرة</option>
                    <option value="writing">كتابة</option>
                  </select>
                </label>
                )}
              </div>
            </Section>
          </div>

          <aside aria-label="ملخص القطعة" className="h-fit space-y-3 rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-100 lg:sticky lg:top-0">
            <p className="text-[14px] font-black text-navy">ملخص البطاقة</p>
            <dl className="grid grid-cols-2 gap-2 text-[12px]">
              <div><dt className="font-bold text-ink-400">النوع</dt><dd className="font-black text-navy">{PLAN_SLOT_LABELS[draft.slot]}</dd></div>
              <div><dt className="font-bold text-ink-400">الحملة</dt><dd className="font-black text-navy">{campaignTitle || '—'}</dd></div>
              <div><dt className="font-bold text-ink-400">المنصات</dt><dd className="font-black text-navy">{countLabel(draft.platforms.length, NOUNS.platform)}</dd></div>
              <div><dt className="font-bold text-ink-400">النشر</dt><dd className="font-black text-navy">{can.planPieces && publishIso ? meccaNlAt(publishIso) : 'يُحدَّد لاحقًا'}</dd></div>
            </dl>
            <div className="space-y-1.5">
              <p className="text-[12px] font-black text-ink-500">جاهزية البطاقة</p>
              <Ready ok={Boolean(campaign?.program?.link_available)}>الموعد والرابط من سجل EMC</Ready>
              <Ready ok={draft.platforms.length > 0}>المنصات والمقاسات</Ready>
              <Ready ok={draft.caption.trim() !== ''}>{draft.caption.trim() ? 'الكابشن' : 'الكابشن · يمكن إضافته لاحقًا'}</Ready>
              <Ready ok={!can.planPieces || draft.ownerId !== '' || draft.contentDueAt !== ''}>المسؤولون ومواعيد التسليم</Ready>
            </div>
            <p className="flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-2 text-[12px] font-bold text-brand-700 ring-1 ring-brand-200">
              <Lock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              تُحفظ البطاقة كمسودة. لا يُنشر شيء قبل المراجعة والاعتماد.
            </p>
          </aside>
        </form>
      )}
    </CenteredDialog>
  )
}

function TimeFact({ label, local }: { label: string; local: string }) {
  const at = local ? localInputToUtcIso(local) : null

  return (
    <div className="rounded-xl bg-ink-50 px-3 py-2">
      <dt className="text-[11px] font-bold text-ink-400">{label}</dt>
      <dd className="text-[13px] font-black text-navy">{at ? meccaNlAt(at) : 'حدّد يدويًا'}</dd>
      {at && <dd className="mt-1"><PastChip at={at} /></dd>}
    </div>
  )
}

/** A picker in the viewer's zone, with «الموعد مضى» under it when the chosen time has passed (a warning, never a block). */
function TimeField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <div className="grid gap-1">
      <EmcDateTimePicker label={label} value={value} onChange={onChange} showDatePresets={false} error={error} />
      <PastChip at={value ? localInputToUtcIso(value) : null} />
    </div>
  )
}

function Ready({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={cn('flex items-center gap-1.5 text-[12px] font-bold', ok ? 'text-success' : 'text-ink-400')}>
      {ok ? <Check size={14} aria-hidden="true" /> : <Clock3 size={14} aria-hidden="true" />}
      {children}
    </span>
  )
}
