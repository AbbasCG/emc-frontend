import type { CalendarEventRecord, CalendarEventType, CalendarFilterKind } from '@/types/phase7'
import { programPath, programPublicPath, learningPathPublicPath } from '@/utils/programLinks'

const TZ = 'Europe/Amsterdam'

/** Arabic labels with English (Latin) digits */
export function formatCalendarDateTime(
  iso: string | null | undefined,
  options: Intl.DateTimeFormatOptions = {},
): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  try {
    return new Intl.DateTimeFormat('ar', {
      timeZone: TZ,
      numberingSystem: 'latn',
      ...options,
    }).format(date)
  } catch {
    return iso.slice(0, 16)
  }
}

export function formatCalendarDate(iso: string | null | undefined): string {
  return formatCalendarDateTime(iso, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export function formatCalendarTime(iso: string | null | undefined): string {
  return formatCalendarDateTime(iso, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function formatCalendarDateShort(iso: string | null | undefined): string {
  return formatCalendarDateTime(iso, {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export type MeetingJoinState = 'before' | 'live' | 'ended' | 'none'

export function getMeetingJoinState(startAt: string, endAt?: string | null): MeetingJoinState {
  const now = Date.now()
  const start = new Date(startAt).getTime()
  if (Number.isNaN(start)) return 'none'
  const end = endAt ? new Date(endAt).getTime() : start + 3_600_000
  if (now < start) return 'before'
  if (now <= end) return 'live'
  return 'ended'
}

/** True when the event offers any join action: a staff meeting link or the participant's EMC program page. */
export function hasCalendarJoinAction(event: CalendarEventRecord): boolean {
  return Boolean(event.meeting_link || event.join_path)
}

/** Mirrors config('program_journey.join_opens_minutes_before'). */
const JOIN_OPENS_MINUTES_BEFORE = 10

export type ParticipantJoinState = 'link' | 'waiting' | 'ended'

/**
 * A participant's join action for an event that carries an EMC `join_path`. The program page decides who may enter and when; this only
 * mirrors the server: `can_join === false` before the start means the 10-minutes-before window has not opened yet.
 */
export function getParticipantJoinState(event: CalendarEventRecord): ParticipantJoinState {
  const state = getMeetingJoinState(event.start_at, event.end_at)
  if (state === 'ended') return 'ended'
  // the program page opens the join window JOIN_OPENS_MINUTES_BEFORE minutes before the start (the server's rule), so the page link is
  // offered from then on; `can_join` alone would keep the card on «waiting» until the meeting actually begins
  if (state === 'before' && event.can_join === false) {
    const opensAt = new Date(event.start_at).getTime() - JOIN_OPENS_MINUTES_BEFORE * 60_000
    return Date.now() >= opensAt ? 'link' : 'waiting'
  }
  return 'link'
}

export function typeLabel(type: CalendarEventType | string): string {
  switch (type) {
    case 'session':
      return 'جلسة'
    case 'workshop':
      return 'ورشة'
    case 'meeting':
      return 'اجتماع'
    case 'task':
    case 'assignment':
      return 'مهمة'
    case 'course':
      return 'دورة'
    case 'program':
      return 'برنامج'
    case 'learning_path':
      return 'مسار تعليمي'
    case 'event':
      return 'حدث'
    default:
      return 'حدث'
  }
}

export function filterTypeLabel(type: CalendarFilterKind | 'all'): string {
  switch (type) {
    case 'all':
      return 'الكل'
    case 'session':
      return 'الجلسات القادمة'
    case 'workshop':
      return 'الورش'
    case 'meeting':
      return 'الاجتماعات'
    case 'task':
      return 'المهام'
    case 'course':
      return 'الدورات'
    case 'program':
      return 'البرامج'
    case 'learning_path':
      return 'المسارات التعليمية'
    default:
      return 'الكل'
  }
}

export function translateEventStatus(status: string): string {
  const map: Record<string, string> = {
    published: 'منشور',
    draft: 'مسودة',
    archived: 'مؤرشف',
    scheduled: 'مجدول',
    completed: 'مكتمل',
    cancelled: 'ملغي',
    active: 'نشط',
    pending: 'معلّق',
    in_progress: 'قيد التنفيذ',
    done: 'منجز',
    upcoming: 'قادم',
    live: 'جاري الآن',
  }
  return map[status] ?? status
}

export const TYPE_COLORS: Record<string, string> = {
  session: 'bg-[#0077B6]/10 text-[#0077B6] ring-[#0077B6]/25',
  workshop: 'bg-purple-50 text-purple-700 ring-purple-200',
  meeting: 'bg-amber-50 text-amber-700 ring-amber-200',
  task: 'bg-red-50 text-red-700 ring-red-200',
  course: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  program: 'bg-[#0C2A4B]/10 text-[#0C2A4B] ring-[#0C2A4B]/20',
  learning_path: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  event: 'bg-slate-100 text-slate-600 ring-slate-200',
}

export const TYPE_ACCENT: Record<string, string> = {
  session: 'border-s-[#0077B6]',
  workshop: 'border-s-purple-500',
  meeting: 'border-s-amber-500',
  task: 'border-s-red-500',
  course: 'border-s-emerald-500',
  program: 'border-s-[#0C2A4B]',
  learning_path: 'border-s-indigo-500',
  event: 'border-s-slate-400',
}

export function isProgramCalendarEvent(event: CalendarEventRecord): boolean {
  return (
    event.source === 'program' ||
    String(event.id).startsWith('program-') ||
    String(event.id).startsWith('course_')
  )
}

function parseProgramSourceId(event: CalendarEventRecord): number | null {
  if (event.source_id != null && Number.isFinite(event.source_id)) return event.source_id
  const id = String(event.id)
  if (id.startsWith('program-')) {
    const n = Number(id.replace('program-', ''))
    return Number.isFinite(n) ? n : null
  }
  if (id.startsWith('course_')) {
    const n = Number(id.replace('course_', ''))
    return Number.isFinite(n) ? n : null
  }
  return event.course?.id ?? null
}

export function getCalendarProgramHref(
  event: CalendarEventRecord,
  role?: string | null,
): string | null {
  if (event.type === 'learning_path') {
    const slug = event.learning_path?.slug
    return slug ? learningPathPublicPath({ slug }) : null
  }

  if (
    !isProgramCalendarEvent(event) &&
    event.type !== 'course' &&
    event.type !== 'workshop' &&
    event.type !== 'program'
  ) {
    if (event.program_slug) return programPath(event.program_slug)
    if (event.course?.slug) return programPublicPath(event.course)
    return null
  }

  const sourceId = parseProgramSourceId(event)
  const isAdmin = role === 'admin' || role === 'super_admin'
  if (isAdmin && sourceId) {
    return `/dashboard/super-admin/crud/programs?id=${sourceId}`
  }

  // a program with its own public page is opened there, not through the course catalogue
  if (event.program_slug) return programPath(event.program_slug)
  if (event.course?.slug) return programPublicPath(event.course)
  return sourceId ? `/courses/${sourceId}` : null
}

export function groupEventsByDay(events: CalendarEventRecord[]): { key: string; label: string; items: CalendarEventRecord[] }[] {
  const map = new Map<string, CalendarEventRecord[]>()

  for (const ev of events) {
    const key = formatCalendarDateTime(ev.start_at, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const bucket = map.get(key) ?? []
    bucket.push(ev)
    map.set(key, bucket)
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => ({
      key,
      label: formatCalendarDate(items[0]?.start_at),
      items: items.sort(
        (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
      ),
    }))
}

export function isUpcomingEvent(ev: CalendarEventRecord, now = Date.now()): boolean {
  const end = ev.end_at ? new Date(ev.end_at).getTime() : new Date(ev.start_at).getTime()
  return end >= now
}
