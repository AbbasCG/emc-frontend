import type { LucideIcon } from 'lucide-react'

export type UserRole = 'student' | 'teacher' | 'instructor' | 'admin' | 'partner' | 'super_admin'

export type User = {
  id: number
  name: string
  email: string
  phone?: string | null
  city?: string | null
  country?: string | null
  gender?: string | null
  department?: string | null
  department_id?: number | null
  how_did_you_hear_about_us?: string | null
  instructor_bio?: string | null
  avatar_url?: string | null
  /** When API exposes verification / timestamps (may be omitted on lite payloads). */
  email_verified_at?: string | null
  created_at?: string | null
  updated_at?: string | null
  last_login_at?: string | null
  is_active?: boolean | null
  /** Backends may return extended roles beyond the frontend union — keep readable on profile. */
  role?: UserRole | string | null
  /** Permission slugs granted to this user — populated from the auth response alongside `user`. */
  permissions?: string[]
  /** True when user has at least one active TeamProfile with is_leader=true. Populated from /auth/me. */
  is_department_leader?: boolean
  /** True when this instructor teaches at least one course with requires_placement_test=true. Populated from /auth/me. Gates English Institute UI. */
  has_english_courses?: boolean
  /** Instructor only: false when every program taught is a one-session workshop (its sheet belongs to programs management). */
  has_attendance_courses?: boolean
  department_name?: string | null
  has_enrolled_courses?: boolean
  impact_points_balance?: number
  /** True when this account is linked to an ambassador record (any role): the menu then offers «ملف السفير». Populated from /auth/me. */
  is_ambassador?: boolean
  /** True while the account still uses the temporary password HR issued: the app allows nothing but the change-password page. */
  must_change_password?: boolean
  /** /auth/me only: true when this session is a super-admin impersonation (server-decided). Absent elsewhere. */
  is_impersonating?: boolean
  /**
   * Decided by the server for the signed-in user only (GET /profile, GET /auth/me; absent for other users and on older backends):
   * true when the profile data is kept by HR (a volunteer, or a volunteer converted to a department member), so the page shows it read-only.
   */
  profile_locked?: boolean
  /** IANA zone the person confirmed (e.g. Asia/Riyadh); null/absent until they confirm one. Program times are shown in it. */
  timezone?: string | null
  timezone_confirmed_at?: string | null
}

/** One meeting of a confirmed schedule, as UTC instants. */
export type PublicScheduleMoment = { starts_at_utc: string | null; ends_at_utc: string | null }

/** The confirmed schedule of a program (backend PublicProgramSchedule): `confirmed` false = «not set yet», whatever dates a draft carries. */
export type PublicProgramSchedule = {
  confirmed: boolean
  /** The zone the schedule was written in (Europe/Amsterdam). */
  timezone: string
  meetings_count: number
  first: PublicScheduleMoment | null
  last: PublicScheduleMoment | null
  /** The meeting that has not ended yet; null once every meeting is over. */
  next: PublicScheduleMoment | null
}

/** live = live meetings; self_paced = recorded, at the learner's own pace; blended = recorded content plus live meetings. */
export type ProgramLearningFormat = 'live' | 'self_paced' | 'blended'

/** The three interface / content languages of the platform (same codes as i18n `LangCode`). */
export type CourseTranslationLocale = 'ar' | 'en' | 'nl'

/** One language's copy of a program, as the backend will send it inside `translations`. Any field may be missing/null. */
export type CourseLocalizedText = {
  title?: string | null
  short_description?: string | null
  description?: string | null
}

/**
 * Per-language program copy: `{ ar: {...}, en: {...}, nl: {...} }` (any language may be absent).
 * Read it through `resolveCourseTitle` / `resolveCourseDescription` (`@/utils/courseLocalization`),
 * which fall back selected language → en → ar → the legacy top-level `title` / `short_description`,
 * so payloads without `translations` keep rendering exactly as before. Switching the interface
 * language re-resolves from this already-loaded object — no extra API request.
 */
export type CourseTranslations = Partial<Record<CourseTranslationLocale, CourseLocalizedText | null>>

