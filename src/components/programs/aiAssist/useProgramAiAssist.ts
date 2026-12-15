import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProgramDraftResult } from '@/api/aiDraftApi'
import type { PrefillNeedsDecision, WorkshopRequestProgramPrefill } from '@/api/workshopRequestsApi'
import { useAiDraftStatus } from '@/components/aiDraft/useAiDraftStatus'
import { parseBulletField } from '@/utils/coursePayload'

/**
 * The program form's two helpers, both of which only ever FILL the form (saving stays with the form's own buttons):
 *  - «من طلب الورشة»: the explicit values of a workshop request go into their real fields when those are empty;
 *    what the request only PROPOSES (dates, price, trainer) is listed as «يحتاج تحديدًا» and never written anywhere;
 *  - «اقتراح الذكاء الاصطناعي»: one request returns a suggested wording per field, shown next to that field until the
 *    manager uses it (button, or Tab on an empty field) or hides it (Esc / «إخفاء»).
 */

export type AssistField = 'title' | 'short_description' | 'description' | 'target_audience' | 'learning_outcomes' | 'requirements' | 'location_type'

export const ASSIST_FIELDS: readonly AssistField[] = ['title', 'short_description', 'description', 'target_audience', 'learning_outcomes', 'requirements', 'location_type']

export const ASSIST_FIELD_LABEL: Record<AssistField, string> = {
  title: 'العنوان',
  short_description: 'الوصف المختصر',
  description: 'الوصف الكامل',
  target_audience: 'الفئة المستهدفة',
  learning_outcomes: 'ماذا سيتعلم المشارك',
  requirements: 'المتطلبات المسبقة',
  location_type: 'نوع التقديم',
}

export const LOCATION_LABEL: Record<string, string> = { online: 'عن بُعد', offline: 'حضوري', hybrid: 'هجين' }

export type AssistBinding = {
  value: string
  set: (value: string) => void
  /** false when the form does not show this field right now (a workshop has no «المتطلبات المسبقة»). */
  available?: boolean
}

export type AssistBindings = Record<AssistField, AssistBinding>

export type SourceState =
  | { status: 'none' }
  | { status: 'loading'; requestId: number }
  | { status: 'ready'; requestId: number; prefill: WorkshopRequestProgramPrefill }
  | { status: 'forbidden' | 'error'; requestId: number }

type Options = {
  open: boolean
  /** Only a NEW program is filled from a request. */
  creating: boolean
  sourceWorkshopRequestId: number | null
  bindings: AssistBindings
}

/** The default of the form's «نوع التقديم»: still untouched, so the request's value may replace it. */
const DEFAULT_LOCATION = 'online'

function draftToSuggestions(result: ProgramDraftResult): Partial<Record<AssistField, string>> {
  const d = result.draft
  const out: Partial<Record<AssistField, string>> = {}
  if (d.title) out.title = d.title
  if (d.shortDescription) out.short_description = d.shortDescription
  if (d.description) out.description = d.description
  if (d.targetAudience) out.target_audience = d.targetAudience
  if (d.learningOutcomes.length > 0) out.learning_outcomes = d.learningOutcomes.join('\n')
  if (d.requirements.length > 0) out.requirements = d.requirements.join('\n')
  if (d.locationType) out.location_type = d.locationType

  return out
}

const same = (a: string, b: string) => a.trim() === b.trim()

