/** Phase 7 — integrations, webhooks, calendar, notifications prefs, API tokens, mobile readiness */

export type NotificationChannel = 'in_app' | 'email' | 'sms'

export type NotificationChannelKey = 'in_app' | 'email' | 'whatsapp'

export type NotificationPreferenceRow = {
  key: string
  labelAr: string
  descriptionAr?: string
  category: string
  channels: {
    in_app?: boolean
    email?: boolean
    sms?: boolean
  }
  mandatory?: boolean
}

export type IntegrationProvider =
  | 'stripe'
  | 'paypal'
  | 'whatsapp'
  | 'email'
  | 'google_calendar'
  | 'outlook_calendar'
  | 'webhooks'
  | 'api_tokens'

export type IntegrationStatus = 'connected' | 'not_configured' | 'needs_setup'

export type IntegrationSummary = {
  provider: IntegrationProvider
  title_ar: string
  description_ar: string
  status: IntegrationStatus
  security_note_ar?: string
  settings_path: string
}

export type EmailIntegrationPreview = {
  driver_label_ar: string
  driver_hint_ar: string
  templates: { id: string; name_ar: string; slug: string }[]
}

export type WhatsAppIntegrationPreview = {
  mode: 'meta_cloud' | 'twilio' | 'fake' | 'local'
  meta_placeholder_ar: string
  twilio_placeholder_ar: string
}

export type CalendarFilterKind =
  | 'all'
  | 'session'
  | 'workshop'
  | 'meeting'
  | 'task'
  | 'course'
  | 'program'
  | 'learning_path'

export type CalendarEventType =
  | 'session'
  | 'workshop'
  | 'meeting'
  | 'task'
  | 'course'
  | 'program'
  | 'learning_path'
  | 'event'
  | 'assignment'

export type CalendarEventRecord = {
  id: string
  source_id?: number | null
  source?: 'program' | 'learning_path' | 'session' | 'workshop' | 'meeting' | 'task' | 'event' | null
  type: CalendarEventType
  title: string
  subtitle?: string | null
  description?: string | null
  start_at: string
  end_at?: string | null
  status: string
  location?: string | null
  /** External meeting address — only ever present for staff; a participant gets `join_path` instead. */
  meeting_link?: string | null
  /** EMC program page that holds the join button (`/programs/:slug[/sessions/:code]`), an in-app route. */
  join_path?: string | null
  /** Slug of the program the event belongs to (public page `/programs/:slug`). */
  program_slug?: string | null
  image_url?: string | null
  /** Direct slug of the source entity (for public routing /courses/{slug}) */
  slug?: string | null
  instructor?: { id: number; name: string } | null
  course?: { id: number; title: string; slug?: string | null; public_section?: string | null } | null
  learning_path?: { id: number; title: string; slug?: string | null } | null
  department?: { id: number; name_ar: string } | null
  owner?: { id: number; name: string } | null
  visibility: 'private' | 'department' | 'all' | 'participants'
  /** Meetings only: the meeting type and the lounge page to open it in. */
  meeting_type?: string | null
  details_url?: string | null
  can_edit: boolean
  can_join: boolean
}

export type CalendarEventInput = {
  title: string
  description?: string
  kind: 'meeting' | 'event' | 'task'
  start_at: string
  end_at?: string
  location?: string
  meeting_url?: string
  department_id?: number
  attendees?: number[]
  visibility: 'private' | 'department' | 'all'
}

export const WEBHOOK_PHASE_EVENTS = [
  'registration.created',
  'payment.confirmed',
  'certificate.issued',
  'task.completed',
  'meeting.created',
  'partner.requested',
  'support.ticket.created',
] as const

export type WebhookPhaseEvent = (typeof WEBHOOK_PHASE_EVENTS)[number]

export type WebhookEndpoint = {
  id: number
  url: string
  active: boolean
  events: WebhookPhaseEvent[]
  secret_hint_ar?: string
  created_at: string
  updated_at: string
}

export type WebhookDeliveryStatus = 'success' | 'failed' | 'pending'

export type WebhookDelivery = {
  id: number
  webhook_id: number
  event: WebhookPhaseEvent
  status: WebhookDeliveryStatus
  http_status?: number | null
  attempted_at: string
  duration_ms?: number | null
  detail_ar?: string | null
}

export type ApiTokenScope =
  | 'read:registrations'
  | 'read:courses'
  | 'write:webhooks'
  | 'read:reports'
  | 'write:forms'

export type ApiAccessTokenRow = {
  id: number
  name: string
  scopes: ApiTokenScope[]
  last_used_at: string | null
  created_at: string
  /** Prefix shown after masking — placeholder until backend supplies real prefix */
  token_preview?: string
}

export type MobileEndpointPreview = {
  path: string
  description_ar: string
  ready: boolean
}

export type MobileReadinessPayload = {
  api_online: boolean
  notification_bridge_ready: boolean
  offline_placeholder_ar: string
  roadmap: { id: string; label_ar: string; done: boolean }[]
  endpoints: MobileEndpointPreview[]
  dashboard_preview_ar: string[]
}
