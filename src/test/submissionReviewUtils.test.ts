import { describe, expect, it } from 'vitest'
import { applyFilters, hasActiveFilters, matchesSearch, parseFilters, statusCounts } from '@/pages/lms/instructor/submissionsFilters'
import { isLateSubmission, normalizeDigits, parseScoreInput, previewKindOf, previewUrlOf, scoreView, fileTypeLabel, unsupportedNote } from '@/utils/submissionReview'
import { normalizeAssignmentAttachments } from '@/utils/assignmentAttachments'
import type { InstructorSubmission } from '@/types/lms'

const row = (over: Partial<InstructorSubmission> = {}): InstructorSubmission => ({
  id: 1, student_id: 1, student_name: 'سارة', assignment_id: 1, assignment_title: 'واجب', course_id: 80, course_name: 'دورة', status: 'pending_review', ...over,
} as InstructorSubmission)

describe('late submissions follow the project rule: submitted AFTER the due date', () => {
  it('is late only when both dates exist and the submission is later', () => {
    expect(isLateSubmission('2026-11-01T10:00:00Z', '2026-11-02T10:00:00Z')).toBe(true)
    expect(isLateSubmission('2026-11-02T10:00:00Z', '2026-11-02T10:00:00Z')).toBe(false)
    expect(isLateSubmission('2026-11-03T10:00:00Z', '2026-11-02T10:00:00Z')).toBe(false)
    expect(isLateSubmission(null, '2026-11-02T10:00:00Z')).toBe(false)
    expect(isLateSubmission('2026-11-01T10:00:00Z', undefined)).toBe(false)
    expect(isLateSubmission('not a date', '2026-11-02T10:00:00Z')).toBe(false)
  })
})

describe('the score keeps one readable form and tells zero from ungraded', () => {
  it('writes `score / max`, trims needless decimals and keeps zero as a grade', () => {
    expect(scoreView(15, 20)).toEqual({ state: 'graded', text: '15 / 20' })
    expect(scoreView(12.5, 20)).toEqual({ state: 'graded', text: '12.5 / 20' })
    expect(scoreView(12.0, 20.0).text).toBe('12 / 20')
    expect(scoreView(0, 20)).toEqual({ state: 'zero', text: '0 / 20' })
    expect(scoreView(7, null)).toEqual({ state: 'graded', text: '7' })
  })

  it('says «لم يُقيَّم» only when there is no score at all', () => {
    expect(scoreView(null, 20)).toEqual({ state: 'ungraded', text: 'لم يُقيَّم' })
    expect(scoreView(undefined, 20).state).toBe('ungraded')
  })

  it('reads Arabic-Indic digits and a decimal comma, and tells an empty box from a bad one', () => {
    expect(normalizeDigits('١٢٫٥')).toBe('12.5')
    expect(parseScoreInput('١٥')).toBe(15)
    expect(parseScoreInput('12,5')).toBe(12.5)
    expect(parseScoreInput('0')).toBe(0)
    expect(parseScoreInput('')).toBeNull()
    expect(parseScoreInput('  ')).toBeNull()
    expect(Number.isNaN(parseScoreInput('abc'))).toBe(true)
    expect(Number.isNaN(parseScoreInput('-3'))).toBe(true)
  })
})

