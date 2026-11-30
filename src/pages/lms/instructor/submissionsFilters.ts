import type { InstructorSubmission } from '@/types/lms'

/**
 * The review screen's filters, kept in the URL so that opening a submission, closing it, reloading or sharing the link keeps
 * the same view: `?course_id=80&assignment_id=5&status=pending_review&q=…`.
 */
export type QueueStatus = 'pending_review' | 'reviewed' | 'needs_revision' | 'resubmitted'

export const QUEUE_STATUSES: readonly QueueStatus[] = ['pending_review', 'reviewed', 'needs_revision', 'resubmitted']

export const STATUS_LABELS: Record<QueueStatus, string> = {
  pending_review: 'بانتظار المراجعة',
  reviewed: 'تمت المراجعة',
  needs_revision: 'طُلبت إعادة التسليم',
  resubmitted: 'أُعيد تسليمها',
}

export type QueueFilters = {
  courseId: number | null
  assignmentId: number | null
  status: QueueStatus | null
  q: string
}

function positiveInt(raw: string | null): number | null {
  if (raw == null || !/^\d+$/.test(raw)) return null
  const n = Number(raw)

  return n > 0 ? n : null
}

export function parseFilters(params: URLSearchParams): QueueFilters {
  const status = params.get('status')

  return {
    courseId: positiveInt(params.get('course_id')),
    assignmentId: positiveInt(params.get('assignment_id')),
    status: QUEUE_STATUSES.includes(status as QueueStatus) ? (status as QueueStatus) : null,
    q: params.get('q') ?? '',
  }
}

/** Writes the filters into `base`, leaving every other parameter (for example a `submission` marker) as it was. */
export function applyFilters(base: URLSearchParams, f: QueueFilters): URLSearchParams {
  const next = new URLSearchParams(base)
  const set = (key: string, value: string | null) => {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  set('course_id', f.courseId ? String(f.courseId) : null)
  set('assignment_id', f.assignmentId ? String(f.assignmentId) : null)
  set('status', f.status)
  set('q', f.q.trim() ? f.q : null)

  return next
}

/** Filters other than the course scope (the course is the page's scope, not something to "clear"). */
export function hasActiveFilters(f: QueueFilters): boolean {
  return f.assignmentId != null || f.status != null || f.q.trim() !== ''
}

export function matchesSearch(row: InstructorSubmission, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  const hay = [row.student_name, row.student_email, row.assignment_title, row.course_name].filter(Boolean).join(' ').toLowerCase()

  return hay.includes(needle)
}

export type StatusCounts = Record<QueueStatus, number> & { all: number }

/** Counts for the chips: over the SAME rows the list shows (course + assignment + search), before the status filter. */
export function statusCounts(rows: readonly InstructorSubmission[]): StatusCounts {
  const counts: StatusCounts = { all: 0, pending_review: 0, reviewed: 0, needs_revision: 0, resubmitted: 0 }
  for (const r of rows) {
    if (r.status === 'not_submitted') continue
    counts.all += 1
    if (r.status in counts) counts[r.status as QueueStatus] += 1
  }

  return counts
}
