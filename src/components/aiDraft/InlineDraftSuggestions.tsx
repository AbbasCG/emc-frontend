import { useState } from 'react'
import { Check, Info, ShieldAlert, Sparkles, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { composeDescription, ticketSections, linesToList } from './compose'
import type { PrivateCategory } from './privateData'
import type { AutoTicketSuggestion } from './useAutoTicketDraft'

type Props = {
  suggestion: AutoTicketSuggestion | null
  pending: boolean
  note: string | null
  /** Contact data found in the description: nothing was sent automatically (categories only, never the values). */
  contact?: PrivateCategory[] | null
  /** «تنقيح النص»: take the user back to the description. */
  onEditText?: () => void
  /** «استخدام نسخة بدون هذه البيانات»: send a masked COPY; the description itself is not changed. */
  onUseCleaned?: () => void
  /** The title the user typed, so the panel can say it stays until «اعتماد العنوان». */
  currentTitle: string
  onAcceptTitle: (title: string) => void
  onAcceptDescription: (description: string) => void
  onAcceptAll: (title: string | null, description: string | null) => void
  onDismiss: () => void
}

const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1'
const BTN = cn(
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none sm:min-h-9',
  FOCUS,
)
const BTN_OUTLINE = cn(BTN, 'border border-blue-200 bg-white text-blue-700 hover:bg-blue-50')
const BTN_PRIMARY = cn(BTN, 'bg-slate-900 text-white hover:bg-slate-800')
const BTN_QUIET = cn(BTN, 'text-slate-600 hover:bg-slate-100')

/**
 * The automatic suggestion, shown INSIDE the ticket form under the description (not a modal). It only ever fills the
 * title / description when the user presses one of its buttons; it never submits, and it never touches priority,
 * department, assignee or status. Every button is `type="button"` so none of them can submit the form.
 */
export default function InlineDraftSuggestions({ suggestion, pending, note, contact, onEditText, onUseCleaned, currentTitle, onAcceptTitle, onAcceptDescription, onAcceptAll, onDismiss }: Props) {
  return (
    <div aria-live="polite" aria-busy={pending} data-testid="ai-auto-draft" className="mt-3 space-y-2">
      {contact && contact.length > 0 ? <ContactDataAlert onEditText={onEditText} onUseCleaned={onUseCleaned} /> : null}

      {pending && !suggestion ? (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <Sparkles size={13} aria-hidden="true" />
          يجري تحضير اقتراح لصياغة البلاغ من نصّك…
        </p>
      ) : null}

      {note ? (
        <p className="flex items-start gap-1.5 text-xs text-slate-500" data-testid="ai-auto-draft-note">
          <Info size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
          {note}
        </p>
      ) : null}

      {suggestion ? (
        <SuggestionCard
          key={suggestion.id}
          suggestion={suggestion}
          pending={pending}
          currentTitle={currentTitle}
          onAcceptTitle={onAcceptTitle}
          onAcceptDescription={onAcceptDescription}
          onAcceptAll={onAcceptAll}
          onDismiss={onDismiss}
        />
      ) : null}
    </div>
  )
}

/** The automatic suggestion held back: the description holds a likely email / phone number (never repeated here). */
export function ContactDataAlert({ onEditText, onUseCleaned, className }: { onEditText?: () => void; onUseCleaned?: () => void; className?: string }) {
  return (
    <div data-testid="ai-contact-alert" className={cn('rounded-2xl border border-amber-300 bg-amber-50 p-3 text-right', className)}>
      <p className="flex items-start gap-1.5 text-xs font-bold text-amber-900">
        <ShieldAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>
          يحتوي النص على بريد إلكتروني أو رقم هاتف محتمل
          <span className="mt-0.5 block font-semibold text-amber-900/80">لم يُرسل شيء للذكاء الاصطناعي. نقّح النص، أو أرسل نسخة تُستبدل فيها هذه البيانات دون أن يتغيّر نصّك.</span>
        </span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {onEditText ? (
          <button type="button" className={BTN_OUTLINE} onClick={onEditText}>
            تنقيح النص
          </button>
        ) : null}
        {onUseCleaned ? (
          <button type="button" className={BTN_OUTLINE} onClick={onUseCleaned}>
            استخدام نسخة بدون هذه البيانات
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** «أُزيلت بيانات تواصل من النص قبل الإرسال». */
export function ContactRemovedNote({ className }: { className?: string }) {
  return (
    <p data-testid="ai-contact-removed" className={cn('flex items-center gap-1.5 text-[11px] font-semibold text-slate-600', className)}>
      <Info size={12} aria-hidden="true" className="shrink-0" />
      أُزيلت بيانات تواصل من النص قبل الإرسال
    </p>
  )
}

type CardProps = Omit<Props, 'suggestion' | 'note' | 'contact' | 'onEditText' | 'onUseCleaned'> & { suggestion: AutoTicketSuggestion }

function SuggestionCard({ suggestion, pending, currentTitle, onAcceptTitle, onAcceptDescription, onAcceptAll, onDismiss }: CardProps) {
  const [titleTaken, setTitleTaken] = useState(false)
  const [descriptionTaken, setDescriptionTaken] = useState(false)

  const title = suggestion.draft.title.trim()
  const sections = ticketSections(suggestion.draft).filter((s) => s.include)
  const description = composeDescription(sections)
  const hasTitle = title !== ''
  const hasDescription = description !== ''
  const userTitle = currentTitle.trim()
  const replacesUserTitle = hasTitle && userTitle !== '' && userTitle !== title

  return (
    <section
      aria-labelledby="ai-auto-draft-heading"
      data-testid="ai-auto-draft-card"
      className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 text-right"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id="ai-auto-draft-heading" className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Sparkles size={15} aria-hidden="true" className="text-blue-700" />
            اقتراح لصياغة البلاغ
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            مبني على نص الوصف فقط، دون المرفقات. لن يتغيّر شيء في النموذج حتى تعتمده، ولن يُرسَل البلاغ إلا بزر الإرسال.
          </p>
          {suggestion.contactDataRemoved ? <ContactRemovedNote className="mt-1" /> : null}
        </div>
        {pending ? <span className="text-[11px] font-semibold text-slate-500">يجري تحديث الاقتراح…</span> : null}
      </div>

      {hasTitle ? (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-bold text-slate-500">العنوان المقترح</p>
          <p className="mt-1 text-sm font-semibold text-slate-900" data-testid="ai-auto-draft-title">{title}</p>
          {replacesUserTitle && !titleTaken ? (
            <p className="mt-1 text-[11px] text-slate-500">عنوانك الحالي يبقى كما هو حتى تضغط «اعتماد العنوان».</p>
          ) : null}
          <div className="mt-2">
            <button
              type="button"
              className={BTN_OUTLINE}
              disabled={titleTaken}
              aria-label={titleTaken ? 'تم اعتماد العنوان المقترح' : 'اعتماد العنوان المقترح في حقل العنوان'}
              onClick={() => {
                onAcceptTitle(title)
                setTitleTaken(true)
              }}
            >
              {titleTaken ? <Check size={14} aria-hidden="true" /> : null}
              {titleTaken ? 'تم اعتماد العنوان' : 'اعتماد العنوان'}
            </button>
          </div>
        </div>
      ) : null}

      {hasDescription ? (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-bold text-slate-500">الوصف المقترح</p>
          <div className="mt-2 space-y-2.5">
            {sections.map((s) => (
              <div key={s.key}>
                <p className="text-xs font-bold text-slate-800">{s.heading}</p>
                {s.kind === 'list' ? (
                  <ul className="mt-1 list-disc space-y-0.5 pr-5 text-sm text-slate-700">
                    {linesToList(s.body).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{s.body.trim()}</p>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2">
            <button
              type="button"
              className={BTN_OUTLINE}
              disabled={descriptionTaken}
              aria-label={descriptionTaken ? 'تم اعتماد الوصف المقترح' : 'اعتماد الوصف المقترح بدل نص الوصف الحالي'}
              onClick={() => {
                onAcceptDescription(description)
                setDescriptionTaken(true)
              }}
            >
              {descriptionTaken ? <Check size={14} aria-hidden="true" /> : null}
              {descriptionTaken ? 'تم اعتماد الوصف' : 'اعتماد الوصف'}
            </button>
          </div>
        </div>
      ) : null}

      {suggestion.needsConfirmation.length > 0 ? (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-bold text-amber-900">نقاط تحتاج إلى تأكيدك قبل الإرسال</p>
          <ul className="mt-1 list-disc space-y-0.5 pr-5 text-xs text-amber-900">
            {suggestion.needsConfirmation.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {hasTitle || hasDescription ? (
          <button
            type="button"
            className={BTN_PRIMARY}
            aria-label="اعتماد الصياغة: تعبئة العنوان والوصف المقترحين معًا دون إرسال البلاغ"
            onClick={() => onAcceptAll(hasTitle ? title : null, hasDescription ? description : null)}
          >
            <Check size={14} aria-hidden="true" />
            اعتماد الصياغة
          </button>
        ) : null}
        <button type="button" className={BTN_QUIET} aria-label="تجاهل الاقتراح وإخفاؤه" onClick={onDismiss}>
          <X size={14} aria-hidden="true" />
          تجاهل
        </button>
      </div>
    </section>
  )
}
