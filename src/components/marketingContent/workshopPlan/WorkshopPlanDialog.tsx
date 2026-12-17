import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, RotateCcw } from 'lucide-react'
import ConfirmDialog from '@/components/feedback/ConfirmDialog'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import EmcButton from '@/components/ui/EmcButton'
import EmcDateTimePicker from '@/components/ui/EmcDateTimePicker'
import {
  createWorkshopPlan,
  fetchCampaign,
  fetchWorkshopPlan,
  localInputToUtcIso,
  toContentError,
  type Campaign,
  type PlanItem,
  type ProgramBlock,
  type WorkshopPlanResult,
} from '@/api/marketingContentApi'
import { successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import CloseRequest from '../CloseRequest'
import { PastChip, PlatformPicker } from '../ContentBits'
import { meccaNlAt } from '../contentDisplay'
import { copyReadyText } from '../internalNotesText'
import ProgramContentFacts from '../ProgramContentFacts'
import ProgramFacts from '../ProgramFacts'
import { createdDraftsLabel, createDraftsLabel, draftsOf, itemErrorsBySlot, missingChipsFor, planErrors, planPayload, plansDiffer, type PlanDraft } from './planModel'

type Loaded = { campaign: Campaign; program: ProgramBlock | null; items: PlanItem[] }

/**
 * «إنشاء خطة الورشة» (/dashboard/marketing/planner/campaigns/:id/workshop-plan): the five drafts of a workshop's sequence,
 * proposed by the server from the program's confirmed start (announcement, carousel, morning reminder, 30-minute alert,
 * «بدأت الآن»). Each can be unchecked or edited before creation; nothing is approved or published. The create button exists
 * only when the campaign's `can.workshopPlan` is true; a program without a confirmed start is refused by the server (422).
 */
export default function WorkshopPlanDialog({
  campaignId,
  onClose,
  onCreated,
  onOpenPiece,
  onGuardChange,
  closeSignal = 0,
}: {
  campaignId: number
  onClose: () => void
  onCreated: (result: WorkshopPlanResult) => void
  onOpenPiece: (id: number) => void
  onGuardChange?: (state: { busy: boolean; dirty: boolean }) => void
  closeSignal?: number
}) {
  const uid = useId()
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; data: Loaded | null; error: string | null }>({ status: 'loading', data: null, error: null })
  const [attempt, setAttempt] = useState(0)
  const [initial, setInitial] = useState<PlanDraft[]>([])
  const [drafts, setDrafts] = useState<PlanDraft[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [serverItemErrors, setServerItemErrors] = useState<Record<string, string>>({})
  const [result, setResult] = useState<WorkshopPlanResult | null>(null)
  // «فتح القطعة الموجودة» with edited drafts: asked first, like any other way out of the window.
  const [leaveFor, setLeaveFor] = useState<number | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    Promise.all([fetchCampaign(campaignId, ctrl.signal), fetchWorkshopPlan(campaignId, ctrl.signal)]).then(
      ([c, plan]) => {
        const seeded = draftsOf(plan.items)
        setInitial(seeded)
        setDrafts(seeded)
        setState({ status: 'ready', data: { campaign: c.campaign, program: plan.program ?? c.campaign.program, items: plan.items }, error: null })
      },
      (e) => !ctrl.signal.aborted && setState({ status: 'error', data: null, error: toContentError(e).message }),
    )

    return () => ctrl.abort()
  }, [campaignId, attempt])

  const retry = () => {
    setState({ status: 'loading', data: null, error: null })
    setAttempt((n) => n + 1)
  }

  const dirty = result === null && plansDiffer(drafts, initial)
  const errors = useMemo(() => planErrors(drafts), [drafts])
  const checked = drafts.filter((d) => d.checked).length
  const data = state.data
  const canCreate = data?.campaign.can.workshopPlan === true
  const missing = data?.program?.content?.missing ?? []

  const edit = useCallback((slot: PlanDraft['slot'], patch: Partial<PlanDraft>) => {
    setDrafts((list) => list.map((d) => (d.slot === slot ? { ...d, ...patch } : d)))
    setServerItemErrors((errs) => {
      if (!(slot in errs)) return errs
      const { [slot]: _gone, ...rest } = errs

      return rest
    })
  }, [])

  const create = async () => {
    if (!data || checked === 0) return
    if (Object.keys(errors).length > 0) {
      setShowErrors(true)

      return
    }
    setBusy(true)
    setError(null)
    setServerItemErrors({})
    const sent = planPayload(drafts)
    try {
      const res = await createWorkshopPlan(campaignId, sent)
      setResult(res)
      if (res.created.length > 0) successToast(`${createdDraftsLabel(res.created.length)} في «${data.campaign.title}».`)
      onCreated(res)
    } catch (e) {
      const err = toContentError(e)
      const perItem = itemErrorsBySlot(err.fieldErrors, sent)
      setServerItemErrors(perItem)
      setError(Object.keys(perItem).length > 0 ? 'راجع المواعيد المشار إليها تحت المسودات.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  const title = data?.campaign.title
  const openExisting = (id: number) => (dirty ? setLeaveFor(id) : onOpenPiece(id))

  return (
    <CenteredDialog
      open
      onClose={onClose}
      title="إنشاء خطة الورشة"
      eyebrow={title ? `الحملة: ${title}` : 'مخطط المحتوى'}
      size="lg"
      busy={busy}
      dirty={dirty}
      onGuardChange={onGuardChange}
      testId="workshop-plan-dialog"
      footer={(requestClose) => (
        <>
          <CloseRequest signal={closeSignal} requestClose={requestClose} />
          {result ? (
            <div className="flex justify-end">
              <EmcButton variant="dark" onClick={onClose}>العودة إلى المخطط</EmcButton>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-bold text-ink-400">تُحفظ كمسودات؛ لا يُنشر أو يُعتمد شيء تلقائيًا.</p>
              <div className="flex flex-wrap gap-2">
                <EmcButton variant="secondary" onClick={requestClose} disabled={busy}>إلغاء</EmcButton>
                {canCreate && (
                  <EmcButton variant="dark" onClick={() => void create()} loading={busy} disabled={checked === 0}>
                    {createDraftsLabel(checked)}
                  </EmcButton>
                )}
              </div>
            </div>
          )}
        </>
      )}
    >
      <ConfirmDialog
        open={leaveFor !== null}
        title="فتح القطعة وتجاهل التعديلات؟"
        description="عدّلت المسودات المقترحة ولم تُنشئها بعد؛ فتح القطعة الموجودة يغلق هذه النافذة."
        confirmLabel="تجاهل وفتح القطعة"
        cancelLabel="متابعة التحرير"
        variant="danger"
        onConfirm={() => {
          const id = leaveFor
          setLeaveFor(null)
          if (id !== null) onOpenPiece(id)
        }}
        onCancel={() => setLeaveFor(null)}
      />
      {state.status === 'loading' && (
        <div role="status" aria-label="جارٍ تحميل خطة الورشة" className="space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-ink-50" />)}
        </div>
      )}
      {state.status === 'error' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-danger/10 px-3 py-2">
          <p className="text-[13px] font-bold text-danger">{state.error}</p>
          <EmcButton size="sm" variant="secondary" leadingIcon={<RotateCcw size={14} aria-hidden="true" />} onClick={retry}>إعادة المحاولة</EmcButton>
        </div>
      )}

      {data && result && (
        <div className="space-y-3 py-6 text-center">
          <CheckCircle2 size={40} className="mx-auto text-success" aria-hidden="true" />
          <h3 className="text-lg font-black text-navy">
            {result.created.length > 0 ? `${createdDraftsLabel(result.created.length)} بحالة «فكرة»` : createdDraftsLabel(0)}
          </h3>
          <p className="text-[13px] font-bold text-ink-500">أُضيفت إلى حملة «{data.campaign.title}». أسند المسؤولين لتبدأ الكتابة.</p>
          {result.skipped.length > 0 && (
            <ul className="mx-auto max-w-md space-y-1 text-right text-[12px] font-bold text-accent-900">
              {result.skipped.map((s, i) => (
                <li key={`${s.slot ?? 'x'}-${i}`} className="flex flex-wrap items-center gap-2">
                  لم تُنشأ: {s.message}
                  {s.existing_piece_id && (
                    <button type="button" onClick={() => onOpenPiece(s.existing_piece_id as number)} className="font-black text-navy underline emc-focus-ring">
                      فتح القطعة الموجودة
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {data && !result && (
        <div className="space-y-4">
          <ProgramFacts program={data.program} />
          {data.program?.content && (
            <section aria-labelledby={`${uid}-content`} className="space-y-1.5">
              <h3 id={`${uid}-content`} className="text-[13px] font-black text-navy">ما بُنيت عليه المسودات</h3>
              <ProgramContentFacts content={data.program.content} />
            </section>
          )}
          <p className="flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-2 text-[13px] font-bold text-brand-700 ring-1 ring-brand-200">
            <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            معاينة المسودات بالتسلسل المعتمد. المواعيد محسوبة من موعد الورشة، ويمكن تعديلها هنا أو بعد الإنشاء.
          </p>
          {!canCreate && <p className="rounded-xl bg-ink-50 px-3 py-2 text-[13px] font-bold text-ink-500">لا تملك صلاحية إنشاء خطة الورشة لهذه الحملة؛ المعاينة للاطلاع فقط.</p>}
          {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">{error}</p>}
          {data.items.length === 0 && <p className="text-[13px] font-bold text-ink-500">لا مسودات مقترحة لهذه الحملة.</p>}

          <ul className="space-y-3">
            {data.items.map((item) => {
              const d = drafts.find((x) => x.slot === item.slot)
              if (!d) return null
              const err = (showErrors ? errors[item.slot] : undefined) ?? serverItemErrors[item.slot]
              const publishIso = d.publishAt ? localInputToUtcIso(d.publishAt) : null
              const id = `${uid}-${item.slot}`
              // only the fields THIS draft is built on (the server's per-proposal list when it sends one)
              const missingChips = item.exists || item.cancelled ? [] : missingChipsFor(item, missing)

              return (
                <li key={item.slot} className={cn('rounded-2xl p-3 ring-1', d.checked ? 'bg-white ring-brand-200' : 'bg-ink-50 ring-ink-100')} data-testid={`plan-item-${item.slot}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-[14px] font-black text-navy" htmlFor={`${id}-on`}>
                      <input id={`${id}-on`} type="checkbox" checked={d.checked} disabled={!canCreate || item.cancelled || item.exists} onChange={(e) => edit(item.slot, { checked: e.target.checked })} className="h-4 w-4 accent-navy" />
                      {item.label}
                    </label>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {/* Missing program data is a chip for the team beside the proposal, never words inside its text. */}
                      {missingChips.map((c) => (
                        <span key={c} className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-0.5 text-[11px] font-black text-accent-900 ring-1 ring-accent-200">
                          <AlertTriangle size={12} aria-hidden="true" />
                          {c}
                        </span>
                      ))}
                      {publishIso && (
                        <>
                          <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-[11px] font-black text-brand-700">{meccaNlAt(publishIso)}</span>
                          {d.checked && <PastChip at={publishIso} />}
                        </>
                      )}
                    </span>
                  </div>
                  {item.note && <p className="mt-1.5 text-[12px] font-bold text-ink-500">{item.note}</p>}
                  {item.exists && !item.cancelled && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] font-bold text-accent-900">
                      يوجد في الحملة قطعة من هذا النوع؛ لا تُنشأ مرة أخرى، وتعدّلها من بطاقتها.
                      {item.existing_piece_id && (
                        <button type="button" onClick={() => openExisting(item.existing_piece_id as number)} className="font-black text-navy underline emc-focus-ring">
                          فتح القطعة الموجودة
                        </button>
                      )}
                    </p>
                  )}
                  {item.preview_text && copyReadyText(item.preview_text) && (
                    <p className="mt-1.5 line-clamp-2 text-[12px] font-bold text-ink-500">{copyReadyText(item.preview_text)}</p>
                  )}
                  {d.checked && canCreate && (
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${id}-t`}>
                        عنوان المسودة
                        <input
                          id={`${id}-t`}
                          className="min-h-[40px] rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200"
                          value={d.title}
                          maxLength={255}
                          onChange={(e) => edit(item.slot, { title: e.target.value })}
                        />
                      </label>
                      <div className="grid gap-1">
                        <span className="text-[12px] font-black text-ink-500">المنصات</span>
                        <PlatformPicker value={d.platforms} onChange={(platforms) => edit(item.slot, { platforms })} label={`منصات ${item.label}`} />
                      </div>
                      <EmcDateTimePicker label="موعد النشر (بتوقيت جهازك)" value={d.publishAt} onChange={(v: string) => edit(item.slot, { publishAt: v })} showDatePresets={false} />
                      <div className="grid gap-1">
                        <EmcDateTimePicker label="تسليم النص والتصميم" value={d.dueAt} onChange={(v: string) => edit(item.slot, { dueAt: v })} showDatePresets={false} />
                        <PastChip at={d.dueAt ? localInputToUtcIso(d.dueAt) : null} label="موعد التسليم مضى" />
                      </div>
                    </div>
                  )}
                  {err && <p role="alert" className="mt-2 text-[12px] font-bold text-danger">{err}</p>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </CenteredDialog>
  )
}
