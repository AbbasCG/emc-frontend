import { useId, useState } from 'react'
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
  type ProgramBlock,
  type PieceType,
} from '@/api/marketingContentApi'
import type { AssistField } from '@/api/marketingAssistApi'
import AssistAction from '../assist/AssistAction'
import { meccaNlAt } from '../contentDisplay'
import { contentPatch, draftOf, rebaseDraft, titleError, type Draft } from './cardModel'
import { PlatformName } from '../ContentBits'
import type { PieceDetail } from './usePieceDetail'
import AutoGrowTextarea from '../AutoGrowTextarea'
import ProgramContentFacts from '../ProgramContentFacts'
import ProgramFacts from '../ProgramFacts'
import { useCampaignProgram } from './workshopLinks'
import { EditorNote, InternalNoteWarning } from '../internalNotes'

/**
 * «المحتوى»: the brief (title, audience, message, caption, call to action), the design text, and the planning fields (type, design
 * needed, due dates, platforms). Each group is editable only when the server's `can` says so (editBase / editDesignText /
 * editPlanning); otherwise it is shown read-only. Only changed fields are sent.
 */

const areaClass =
  'min-h-[88px] w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm font-semibold leading-relaxed text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200 read-only:bg-ink-50 read-only:text-ink-500'
const inputClass =
  'min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-ink-50 read-only:bg-ink-50'

