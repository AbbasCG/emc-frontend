import axios from 'axios'
import apiClient from './axios'
import { maskContactData } from '@/components/aiDraft/privateData'
import { ContentApiError, normalizeAssistApply, toContentError, type AssistApply, type Platform } from './marketingContentApi'

export type { AssistApply, AssistApplyPath } from './marketingContentApi'

/**
 * The card's text assistant («تحسين النص» / «تحسين العنوان» / «تكييف النص للمنصة»), contract batch 1 §3:
 *
 *   POST /marketing/content/pieces/{id}/assist     { target, mode: improve | proofread | shorten, current?, max_chars? }
 *   POST /marketing/content/versions/{id}/assist   { mode: adapt | proofread | shorten, current?, max_chars? }
 *
 * The server proposes a text from the editor's text and the EMC program record (date and time in Mecca | Netherlands, price,
 * link — never from the model). Nothing is saved here: accepting a suggestion goes through the card's EXISTING save path for that
 * field / version (PATCH piece, PATCH version, or the revision path of a published text), so drafts and review rules apply unchanged.
 */

const BASE = '/marketing/content'
const silent = { skipErrorToast: true as const }

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: unknown): Raw => (isObj(v) ? v : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback)
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const intOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v)))

/** Base fields of the card the assistant may improve (the title is a headline: one line, at most 80 characters). */
export const ASSIST_FIELDS = ['caption', 'audience', 'message', 'cta', 'design_text', 'title'] as const
export type AssistField = (typeof ASSIST_FIELDS)[number]

/** What the assistant is asked to do: improve (a base field) or adapt (a platform version), Arabic proofreading only, or shorten. */
export type PieceAssistMode = 'improve' | 'proofread' | 'shorten'
export type VersionAssistMode = 'adapt' | 'proofread' | 'shorten'
export type AssistMode = PieceAssistMode | VersionAssistMode
export const PIECE_ASSIST_MODES: readonly PieceAssistMode[] = ['improve', 'proofread', 'shorten']
export const VERSION_ASSIST_MODES: readonly VersionAssistMode[] = ['adapt', 'proofread', 'shorten']
const ALL_MODES: readonly AssistMode[] = ['improve', 'adapt', 'proofread', 'shorten']

/** The target length a «اختصار» may ask for (server range). */
export const SHORTEN_MIN_CHARS = 20
export const SHORTEN_MAX_CHARS = 6000

/**
 * `kind` names the endpoint (a base field or a version); `mode` defaults to improve / adapt; `maxChars` is sent with «اختصار» only
 * (none = the server's default: the platform limit or 70 % of the text, 60 for a title).
 */
export type AssistRequest =
  | { kind: 'improve'; pieceId: number; field: AssistField; text: string; mode?: PieceAssistMode; maxChars?: number | null }
  | { kind: 'adapt'; versionId: number; text: string; mode?: VersionAssistMode; maxChars?: number | null }

/** A fact the suggestion used, as a labelled line («التاريخ», «السعر», «الرابط»). */
export interface AssistFact {
  key: 'program' | 'date' | 'time' | 'price' | 'link'
  label: string
  value: string
  /**
   * The link fact only (contract §5 `facts_used.link_kind`): `platform` = that platform's active `?via=` link (its registrations are
   * counted for the platform), `public` = the plain public page («الرابط العام»), null = not said (older answer).
   */
  linkKind?: 'platform' | 'public' | null
}

/** How the assistant window names the link it used. */
export const LINK_KIND_LABELS: Record<'platform' | 'public', string> = {
  platform: 'رابط التسجيل للمنصة',
  public: 'الصفحة العامة (بلا رابط منصة)',
}

/**
 * A note shown with the suggestion: `check` = something left in the text for the user to verify («تحقّق من …»), `warn` = the
 * suggestion was changed against the EMC record («صُحّح السعر من سجل EMC.»), `info` = anything else.
 */
export interface AssistNote {
  message: string
  tone: 'info' | 'warn' | 'check'
}

export interface AssistSuggestion {
  suggestion: string
  /** The text the suggestion was made from (what the editor held when asking). */
  current: string
  platform: Platform | null
  facts: AssistFact[]
  notes: AssistNote[]
  /** Limits of the suggestion: the platform's (a version) or the «اختصار» target; null = none said. */
  limits: { maxChars: number | null; hashtags: number | null } | null
  /** The deterministic local provider answered (no model). */
  mock: boolean
  /** The mode the server answered for (null = not said). */
  mode: AssistMode | null
  /** May this suggestion be saved where it was asked (drafts only); null = not said (older answer: the card's own rule applies). */
  apply: AssistApply | null
}

export type CorrectionAction = 'replaced' | 'removed' | 'flagged'

