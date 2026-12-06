import { JOIN_ERROR_AR } from '@/api/programJourneyApi'
import type { JoinCardItem } from '@/api/studentProgramJoinApi'

export const JOIN_PRIMARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-customOrange px-5 text-sm font-extrabold text-white shadow-sm transition hover:brightness-[1.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue disabled:cursor-not-allowed disabled:opacity-60'

/** The join behind a card: a workshop joins at program level, a course meeting by its code (the server named both). */
export function joinTargetOf(item: JoinCardItem): { slug: string; pathCode: string | null; occurrenceId: number } {
  return { slug: item.join.slug, pathCode: item.join.code, occurrenceId: item.occurrence.id }
}

/** The Arabic reason a card cannot be joined yet (the same wording the join itself uses). */
export function blockedReason(item: JoinCardItem): string | null {
  return item.blocked ? JOIN_ERROR_AR[item.blocked] : null
}

/** «ورشة: …» / «دورة: … — اللقاء …»: what the row is, in words. */
export function joinItemTitle(item: JoinCardItem): string {
  return item.occurrence.title ? `${item.course.title} — ${item.occurrence.title}` : item.course.title
}