/** Read-only planning facts: the slot in the workshop sequence, the proposed publish time (Mecca | Netherlands), import notes. */
function PlanningFacts({ piece }: { piece: Piece }) {
  if (!piece.slot && !piece.proposed_publish_at && piece.import_notes.length === 0) return null

  return (
    <section aria-label="التخطيط" className="space-y-2 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-100" data-testid="planning-facts">
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[12px]">
        {piece.slot && (
          <div>
            <dt className="font-bold text-ink-400">نوع القطعة في خطة الورشة</dt>
            <dd className="font-black text-navy">{PLAN_SLOT_LABELS[piece.slot]}</dd>
          </div>
        )}
        {piece.proposed_publish_at && (
          <div>
            <dt className="font-bold text-ink-400">موعد النشر المقترح</dt>
            <dd className="font-black text-navy">{meccaNlAt(piece.proposed_publish_at)}</dd>
          </div>
        )}
      </dl>
      {piece.import_notes.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[12px] font-black text-navy emc-focus-ring">ملاحظات الاستيراد ({piece.import_notes.length})</summary>
          <dl className="mt-1.5 space-y-1 text-[12px]">
            {piece.import_notes.map((n) => (
              <div key={n.key} className="flex flex-wrap gap-x-1.5">
                {n.label && <dt className="font-black text-ink-500">{n.label}:</dt>}
                <dd className="whitespace-pre-wrap font-semibold text-ink-600">{n.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  )
}

/**
 * The campaign's program as the content was planned from it: day, time, trainer (ProgramFacts) and its description, axes and
 * audience with their sources, or a plain note for what neither the program nor its workshop request has.
 */
function ProgramSection({ program }: { program: ProgramBlock | null }) {
  if (!program) return null

  return (
    <section aria-label="البرنامج" className="space-y-2" data-testid="card-program">
      <h3 className="text-sm font-black text-navy">البرنامج{program.title ? `: ${program.title}` : ''}</h3>
      <ProgramFacts program={program} />
      <ProgramContentFacts content={program.content} />
    </section>
  )
}

function ReadValue({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-[12px] font-black text-ink-400">{label}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm font-semibold text-navy">{value || <span className="text-ink-300">—</span>}</p>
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
  const program = useCampaignProgram(piece.campaign)
  useModalGuard('mkt-content', { dirty, busy })

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const save = async () => {
    if (titleMissing) return
    const fresh = await detail.run('content', () => updatePiece(piece.id, patch, piece.lock_version), 'حُفظ المحتوى.')
    if (fresh) setDraft(draftOf(fresh))
  }
  const missing = PLATFORMS.filter((p) => !piece.versions.some((v) => v.platform === p))
  // «تحسين النص»: only with `can.assist` (base / design text) and an editable field. «استخدام الاقتراح» saves that one field through the same PATCH as
  // «حفظ المحتوى» (other unsaved fields stay unsaved); «تعديل» puts the suggestion into the field, unsaved (the form becomes dirty).
  const assist = (k: AssistField, subject: string) =>
    (k === 'design_text' ? piece.can.assist.designText : piece.can.assist.base) ?
      <AssistAction
        label="تحسين النص"
        subject={subject}
        disabled={busy}
        request={() => ({ kind: 'improve', pieceId: piece.id, field: k, text: draft[k] })}
        onEdit={(text) => set(k, text)}
        onUse={async (text) => {
          const fresh = await detail.run('content', () => updatePiece(piece.id, { [k]: text, ai_assisted: true }, piece.lock_version), `حُفظ الاقتراح في «${subject}».`)
          if (fresh) set(k, fresh[k] ?? '')

          return fresh !== null
        }}
      />
    : null
  // Program data neither the program nor its workshop request has: a team note beside the fields built from it (never in the text).
  const missingData = program?.content?.missing ?? []
  const missingNote: Partial<Record<'audience' | 'message' | 'caption' | 'cta', string>> = {
    ...(missingData.includes('description') ? { message: 'وصف البرنامج غير مسجّل في البرنامج ولا في طلب الورشة — أكمله قبل النشر.' } : {}),
    ...(missingData.includes('audience') ? { audience: 'الفئة المستهدفة غير مسجّلة في البرنامج ولا في طلب الورشة — أكملها قبل النشر.' } : {}),
    ...(missingData.includes('axes') ? { caption: 'المحاور غير مسجّلة في البرنامج ولا في طلب الورشة — أكملها قبل النشر.' } : {}),
  }
  const field = (k: 'audience' | 'message' | 'caption' | 'cta', label: string) =>
    piece.can.editBase ?
      <div className="grid content-start gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className="text-[13px] font-black text-navy" htmlFor={`${uid}-${k}`}>{label}</label>
          {assist(k, label)}
        </div>
        <AutoGrowTextarea id={`${uid}-${k}`} className={areaClass} value={draft[k]} maxLength={10000} onChange={(e) => set(k, e.target.value)} />
        {/* Under the field, so side-by-side fields keep their tops aligned. */}
        {missingNote[k] && <EditorNote>{missingNote[k]}</EditorNote>}
        <InternalNoteWarning text={draft[k]} />
      </div>
    : <div className="grid content-start gap-1.5">
        <ReadValue label={label} value={piece[k]} />
        {missingNote[k] && <EditorNote>{missingNote[k]}</EditorNote>}
        <InternalNoteWarning text={piece[k]} />
      </div>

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
      <PlanningFacts piece={piece} />
      <ProgramSection program={program} />
      <section aria-labelledby={`${uid}-base`} className="space-y-3">
        <h3 id={`${uid}-base`} className="text-sm font-black text-navy">النص الأساسي</h3>
        {!piece.can.editBase && <p className="text-[12px] font-bold text-ink-400">للقراءة فقط: يعدّل النص الأساسي مدير الإعلام والتسويق، ومسؤول المحتوى في مرحلتي الفكرة والكتابة.</p>}
        {piece.can.editBase ?
          <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-title`}>
            العنوان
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
          </label>
        : <ReadValue label="العنوان" value={piece.title} />}
        {/* The design's order and names: audience and message side by side, the caption full width (it is the long one), then the CTA. */}
        <div className="grid gap-3 md:grid-cols-2">
          {field('audience', 'الجمهور المستهدف')}
          {field('message', 'الرسالة')}
          <div className="md:col-span-2">{field('caption', 'الكابشن')}</div>
          {field('cta', 'الدعوة إلى الإجراء (CTA)')}
        </div>
      </section>

      <section aria-labelledby={`${uid}-design`} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 id={`${uid}-design`} className="text-sm font-black text-navy">نص التصميم</h3>
          {(piece.can.editDesignText || piece.can.editBase) && assist('design_text', 'نص التصميم')}
        </div>
        {piece.can.editDesignText || piece.can.editBase ?
          <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-dt`}>
            <span className="sr-only">نص التصميم</span>
            <AutoGrowTextarea id={`${uid}-dt`} className={areaClass} value={draft.design_text} maxLength={10000} onChange={(e) => set('design_text', e.target.value)} />
          </label>
        : <ReadValue label="النص الذي يظهر على التصميم" value={piece.design_text} />}
        <InternalNoteWarning text={piece.can.editDesignText || piece.can.editBase ? draft.design_text : piece.design_text} />
      </section>

      <section aria-labelledby={`${uid}-plan`} className="space-y-3">
        <h3 id={`${uid}-plan`} className="text-sm font-black text-navy">التخطيط</h3>
        {!piece.can.editPlanning && <p className="text-[12px] font-bold text-ink-400">نوع القطعة والمواعيد والمنصات يحددها مدير الإعلام والتسويق.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-type`}>
            نوع القطعة
            <select id={`${uid}-type`} className={inputClass} disabled={!piece.can.editPlanning} value={draft.type} onChange={(e) => set('type', e.target.value as PieceType)}>
              {draft.type === '' && <option value="">—</option>}
              {PIECE_TYPES.map((t) => <option key={t} value={t}>{PIECE_TYPE_LABELS[t]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-[13px] font-bold text-navy">
            <input type="checkbox" disabled={!piece.can.changeRequiresDesign} checked={draft.requires_design} onChange={(e) => set('requires_design', e.target.checked)} className="h-4 w-4 accent-navy" />
            تحتاج تصميمًا
          </label>
          {piece.can.editPlanning ?
            <>
              <EmcDateTimePicker label="موعد تسليم المحتوى (بتوقيت جهازك)" value={draft.content_due} onChange={(v) => set('content_due', v)} showDatePresets={false} />
              <EmcDateTimePicker label="موعد تسليم التصميم (بتوقيت جهازك)" value={draft.design_due} onChange={(v) => set('design_due', v)} showDatePresets={false} />
            </>
          : null}
        </div>
        {piece.can.addPlatforms && missing.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-black text-navy">إضافة منصة</legend>
            <div className="flex flex-wrap gap-2">
              {missing.map((p) => (
                <label key={p} className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl bg-ink-50 px-3 text-[13px] font-bold text-navy ring-1 ring-ink-100 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-600">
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
      </section>

      {(piece.can.editBase || piece.can.editDesignText || piece.can.editPlanning || piece.can.changeRequiresDesign || piece.can.addPlatforms) && (
        // Flush with the window's sides (the negative margins cancel the body's px-4 / sm:px-6) and its bottom (PieceDialog drops the
        // body's bottom padding on this tab). Opaque, so it reads as the window's action bar; the fields above stay reachable (the
        // scroller's scroll-padding keeps a focused one clear of it).
        <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-2 border-t border-ink-100 bg-white px-4 py-3 sm:-mx-6 sm:px-6" data-testid="content-save-bar">
          {dirty && <EmcButton variant="ghost" disabled={busy} onClick={() => setDraft(draftOf(piece))}>تجاهل التعديلات</EmcButton>}
          <EmcButton type="submit" variant="dark" disabled={!dirty || titleMissing !== null} loading={busy}>حفظ المحتوى</EmcButton>
        </div>
      )}
    </form>
  )
}