describe('which files can be shown inside the window', () => {
  const att = (name: string, mime: string | null, extra: Record<string, unknown> = {}) => ({ id: 1, name, size: 10, mime, download_url: '/dl', ...extra })

  it('trusts the server\'s verdict when it gave one', () => {
    expect(previewKindOf(att('a.pdf', 'application/pdf', { preview_kind: 'pdf' }))).toBe('pdf')
    expect(previewKindOf(att('a.pdf', 'application/pdf', { preview_kind: null }))).toBeNull()
  })

  it('falls back to the type for an older server: PDF, images and text open; Office and archives never do', () => {
    expect(previewKindOf(att('a.pdf', 'application/pdf'))).toBe('pdf')
    expect(previewKindOf(att('a.PNG', 'image/png'))).toBe('image')
    expect(previewKindOf(att('a.webp', null))).toBe('image')
    expect(previewKindOf(att('a.txt', 'text/plain'))).toBe('text')
    expect(previewKindOf(att('a.csv', 'text/csv'))).toBe('text')
    for (const n of ['a.docx', 'a.xlsx', 'a.pptx', 'a.rar', 'a.zip', 'a.7z', 'a.svg', 'noext']) expect(previewKindOf(att(n, null))).toBeNull()
  })

  it('names the type and explains why Office and archive files only download', () => {
    expect(fileTypeLabel(att('x.rar', null))).toContain('.rar')
    expect(fileTypeLabel(att('x.docx', null))).toBe('مستند Word')
    expect(unsupportedNote(att('x.rar', null))).toContain('المضغوطة')
    // a .docx the server did not offer for preview (no converter installed there): honest about why, never a privacy claim
    expect(unsupportedNote(att('x.docx', null))).toContain('Word')
    expect(unsupportedNote(att('x.docx', null))).not.toContain('خصوصية')
    expect(unsupportedNote(att('x.doc', null))).toContain('docx')
    expect(unsupportedNote(att('x.xlsx', null))).toContain('Office')
    expect(unsupportedNote(att('x.pptx', null))).toContain('Office')
  })

  it('a Word file previews only when the server says «document»; an older server (or one without the converter) keeps it download-only', () => {
    expect(previewKindOf(att('a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', { preview_kind: 'document' }))).toBe('document')
    expect(previewKindOf(att('a.docx', null, { preview_kind: null }))).toBeNull()
    expect(previewKindOf(att('a.docx', null))).toBeNull()
    // Excel / PowerPoint / legacy .doc are never previewed, whatever the name
    for (const n of ['a.xlsx', 'a.pptx', 'a.doc']) expect(previewKindOf(att(n, null))).toBeNull()
  })

  it('previews through the preview URL when the server sends one, else through the authorized download URL', () => {
    expect(previewUrlOf({ download_url: '/dl', preview_url: '/pv' })).toBe('/pv')
    expect(previewUrlOf({ download_url: '/dl', preview_url: null })).toBe('/dl')
  })

  it('keeps the server\'s preview fields through the attachment normalizer', () => {
    const out = normalizeAssignmentAttachments([
      { id: 1, name: 'a.pdf', size: 1, mime: 'application/pdf', download_url: '/dl/1', preview_kind: 'pdf', preview_url: '/pv/1' },
      { id: 2, name: 'b.rar', size: 1, mime: 'application/vnd.rar', download_url: '/dl/2', preview_kind: null, preview_url: null },
      { id: 3, name: 'old.png', size: 1, mime: 'image/png', download_url: '/dl/3' },
    ])
    expect(out?.[0]).toMatchObject({ preview_kind: 'pdf', preview_url: '/pv/1' })
    expect(out?.[1]).toMatchObject({ preview_kind: null })
    expect(out?.[2]).not.toHaveProperty('preview_kind')
    expect(normalizeAssignmentAttachments([{ id: 4, name: 'w.docx', size: 1, mime: 'x', download_url: '/dl/4', preview_kind: 'document', preview_url: '/pv/4' }])?.[0]).toMatchObject({ preview_kind: 'document', preview_url: '/pv/4' })
  })
})

describe('filters live in the URL and the counters cover the same rows as the list', () => {
  it('reads and writes course, assignment, status and search, and leaves other parameters alone', () => {
    const f = parseFilters(new URLSearchParams('course_id=80&assignment_id=5&status=reviewed&q=سارة&submission=9'))
    expect(f).toEqual({ courseId: 80, assignmentId: 5, status: 'reviewed', q: 'سارة' })

    const next = applyFilters(new URLSearchParams('submission=9'), { ...f, status: null, q: '' })
    expect(next.get('course_id')).toBe('80')
    expect(next.get('assignment_id')).toBe('5')
    expect(next.get('submission')).toBe('9')
    expect(next.has('status')).toBe(false)
    expect(next.has('q')).toBe(false)
  })

  it('ignores junk values', () => {
    expect(parseFilters(new URLSearchParams('course_id=abc&status=weird&assignment_id=-1'))).toEqual({ courseId: null, assignmentId: null, status: null, q: '' })
  })

  it('treats the course as the page\'s scope, not as a filter to clear', () => {
    expect(hasActiveFilters({ courseId: 80, assignmentId: null, status: null, q: '' })).toBe(false)
    expect(hasActiveFilters({ courseId: 80, assignmentId: 5, status: null, q: '' })).toBe(true)
    expect(hasActiveFilters({ courseId: null, assignmentId: null, status: null, q: ' x ' })).toBe(true)
  })

  it('searches the student, email, assignment and course', () => {
    const r = row({ student_name: 'سارة المنصوري', student_email: 'sara@example.test', assignment_title: 'ترجمة', course_name: 'الإنجليزية' })
    for (const q of ['سارة', 'SARA@', 'ترجمة', 'إنجليزية', '']) expect(matchesSearch(r, q)).toBe(true)
    expect(matchesSearch(r, 'خالد')).toBe(false)
  })

  it('counts every submitted status and ignores rows that were never submitted', () => {
    const counts = statusCounts([
      row({ id: 1, status: 'pending_review' }), row({ id: 2, status: 'pending_review' }), row({ id: 3, status: 'reviewed' }),
      row({ id: 4, status: 'needs_revision' }), row({ id: 5, status: 'resubmitted' }), row({ id: 6, status: 'not_submitted' }),
    ])
    expect(counts).toEqual({ all: 5, pending_review: 2, reviewed: 1, needs_revision: 1, resubmitted: 1 })
  })
})

describe('only our own origins receive the bearer token', () => {
  it('rejects hosts the browser would read as another origin, and accepts our own paths', async () => {
    const { isTrustedDownloadUrl } = await import('@/api/assignmentAttachmentsApi')
    expect(isTrustedDownloadUrl('/api/submissions/1/files/2/preview')).toBe(true)
    expect(isTrustedDownloadUrl(`${window.location.origin}/api/x`)).toBe(true)
    for (const bad of ['https://evil.example/x', '//evil.example/x', '/\\evil.example/x','/\t/evil.example/x', 'javascript:alert(1)']) expect(isTrustedDownloadUrl(bad)).toBe(false)
  })
})
