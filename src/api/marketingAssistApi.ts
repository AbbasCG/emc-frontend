import apiClient from './axios'
import { toContentError, type Platform } from './marketingContentApi'

/**
 * The card's text assistant («تحسين النص» / «تكييف النص للمنصة»):
 *
 *   POST /marketing/content/pieces/{id}/assist     { target, mode: 'improve', current? }
 *   POST /marketing/content/versions/{id}/assist   { mode: 'adapt', current? }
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

/** Base fields of the card the assistant may improve. */
export const ASSIST_FIELDS = ['caption', 'audience', 'message', 'cta', 'design_text'] as const
export type AssistField = (typeof ASSIST_FIELDS)[number]

export type AssistRequest = { kind: 'improve'; pieceId: number; field: AssistField; text: string } | { kind: 'adapt'; versionId: number; text: string }

/** A fact the suggestion used, as a labelled line («التاريخ», «السعر», «الرابط»). */
export interface AssistFact {
  key: 'program' | 'date' | 'time' | 'price' | 'link'
  label: string
  value: string
}

/** A note shown with the suggestion; `warn` for a correction made from the EMC record («صُحّح السعر من سجل EMC»). */
export interface AssistNote {
  message: string
  tone: 'info' | 'warn'
}

export interface AssistSuggestion {
  suggestion: string
  /** The text the suggestion was made from (what the editor held when asking). */
  current: string
  platform: Platform | null
  facts: AssistFact[]
  notes: AssistNote[]
  /** Platform limits of an adapted text (version adapt only). */
  limits: { maxChars: number | null; hashtags: number | null } | null
  /** The deterministic local provider answered (no model). */
  mock: boolean
}

const CORRECTION_LABELS: Record<string, string> = { link: 'الرابط', price: 'السعر', date: 'التاريخ', weekday: 'اسم اليوم', time: 'الوقت' }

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
  if (link) out.push({ key: 'link', label: 'الرابط', value: link })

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
  // Each correction is its own warning line, then the server's notes (a note wording the same line is shown once).
  for (const c of arr(r.corrections)) {
    if (!isObj(c)) continue
    const label = CORRECTION_LABELS[str(c.type)] ?? 'معلومة'
    add(strOrNull(c.replaced_with) ? `صُحّح ${label} من سجل EMC.` : `حُذف ${label} غير الموجود في سجل EMC.`, 'warn')
  }
  for (const n of arr(r.notes)) {
    const message = typeof n === 'string' ? n.trim() : isObj(n) ? str(n.message).trim() : ''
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
  }
}

/** Ask for a suggestion. Nothing is written; the answer is only shown until the user accepts, edits or ignores it. */
export async function requestAssist(req: AssistRequest, signal?: AbortSignal): Promise<AssistSuggestion> {
  // An empty editor sends no `current`, so the server falls back to the saved text (or, for an empty version, the caption).
  const current = req.text.trim() === '' ? {} : { current: req.text }
  const [url, body] =
    req.kind === 'improve' ?
      [`${BASE}/pieces/${req.pieceId}/assist`, { target: req.field, mode: 'improve', ...current }]
    : [`${BASE}/versions/${req.versionId}/assist`, { mode: 'adapt', ...current }]
  try {
    const res = await apiClient.post(url, body, { ...silent, signal })

    return normalizeAssistSuggestion(obj(res.data).data, req.text)
  } catch (e) {
    throw toContentError(e)
  }
}