/** What a correction is about; `f` = the subject is feminine / plural (the verb agrees). */
const CORRECTION_SUBJECTS: Record<string, { label: string; f?: true }> = {
  link: { label: 'الرابط' },
  contact: { label: 'بيانات التواصل', f: true },
  price: { label: 'السعر' },
  discount: { label: 'الخصم' },
  date: { label: 'التاريخ' },
  weekday: { label: 'اسم اليوم' },
  time: { label: 'الوقت' },
  relative_date: { label: 'التاريخ النسبي (مثل «غدًا»)' },
}

/** Words that tie a server note to a correction type. */
const CORRECTION_KEYWORDS: Record<string, string[]> = {
  link: ['رابط', 'الرابط'],
  contact: ['تواصل', 'هاتف', 'بريد', 'جوال'],
  price: ['سعر', 'السعر', 'مجان'],
  discount: ['خصم', 'الخصم'],
  date: ['تاريخ', 'التاريخ'],
  weekday: ['اسم اليوم', 'يوم'],
  time: ['وقت', 'الوقت', 'الساعة'],
  relative_date: ['غدًا', 'غدا', 'نسبي', 'بعد غد'],
}

/** A note that announces a correction (corrected / removed / check) of a type the corrections list already shows. */
export function duplicatesCorrection(note: string, types: string[]): boolean {
  if (!note || types.length === 0) return false
  if (!/صُ?حّ?ح|حُ?ذف|تحقّ?ق|استُ?بدل/.test(note)) return false

  return types.some((t) => (CORRECTION_KEYWORDS[t] ?? []).some((k) => note.includes(k)))
}

/** The Arabic line of one correction (v3 `action`; older answers: a replacement value means replaced, else removed). */
export function correctionNote(c: { type: string; action: CorrectionAction; found: string | null }): AssistNote {
  const { label, f } = CORRECTION_SUBJECTS[c.type] ?? { label: 'معلومة' }
  if (c.action === 'flagged') {
    // A masked link is never echoed back; any other value is quoted so the user can find it in the text.
    const quoted = c.found && !c.found.startsWith('[') ? ` «${c.found}»` : ''

    return { message: `تحقّق من ${label}${quoted} قبل الحفظ؛ تُرك في النص كما هو.`, tone: 'check' }
  }
  if (c.action === 'replaced') return { message: `${f ? 'صُحّحت' : 'صُحّح'} ${label} من سجل EMC.`, tone: 'warn' }

  return { message: c.type === 'contact' ? 'حُذفت بيانات التواصل من الاقتراح.' : `${f ? 'حُذفت' : 'حُذف'} ${label}: لا يطابق سجل EMC.`, tone: 'warn' }
}

function factsOf(v: unknown): AssistFact[] {
  const f = obj(v)
  const out: AssistFact[] = []
  const program = strOrNull(f.program_title)
  if (program) out.push({ key: 'program', label: 'البرنامج', value: program })
  const date = isObj(f.date) ? strOrNull(f.date.label) : strOrNull(f.date)
  if (date) out.push({ key: 'date', label: 'التاريخ', value: date })
  if (isObj(f.time)) {
    const label = strOrNull(f.time.label)
    const mecca = strOrNull(f.time.mecca)
    const nl = strOrNull(f.time.nl)
    const value = label ?? (mecca ? `${mecca} بتوقيت مكة${nl ? ` | ${nl} بتوقيت هولندا` : ''}` : null)
    if (value) out.push({ key: 'time', label: 'الوقت (مكة | هولندا)', value })
  }
  const price = isObj(f.price) ? strOrNull(f.price.label) : strOrNull(f.price)
  if (price) out.push({ key: 'price', label: 'السعر', value: price })
  const link = strOrNull(f.link)
  const linkKind = f.link_kind === 'platform' || f.link_kind === 'public' ? f.link_kind : null
  if (link) out.push({ key: 'link', label: 'الرابط', value: link, linkKind })

  return out
}

