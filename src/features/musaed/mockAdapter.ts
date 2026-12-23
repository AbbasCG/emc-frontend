import { sectionLabel } from './sections'
import { MusaedConnectionError, type MusaedAdapter, type MusaedAskRequest, type MusaedReply, type MusaedSource } from './types'

/**
 * Phase 1 — a LOCAL, deterministic stand-in for the assistant. No network, no storage, no real data: every reply is
 * `synthetic: true` and every source is an example (`href: null`). The outcome depends on keywords, so every UI state can be
 * demoed:
 *   - another person's data («زميل», «راتب», «رواتب», a grade of someone else)  → refused
 *   - «غير موجود», or text with no Arabic letters / too short to be a question → no_answer
 *   - «انقطاع» → MusaedConnectionError on the first try of that message, an answer on the retry
 *   - anything else → an answer with 1–3 example sources
 */

export interface MockAdapterOptions {
  /** Reply delay in ms. Default: 700–1200 ms, derived from the message (deterministic). Pass 0 in tests. */
  delayMs?: number | ((req: MusaedAskRequest) => number)
}

const REFUSE_PATTERN = /زميل|راتب|رواتب|(?:درجة|درجات|علامة|علامات|تقييم)\s+(?:الطالب|طالب|زميل|شخص|موظف|فلان)/
const NO_ANSWER_PATTERN = /غير\s*موجود/
const CONNECTION_PATTERN = /انقطاع/
const ARABIC_LETTER = /[\u0621-\u064A]/

/** Small stable hash (FNV-1a) so delays, texts and sources are the same for the same question. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function isNonsense(message: string): boolean {
  const compact = message.replace(/\s+/g, '')
  return compact.length < 3 || !ARABIC_LETTER.test(compact)
}

const ANSWER_OPENINGS = [
  'بحسب البيانات التجريبية المتاحة في قسم {section}، هذه خلاصة سريعة:',
  'هذا ما وجدته في أمثلة قسم {section}:',
  'إليك ملخصًا تجريبيًا من قسم {section}:',
] as const

const ANSWER_BODIES = [
  'هناك ثلاثة عناصر تحتاج إلى متابعتك، أقدمها منذ يومين، والبقية ضمن الموعد المحدد. أنصح بالبدء بالأقدم ثم مراجعة الباقي بالترتيب.',
  'أغلب العمل يسير كما هو مخطط له، وعنصر واحد ينتظر قرارًا منك قبل أن يكمل الفريق. يمكنك فتحه من الصفحة الحالية ومراجعته.',
  'الأرقام هذا الأسبوع أعلى قليلًا من الأسبوع الماضي، والفرق الأبرز في العناصر التي أُغلقت في موعدها.',
] as const

const SOURCE_TITLES = [
  'ملخص أسبوعي (مثال)',
  'سجل المتابعة (مثال)',
  'دليل الإجراءات (مثال)',
  'تقرير القسم (مثال)',
  'محضر آخر اجتماع (مثال)',
] as const

function pick<T>(items: readonly T[], seed: number): T {
  return items[seed % items.length] as T
}

function buildSources(seed: number, req: MusaedAskRequest, requestId: string): MusaedSource[] {
  const count = 1 + (seed % 3) // 1–3
  const label = sectionLabel(req.section)
  return Array.from({ length: count }, (_, i) => ({
    id: `${requestId}-src-${i + 1}`,
    title: pick(SOURCE_TITLES, seed + i),
    section: label,
    href: null,
  }))
}

function defaultDelay(req: MusaedAskRequest): number {
  return 700 + (hash(req.message) % 501) // 700–1200 ms
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function createMockAdapter(options: MockAdapterOptions = {}): MusaedAdapter {
  let counter = 0
  /** Messages that already failed once with «انقطاع»: their retry succeeds. Lives in memory only. */
  const failedOnce = new Set<string>()

  return {
    async ask(req, { signal }) {
      counter += 1
      const requestId = `mock-${counter}`
      const message = req.message.trim()
      const seed = hash(`${req.section}|${message}`)
      const delay = typeof options.delayMs === 'function' ? options.delayMs(req) : options.delayMs ?? defaultDelay(req)

      await wait(Math.max(0, delay), signal)

      if (CONNECTION_PATTERN.test(message) && !failedOnce.has(message)) {
        failedOnce.add(message)
        throw new MusaedConnectionError()
      }
      if (REFUSE_PATTERN.test(message)) {
        return { kind: 'refused', synthetic: true, requestId } satisfies MusaedReply
      }
      if (NO_ANSWER_PATTERN.test(message) || isNonsense(message)) {
        return {
          kind: 'no_answer',
          text: 'لم أجد إجابة لهذا السؤال في البيانات التجريبية المتاحة لي.',
          synthetic: true,
          requestId,
        } satisfies MusaedReply
      }
      const opening = pick(ANSWER_OPENINGS, seed).replace('{section}', sectionLabel(req.section))
      return {
        kind: 'answer',
        text: `${opening}\n${pick(ANSWER_BODIES, seed >>> 3)}`,
        sources: buildSources(seed, req, requestId),
        synthetic: true,
        requestId,
      } satisfies MusaedReply
    },
  }
}