export function useProgramAiAssist({ open, creating, sourceWorkshopRequestId, bindings }: Options) {
  const status = useAiDraftStatus()
  const canUseAi = Boolean(status?.enabled && status.can.program === true)
  const maxIdeaChars = status?.limits.maxTextChars ?? 4000

  // the latest field values, read by the async callbacks (never a stale render)
  const bindingsRef = useRef(bindings)
  useEffect(() => {
    bindingsRef.current = bindings
  })

  const sourceId = open && creating && sourceWorkshopRequestId && sourceWorkshopRequestId > 0 ? sourceWorkshopRequestId : null

  const [source, setSource] = useState<SourceState>({ status: 'none' })
  /** field → the value written from the request (the badge stays while the field still holds it). */
  const [fromRequest, setFromRequest] = useState<Partial<Record<AssistField, string>>>({})
  const [idea, setIdea] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<Partial<Record<AssistField, string>>>({})
  const [notes, setNotes] = useState<string[]>([])
  const [announcement, setAnnouncement] = useState('')

  // A new opening (or another request) starts clean — adjusted during render, the effects below only do I/O.
  const sessionKey = `${open ? 1 : 0}:${sourceId ?? ''}`
  const [seenKey, setSeenKey] = useState<string | null>(null)
  if (seenKey !== sessionKey) {
    setSeenKey(sessionKey)
    setSource(sourceId ? { status: 'loading', requestId: sourceId } : { status: 'none' })
    setFromRequest({})
    setIdea('')
    setBusy(false)
    setError(null)
    setSuggestions({})
    setNotes([])
    setAnnouncement('')
  }

  // ── prefill from the workshop request (nothing is saved) ──
  useEffect(() => {
    if (!sourceId) return
    const ctrl = new AbortController()
    void import('@/api/workshopRequestsApi')
      .then((api) => api.fetchWorkshopRequestProgramPrefill(sourceId, ctrl.signal))
      .then((res) => {
        if (ctrl.signal.aborted) return
        if (!res.ok) {
          if (res.aborted) return
          setSource({ status: res.status === 403 ? 'forbidden' : 'error', requestId: sourceId })
          return
        }
        const b = bindingsRef.current
        const from = res.prefill.fromRequest
        const filled: Partial<Record<AssistField, string>> = {}
        const fillEmpty = (field: AssistField, value: string) => {
          if (!value) return
          if (b[field].value.trim() === '') b[field].set(value)
          else if (!same(b[field].value, value)) return
          filled[field] = value
        }
        fillEmpty('title', from.title)
        fillEmpty('target_audience', from.targetAudience)
        // the request's «المواضيع والمحاور» are free text: the full description is the field that takes them as written
        fillEmpty('description', from.topics)
        if (from.locationType) {
          const current = b.location_type.value
          if (current === '' || current === DEFAULT_LOCATION) b.location_type.set(from.locationType)
          if (current === '' || current === DEFAULT_LOCATION || current === from.locationType) filled.location_type = from.locationType
        }
        setFromRequest(filled)
        setSource({ status: 'ready', requestId: sourceId, prefill: res.prefill })
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setSource({ status: 'error', requestId: sourceId })
      })

    return () => ctrl.abort()
  }, [sourceId])

  // ── AI suggestions ──
  const aiCtrl = useRef<AbortController | null>(null)
  useEffect(() => () => aiCtrl.current?.abort(), [])
  useEffect(() => {
    if (!open) aiCtrl.current?.abort()
  }, [open])

  const linkedRequestId = source.status === 'ready' ? source.requestId : null
  const hasContext = Boolean(bindings.title.value.trim() || bindings.description.value.trim() || linkedRequestId)
  const ideaRequired = !hasContext

  const suggest = useCallback(async () => {
    if (!canUseAi || busy) return
    if (ideaRequired && !idea.trim()) {
      setError('اكتب فكرة مختصرة عن البرنامج أولًا، أو ابدأ بالعنوان أو الوصف.')
      return
    }
    aiCtrl.current?.abort()
    const ctrl = new AbortController()
    aiCtrl.current = ctrl
    const b = bindingsRef.current
    const list = (f: AssistField) => (b[f].available === false ? undefined : parseBulletField(b[f].value))
    setBusy(true)
    setError(null)
    setAnnouncement('جارٍ تجهيز الاقتراحات…')
    try {
      const api = await import('@/api/aiDraftApi')
      const result = await api.requestProgramDraft(
        {
          ...(idea.trim() ? { idea: idea.trim().slice(0, maxIdeaChars) } : {}),
          ...(linkedRequestId ? { workshop_request_id: linkedRequestId } : {}),
          fields: {
            title: b.title.value,
            short_description: b.short_description.value,
            description: b.description.value,
            target_audience: b.target_audience.value,
            learning_outcomes: list('learning_outcomes'),
            requirements: list('requirements'),
          },
        },
        ctrl.signal,
      )
      if (ctrl.signal.aborted) return
      const next = draftToSuggestions(result)
      const latest = bindingsRef.current
      const shown = ASSIST_FIELDS.filter((f) => next[f] !== undefined && latest[f].available !== false && !same(latest[f].value, next[f]!))
      setSuggestions(next)
      setNotes(result.needsConfirmation)
      setAnnouncement(
        shown.length > 0 ?
          `جاهزة ${shown.length} اقتراحات بجانب حقولها: ${shown.map((f) => ASSIST_FIELD_LABEL[f]).join('، ')}. لا يُحفظ شيء قبل الضغط على زر الحفظ.`
        : 'لم تُضف الخدمة اقتراحًا جديدًا على ما في الحقول.',
      )
    } catch (e) {
      if (ctrl.signal.aborted) return
      const { AiDraftError } = await import('@/api/aiDraftApi')
      if (e instanceof AiDraftError && e.code === 'aborted') return
      const message = e instanceof AiDraftError ? e.message : 'تعذّر تجهيز الاقتراحات الآن.'
      setError(`${message} يمكنك متابعة تعبئة النموذج يدويًا.`)
      setAnnouncement('')
    } finally {
      if (aiCtrl.current === ctrl) {
        aiCtrl.current = null
        setBusy(false)
      }
    }
  }, [canUseAi, busy, ideaRequired, idea, maxIdeaChars, linkedRequestId])

  /** A suggestion is shown only while it differs from the field and the field is on screen. */
  const visibleSuggestion = useCallback(
    (field: AssistField): string | null => {
      const s = suggestions[field]
      if (s === undefined || !canUseAi) return null
      const b = bindings[field]
      if (b.available === false || same(b.value, s)) return null
      return s
    },
    [suggestions, bindings, canUseAi],
  )

  const drop = useCallback((field: AssistField) => {
    setSuggestions((prev) => {
      const next = { ...prev }
      delete next[field]
      return next
    })
  }, [])

  const accept = useCallback(
    (field: AssistField) => {
      const s = visibleSuggestion(field)
      if (s === null) return
      bindingsRef.current[field].set(s)
      drop(field)
      setAnnouncement(`استُخدم الاقتراح في «${ASSIST_FIELD_LABEL[field]}».`)
    },
    [visibleSuggestion, drop],
  )

  const dismiss = useCallback(
    (field: AssistField) => {
      drop(field)
      setAnnouncement(`أُخفي اقتراح «${ASSIST_FIELD_LABEL[field]}».`)
    },
    [drop],
  )

  /** Text fields that are empty right now and have a suggestion (the select is never «empty»: it changes only by an explicit use). */
  const emptyTargets = useMemo(
    () => ASSIST_FIELDS.filter((f) => f !== 'location_type' && visibleSuggestion(f) !== null && bindings[f].value.trim() === ''),
    [visibleSuggestion, bindings],
  )

  const applyToEmpty = useCallback(() => {
    if (emptyTargets.length === 0) return
    for (const f of emptyTargets) {
      const s = suggestions[f]
      if (s !== undefined) bindingsRef.current[f].set(s)
    }
    setSuggestions((prev) => {
      const next = { ...prev }
      for (const f of emptyTargets) delete next[f]
      return next
    })
    setAnnouncement(`طُبّقت الاقتراحات على ${emptyTargets.length} من الحقول الفارغة.`)
  }, [emptyTargets, suggestions])

  /** «من طلب الورشة» stays while the field still holds the request's value. */
  const isFromRequest = useCallback(
    (field: AssistField): boolean => {
      const v = fromRequest[field]
      return v !== undefined && bindings[field].available !== false && same(bindings[field].value, v)
    },
    [fromRequest, bindings],
  )

  const needsDecision: PrefillNeedsDecision[] = source.status === 'ready' ? source.prefill.needsDecision : []
  const visibleCount = ASSIST_FIELDS.filter((f) => visibleSuggestion(f) !== null).length

  return {
    canUseAi,
    source,
    needsDecision,
    notes,
    idea,
    setIdea,
    ideaRequired,
    maxIdeaChars,
    busy,
    error,
    suggest,
    visibleSuggestion,
    visibleCount,
    emptyTargets,
    accept,
    dismiss,
    applyToEmpty,
    isFromRequest,
    announcement,
    /** Sent to the AI only when the prefill succeeded (= the user may view the request). */
    linkedRequestId,
    /** Sent as `source_workshop_request_id` on create unless the server refused the request (403); it checks again on save. */
    saveSourceRequestId: source.status === 'none' || source.status === 'forbidden' ? null : source.requestId,
  }
}

export type ProgramAiAssist = ReturnType<typeof useProgramAiAssist>
