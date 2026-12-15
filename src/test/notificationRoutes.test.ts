import { describe, it, expect } from 'vitest'
import { normalizeNotificationInternalPath } from '@/utils/notificationRoutes'

const norm = normalizeNotificationInternalPath

describe('normalizeNotificationInternalPath', () => {
  it('returns notification center for empty/blank input', () => {
    expect(norm('')).toBe('/dashboard/notifications')
    expect(norm('   ')).toBe('/dashboard/notifications')
  })

  it('returns notification center for /api paths', () => {
    expect(norm('/api/courses/5')).toBe('/dashboard/notifications')
    expect(norm('/api/registrations/3')).toBe('/dashboard/notifications')
  })

  it('returns notification center for external URLs', () => {
    expect(norm('https://evil.com/steal')).toBe('/dashboard/notifications')
    expect(norm('http://other.domain.com/path')).toBe('/dashboard/notifications')
  })

  it('returns notification center for relative paths without leading slash', () => {
    expect(norm('dashboard/student')).toBe('/dashboard/notifications')
    expect(norm('courses')).toBe('/dashboard/notifications')
  })

  it('passes through valid dashboard paths', () => {
    expect(norm('/dashboard/student/sessions')).toBe('/dashboard/student/sessions')
    expect(norm('/dashboard/notifications')).toBe('/dashboard/notifications')
    expect(norm('/dashboard/profile')).toBe('/dashboard/profile')
  })

  it('passes through valid course paths', () => {
    expect(norm('/courses/my-course')).toBe('/courses/my-course')
    expect(norm('/courses')).toBe('/courses')
  })

  it('rewrites legacy /student/* → /dashboard/student/*', () => {
    expect(norm('/student/sessions')).toBe('/dashboard/student/sessions')
    expect(norm('/student/assignments')).toBe('/dashboard/student/assignments')
  })

  it('rewrites legacy /instructor/* → /dashboard/instructor/*', () => {
    expect(norm('/instructor/courses')).toBe('/dashboard/instructor/courses')
  })

  it('rewrites /student/registrations with id → list (no detail page)', () => {
    expect(norm('/student/registrations/42')).toBe('/dashboard/student/registrations')
  })

  it('rewrites /admin/registrations → super-admin CRUD list', () => {
    expect(norm('/admin/registrations')).toBe('/dashboard/super-admin/crud/registrations')
    expect(norm('/admin/registrations/7')).toBe('/dashboard/super-admin/crud/registrations')
  })

  it('strips trailing slashes', () => {
    expect(norm('/dashboard/student/')).toBe('/dashboard/student')
    expect(norm('/dashboard/notifications/')).toBe('/dashboard/notifications')
  })

  it('rewrites assignment and submission detail paths to query deep links', () => {
    expect(norm('/dashboard/student/assignments/42')).toBe('/dashboard/student/assignments?submission=42')
    expect(norm('/dashboard/instructor/submissions/7')).toBe('/dashboard/instructor/submissions?submission=7')
  })

  it('rewrites certificate and attendance paths', () => {
    expect(norm('/dashboard/student/certificates')).toBe('/dashboard/certificates')
    expect(norm('/dashboard/student/attendance')).toBe('/dashboard/student/attendance')
    expect(norm('/student/attendance')).toBe('/dashboard/student/attendance')
  })

  it('preserves query strings', () => {
    expect(norm('/dashboard/student/sessions?date=2025-01-01')).toBe(
      '/dashboard/student/sessions?date=2025-01-01',
    )
  })

  it('rejects non-dashboard non-course paths', () => {
    expect(norm('/settings/account')).toBe('/dashboard/notifications')
    expect(norm('/profile')).toBe('/dashboard/notifications')
  })
})

