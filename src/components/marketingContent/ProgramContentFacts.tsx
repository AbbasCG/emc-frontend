import type { ReactNode } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import type { ProgramContent, ProgramContentKey, ProgramContentSource } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import ReadableText, { Linkified, READING_LABEL, READING_TEXT } from './ReadableText'
import { splitDescriptionAxes } from './programText'

/**
 * What the campaign's program says about itself: description, axes and audience as separate rows, each with where it was read from
 * (the program record first, else the linked workshop request). A field neither record has is marked plainly, so the team knows
 * what to fill. Axes typed INSIDE the description («محاور الورشة:» + numbered lines) are shown there as a list, and the separate
 * axes row then says calmly that its own field is empty rather than raising the alarm. Renders nothing without `program.content`.
 */

const SOURCE_LABEL: Record<ProgramContentSource, string> = {
  program: 'من سجل البرنامج',
  workshop_request: 'من طلب الورشة',
}

const MISSING = 'غير مسجّل في البرنامج ولا في طلب الورشة'

function Row({ label, source, missing, children }: { label: string; source: ProgramContentSource | null; missing: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className={cn(READING_LABEL, 'flex flex-wrap items-center gap-1.5 self-start sm:pt-1')}>
        {label}
        {!missing && source && (
          <span className="rounded-full bg-white px-1.5 py-px text-[11px] font-black text-ink-500 ring-1 ring-ink-200">{SOURCE_LABEL[source]}</span>
        )}
      </dt>
      <dd className="min-w-0">
        {missing ?
          // The program-data warning lives here (not under the piece's own fields): what is missing, and where to complete it.
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent-50 px-2 py-0.5 text-[13px] font-bold text-accent-900 ring-1 ring-accent-200">
              <AlertTriangle size={13} aria-hidden="true" />
              {MISSING}
            </span>
            <span className="text-[12px] font-bold text-ink-500">أكمل البيانات في سجل البرنامج قبل النشر.</span>
          </span>
        : children}
      </dd>
    </div>
  )
}

/** A list of axes; numbered only when the author numbered them, each item keeping its own typed number. */
function AxesList({ items, numbers }: { items: string[]; numbers?: (number | null)[] }) {
  const ordered = !!numbers && numbers.length > 0 && numbers.every((n) => n !== null)
  const List = ordered ? 'ol' : 'ul'

  return (
    <List className={cn(READING_TEXT, 'space-y-1 break-words ps-5 marker:font-bold marker:text-ink-400', ordered ? 'list-decimal' : 'list-disc')}>
      {items.map((a, i) => (
        <li key={`${i}-${a}`} value={ordered ? (numbers[i] ?? undefined) : undefined} className="ps-1">
          <Linkified text={a} />
        </li>
      ))}
    </List>
  )
}

export default function ProgramContentFacts({ content, className }: { content: ProgramContent | null | undefined; className?: string }) {
  if (!content) return null
  const missing = (k: ProgramContentKey) => content.missing.includes(k)
  const description = missing('description') ? null : content.description.value
  const typedAxes = splitDescriptionAxes(description)
  const axes = content.axes.value.filter((a) => a.trim() !== '')
  const axesMissing = missing('axes') || axes.length === 0

  return (
    <dl className={cn('space-y-4 rounded-xl bg-ink-50 px-3 py-3 ring-1 ring-ink-100', className)} data-testid="program-content-facts">
      <Row label="الوصف" source={content.description.source} missing={missing('description')}>
        {typedAxes ?
          <div className="space-y-3">
            {typedAxes.intro && <ReadableText text={typedAxes.intro} />}
            <div className="space-y-1.5" data-testid="description-axes">
              {/* The author's own heading («أبرز محاور البرنامج» …), with where it was found. */}
              <p className={READING_LABEL}>
                {typedAxes.heading} <span className="font-bold text-ink-400">(مكتوبة داخل الوصف)</span>
              </p>
              {typedAxes.lead && <ReadableText text={typedAxes.lead} />}
              <AxesList items={typedAxes.axes} numbers={typedAxes.numbers} />
            </div>
            {typedAxes.rest && <ReadableText text={typedAxes.rest} />}
          </div>
        : <ReadableText text={description} />}
      </Row>
      {axesMissing && typedAxes ?
        // The separate field's own state stays honest, but calmly: the axes ARE known, from the description above.
        <div className="grid gap-1.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
          <dt className={cn(READING_LABEL, 'self-start sm:pt-1')}>المحاور</dt>
          <dd className="min-w-0">
            <p role="note" className="inline-flex items-start gap-1.5 text-[13px] font-bold leading-relaxed text-ink-600" data-testid="axes-from-description">
              <Info size={14} className="mt-0.5 shrink-0 text-ink-400" aria-hidden="true" />
              حقل المحاور المستقل غير مسجّل؛ المعروض أعلاه مأخوذ من الوصف.
            </p>
          </dd>
        </div>
      : <Row label="المحاور" source={content.axes.source} missing={axesMissing}>
          <AxesList items={axes} />
        </Row>
      }
      <Row label="الفئة المستهدفة" source={content.audience.source} missing={missing('audience')}>
        <ReadableText text={content.audience.value} />
      </Row>
    </dl>
  )
}
