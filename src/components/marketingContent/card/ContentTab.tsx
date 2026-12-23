import { useId, useState, type ReactNode } from 'react'
import EmcButton from '@/components/ui/EmcButton'
import EmcDateTimePicker from '@/components/ui/EmcDateTimePicker'
import { useModalGuard } from '@/components/ui/modalGuard'
import {
  PIECE_TYPES,
  PIECE_TYPE_LABELS,
  PLAN_SLOT_LABELS,
  PLATFORMS,
  updatePiece,
  type Piece,
  type PieceType,
} from '@/api/marketingContentApi'
import type { AssistField } from '@/api/marketingAssistApi'
import { cn } from '@/lib/utils'
import AssistAction from '../assist/AssistAction'
import { assistSave, pieceApply } from '../assist/applyRule'
import { formatAt, meccaNlAt } from '../contentDisplay'
import { contentPatch, draftOf, hasContentSaveBar, rebaseDraft, titleError, type Draft } from './cardModel'
import { PlatformName } from '../ContentBits'
import type { PieceDetail } from './usePieceDetail'
import AutoGrowTextarea from '../AutoGrowTextarea'
import ProgramContentFacts from '../ProgramContentFacts'
import ProgramFacts from '../ProgramFacts'
import ReadableText, { READING_LABEL } from '../ReadableText'
import { splitDescriptionAxes } from '../programText'
import { programDateLabel, useCampaignProgramInfo, type CampaignProgram } from './workshopLinks'
import { EditorNote, InternalNoteWarning } from '../internalNotes'

/**
 * «المحتوى», in three titled sections:
 *  1. «خطة النشر»: this piece's place in the workshop plan, ITS proposed publish date (never the workshop's), the due dates, the type,
 *     the design need, platforms to add, and the import notes (collapsed). Editable parts only with `can.editPlanning` /
 *     `can.changeRequiresDesign` / `can.addPlatforms`; otherwise read as facts.
 *  2. «بيانات البرنامج»: the campaign's program (its own date, trainer, link state), then its description, axes and audience as
 *     separate rows with their sources.
 *  3. «النص الأساسي»: title, audience, message, caption, CTA and the design text (`can.editBase` / `can.editDesignText`); read mode
 *     keeps the author's paragraphs, lists and links (ReadableText).
 * Only changed fields are sent.
 */

const areaClass =
  'min-h-[96px] w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-[15px] font-medium leading-[1.8] text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200 read-only:bg-ink-50 read-only:text-ink-500'
const inputClass =
  'min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-[15px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-ink-50 read-only:bg-ink-50'
const sectionClass = 'min-w-0 space-y-4 rounded-2xl bg-white p-4 ring-1 ring-ink-100 sm:p-5'
const headingClass = 'text-base font-black text-navy'
const hintClass = 'max-w-[70ch] text-[13px] font-bold leading-relaxed text-ink-500'

/** A read-only fact: a short label over its value. */
function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="min-w-0 space-y-0.5" data-testid={testId}>
      <dt className={READING_LABEL}>{label}</dt>
      <dd className="break-words text-[15px] font-bold leading-[1.7] text-navy">{children}</dd>
    </div>
  )
}

