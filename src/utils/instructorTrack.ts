/**
 * «مدربو المعهد الإنجليزي» vs the other instructors, shared by /instructors, /instructors/:slug and the admin instructors page.
 *
 * The ONLY source of the English badge is the server's `is_english_instructor` (the admin's override, else whether the instructor has a
 * placement-test course). The free-text `specialization` / `expertise` is the profile title or the account's department and is never
 * read as the English flag.
 */

export type InstructorTrack = 'all' | 'english' | 'general'

export const INSTRUCTOR_TRACKS: readonly InstructorTrack[] = ['all', 'english', 'general']

/** `?track=` → a known track; anything else is «الكل». */
export function parseInstructorTrack(raw: string | null | undefined): InstructorTrack {
  const v = (raw ?? '').trim().toLowerCase()

  return v === 'english' || v === 'general' ? v : 'all'
}

export function isEnglishInstructor(row: { is_english_instructor?: boolean | null }): boolean {
  return row.is_english_instructor === true
}

export function matchesTrack(row: { is_english_instructor?: boolean | null }, track: InstructorTrack): boolean {
  if (track === 'all') return true

  return track === 'english' ? isEnglishInstructor(row) : !isEnglishInstructor(row)
}

/**
 * The specialization chip of a public card, or null. The server fills `specialization` with the title, else the account's department,
 * so it shows only when there IS a title and the text differs from it (a real specialization); a department name never shows.
 */
export function specializationChip(row: { title?: string | null; specialization?: string | null; expertise?: string | null }): string | null {
  const text = (row.specialization ?? row.expertise ?? '').trim()
  const title = (row.title ?? '').trim()
  if (!text || !title || text === title) return null

  return text
}

type Counted = {
  courses_count?: number | null
  workshops_count?: number | null
  learning_paths_count?: number | null
  is_english_instructor?: boolean | null
  courses?: { kind?: string | null; public_section?: string | null }[] | null
}

const n = (v: number | null | undefined): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

/**
 * Whether a public row has the CURRENT shape, where `courses_count` excludes the workshops and `workshops_count` / `kind` follow the
 * /workshops rule: it carries `is_english_instructor`, or its programs carry `kind`. `public_section` alone proves nothing: the
 * current dev backend already sends it on detail programs while its `courses_count` still includes the workshops. Such a server's
 * numbers are read as one programs total.
 */
export function hasSplitCounts(row: Counted): boolean {
  return 'is_english_instructor' in row || (row.courses ?? []).some((c) => c.kind != null)
}

/**
 * Courses (/courses), workshops (/workshops) and learning paths of a public row; missing fields count as 0. On an older server
 * (`split: false`) `courses` is the programs total and `workshops` is 0, so nothing is counted twice.
 */
export function deliveredCounts(row: Counted): { split: boolean; courses: number; workshops: number; paths: number } {
  const split = hasSplitCounts(row)

  return { split, courses: n(row.courses_count), workshops: split ? n(row.workshops_count) : 0, paths: n(row.learning_paths_count) }
}

/**
 * A program of the detail page: 'workshop' by its `kind`, else by its `public_section`, else a course. THE rule for both the
 * «الدورات» / «الورش» grouping and the link section (programSection), so a program is never grouped one way and linked another.
 */
export function programKind(p: { kind?: string | null; public_section?: string | null }): 'course' | 'workshop' {
  const kind = (p.kind ?? '').trim().toLowerCase()
  if (kind === 'workshop' || kind === 'course') return kind
  const section = (p.public_section ?? '').trim().toLowerCase()

  return section === 'workshops' ? 'workshop' : 'course'
}

/** The public section a program links to (`/courses/{slug}` or `/workshops/{slug}`), from the same rule as its group. */
export function programSection(p: { kind?: string | null; public_section?: string | null }): 'courses' | 'workshops' {
  return programKind(p) === 'workshop' ? 'workshops' : 'courses'
}