export type Course = {
  id: number
  /** Legacy single-language title (kept as the final fallback when `translations` has no usable copy). */
  title: string
  slug: string
  description?: string | null
  short_description?: string | null
  /** Per-language copy (ar/en/nl) when the backend sends it; absent on older payloads. See CourseTranslations. */
  translations?: CourseTranslations | null
  instructor_name?: string | null
  type: 'free' | 'paid'
  price: number | string
  location?: string | null
  is_online: boolean | number
  start_date?: string | null
  end_date?: string | null
  /** The CONFIRMED schedule (detail answer only, GET /courses/{slug}); absent from lists and from an older API. */
  public_schedule?: PublicProgramSchedule | null
  /** How it is taught (see ProgramLearningFormat). Missing (older API) = live; a workshop is always live. */
  learning_format?: ProgramLearningFormat | null
  capacity?: number | null
  /** Canonical seat count from the backend: registrations that grant access plus pending-payment reservations (cancelled excluded). */
  seats_taken?: number | null
  /** `capacity - seats_taken` (never negative); null when the program has no capacity limit. */
  seats_remaining?: number | null
  /** Same rule enrollment enforces. Prefer this over comparing raw registration counts. */
  is_full?: boolean
  status?: string

  duration?: string | null
  training_hours?: number | null
  target_audience?: string | null
  /** Language the program is delivered in: a code ('ar' | 'en' | 'nl', maybe 'en-US') or free text from the backend. */
  language?: string | null
  level?: string | null
  study_days?: string | null
  study_time?: string | null
  certificate?: string | null
  course_image?: string | null
  /** Alternate media keys from various backends */
  image_url?: string | null
  /** Smaller card cover (bounded 800×450); falls back to image_url. */
  image_card_url?: string | null
  thumbnail?: string | null
  image?: string | null
  cover_image?: string | null
  /** Some APIs expose explicit free flag */
  is_free?: boolean | number | null
  /** True when this course requires payment before enrollment */
  is_paid?: boolean | null
  /** ISO 4217 currency code, e.g. 'EUR' */
  currency?: string | null
  seats_count?: number | null
  delivery_type?: string | null

  instructor?: {
    id: number
    name: string
    title?: string | null
    bio?: string | null
    image?: string | null
  } | null

  features?: {
    id: number
    course_id?: number
    title: string
    sort_order?: number
  }[]

  /** Placement test requirement — set when backend indicates test is needed */
  requires_placement_test?: boolean
  requires_placement?: boolean

  /** Admin/catalog extensions — backends may omit any of these */
  program_kind?: string | null
  /** بعض الـ APIs تستخدم program_type بدلاً من program_kind */
  program_type?: string | null
  /** `workshops` | `courses`: the public section the server says this program is listed in (its address is /{section}/{slug}). */
  public_section?: string | null
  track_id?: number | null
  track?: { id: number; title?: string | null; slug?: string | null } | null
  track_title?: string | null
  department_id?: number | null
  department?: { id: number; name?: string | null } | null
  department_name?: string | null
  instructor_id?: number | null
  registrations_count?: number | null
  effective_enrollment_count?: number | null
  is_published?: boolean | number | null
  registration_open?: boolean | number | null
  start_time?: string | null
  end_time?: string | null
  meeting_link?: string | null
  /** One-session workshop: in-app route of the program page that holds the join button (`meeting_link` is then null). */
  join_url?: string | null
  location_type?: string | null
  /** عرض عربي محفوظ من لوحة الإدارة — يغيّر صفحة الزائر عند وجوده */
  session_format?: string | null
  prerequisites?: string | null
  learning_outcomes?: string | null
  keywords?: string | null
  admin_notes?: string | null

  /** Learning path membership — injected by AdminCourseController */
  learning_path?: {
    id: number
    title: string
    slug: string
    status: string
  } | null
  is_part_of_learning_path?: boolean
  learning_path_status?: string | null
  can_delete?: boolean
  can_archive?: boolean
  can_deactivate?: boolean
  lock_reason?: string | null

  /** Optional WhatsApp community link for the course (must start with https://chat.whatsapp.com/) */
  whatsapp_community_url?: string | null

  /** When true, student must supply registration_code at enroll time (code itself is never public) */
  requires_registration_code?: boolean
  /** Admin-only — never exposed on public course APIs */
  registration_code?: string | null

  /** Computed ended fields — returned by CourseResource, never stored in DB */
  is_ended?: boolean | null
  computed_status?: 'draft' | 'published' | 'archived' | 'ended' | string | null
  /** Timing-oriented lifecycle — cancelled/archived/upcoming/active/completed. Separate concept from computed_status. */
  lifecycle_status?: 'cancelled' | 'archived' | 'upcoming' | 'active' | 'completed' | string | null
  status_label_ar?: string | null

  /** The program schedule (ProgramScheduleStatus on the server; read with resolveProgramSchedule): ISO UTC instants. */
  schedule_status?: 'upcoming' | 'live' | 'ended' | 'unscheduled' | string | null
  schedule_starts_at?: string | null
  schedule_ends_at?: string | null
  next_meeting_starts_at?: string | null
  next_meeting_ends_at?: string | null
  /** false → the instants stand for Amsterdam dates only (show no time). */
  schedule_time_known?: boolean | null

  /** Effective instructor: course's own, or inherited from LP when course has none */
  instructor_source?: 'course' | 'learning_path' | null
  effective_instructor?: {
    id: number
    user_id?: number | null
    name: string
    email?: string | null
    title?: string | null
    profile_photo_url?: string | null
  } | null
}

