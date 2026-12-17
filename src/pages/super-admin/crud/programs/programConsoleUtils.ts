import type { Course } from '@/types'
import type { AdminRegistrationRow } from '@/api/adminCoursesApi'
import { resolveCourseIsEnded } from '@/utils/courseEnded'
import { resolveProgramSchedule } from '@/utils/programSchedule'

export type ProgramKind = 'course' | 'workshop' | 'program' | 'track'

export const PROGRAM_KIND_LABEL: Record<ProgramKind, string> = {
  course: 'دورة',
  workshop: 'ورشة',
  program: 'برنامج',
  track: 'مسار',
}

export function inferProgramKind(c: Course): ProgramKind {
  const raw =
    c.program_kind ??
    (c as { program_type?: string }).program_type ??
    (c as { catalog_kind?: string }).catalog_kind ??
    (c as { kind?: string }).kind
  if (raw != null) {
    const s = String(raw).toLowerCase()
    if (s === 'full_program' || s.includes('برنامج')) return 'program'
    if (s === 'one_session') return 'workshop'
    if (s.includes('workshop') || s.includes('ورش')) return 'workshop'
    if (s.includes('track') || s.includes('مسار')) return 'track'
    if (s.includes('program')) return 'program'
    if (s.includes('course') || s.includes('دورة')) return 'course'
  }
  return 'course'
}

export function isPublishedCourse(c: Course): boolean {
  if (typeof c.is_published === 'boolean') return c.is_published
  if (typeof c.is_published === 'number') return c.is_published === 1
  const s = String(c.status ?? '').toLowerCase()
  return s === 'published' || s === 'active'
}

export function parseCourseStartTs(c: Course): number | null {
  const raw = c.start_date
  if (raw == null) return null
  const s = String(raw).trim()
  if (s === '' || s === '—') return null
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : null
}

export function missingCourseDate(c: Course): boolean {
  return parseCourseStartTs(c) == null
}

export function hasInstructor(c: Course): boolean {
  if (c.instructor_id != null && Number(c.instructor_id) > 0) return true
  if (c.instructor?.id != null && Number(c.instructor.id) > 0) return true
  const n = c.instructor_name
  return n != null && String(n).trim() !== '' && String(n) !== '—'
}

export function isUpcomingCourse(c: Course, from = Date.now(), horizonDays = 365): boolean {
  const t = parseCourseStartTs(c)
  if (t == null) return false
  return t >= from && t <= from + horizonDays * 86_400_000
}

export function isArchivedCourse(c: Course): boolean {
  const s = String(c.status ?? '').toLowerCase()
  return s === 'archived'
}

export function isDraftCourse(c: Course): boolean {
  if (isPublishedCourse(c)) return false
  if (isArchivedCourse(c)) return false
  return true
}

export function isScheduledCourse(c: Course): boolean {
  return !missingCourseDate(c)
}

/** «انتهت»: the shared rule (programSchedule via resolveCourseIsEnded) — the same as the server's ended counter and filter. */
export function isEndedCourse(c: Course, nowMs: number = Date.now()): boolean {
  return resolveCourseIsEnded(c, nowMs)
}

/** «جارية الآن»: a published program between its first start and its last end (programSchedule). */
export function isLiveCourse(c: Course, nowMs: number = Date.now()): boolean {
  return isPublishedCourse(c) && resolveProgramSchedule(c, nowMs).status === 'live'
}

export function countNewRegsForCourse(rows: AdminRegistrationRow[], courseId: number, days = 7): number {
  const cutoff = Date.now() - days * 86_400_000
  let n = 0
  for (const r of rows) {
    if (r.course_id !== courseId) continue
    if (!r.created_at) continue
    const ts = Date.parse(r.created_at)
    if (Number.isFinite(ts) && ts >= cutoff) n += 1
  }
  return n
}

/** The longest slug the server's name-based rule produces (`ProgramSlug::MAX_LENGTH`). */
export const PROGRAM_SLUG_MAX = 80

/** What the server uses when nothing usable is left (`ProgramSlug::FALLBACK`). */
export const PROGRAM_SLUG_FALLBACK = 'program'

/** Arabic diacritics (harakat, Quranic marks, superscript alef) and the tatweel: dropped, so «دَوْرَة» and «دورة» give the same slug. */
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g
/** Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits. */
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g
/** Any Arabic-block letter: transliterated with {@link ARABIC_TO_LATIN}, dropped when it has no Latin form (ة, ى, ٱ ...). */
const ARABIC_BLOCK_LETTER = /^[\u0600-\u06FF]$/
/**
 * The server's transliteration of Arabic letters (`Str::slug`, the rule every program link was made with): «الذكاء» → `althkaaa`.
 * A letter missing here is dropped (ة in «القيادة» → `alkyad`).
 */
