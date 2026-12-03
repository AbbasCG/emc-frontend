import type { TaskDraft, TicketDraft } from '@/api/aiDraftApi'

/**
 * Pure helpers that turn the (editable) draft into the text the create form receives. No React, no I/O.
 *
 * The ticket and the task form each have ONE description field, so the structured draft is folded into it as
 * short headed sections; the user picks which sections to keep.
 */

export type SectionKind = 'text' | 'list'

export type DraftSection = {
  key: string
  heading: string
  kind: SectionKind
  /** For `list`, one item per line (the form of the editable textarea). */
  body: string
  include: boolean
}

export const TICKET_HEADINGS = {
  problem: 'وصف المشكلة',
  expected: 'السلوك المتوقع',
  criteria: 'معايير القبول',
  steps: 'خطوات إعادة المشكلة',
} as const

export const TASK_HEADINGS = {
  requirement: 'المطلوب',
  deliverables: 'المخرجات',
  criteria: 'معايير القبول',
} as const

const BULLET = /^\s*(?:[-*•–—]|\d+[.)])\s+/

/** Items of a list, one per non-empty line, with a leading bullet or number removed. */
export function linesToList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(BULLET, '').trim())
    .filter((line) => line !== '')
}

export const listToLines = (items: readonly string[] | null | undefined): string => (items ?? []).join('\n')

/** One section as text: «heading:» then the body (a list becomes «- item» lines). Empty body = nothing. */
export function renderSection(section: Pick<DraftSection, 'heading' | 'kind' | 'body'>): string {
  const body = section.kind === 'list' ? linesToList(section.body).map((item) => `- ${item}`).join('\n') : section.body.trim()
  if (body === '') return ''

  return `${section.heading}:\n${body}`
}

/** The description text from the sections the user kept, in order, separated by a blank line. */
export function composeDescription(sections: readonly DraftSection[]): string {
  return sections
    .filter((s) => s.include)
    .map(renderSection)
    .filter((s) => s !== '')
    .join('\n\n')
}

export function ticketSections(draft: TicketDraft): DraftSection[] {
  const sections: DraftSection[] = [
    { key: 'problem', heading: TICKET_HEADINGS.problem, kind: 'text', body: draft.problemDescription },
    { key: 'expected', heading: TICKET_HEADINGS.expected, kind: 'text', body: draft.expectedBehavior },
    { key: 'criteria', heading: TICKET_HEADINGS.criteria, kind: 'list', body: listToLines(draft.acceptanceCriteria) },
    // Only present when the user supplied steps: the model is told never to invent them.
    { key: 'steps', heading: TICKET_HEADINGS.steps, kind: 'list', body: listToLines(draft.stepsToReproduce) },
  ].map((s) => ({ ...s, kind: s.kind as SectionKind, include: s.body.trim() !== '' }))

  return sections
}

export function taskSections(draft: TaskDraft): DraftSection[] {
  return [
    { key: 'requirement', heading: TASK_HEADINGS.requirement, kind: 'text' as SectionKind, body: draft.requirement },
    { key: 'deliverables', heading: TASK_HEADINGS.deliverables, kind: 'text' as SectionKind, body: draft.deliverables },
    { key: 'criteria', heading: TASK_HEADINGS.criteria, kind: 'list' as SectionKind, body: listToLines(draft.acceptanceCriteria) },
  ].map((s) => ({ ...s, include: s.body.trim() !== '' }))
}

export type AppliedDraft = { title: string | null; description: string | null }

/**
 * What «استخدام الصياغة» copies into the form: the title and the description, each only if the user kept it and
 * it is not empty. `null` means «leave that field exactly as it is».
 */
export function buildApplied(title: string, includeTitle: boolean, sections: readonly DraftSection[]): AppliedDraft {
  const description = composeDescription(sections)

  return {
    title: includeTitle && title.trim() !== '' ? title.trim() : null,
    description: description !== '' ? description : null,
  }
}