export type CourseFilter = 'all' | 'free' | 'paid' | 'online' | 'offline'

export type DashboardStats = {
  enrolled_courses: number
  upcoming_sessions: number
  completed_certificates: number
  training_hours: number
}

export type ClassAssignment = {
  class_group_id: number
  name: string
  level_code?: string | null
  schedule_day?: string | null
  schedule_time?: string | null
  location_type?: string | null
  meeting_link?: string | null
  start_date?: string | null
  instructor_name?: string | null
  assigned_at?: string | null
}

export type Enrollment = {
  id: number
  course: Course
  enrolled_at: string
  completed_sessions: number
  total_sessions: number
  status: 'active' | 'completed' | 'pending'
  /** Placement test state from backend — preserved through normalization pipeline */
  placement_status?: string | null
  placement_score?: number | null
  placement_total?: number | null
  placement_percentage?: number | null
  placement_estimated_level?: string | null
  /** Oral assessment booking fields */
  oral_booking_status?: string | null
  oral_booking_starts_at?: string | null
  oral_booking_ends_at?: string | null
  oral_final_level?: string | null
  oral_score?: number | null
  can_start_learning?: boolean | null
  /** Class group assignment — set after instructor assigns the student */
  class_assignment?: ClassAssignment | null
  /** Production hotfix — canonical backend payment/placement eligibility block. */
  access?: import('@/api/studentApi').StudentCourseAccess | null
}

export type UpcomingSession = {
  id: number
  course_name: string
  date: string
  time?: string | null
  type: 'online' | 'offline'
  instructor_name?: string | null
  location?: string | null
  meeting_link?: string | null
  platform?: 'zoom' | 'meet' | 'teams' | null
}

export type Notification = {
  id: number
  title: string
  message: string
  type: 'info' | 'success' | 'warning'
  is_read: boolean
  created_at: string
}

export type StudentDashboard = {
  stats: DashboardStats
  enrollments: Enrollment[]
  upcoming_sessions: UpcomingSession[]
  notifications: Notification[]
}

// ---------------------------------------------------------------------------
// Teacher dashboard
// ---------------------------------------------------------------------------

export type TeacherStats = {
  total_students: number
  upcoming_sessions: number
  active_courses: number
  completion_rate: number
}

export type TeachingCourse = {
  id: number
  title: string
  slug: string
  student_count: number
  upcoming_sessions: number
  status: 'active' | 'completed' | 'upcoming'
}

export type TeacherDashboardData = {
  stats: TeacherStats
  courses: TeachingCourse[]
  upcoming_sessions: UpcomingSession[]
}

// ---------------------------------------------------------------------------
// Admin dashboard
// ---------------------------------------------------------------------------

export type AdminStats = {
  total_users: number
  active_courses: number
  total_enrollments: number
  total_programs: number
  pending_payments?: number
  workshop_requests?: number
  active_workshops?: number
  tracks_count?: number
  instructors_count?: number
  departments_count?: number
}

export type RecentRegistration = {
  id: number
  student_name: string
  course_name: string
  enrolled_at: string
  status: 'active' | 'pending' | 'completed'
}

export type AdminDashboardData = {
  stats: AdminStats
  recent_registrations: RecentRegistration[]
}

export type NavLinkItem = {
  label: string
  href: string
}

export type IconComponent = LucideIcon
