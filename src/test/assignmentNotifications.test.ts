import { describe, expect, it } from 'vitest'
import { isNotificationUnread, normalizePlatformNotification } from '@/api/notificationsApi'
import { normalizeNotificationInternalPath } from '@/utils/notificationRoutes'

/**
 * The bell for assignments of tasks and operations tickets (backend: AssignmentNotifier / TaskAssignmentObserver):
 * who assigned, accepted or declined, and a ticket rejected by management. The centre needs no special handling beyond knowing the types:
 * each row must come through with its own type (an icon of its own), its Arabic title and body, the link the server decided (or none),
 * and its unread state. The payloads below are the exact shape NotificationService writes.
 */

const base = { id: 501, is_read: false, created_at: '2026-11-29T09:00:00Z' }

const CASES = [
  { type: 'task_assigned', title: 'أُسندت إليك مهمة', message: 'أسند إليك المدير العام المهمة "إعداد تقرير الربع" وهي بانتظار قبولك أو اعتذارك. اضغط لمراجعتها.', entity: ['task', 7], url: '/dashboard/admin/tasks/my' },
  { type: 'task_accepted', title: 'قبل المكلّف المهمة', message: 'قبل بوب استلام المهمة "إعداد تقرير الربع".', entity: ['task', 7], url: '/dashboard/operations/board' },
  { type: 'task_rejected', title: 'اعتذر المكلّف عن المهمة', message: 'اعتذر أليس عن استلام المهمة "إعداد تقرير الربع". السبب: لدي التزام آخر.', entity: ['task', 7], url: '/dashboard/operations/board' },
  { type: 'ticket_accepted', title: 'قبل المكلّف التذكرة', message: 'قبل بوب استلام التذكرة EMC-TCK-1 "تعطل بوابة الدفع" وبدأ العمل عليها.', entity: ['ticket', 42], url: '/dashboard/tickets/42' },
  { type: 'ticket_rejected_by_assignee', title: 'اعتذر المكلّف عن التذكرة', message: 'اعتذر أليس عن استلام التذكرة EMC-TCK-1 "تعطل بوابة الدفع" وهي بانتظار إعادة توجيهها.', entity: ['ticket', 42], url: '/dashboard/tickets/42' },
  { type: 'ticket_rejected_by_admin', title: 'رُفضت تذكرتك', message: 'رفضت الإدارة التذكرة EMC-TCK-1 "تعطل بوابة الدفع". السبب: مكرر. اضغط لمراجعتها.', entity: ['ticket', 42], url: '/dashboard/tickets/42' },
] as const

describe('assignment notifications in the notification centre', () => {
  it.each(CASES)('$type keeps its own type, Arabic title and body, and the link the server decided', ({ type, title, message, entity, url }) => {
    const n = normalizePlatformNotification({ ...base, type, title, message, entity_type: entity[0], entity_id: entity[1], action_url: url })

    expect(n).not.toBeNull()
    expect(n?.type).toBe(type) // not folded into the generic fallback type
    expect(n?.title).toBe(title)
    expect(n?.body).toBe(message)
    expect(n?.href).toBe(url)
    expect(n?.entity_type).toBe(entity[0])
    expect(n && isNotificationUnread(n)).toBe(true)
  })

  it('does not invent a link when the server sent none (the recipient may not open the page)', () => {
    const n = normalizePlatformNotification({ ...base, type: 'task_rejected', title: 't', message: 'm', entity_type: 'task', entity_id: 7, action_url: null })

    expect(n?.type).toBe('task_rejected')
    expect(n?.href ?? null).toBeNull()
  })

  it('keeps the three destinations as they are', () => {
    expect(normalizeNotificationInternalPath('/dashboard/admin/tasks/my')).toBe('/dashboard/admin/tasks/my')
    expect(normalizeNotificationInternalPath('/dashboard/operations/board')).toBe('/dashboard/operations/board')
    expect(normalizeNotificationInternalPath('/dashboard/tickets/42')).toBe('/dashboard/tickets/42')
  })
})