describe('a registration notice opens the public page of its program directly', () => {
  it('the page the server built: /workshops, /courses, /learning-paths (and a schedule notice /programs) are in-app pages', () => {
    expect(normalizeNotificationInternalPath('/workshops/orsh-alaksl')).toBe('/workshops/orsh-alaksl')
    expect(normalizeNotificationInternalPath('/courses/english-a1')).toBe('/courses/english-a1')
    expect(normalizeNotificationInternalPath('/learning-paths/msar-almhadth')).toBe('/learning-paths/msar-almhadth')
    expect(normalizeNotificationInternalPath('/programs/orsh-alaksl')).toBe('/programs/orsh-alaksl')
    expect(normalizeNotificationInternalPath('/workshopsx/a')).toBe('/dashboard/notifications')
  })

  it('new notices carry the address; older ones without a kind fall back to /courses/{slug} (the page then moves a workshop)', async () => {
    const { normalizePlatformNotification } = await import('@/api/notificationsApi')
    const href = (raw: Record<string, unknown>) => normalizePlatformNotification({ id: 1, title: 't', ...raw })?.href

    expect(href({ type: 'student_registered', action_url: '/workshops/orsh-alaksl' })).toBe('/workshops/orsh-alaksl')
    expect(href({ type: 'registration_confirmed', action_url: '/courses/english-a1' })).toBe('/courses/english-a1')
    expect(href({ type: 'learning_path_enrolled', action_url: '/learning-paths/msar-almhadth' })).toBe('/learning-paths/msar-almhadth')
    expect(href({ type: 'course_registration', action_url: `${window.location.origin}/workshops/orsh-alaksl?src=wa` })).toBe('/workshops/orsh-alaksl?src=wa')
    // older notices: no address of the page, a slug with or without its kind
    expect(href({ type: 'course_registration', course_slug: 'orsh-alaksl' })).toBe('/courses/orsh-alaksl')
    expect(href({ type: 'course_registration', course: { slug: 'orsh-alaksl', public_section: 'workshops' } })).toBe('/workshops/orsh-alaksl')
    expect(href({ type: 'student_registered', action_url: '/student/registrations/5' })).toBe('/dashboard/student/registrations')
  })

  it('a notice can never leave the app: another host, //host and javascript: stay inside', async () => {
    const { normalizePlatformNotification } = await import('@/api/notificationsApi')
    const href = (raw: Record<string, unknown>) => normalizePlatformNotification({ id: 1, title: 't', ...raw })?.href ?? ''
    const inside = (h: string) => h.startsWith('/') && !h.startsWith('//') && !/^\/\\/u.test(h)

    for (const action_url of ['https://other.example/workshops/x', '//evil.example/workshops/x', 'javascript:alert(1)', '/\\evil.example']) {
      const h = normalizeNotificationInternalPath(href({ type: 'course_registration', action_url }))
      expect(inside(h), `${action_url} → ${h}`).toBe(true)
      expect(h).not.toContain('evil.example')
      expect(h).not.toContain('javascript')
    }
    // the same host keeps the hash of the page (#enroll)
    expect(href({ type: 'course_registration', action_url: `${window.location.origin}/workshops/orsh-alaksl?src=wa#enroll` })).toBe('/workshops/orsh-alaksl?src=wa#enroll')
  })
})

describe('the public address of a learning path is built by the same function', () => {
  it('/learning-paths/{slug}, encoded, with hash and query', async () => {
    const { learningPathPublicPath, programPublicPath } = await import('@/utils/programLinks')
    expect(learningPathPublicPath({ slug: 'msar-almhadth' })).toBe('/learning-paths/msar-almhadth')
    expect(learningPathPublicPath({ slug: 'مسار' })).toBe(`/learning-paths/${encodeURIComponent('مسار')}`)
    expect(learningPathPublicPath({ slug: null })).toBe('/learning-paths')
    expect(programPublicPath({ slug: 'msar', public_section: 'learning_paths' }, { query: 'src=wa' })).toBe('/learning-paths/msar?src=wa')
  })
})