export function normalizeAssistSuggestion(v: unknown, currentFallback = ''): AssistSuggestion {
  const r = obj(v)
  const notes: AssistNote[] = []
  const seen = new Set<string>()
  const add = (message: string, tone: AssistNote['tone']) => {
    if (!message || seen.has(message)) return
    seen.add(message)
    notes.push({ message, tone })
  }
  // Each correction is its own line («تحقّق من …» first: those need the user), then the server's notes (a same line shows once).
  const corrections = arr(r.corrections)
    .filter(isObj)
    .map((c) => {
      const action: CorrectionAction =
        c.action === 'replaced' || c.action === 'removed' || c.action === 'flagged' ? c.action
        : strOrNull(c.replaced_with) ? 'replaced'
        : 'removed'

      return correctionNote({ type: str(c.type), action, found: strOrNull(c.found) })
    })
  for (const n of [...corrections.filter((x) => x.tone === 'check'), ...corrections.filter((x) => x.tone !== 'check')]) add(n.message, n.tone)
  // A server note that words a correction already listed above is dropped (v4 stops sending them; older answers still do).
  const correctedTypes = arr(r.corrections).filter(isObj).map((c) => str(c.type))
  for (const n of arr(r.notes)) {
    const message = typeof n === 'string' ? n.trim() : isObj(n) ? str(n.message).trim() : ''
    if (duplicatesCorrection(message, correctedTypes)) continue
    add(message, /صُحّح|صحّح|غير متاح|غير معتمد|حُذف/.test(message) ? 'warn' : 'info')
  }
  const limits = isObj(r.limits) ? { maxChars: intOrNull(r.limits.max_chars), hashtags: intOrNull(r.limits.hashtags) } : null

  return {
    suggestion: str(r.suggestion),
    current: typeof r.current === 'string' ? r.current : currentFallback,
    platform: strOrNull(r.platform) as Platform | null,
    facts: factsOf(r.facts_used),
    notes,
    limits,
    mock: r.mock === true,
    mode: typeof r.mode === 'string' && (ALL_MODES as readonly string[]).includes(r.mode) ? (r.mode as AssistMode) : null,
    apply: normalizeAssistApply(r.apply),
  }
}

/** The longest text the assistant reads (server cap; a 422 ASSIST_TEXT_TOO_LONG answer updates it). */
export const ASSIST_DEFAULT_MAX_INPUT = 6000
let maxInput = ASSIST_DEFAULT_MAX_INPUT

export function assistMaxInput(): number {
  return maxInput
}

export function tooLongMessage(max: number, length?: number): string {
  return `النص أطول مما يقبله المساعد (الحد الأقصى للأحرف: ${max}${length ? `؛ نصك: ${length}` : ''}). اختصره ثم أعد المحاولة.`
}

export const ASSIST_OFF_MESSAGE = 'مساعد المحتوى غير مفعّل حاليًا.'

// «feature_disabled» (404): the assistant is off for everyone, so every button on the page goes quiet until the next load.
let assistOff = false
const listeners = new Set<() => void>()

export function isAssistOff(): boolean {
  return assistOff
}

export function subscribeAssistOff(listener: () => void): () => void {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

/** Tests / a fresh page: the assistant counts as on again and the default cap returns. */
export function resetAssistState(): void {
  maxInput = ASSIST_DEFAULT_MAX_INPUT
  if (assistOff) {
    assistOff = false
    listeners.forEach((l) => l())
  }
}

function markAssistOff() {
  if (assistOff) return
  assistOff = true
  listeners.forEach((l) => l())
}

/** Ask for a suggestion. Nothing is written; the answer is only shown until the user accepts, edits or ignores it. */
export async function requestAssist(req: AssistRequest, signal?: AbortSignal): Promise<AssistSuggestion> {
  if (assistOff) throw new ContentApiError({ status: 404, code: 'feature_disabled', message: ASSIST_OFF_MESSAGE })
  // Over the known cap: the server would refuse it, so nothing is sent.
  if (req.text.length > maxInput) throw new ContentApiError({ status: 422, code: 'ASSIST_TEXT_TOO_LONG', message: tooLongMessage(maxInput, req.text.length) })
  // An empty editor sends no `current`, so the server falls back to the saved text (or, for an empty version, the caption).
  // A likely email / phone number never leaves the browser: the copy that is sent carries «[بريد محذوف]» / «[هاتف محذوف]»
  // instead (the window warned about it); the editor's own text is unchanged.
  const empty = req.text.trim() === ''
  const current = empty ? {} : { current: maskContactData(req.text) }
  const mode = req.mode ?? (req.kind === 'improve' ? 'improve' : 'adapt')
  const limit = mode === 'shorten' && req.maxChars != null ? { max_chars: req.maxChars } : {}
  const [url, body] =
    req.kind === 'improve' ?
      [`${BASE}/pieces/${req.pieceId}/assist`, { target: req.field, mode, ...current, ...limit }]
    : [`${BASE}/versions/${req.versionId}/assist`, { mode, ...current, ...limit }]
  try {
    const res = await apiClient.post(url, body, { ...silent, signal })
    const s = normalizeAssistSuggestion(obj(res.data).data, req.text)

    // «النص الحالي» is what the editor holds (what a save replaces), not the masked copy the server read.
    return empty ? s : { ...s, current: req.text }
  } catch (e) {
    const err = toContentError(e)
    if (err.code === 'feature_disabled') {
      markAssistOff()
      throw new ContentApiError({ status: err.status, code: err.code, message: ASSIST_OFF_MESSAGE })
    }
    if (err.code === 'ASSIST_TEXT_TOO_LONG') {
      const data = axios.isAxiosError(e) ? obj(e.response?.data) : {}
      const max = intOrNull(data.max_chars)
      if (max !== null && max > 0) maxInput = max
      throw new ContentApiError({ status: err.status, code: err.code, message: tooLongMessage(maxInput, req.text.length) })
    }
    throw err
  }
}
