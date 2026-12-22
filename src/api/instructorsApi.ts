import apiClient from './axios'
import { unwrapData } from './unwrap'

/** One public program of an instructor (GET /api/instructors/{id|slug}): `kind` decides the «الدورات» / «الورش» group. */
export type InstructorProgram = {
  id: number
  slug: string
  title: string
  image_url?: string | null
  /** The server's section (ProgramLinks::sectionOf): `/courses` or `/workshops`. */
  public_section?: 'courses' | 'workshops' | string | null
  /** 'workshop' when listed on /workshops, else 'course' (the same rule as the counts). */
  kind?: 'course' | 'workshop' | string | null
}

export type InstructorPublic = {
  id: number
  name: string
  slug: string
  title?: string | null
  bio?: string | null
  /** The profile title, else the account's department: free text, never the English-institute flag. */
  expertise?: string | null
  specialization?: string | null
  image_url?: string | null
  /** «مدرب المعهد الإنجليزي»: the admin's choice, else whether the instructor has a placement-test course. Missing on older servers. */
  is_english_instructor?: boolean
  /** Public non-workshop programs (listed on /courses). */
  courses_count?: number
  /** Public workshops (listed on /workshops); never overlaps `courses_count`. */
  workshops_count?: number
  learning_paths_count?: number
  courses?: InstructorProgram[]
  learning_paths?: { id: number; slug: string; title: string }[]
  /** Whether the instructor has public contact info exposed */
  show_contact?: boolean | null
  email?: string | null
  phone?: string | null
}

function lastPageOf(payload: unknown): number {
  const meta = payload && typeof payload === 'object' ? (payload as { meta?: { last_page?: unknown } }).meta : undefined
  const n = Number(meta?.last_page ?? 1)

  return Number.isFinite(n) && n > 0 ? n : 1
}

/** The first page of the public directory (`perPage` instructors, 100 at most), e.g. 8 for the home page's featured row. */
export async function fetchInstructors(perPage = 100): Promise<InstructorPublic[]> {
  const res = await apiClient.get<{ data: InstructorPublic[] }>('/instructors', { params: { per_page: Math.min(100, Math.max(1, perPage)) } })
  const list = unwrapData<InstructorPublic[]>(res.data)
  return Array.isArray(list) ? list : []
}

/** Upper bound on pages read for the whole directory (100 per page). */
const MAX_DIRECTORY_PAGES = 20

export type InstructorDirectory = {
  rows: InstructorPublic[]
  /** Not every page was read: a page after the first failed, or the page cap was reached. The rows are what was read. */
  partial: boolean
}

/**
 * The whole public directory (every page, 100 per page), so the /instructors page can split and count both tracks from one load.
 * An older server that ignores `per_page` and sends one unpaginated list stops after the first request. A failed FIRST page rejects
 * (nothing to show); a failed later page, or more pages than the cap, returns what was read with `partial: true`.
 */
export async function fetchAllInstructors(): Promise<InstructorDirectory> {
  const rows: InstructorPublic[] = []
  let partial = false
  for (let page = 1; page <= MAX_DIRECTORY_PAGES; page++) {
    let res
    try {
      res = await apiClient.get<{ data: InstructorPublic[] }>('/instructors', { params: { per_page: 100, page } })
    } catch (e) {
      if (page === 1) throw e
      partial = true
      break
    }
    const list = unwrapData<InstructorPublic[]>(res.data)
    if (Array.isArray(list)) rows.push(...list)
    const last = lastPageOf(res.data)
    if (page >= last || !Array.isArray(list) || list.length === 0) break
    if (page === MAX_DIRECTORY_PAGES) partial = true
  }
  const seen = new Set<number>()

  return { rows: rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))), partial }
}

export async function fetchInstructor(identifier: string): Promise<InstructorPublic | null> {
  try {
    const res = await apiClient.get<{ data: InstructorPublic }>(`/instructors/${identifier}`)
    const row = unwrapData<InstructorPublic>(res.data)
    return row?.id ? row : null
  } catch {
    return null
  }
}