const ARABIC_TO_LATIN: Record<string, string> = {
  ء: 'aa', آ: 'a', أ: 'a', ؤ: 'o', إ: 'a', ئ: 'y', ا: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'g', ح: 'h', خ: 'kh', د: 'd', ذ: 'th',
  ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'th', ع: 'aa', غ: 'gh', ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm',
  ن: 'n', ه: 'h', و: 'o', ي: 'y', ٵ: 'a', ٶ: 'o', ٸ: 'y', پ: 'p', چ: 'ch', ژ: 'zh', ک: 'k', گ: 'g', ی: 'y',
}
/** Latin letters `Str::ascii` folds to something other than their accent-less base. */
const LATIN_SPECIAL: Record<string, string> = {
  ß: 'ss', ẞ: 'ss', æ: 'ae', Æ: 'ae', œ: 'oe', Œ: 'oe', ø: 'o', Ø: 'o', đ: 'd', Đ: 'd', ð: 'd', Ð: 'd', ł: 'l', Ł: 'l', þ: 'th', Þ: 'th', ı: 'i',
}

/**
 * One character, as the server's `Str::slug` reads it: kept (a-z, 0-9), folded (A-Z, accented Latin), transliterated (Arabic), a
 * separator (`-`: spaces, dashes, `_`; `@` is `-at-`) or dropped (`''`: other punctuation, symbols, emoji). `null` when the server would
 * transliterate a letter in a way this screen cannot know for sure (Cyrillic, Greek, CJK letters, other digits ...).
 */
function mapSlugChar(ch: string): string | null {
  if (/^[a-z0-9]$/.test(ch)) return ch
  if (/^[A-Z]$/.test(ch)) return ch.toLowerCase()
  if (ARABIC_BLOCK_LETTER.test(ch) && /^\p{L}$/u.test(ch)) return ARABIC_TO_LATIN[ch] ?? ''
  if (ch === '@') return '-at-'
  if (/^[\s_\p{Pd}]$/u.test(ch)) return '-'
  if (/^\p{L}$/u.test(ch)) {
    if (LATIN_SPECIAL[ch]) return LATIN_SPECIAL[ch]
    // accented Latin folds to plain ASCII letters; anything else is the server's transliteration
    const folded = ch.normalize('NFKD').replace(/\p{M}/gu, '')
    if (/^[A-Za-z]+$/.test(folded)) return folded.toLowerCase()

    return null
  }
  if (/^\p{Nd}$/u.test(ch)) {
    const folded = ch.normalize('NFKD')

    return /^[0-9]$/.test(folded) ? folded : null
  }
  // currency and a few other symbols the server spells out in letters (€ → eur, £ → ps, © → c ...): not known here exactly
  if (/^[\p{Sc}©®™℠°]$/u.test(ch)) return null

  return ''
}

/** At most {@link PROGRAM_SLUG_MAX} characters, cut at a hyphen when the cut would split a word (`ProgramSlug::cap`). */
function capSlug(slug: string): string {
  const chars = Array.from(slug)
  if (chars.length <= PROGRAM_SLUG_MAX) return slug
  let cut = chars.slice(0, PROGRAM_SLUG_MAX).join('')
  if (chars[PROGRAM_SLUG_MAX] !== '-') {
    const last = cut.lastIndexOf('-')
    if (last > 0) cut = cut.slice(0, last)
  }

  return cut.replace(/^-+|-+$/g, '')
}

/**
 * The name-based slug, the server's `ProgramSlug::normalize` mirrored: NFKC; Arabic diacritics and tatweel removed; Arabic-Indic digits
 * → 0-9; Arabic transliterated to Latin (`Str::slug`), so the link stays readable when copied; Latin lowercased and folded to ASCII
 * (ß → ss); spaces and dashes → one hyphen; other punctuation dropped; trimmed; capped.
 * «ورشة Excel للمبتدئين» → `orsh-excel-llmbtdyyn`.
 *
 * `exact` is false when the text holds a letter the server transliterates (`Str::ascii`) in a way this screen cannot be sure of: the
 * slug is then only a guess, and the screen says «سيُولَّد عند الحفظ» instead of showing it. The server still decides uniqueness (`-2` ...).
 */
export function programSlugPreview(text: string): { slug: string; exact: boolean } {
  const s = text.normalize('NFKC').replace(ARABIC_MARKS, '').replace(ARABIC_DIGITS, (d) => {
    const code = d.charCodeAt(0)

    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660))
  })
  let out = ''
  let exact = true
  for (const ch of Array.from(s)) {
    const m = mapSlugChar(ch)
    if (m === null) {
      exact = false
      out += '-'
    } else {
      out += m
    }
  }

  return { slug: capSlug(out.replace(/-+/g, '-').replace(/^-+|-+$/g, '')), exact }
}

/** {@link programSlugPreview}'s slug (best effort when not exact). Empty when nothing usable is left. */
export function slugifyProgramName(text: string): string {
  return programSlugPreview(text).slug
}

/** A slug the admin typed, read as the server reads it (`ProgramSlug::normalizeInput`): a pasted percent-encoded slug is decoded first. */
export function programSlugInputPreview(input: string): { slug: string; exact: boolean } {
  let text = input.trim()
  if (text.includes('%')) {
    try {
      text = decodeURIComponent(text)
    } catch {
      /* not valid UTF-8 once decoded: read as typed, like the server */
    }
  }

  return programSlugPreview(text)
}

/** The slug a new program is expected to get from its title (the server's fallback when nothing usable is left). */
export function defaultSlugFromTitle(title: string): string {
  return slugifyProgramName(title) || PROGRAM_SLUG_FALLBACK
}
