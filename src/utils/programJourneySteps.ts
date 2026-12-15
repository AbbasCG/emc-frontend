import type { TFunction } from 'i18next'

/** The kind the journey speaks about. It comes from the record (sectionOfProgram / the path page), never from the address used. */
export type JourneyKind = 'workshop' | 'course' | 'path'

export type JourneyInput = {
  kind: JourneyKind
  /** The start as the page shows it («15 ديسمبر 2026»); null = not set yet (a path: self-paced). */
  startLabel: string | null
  /** The start is already behind us (the first confirmed meeting has begun): «بدأت…», not «تبدأ…». */
  started?: boolean
  registrationOpen: boolean
  /** A self-paced course (learning_format self_paced): no start date to wait for, no meetings to attend. */
  selfPaced?: boolean
  /** Confirmed meetings; a workshop with more than one is not «one meeting». */
  meetingsCount?: number | null
  /** «8 جلسات» (course) */
  sessionsLabel?: string | null
  /** «12 ساعة» */
  hoursLabel?: string | null
  /** «أونلاين» */
  deliveryLabel?: string | null
  /** A path: how many courses it holds. */
  coursesCount?: number | null
  /** The completion requirement the program states; shown only when there is one. */
  completionHint?: string | null
  certificate: { available: boolean; line?: string | null }
}

export type JourneyStep = {
  key: 'before' | 'during' | 'complete' | 'certificate'
  phase: string
  desc: string
  tone: 'blue' | 'orange'
}

const P = 'programJourney'

function before(input: JourneyInput, t: TFunction): string {
  const k = input.kind
  if (k === 'course' && input.selfPaced) return t(`${P}.before.course.${input.registrationOpen ? 'openSelfPaced' : 'selfPaced'}`)
  if (input.startLabel) {
    const when = input.started ? (input.registrationOpen ? 'openStarted' : 'started') : input.registrationOpen ? 'openDated' : 'dated'
    return t(`${P}.before.${k}.${when}`, { date: input.startLabel })
  }

  return t(`${P}.before.${k}.${input.registrationOpen ? 'openUndated' : 'undated'}`)
}

function multiMeeting(input: JourneyInput): boolean {
  return (input.meetingsCount ?? 0) > 1
}

function during(input: JourneyInput, t: TFunction): string {
  const extras = [
    input.hoursLabel ? t(`${P}.during.total`, { hours: input.hoursLabel }) : '',
    input.deliveryLabel ? `(${input.deliveryLabel})` : '',
  ].filter(Boolean).join(' ')

  if (input.kind === 'workshop') {
    // its time is in the line under the title, so only how it is held is added here
    const base = multiMeeting(input) ? t(`${P}.during.workshopMany`, { count: input.meetingsCount ?? 0 }) : t(`${P}.during.workshop`)
    return input.deliveryLabel ? `${base} (${input.deliveryLabel})` : base
  }
  if (input.kind === 'path') {
    return input.coursesCount && input.coursesCount > 0
      ? t(`${P}.during.pathCounted`, { count: input.coursesCount })
      : t(`${P}.during.path`)
  }
  if (input.selfPaced) return [t(`${P}.during.courseSelfPaced`), extras].filter(Boolean).join(' ')
  const lead = input.sessionsLabel ? t(`${P}.during.courseSessions`, { sessions: input.sessionsLabel }) : t(`${P}.during.course`)

  return [lead, extras].filter(Boolean).join(' ')
}

/** The steps of «رحلة التعلم», worded for a workshop (one meeting), a course or a path (its courses in turn). */
export function buildJourneySteps(input: JourneyInput, t: TFunction): JourneyStep[] {
  const k = input.kind
  const hint = (input.completionHint ?? '').split('\n')[0]?.trim() ?? ''
  const steps: JourneyStep[] = [
    { key: 'before', phase: t(`${P}.phase.${k}.before`), desc: before(input, t), tone: 'blue' },
    { key: 'during', phase: t(`${P}.phase.${k}.during`), desc: during(input, t), tone: 'orange' },
    {
      key: 'complete',
      phase: t(`${P}.phase.${k}.complete`),
      desc: hint || t(`${P}.complete.${k === 'workshop' && multiMeeting(input) ? 'workshopMany' : k === 'course' && input.selfPaced ? 'courseSelfPaced' : k}`),
      tone: 'blue',
    },
  ]
  if (input.certificate.available) {
    steps.push({ key: 'certificate', phase: t(`${P}.certificate`), desc: input.certificate.line?.trim() || t(`${P}.certificateDefault`), tone: 'orange' })
  }

  return steps
}