/** «خطة النشر»: facts first, then the planning controls the viewer may change, then the import notes (collapsed). */
function PublishPlan({ piece, draft, set, uid }: { piece: Piece; draft: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void; uid: string }) {
  const can = piece.can
  const missing = PLATFORMS.filter((p) => !piece.versions.some((v) => v.platform === p))
  const facts: ReactNode[] = []
  if (piece.slot) facts.push(<Fact key="slot" label="موقعها في خطة الورشة">{PLAN_SLOT_LABELS[piece.slot]}</Fact>)
  if (piece.proposed_publish_at) {
    facts.push(
      <Fact key="proposed" label="موعد النشر المقترح لهذه القطعة" testId="proposed-publish">
        {meccaNlAt(piece.proposed_publish_at)}
      </Fact>,
    )
  }
  if (!can.editPlanning && piece.type) facts.push(<Fact key="type" label="نوع القطعة">{PIECE_TYPE_LABELS[piece.type]}</Fact>)
  if (!can.changeRequiresDesign) facts.push(<Fact key="design" label="التصميم">{piece.requires_design ? 'تحتاج تصميمًا' : 'لا تحتاج تصميمًا'}</Fact>)
  if (!can.editPlanning && piece.content_due_at) facts.push(<Fact key="cdue" label="موعد تسليم المحتوى">{formatAt(piece.content_due_at)} <span className="text-[13px] text-ink-500">(بتوقيت جهازك)</span></Fact>)
  if (!can.editPlanning && piece.requires_design && piece.design_due_at) {
    facts.push(<Fact key="ddue" label="موعد تسليم التصميم">{formatAt(piece.design_due_at)} <span className="text-[13px] text-ink-500">(بتوقيت جهازك)</span></Fact>)
  }
  const controls = can.editPlanning || can.changeRequiresDesign

  return (
    <section aria-labelledby={`${uid}-plan`} className={sectionClass} data-testid="planning-facts">
      <h3 id={`${uid}-plan`} className={headingClass}>خطة النشر</h3>
      {!can.editPlanning && <p className={hintClass}>نوع القطعة والمواعيد والمنصات يحددها مدير الإعلام والتسويق.</p>}
      {facts.length > 0 && <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{facts}</dl>}
      {controls && (
        <div className="grid gap-4 md:grid-cols-2">
          {can.editPlanning && (
            <label className={cn(READING_LABEL, 'grid gap-1.5')} htmlFor={`${uid}-type`}>
              نوع القطعة
              <select id={`${uid}-type`} className={inputClass} value={draft.type} onChange={(e) => set('type', e.target.value as PieceType)}>
                {draft.type === '' && <option value="">—</option>}
                {PIECE_TYPES.map((t) => <option key={t} value={t}>{PIECE_TYPE_LABELS[t]}</option>)}
              </select>
            </label>
          )}
          {can.changeRequiresDesign && (
            <label className="flex min-h-[44px] items-center gap-2 self-end text-[15px] font-bold text-navy">
              <input type="checkbox" checked={draft.requires_design} onChange={(e) => set('requires_design', e.target.checked)} className="h-4 w-4 accent-navy" />
              تحتاج تصميمًا
            </label>
          )}
          {can.editPlanning && (
            <>
              <EmcDateTimePicker label="موعد تسليم المحتوى (بتوقيت جهازك)" value={draft.content_due} onChange={(v) => set('content_due', v)} showDatePresets={false} />
              <EmcDateTimePicker label="موعد تسليم التصميم (بتوقيت جهازك)" value={draft.design_due} onChange={(v) => set('design_due', v)} showDatePresets={false} />
            </>
          )}
        </div>
      )}
      {can.addPlatforms && missing.length > 0 && (
        <fieldset className="space-y-2">
          <legend className={READING_LABEL}>إضافة منصة</legend>
          <div className="flex flex-wrap gap-2">
            {missing.map((p) => (
              <label key={p} className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-ink-50 px-3 text-[14px] font-bold text-navy ring-1 ring-ink-100 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-600">
                <input
                  type="checkbox"
                  checked={draft.addPlatforms.includes(p)}
                  onChange={() => set('addPlatforms', draft.addPlatforms.includes(p) ? draft.addPlatforms.filter((x) => x !== p) : [...draft.addPlatforms, p])}
                  className="h-4 w-4 accent-navy"
                />
                <PlatformName platform={p} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {piece.import_notes.length > 0 && (
        <details className="rounded-xl bg-ink-50 px-3 py-2 ring-1 ring-ink-100">
          <summary className="cursor-pointer text-[13px] font-black text-navy emc-focus-ring">ملاحظات الاستيراد ({piece.import_notes.length})</summary>
          <dl className="mt-2 space-y-1.5 text-[14px] leading-relaxed">
            {piece.import_notes.map((n) => (
              <div key={n.key} className="flex flex-wrap gap-x-1.5">
                {n.label && <dt className="font-black text-ink-500">{n.label}:</dt>}
                <dd className="whitespace-pre-wrap break-words font-semibold text-navy">{n.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  )
}

/**
 * «بيانات البرنامج»: the campaign's program as the content was planned from it: its OWN date («موعد الورشة»), trainer, link state,
 * then its description, axes and audience with their sources (or a plain note for what neither the program nor its request has).
 */
function ProgramSection({ info, uid }: { info: CampaignProgram | null; uid: string }) {
  if (!info) return null
  const { program, kind } = info

  return (
    <section aria-labelledby={`${uid}-program`} className={sectionClass} data-testid="card-program">
      <div className="space-y-0.5">
        <h3 id={`${uid}-program`} className={headingClass}>بيانات البرنامج</h3>
        {program.title && <p className="text-[15px] font-bold leading-[1.7] text-navy">{program.title}</p>}
      </div>
      <ProgramFacts program={program} variant="rows" dateLabel={programDateLabel(kind)} />
      {program.content && (
        <div className="border-t border-ink-100 pt-4">
          <ProgramContentFacts content={program.content} className="rounded-none bg-transparent p-0 ring-0" />
        </div>
      )}
    </section>
  )
}

function ReadField({ label, value, children }: { label: string; value: string | null; children?: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <p className={READING_LABEL}>{label}</p>
      <ReadableText text={value} />
      {children}
    </div>
  )
}

export default function ContentTab({ piece, detail }: { piece: Piece; detail: PieceDetail }) {
  const uid = useId()
  const [draft, setDraft] = useState<Draft>(() => draftOf(piece))
  const [seen, setSeen] = useState(piece)
  const patch = contentPatch(piece, draft)
  const titleMissing = titleError(piece, draft)
  const dirty = Object.keys(patch).length > 0 || (titleMissing !== null && draft.title !== piece.title)
  // A fresh piece (after a write or a «تحديث القطعة» re-read) re-seeds the form field by field: untouched fields take the fresh
  // value (a colleague's change is never sent back over), fields the user changed keep the user's value.
  if (seen !== piece) {
    setSeen(piece)
    setDraft(rebaseDraft(seen, piece, draft))
  }
  const busy = detail.busy === 'content'
  const info = useCampaignProgramInfo(piece.campaign)
  useModalGuard('mkt-content', { dirty, busy })

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  // Fields whose unsaved text came from «تعديل» (a suggestion put into the editor, offered only where applying is allowed): the next
  // «حفظ المحتوى» that sends one of them carries `ai_assisted`, so the activity log records it. Cleared by that save, by «تجاهل
  // التعديلات», and for a field saved directly with «استخدام الاقتراح». A field back at its saved value is not sent, so not counted.
  const [aiFields, setAiFields] = useState<ReadonlySet<AssistField>>(() => new Set())
  const aiInPatch = [...aiFields].some((k) => k in patch)
  const save = async () => {
    if (titleMissing) return
    const fresh = await detail.run('content', () => updatePiece(piece.id, aiInPatch ? { ...patch, ai_assisted: true } : patch, piece.lock_version), 'حُفظ المحتوى.')
    if (fresh) {
      setDraft(draftOf(fresh))
      setAiFields(new Set())
    }
  }
  const discard = () => {
    setDraft(draftOf(piece))
    setAiFields(new Set())
  }
  const editDesignText = piece.can.editDesignText || piece.can.editBase
  // «تحسين النص» / «تحسين العنوان»: only with `can.assist` (base / design text; the title counts as base) and an editable field.
  // «استخدام الاقتراح» saves that one field through the same PATCH as «حفظ المحتوى» (other unsaved fields stay unsaved), and only
  // while the base text is a draft (`apply`, stage idea / writing / design); «تعديل» puts the suggestion into the field, unsaved.
  const assist = (k: AssistField, subject: string, label = 'تحسين النص') =>
    (k === 'design_text' ? piece.can.assist.designText : piece.can.assist.base) ?
      <AssistAction
        label={label}
        subject={subject}
        disabled={busy}
        apply={pieceApply(piece, k === 'design_text' ? 'design_text' : 'base')}
        request={() => ({ kind: 'improve', pieceId: piece.id, field: k, text: draft[k] })}
        onEdit={(text) => {
          set(k, text)
          setAiFields((s) => new Set(s).add(k))
        }}
        onUse={async (text) => {
          const { fresh, result } = await assistSave(detail.run, 'content', () => updatePiece(piece.id, { [k]: text, ai_assisted: true }, piece.lock_version), `حُفظ الاقتراح في «${subject}».`)
          if (fresh) {
            set(k, fresh[k] ?? '')
            setAiFields((s) => {
              const next = new Set(s)
              next.delete(k)

              return next
            })
          }

          return result
        }}
      />
    : null
  // Program data neither the program nor its workshop request has: «بيانات البرنامج» above always says so. Beside a piece field the
  // note shows only while that field is still empty — under a filled field it would read as if the piece's own text were missing.
  // Axes typed inside the description are known, so their absence from the separate field raises no note here.
  const content = info?.program.content ?? null
  const missingData = content?.missing ?? []
  const axesInDescription = content !== null && splitDescriptionAxes(content.description.value) !== null
  const missingNote: Partial<Record<'audience' | 'message' | 'caption' | 'cta', string>> = {
    ...(missingData.includes('description') ? { message: 'وصف البرنامج غير مسجّل في البرنامج ولا في طلب الورشة — أكمله قبل النشر.' } : {}),
    ...(missingData.includes('audience') ? { audience: 'الفئة المستهدفة غير مسجّلة في البرنامج ولا في طلب الورشة — أكملها قبل النشر.' } : {}),
    ...(missingData.includes('axes') && !axesInDescription ? { caption: 'المحاور غير مسجّلة في البرنامج ولا في طلب الورشة — أكملها قبل النشر.' } : {}),
  }
  const textField = (k: 'audience' | 'message' | 'caption' | 'cta', label: string) =>
    piece.can.editBase ?
      <div className="grid min-w-0 content-start gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className={READING_LABEL} htmlFor={`${uid}-${k}`}>{label}</label>
          {assist(k, label)}
        </div>
        <AutoGrowTextarea id={`${uid}-${k}`} className={areaClass} value={draft[k]} maxLength={10000} onChange={(e) => set(k, e.target.value)} />
        {/* Under the field, so side-by-side fields keep their tops aligned. */}
        {missingNote[k] && !draft[k].trim() && <EditorNote>{missingNote[k]}</EditorNote>}
        <InternalNoteWarning text={draft[k]} />
      </div>
    : <ReadField label={label} value={piece[k]}>
        {missingNote[k] && !(piece[k] ?? '').trim() && <EditorNote>{missingNote[k]}</EditorNote>}
        <InternalNoteWarning text={piece[k]} />
      </ReadField>
  const saveBar = hasContentSaveBar(piece)

  return (
    // The window's scroller keeps focused controls clear of the sticky «حفظ المحتوى» bar (scroll-padding-bottom, PieceDialog). A
    // text box is only scrolled to its caret by the browser, so after a Tab the whole control is brought in (it honours that padding).
    <form
      className="space-y-6"
      data-testid="content-form"
      onKeyUp={(e) => {
        if (e.key !== 'Tab') return
        const el = document.activeElement
        if (el instanceof HTMLElement && e.currentTarget.contains(el) && !el.closest('[data-testid="content-save-bar"]')) el.scrollIntoView?.({ block: 'nearest' })
      }}
      onSubmit={(e) => { e.preventDefault(); if (dirty) void save() }}
    >
      <PublishPlan piece={piece} draft={draft} set={set} uid={uid} />
      <ProgramSection info={info} uid={uid} />

      <section aria-labelledby={`${uid}-base`} className={sectionClass} data-testid="base-text">
        <h3 id={`${uid}-base`} className={headingClass}>النص الأساسي</h3>
        {!piece.can.editBase && <p className={hintClass}>للقراءة فقط: يعدّل النص الأساسي مدير الإعلام والتسويق، ومسؤول المحتوى في مرحلتي الفكرة والكتابة.</p>}
        {piece.can.editBase ?
          <div className="grid min-w-0 gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className={READING_LABEL} htmlFor={`${uid}-title`}>العنوان</label>
              {assist('title', 'العنوان', 'تحسين العنوان')}
            </div>
            <input
              id={`${uid}-title`}
              className={inputClass}
              value={draft.title}
              maxLength={255}
              required
              aria-invalid={titleMissing !== null}
              aria-describedby={titleMissing ? `${uid}-title-e` : undefined}
              onChange={(e) => set('title', e.target.value)}
            />
            {titleMissing && <span id={`${uid}-title-e`} className="text-[12px] font-bold text-danger">{titleMissing}</span>}
          </div>
        : <ReadField label="العنوان" value={piece.title} />}
        {/* The design's order and names: audience and message side by side (one column on a phone), the caption full width (it is
            the long one), then the CTA, then the text on the design. */}
        <div className="grid gap-x-5 gap-y-5 md:grid-cols-2">
          {textField('audience', 'الجمهور المستهدف')}
          {textField('message', 'الرسالة')}
          <div className="min-w-0 md:col-span-2">{textField('caption', 'الكابشن')}</div>
          <div className="min-w-0 md:col-span-2">{textField('cta', 'الدعوة إلى الإجراء (CTA)')}</div>
          <div className="min-w-0 md:col-span-2" data-testid="design-text">
            {editDesignText ?
              <div className="grid min-w-0 content-start gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label className={READING_LABEL} htmlFor={`${uid}-dt`}>نص التصميم</label>
                  {assist('design_text', 'نص التصميم')}
                </div>
                <AutoGrowTextarea id={`${uid}-dt`} className={areaClass} value={draft.design_text} maxLength={10000} onChange={(e) => set('design_text', e.target.value)} />
                <InternalNoteWarning text={draft.design_text} />
              </div>
            : <ReadField label="نص التصميم" value={piece.design_text}>
                <InternalNoteWarning text={piece.design_text} />
              </ReadField>
            }
          </div>
        </div>
      </section>

      {saveBar && (
        // Flush with the window's sides (the negative margins cancel the body's px-4 / sm:px-6) and its bottom (PieceDialog drops the
        // body's bottom padding on this tab only when this bar is there). Opaque, so it reads as the window's action bar; the fields
        // above stay reachable (the scroller's scroll-padding keeps a focused one clear of it).
        <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-ink-100 bg-white px-4 py-3 sm:-mx-6 sm:px-6" data-testid="content-save-bar">
          {dirty && <EmcButton variant="ghost" disabled={busy} onClick={discard}>تجاهل التعديلات</EmcButton>}
          <EmcButton type="submit" variant="dark" disabled={!dirty || titleMissing !== null} loading={busy}>حفظ المحتوى</EmcButton>
        </div>
      )}
    </form>
  )
}
