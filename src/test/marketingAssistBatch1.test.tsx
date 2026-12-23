import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Marketing assist batch 1 (contract 2026-12-23): «استخدام الاقتراح» is draft-only (approved / scheduled / pending versions are
 * preview-only, with the server's reason and «نسخ الاقتراح»), a new revision of a published text says «حفظ كمراجعة مسودة», a refused
 * save is shown in the window, the mode chooser (improve or adapt / «تدقيق لغوي» / «اختصار»), «تحسين العنوان», the AI-assisted
 * marker in the activity log (M6) and the contact-data warning before sending (M8).
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const api = await import('@/api/marketingContentApi')
const assistApi = await import('@/api/marketingAssistApi')
const { APPLY_REASONS, hasMaskedContact, MASKED_CONTACT_REASON, pieceStageReason } = await import('@/components/marketingContent/assist/applyRule')
const { usePieceDetail } = await import('@/components/marketingContent/card/usePieceDetail')
const { default: ContentTab } = await import('@/components/marketingContent/card/ContentTab')
const { default: VersionsTab } = await import('@/components/marketingContent/card/VersionsTab')
const { default: ReviewTab } = await import('@/components/marketingContent/card/ReviewTab')

type Raw = Record<string, unknown>

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const instagram = (over: Raw = {}): Raw => ({ id: 70, platform: 'instagram', is_active: true, status: 'draft', text: 'نص إنستغرام', lock_version: 2, ...over })
const linkedin = (over: Raw = {}): Raw => ({ id: 71, platform: 'linkedin', is_active: true, status: 'published', text: 'نص منشور', lock_version: 3, revisions: [], ...over })

const rawPiece = (over: Raw = {}): Raw => ({
  id: 7,
  campaign: { id: 3, title: 'حملة' },
  type: 'post',
  title: 'إعلان الورشة',
  stage: 'writing',
  caption: 'نص قديم',
  audience: 'الطلاب',
  lock_version: 4,
  versions: [instagram(), linkedin()],
  can: {
    editBase: true,
    editVersion: { instagram: true, linkedin: true },
    createRevision: { linkedin: true },
    submitVersion: { instagram: true },
    assist: { base: true, design_text: false, versions: { instagram: true, linkedin: true } },
  },
  ...over,
})

const suggestion = (over: Raw = {}): Raw => ({
  current: 'نص قديم',
  suggestion: 'نص محسّن',
  facts_used: { program_title: 'حوكمة الأسطول', link: 'https://edumc.nl/courses/x' },
  corrections: [],
  notes: [],
  limits: null,
  mock: true,
  ...over,
})

const assistPosts = () => http.post.mock.calls.filter(([url]) => String(url).endsWith('/assist'))
const lastAssistBody = () => assistPosts().at(-1)?.[1] as Raw | undefined

/** The real card write path (usePieceDetail): the piece is read once, every write replaces it, refusals go where `run` sends them. */
function Card({ tab }: { tab: 'content' | 'versions' }) {
  const detail = usePieceDetail(7)
  if (!detail.piece) return <p>…</p>

  return tab === 'content' ? <ContentTab piece={detail.piece} detail={detail} /> : <VersionsTab piece={detail.piece} detail={detail} />
}

function mountCard(raw: Raw, tab: 'content' | 'versions') {
  http.get.mockImplementation((url: string) => (url === '/marketing/content/pieces/7' ? ok(raw) : new Promise(() => {})))

  return render(<Card tab={tab} />)
}

async function openAssist(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }))

  return screen.findByTestId('mkt-assist-dialog')
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  http.post.mockReset()
  http.patch.mockReset()
  assistApi.resetAssistState()
})

describe('API: apply flags, mode and the request body', () => {
  it('reads `apply` from a suggestion and from can.assist.apply; anything else is «not said»', () => {
    const s = assistApi.normalizeAssistSuggestion(suggestion({ mode: 'proofread', apply: { allowed: false, code: 'ASSIST_APPLY_NOT_DRAFT', reason: 'سبب', path: null } }))
    expect(s.mode).toBe('proofread')
    expect(s.apply).toEqual({ allowed: false, code: 'ASSIST_APPLY_NOT_DRAFT', reason: 'سبب', path: null })
    expect(assistApi.normalizeAssistSuggestion(suggestion({ mode: 'odd', apply: true }))).toMatchObject({ mode: null, apply: null })

    const flags = api.normalizeAssistApplyFlags({
      base: { allowed: true, reason: null },
      design_text: { allowed: false, reason: 'لا' },
      versions: { instagram: { allowed: false, reason: 'معتمدة', path: null }, linkedin: { allowed: true, reason: null, path: 'revision_new' }, nope: { allowed: true } },
    })
    expect(flags.base).toEqual({ allowed: true, code: null, reason: null, path: null })
    expect(flags.designText).toMatchObject({ allowed: false, reason: 'لا', code: 'ASSIST_APPLY_NOT_DRAFT' })
    expect(flags.versions).toEqual({
      instagram: { allowed: false, code: 'ASSIST_APPLY_NOT_DRAFT', reason: 'معتمدة', path: null },
      linkedin: { allowed: true, code: null, reason: null, path: 'revision_new' },
    })
    expect(api.normalizePiece(rawPiece()).can.assist.apply).toEqual({ base: null, designText: null, versions: {} })
  })

  it('sends target / mode / max_chars as the contract says (max_chars with «اختصار» only)', async () => {
    http.post.mockReturnValue(ok(suggestion()))
    await assistApi.requestAssist({ kind: 'improve', pieceId: 7, field: 'title', text: 'عنوان', mode: 'improve', maxChars: 50 })
    expect(lastAssistBody()).toEqual({ target: 'title', mode: 'improve', current: 'عنوان' })
    await assistApi.requestAssist({ kind: 'improve', pieceId: 7, field: 'caption', text: 'نص', mode: 'shorten', maxChars: 120 })
    expect(lastAssistBody()).toEqual({ target: 'caption', mode: 'shorten', current: 'نص', max_chars: 120 })
    await assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: 'نص', mode: 'proofread' })
    expect(http.post).toHaveBeenLastCalledWith('/marketing/content/versions/70/assist', { mode: 'proofread', current: 'نص' }, expect.anything())
    await assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: 'نص', mode: 'shorten', maxChars: null })
    expect(lastAssistBody()).toEqual({ mode: 'shorten', current: 'نص' })
  })
})

describe('«استخدام الاقتراح» is draft-only', () => {
  it('an approved version: preview only, the server reason, «تعديل» / «استخدام الاقتراح» disabled, «نسخ الاقتراح» copies; nothing is written', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    http.post.mockReturnValue(ok(suggestion({ current: 'نص إنستغرام', suggestion: 'نص إنستغرام مكيّف', apply: { allowed: false, code: 'ASSIST_APPLY_NOT_DRAFT', reason: APPLY_REASONS.approved, path: null } })))
    mountCard(rawPiece({ versions: [instagram({ status: 'approved', approved_at: '2026-12-20T10:00:00Z', planned_publish_at: '2026-12-28T15:00:00Z' }), linkedin()] }), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    await within(dialog).findByTestId('assist-diff')
    const blocked = within(dialog).getByTestId('assist-apply-blocked')
    expect(blocked).toHaveTextContent('لا يُطبَّق الاقتراح هنا')
    expect(blocked).toHaveTextContent(APPLY_REASONS.approved)
    expect(dialog).toHaveTextContent('معاينة فقط: لا يُحفظ شيء من هذه النافذة.')
    const use = within(dialog).getByRole('button', { name: 'استخدام الاقتراح' })
    const edit = within(dialog).getByRole('button', { name: 'تعديل' })
    expect(use).toBeDisabled()
    expect(edit).toBeDisabled()
    // The reason is the disabled buttons' description.
    expect(use).toHaveAccessibleDescription(APPLY_REASONS.approved)
    fireEvent.click(within(dialog).getByRole('button', { name: 'نسخ الاقتراح' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('نص إنستغرام مكيّف'))
    expect(await within(dialog).findByText('نُسخ الاقتراح.')).toBeInTheDocument()
    // Generating and previewing wrote nothing: one assist request, no PATCH, no other POST.
    expect(http.patch).not.toHaveBeenCalled()
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('a text the user may not edit (apply.code ASSIST_FORBIDDEN): the same preview-only window with the server reason', async () => {
    http.post.mockReturnValue(ok(suggestion({ apply: { allowed: false, code: 'ASSIST_FORBIDDEN', reason: 'لا تملك تعديل هذا النص؛ يمكنك نسخ الاقتراح فقط.', path: null } })))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    expect(await within(dialog).findByTestId('assist-apply-blocked')).toHaveTextContent('لا تملك تعديل هذا النص؛ يمكنك نسخ الاقتراح فقط.')
    expect(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'نسخ الاقتراح' })).toBeEnabled()
    expect(pieceStageReason('cancelled')).toBe('القطعة ملغاة؛ لا يُطبَّق الاقتراح عليها.')
  })

  it('a scheduled piece: the reason comes from can.assist.apply when the suggestion does not carry one', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'نص إنستغرام', suggestion: 'اقتراح' })))
    const raw = rawPiece({ stage: 'scheduled', versions: [instagram({ status: 'approved' }), linkedin()] })
    ;(raw.can as Raw).assist = { base: true, versions: { instagram: true }, apply: { versions: { instagram: { allowed: false, reason: 'النسخة مجدولة للنشر؛ الاقتراح للمعاينة فقط.', path: null } } } }
    mountCard(raw, 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    expect(await within(dialog).findByTestId('assist-apply-blocked')).toHaveTextContent('النسخة مجدولة للنشر؛ الاقتراح للمعاينة فقط.')
    await within(dialog).findByTestId('assist-diff')
    expect(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'نسخ الاقتراح' })).toBeEnabled()
  })

  it('a pending version with an older server (no apply anywhere): the card applies the same rule and reason', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'نص إنستغرام', suggestion: 'اقتراح' })))
    mountCard(rawPiece({ versions: [instagram({ status: 'pending' }), linkedin()] }), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    expect(await within(dialog).findByTestId('assist-apply-blocked')).toHaveTextContent(APPLY_REASONS.pending)
    await within(dialog).findByTestId('assist-diff')
    expect(within(dialog).getByRole('button', { name: 'تعديل' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' })).toBeDisabled()
  })

  it('a base field of a piece in review with an approved version: blocked with the stage reason', async () => {
    http.post.mockReturnValue(ok(suggestion()))
    mountCard(rawPiece({ stage: 'review', versions: [instagram({ status: 'approved' }), linkedin({ status: 'changes' })] }), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    expect(await within(dialog).findByTestId('assist-apply-blocked')).toHaveTextContent(pieceStageReason('review'))
  })

  it('a draft version: the version PATCH with ai_assisted (never submit), the path is said first, the window closes', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'نص إنستغرام', suggestion: 'نص إنستغرام مكيّف', apply: { allowed: true, code: null, reason: null, path: 'version' } })))
    http.patch.mockReturnValue(ok(rawPiece({ versions: [instagram({ text: 'نص إنستغرام مكيّف', lock_version: 3 }), linkedin()] })))
    mountCard(rawPiece(), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    expect(await within(dialog).findByTestId('assist-path-note')).toHaveTextContent('يُحفظ نص النسخة كمسودة')
    expect(within(dialog).queryByTestId('assist-apply-blocked')).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'نسخ الاقتراح' })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' }))
    await waitFor(() => expect(screen.queryByTestId('mkt-assist-dialog')).toBeNull())
    expect(http.patch).toHaveBeenCalledWith('/marketing/content/versions/70', { text: 'نص إنستغرام مكيّف', ai_assisted: true, lock_version: 2 }, expect.anything())
    expect(http.patch.mock.calls[0][1]).not.toHaveProperty('submit')
    expect(screen.getByLabelText('نص إنستغرام')).toHaveValue('نص إنستغرام مكيّف')
  })

  it('a published text without an open revision: «حفظ كمراجعة مسودة», the published text stays, a draft revision is created', async () => {
    http.post.mockImplementation((url: string) =>
      url.endsWith('/assist') ? ok(suggestion({ current: 'نص منشور', suggestion: 'نص منشور مكيّف', apply: { allowed: true, code: null, reason: null, path: 'revision_new' } })) : ok(rawPiece()),
    )
    mountCard(rawPiece(), 'versions')
    fireEvent.click(await screen.findByRole('button', { name: /لينكدإن/ }))
    const dialog = await openAssist('تكييف النص للمنصة: نسخة لينكدإن')
    expect(await within(dialog).findByTestId('assist-path-note')).toHaveTextContent('النص المنشور يبقى كما هو')
    expect(dialog).toHaveTextContent('لا يُحفظ شيء حتى تختار «حفظ كمراجعة مسودة».')
    expect(within(dialog).queryByRole('button', { name: 'استخدام الاقتراح' })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ كمراجعة مسودة' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith('/marketing/content/versions/71/revisions', { text: 'نص منشور مكيّف', submit: false, lock_version: 3, ai_assisted: true }, expect.anything()),
    )
    expect(http.patch).not.toHaveBeenCalled()
  })

  it('a 409 ASSIST_APPLY_NOT_DRAFT from the save is shown in the window (no close, no toast) and the place becomes preview-only', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'نص إنستغرام', suggestion: 'اقتراح' })))
    http.patch.mockImplementation(() => reject(409, { success: false, code: 'ASSIST_APPLY_NOT_DRAFT', message: 'اعتُمدت النسخة للتو؛ يُطبَّق الاقتراح على المسودات فقط.' }))
    mountCard(rawPiece(), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'استخدام الاقتراح' }))
    expect(await within(dialog).findByTestId('assist-save-error')).toHaveTextContent('لم يُحفظ الاقتراح: اعتُمدت النسخة للتو؛ يُطبَّق الاقتراح على المسودات فقط.')
    expect(screen.getByTestId('mkt-assist-dialog')).toBeInTheDocument()
    expect(within(dialog).getByTestId('assist-apply-blocked')).toHaveTextContent('اعتُمدت النسخة للتو')
    expect(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'تعديل' })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'نسخ الاقتراح' })).toBeEnabled()
    expect(toast.errorToast).not.toHaveBeenCalled()
    expect(http.patch).toHaveBeenCalledTimes(1)
  })

  it('a 409 ASSIST_APPLY_NO_SUBMIT is shown in the window too', async () => {
    http.post.mockReturnValue(ok(suggestion()))
    http.patch.mockImplementation(() => reject(409, { success: false, code: 'ASSIST_APPLY_NO_SUBMIT', message: 'يُحفظ الاقتراح مسودة؛ أرسلها للمراجعة بنفسك.' }))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'استخدام الاقتراح' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('يُحفظ الاقتراح مسودة؛ أرسلها للمراجعة بنفسك.')
    expect(screen.getByTestId('mkt-assist-dialog')).toBeInTheDocument()
    expect(toast.errorToast).not.toHaveBeenCalled()
  })
})

describe('modes: improve or adapt, «تدقيق لغوي», «اختصار»', () => {
  it('a base field: switching mode re-asks with that mode; «اختصار» takes an optional target with the counter; a mode already asked is not asked again', async () => {
    http.post.mockImplementation((_url: string, body: Raw) =>
      ok(suggestion({ mode: body.mode, suggestion: `اقتراح ${String(body.mode)}`, limits: body.mode === 'shorten' ? { max_chars: (body.max_chars as number | undefined) ?? 5, hashtags: null } : null })),
    )
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    await within(dialog).findByTestId('assist-diff')
    expect(lastAssistBody()).toEqual({ target: 'caption', mode: 'improve', current: 'نص قديم' })
    const group = within(dialog).getByRole('group', { name: 'نوع المساعدة' })
    expect(within(group).getByRole('radio', { name: 'تحسين الصياغة' })).toBeChecked()

    fireEvent.click(within(group).getByRole('radio', { name: 'تدقيق لغوي' }))
    await waitFor(() => expect(lastAssistBody()).toEqual({ target: 'caption', mode: 'proofread', current: 'نص قديم' }))
    expect(within(dialog).getByText(/لا يغيّر الصياغة/)).toBeInTheDocument()

    fireEvent.click(within(group).getByRole('radio', { name: 'اختصار' }))
    await waitFor(() => expect(lastAssistBody()).toEqual({ target: 'caption', mode: 'shorten', current: 'نص قديم' }))
    expect(await within(dialog).findByTestId('assist-counter')).toHaveTextContent(/حد الاختصار · الأحرف: \d+ من 5 · الاقتراح أطول من الحد المطلوب؛ يمكنك استخدامه كما هو أو اختصاره بنفسك\./)

    const max = within(dialog).getByLabelText('الحد الأقصى للأحرف (اختياري)')
    fireEvent.change(max, { target: { value: '5' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'اختصار بهذا الحد' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('اكتب عددًا صحيحًا من 20 إلى 6000.')
    expect(assistPosts()).toHaveLength(3)

    fireEvent.change(max, { target: { value: '120' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'اختصار بهذا الحد' }))
    await waitFor(() => expect(lastAssistBody()).toEqual({ target: 'caption', mode: 'shorten', current: 'نص قديم', max_chars: 120 }))
    await waitFor(() => expect(within(dialog).getByTestId('assist-counter')).toHaveTextContent(/الأحرف: \d+ من 120/))

    fireEvent.click(within(group).getByRole('radio', { name: 'تحسين الصياغة' }))
    expect(await within(dialog).findByText('اقتراح improve', { exact: false })).toBeTruthy()
    expect(assistPosts()).toHaveLength(4)
  })

  it('a version offers «تكييف للمنصة» / «تدقيق لغوي» / «اختصار» and sends the version endpoint', async () => {
    http.post.mockImplementation((_url: string, body: Raw) => ok(suggestion({ current: 'نص إنستغرام', suggestion: `اقتراح ${String(body.mode)}`, limits: { max_chars: 2200, hashtags: 5 } })))
    mountCard(rawPiece(), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    const group = within(dialog).getByRole('group', { name: 'نوع المساعدة' })
    expect(within(group).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['تكييف للمنصة', 'تدقيق لغوي', 'اختصار'])
    fireEvent.click(within(group).getByRole('radio', { name: 'اختصار' }))
    await waitFor(() => expect(http.post).toHaveBeenLastCalledWith('/marketing/content/versions/70/assist', { mode: 'shorten', current: 'نص إنستغرام' }, expect.anything()))
    expect(within(dialog).getByLabelText('الحد الأقصى للأحرف (اختياري)')).toHaveAttribute('placeholder', expect.stringContaining('حد المنصة'))
  })
})

describe('the diff preview of a long, heavily changed text', () => {
  it('says it falls back to lines («يُعرض الفرق بالأسطر»)', async () => {
    const current = Array.from({ length: 1000 }, (_, i) => `أ${i}`).join(' ')
    const proposed = Array.from({ length: 1000 }, (_, i) => `ب${i}`).join(' ')
    http.post.mockReturnValue(ok(suggestion({ current, suggestion: proposed })))
    mountCard(rawPiece({ caption: current }), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    expect(await within(dialog).findByTestId('assist-diff-coarse')).toHaveTextContent('يُعرض الفرق بالأسطر')
  })
})

describe('the diff preview marks words, not whitespace', () => {
  it('a whitespace-only deletion / insertion gets no del / ins mark (the counts ignore whitespace too)', async () => {
    // A double space made single (a whitespace-only deletion and insertion), and one word added.
    http.post.mockReturnValue(ok(suggestion({ current: 'سجّل  الآن في الورشة', suggestion: 'سجّل الآن في الورشة اليوم' })))
    mountCard(rawPiece({ caption: 'سجّل  الآن في الورشة' }), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    const diff = await within(dialog).findByTestId('assist-diff')
    const marked = [...diff.querySelectorAll('del, ins')]
    expect(marked.every((el) => (el.textContent ?? '').replace(/^(محذوف|مضاف): /, '').trim() !== '')).toBe(true)
    expect(diff).toHaveTextContent('محذوف: 0 · مضاف: 1')
    expect(diff.querySelectorAll('del')).toHaveLength(0)
    expect(diff.querySelector('ins')).toHaveTextContent('اليوم')
  })
})

describe('«اختصار»: the target box reads Arabic-Indic digits', () => {
  it('«٥٠» is sent as 50; «۱۰» (under 20) and letters are refused inline', async () => {
    http.post.mockImplementation((_url: string, body: Raw) => ok(suggestion({ suggestion: `اقتراح ${String(body.mode)}`, limits: body.mode === 'shorten' ? { max_chars: (body.max_chars as number | undefined) ?? 5, hashtags: null } : null })))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    fireEvent.click(within(dialog).getByRole('radio', { name: 'اختصار' }))
    await waitFor(() => expect(lastAssistBody()).toMatchObject({ mode: 'shorten' }))
    const max = within(dialog).getByLabelText('الحد الأقصى للأحرف (اختياري)')
    expect(max).toHaveAttribute('type', 'text')
    expect(max).toHaveAttribute('inputmode', 'numeric')
    fireEvent.change(max, { target: { value: '۱۰' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'اختصار بهذا الحد' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('اكتب عددًا صحيحًا من 20 إلى 6000.')
    fireEvent.change(max, { target: { value: 'خمسون' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'اختصار بهذا الحد' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('اكتب عددًا صحيحًا من 20 إلى 6000.')
    expect(assistPosts()).toHaveLength(2)
    fireEvent.change(max, { target: { value: '٥٠' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'اختصار بهذا الحد' }))
    await waitFor(() => expect(lastAssistBody()).toEqual({ target: 'caption', mode: 'shorten', current: 'نص قديم', max_chars: 50 }))
    expect(within(dialog).queryByText('اكتب عددًا صحيحًا من 20 إلى 6000.')).toBeNull()
  })
})

describe('provenance of «تعديل»: the next save of that text carries ai_assisted (never with submit)', () => {
  it('a base field: «تعديل» then «حفظ المحتوى» sends ai_assisted; a plain edit does not; «تجاهل التعديلات» forgets it', async () => {
    http.post.mockReturnValue(ok(suggestion()))
    http.patch.mockImplementation(() => ok(rawPiece({ caption: 'نص محسّن', lock_version: 5 })))
    mountCard(rawPiece(), 'content')
    let dialog = await openAssist('تحسين النص: الكابشن')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تعديل' }))
    fireEvent.change(screen.getByLabelText('الجمهور المستهدف'), { target: { value: 'الطلاب والخريجون' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المحتوى' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(1))
    expect(http.patch.mock.calls[0][1]).toEqual({ caption: 'نص محسّن', audience: 'الطلاب والخريجون', ai_assisted: true, lock_version: 4 })

    // After that save: a plain edit is a plain save.
    await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ المحتوى' })).toBeDisabled())
    fireEvent.change(screen.getByLabelText('الرسالة'), { target: { value: 'رسالة' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المحتوى' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(2))
    expect(http.patch.mock.calls[1][1]).not.toHaveProperty('ai_assisted')

    // «تعديل», then «تجاهل التعديلات», then a manual edit: no ai_assisted.
    http.post.mockReturnValue(ok(suggestion({ current: 'نص محسّن', suggestion: 'اقتراح آخر' })))
    dialog = await openAssist('تحسين النص: الكابشن')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تعديل' }))
    fireEvent.click(screen.getByRole('button', { name: 'تجاهل التعديلات' }))
    fireEvent.change(screen.getByLabelText('الكابشن'), { target: { value: 'كتبته بنفسي' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المحتوى' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(3))
    expect(http.patch.mock.calls[2][1]).not.toHaveProperty('ai_assisted')
  })

  it('a version: «تعديل» then «حفظ كمسودة» sends ai_assisted', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'نص إنستغرام', suggestion: 'نص جديد' })))
    http.patch.mockImplementation(() => ok(rawPiece({ versions: [instagram({ text: 'نص جديد', lock_version: 3 }), linkedin()] })))
    mountCard(rawPiece(), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تعديل' }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ كمسودة' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledWith('/marketing/content/versions/70', { text: 'نص جديد', ai_assisted: true, lock_version: 2 }, expect.anything()))
  })

  it('a version: «تعديل» then «حفظ وإرسال للمراجعة» saves the AI draft first, then submits it on the fresh lock (never both in one write)', async () => {
    http.post.mockImplementation((url: string) =>
      url.endsWith('/assist') ? ok(suggestion({ current: 'نص إنستغرام', suggestion: 'نص جديد' })) : ok(rawPiece({ versions: [instagram({ status: 'pending', text: 'نص جديد', lock_version: 4 }), linkedin()] })),
    )
    http.patch.mockImplementation(() => ok(rawPiece({ versions: [instagram({ text: 'نص جديد', lock_version: 3 }), linkedin()] })))
    mountCard(rawPiece(), 'versions')
    const dialog = await openAssist('تكييف النص للمنصة: نسخة إنستغرام')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تعديل' }))
    fireEvent.click(screen.getByRole('button', { name: 'حفظ وإرسال للمراجعة' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/marketing/content/versions/70/submit', { lock_version: 3 }, expect.anything()))
    expect(http.patch).toHaveBeenCalledTimes(1)
    expect(http.patch.mock.calls[0][1]).toEqual({ text: 'نص جديد', ai_assisted: true, lock_version: 2 })
    for (const [, body] of [...http.patch.mock.calls, ...http.post.mock.calls]) {
      expect(!!(body as Raw).ai_assisted && !!(body as Raw).submit).toBe(false)
    }
    expect(toast.errorToast).not.toHaveBeenCalled()
  })

  it('a new revision seeded by «تعديل»: «إنشاء وإرسال للاعتماد» creates the draft with ai_assisted, then submits that revision', async () => {
    const withOpen = rawPiece({ versions: [instagram(), linkedin({ open_revision_id: 9, revisions: [{ id: 9, status: 'draft', text: 'نص مراجعة', lock_version: 1, can: { edit: true, submit: true } }] })] })
    http.post.mockImplementation((url: string) =>
      url.endsWith('/assist') ? ok(suggestion({ current: 'نص منشور', suggestion: 'نص مراجعة' }))
      : url.endsWith('/revisions') ? ok(withOpen)
      : ok(rawPiece()),
    )
    mountCard(rawPiece(), 'versions')
    fireEvent.click(await screen.findByRole('button', { name: /لينكدإن/ }))
    const dialog = await openAssist('تكييف النص للمنصة: نسخة لينكدإن')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تعديل' }))
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء وإرسال للاعتماد' }))
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/marketing/content/revisions/9/submit', { lock_version: 1 }, expect.anything()))
    expect(http.post).toHaveBeenCalledWith('/marketing/content/versions/71/revisions', { text: 'نص مراجعة', submit: false, lock_version: 3, ai_assisted: true }, expect.anything())
  })
})

describe('«تحسين العنوان»', () => {
  it('sits next to the title, asks for target title and saves the title through the piece PATCH with ai_assisted', async () => {
    // Backend deviation 7 / 8: a title answers {max_chars: 80, hashtags: 0} and no link fact.
    http.post.mockReturnValue(ok(suggestion({ current: 'إعلان الورشة', suggestion: 'ورشة حوكمة الأسطول: سجّل الآن', limits: { max_chars: 80, hashtags: 0 }, facts_used: { program_title: 'حوكمة الأسطول', link: null, link_kind: null } })))
    http.patch.mockReturnValue(ok(rawPiece({ title: 'ورشة حوكمة الأسطول: سجّل الآن', lock_version: 5 })))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين العنوان: العنوان')
    await within(dialog).findByTestId('assist-diff')
    expect(lastAssistBody()).toEqual({ target: 'title', mode: 'improve', current: 'إعلان الورشة' })
    expect(within(dialog).getByRole('radio', { name: 'تحسين العنوان' })).toBeChecked()
    expect(within(dialog).getByText(/حتى 80 حرفًا/)).toBeInTheDocument()
    expect(within(dialog).getByTestId('assist-counter')).toHaveTextContent('حد العنوان · الأحرف: 29 من 80 · بلا وسوم')
    expect(within(dialog).queryByText('الرابط')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' }))
    await waitFor(() => expect(screen.queryByTestId('mkt-assist-dialog')).toBeNull())
    expect(http.patch).toHaveBeenCalledWith('/marketing/content/pieces/7', { title: 'ورشة حوكمة الأسطول: سجّل الآن', ai_assisted: true, lock_version: 4 }, expect.anything())
    expect(screen.getByLabelText('العنوان')).toHaveValue('ورشة حوكمة الأسطول: سجّل الآن')
  })

  it('the window is titled «تحسين العنوان» (not «تحسين العنوان: العنوان»)', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'إعلان الورشة', suggestion: 'عنوان' })))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين العنوان: العنوان')
    expect(within(dialog).getByRole('heading', { name: 'تحسين العنوان' })).toBeInTheDocument()
  })

  it('no title button without can.assist.base; blocked (apply.base) once the piece is approved', async () => {
    const raw = rawPiece()
    ;(raw.can as Raw).assist = { base: false, versions: {} }
    const { unmount } = mountCard(raw, 'content')
    await screen.findByLabelText('العنوان')
    expect(screen.queryByRole('button', { name: 'تحسين العنوان: العنوان' })).toBeNull()
    unmount()

    http.post.mockReturnValue(ok(suggestion({ current: 'إعلان الورشة', suggestion: 'عنوان' })))
    const approved = rawPiece({ stage: 'approved' })
    ;(approved.can as Raw).assist = { base: true, versions: {}, apply: { base: { allowed: false, reason: 'القطعة معتمدة؛ يُطبَّق الاقتراح على النص الأساسي في مراحل الفكرة والكتابة والتصميم فقط.' } } }
    mountCard(approved, 'content')
    const dialog = await openAssist('تحسين العنوان: العنوان')
    expect(await within(dialog).findByTestId('assist-apply-blocked')).toHaveTextContent('القطعة معتمدة')
  })
})

describe('M8: contact data is announced before sending and never leaves the browser', () => {
  it('warns, masks the copy that is sent, still sends; the editor and «النص الحالي» keep the user text', async () => {
    http.post.mockReturnValue(ok(suggestion({ current: 'ignored', suggestion: 'للاستفسار راسلنا' })))
    const text = 'للاستفسار: info@example.com أو 0612345678'
    mountCard(rawPiece({ caption: text }), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    expect(within(dialog).getByTestId('assist-contact-warning')).toHaveTextContent('يُستبدل في النسخة المرسلة إلى المساعد بعلامة «[بريد محذوف]» أو «[هاتف محذوف]»، وتظهر العلامة نفسها في الاقتراح')
    // The warning names the kind of data, never the value.
    expect(within(dialog).getByTestId('assist-contact-warning').textContent).not.toContain('info@example.com')
    await within(dialog).findByTestId('assist-diff')
    const sent = String(lastAssistBody()?.current)
    expect(sent).toContain('[بريد محذوف]')
    expect(sent).toContain('[هاتف محذوف]')
    expect(sent).not.toContain('info@example.com')
    expect(sent).not.toContain('0612345678')
    fireEvent.click(within(dialog).getByRole('button', { name: 'النص الكامل' }))
    expect(within(dialog).getByRole('region', { name: 'النص الحالي' })).toHaveTextContent(text)
    expect(screen.getByLabelText('الكابشن')).toHaveValue(text)
  })

  it('a suggestion holding the placeholders cannot be saved as is: «تعديل» and «نسخ الاقتراح» stay, the reason is said', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    // The server's masking (an empty-editor read, or the guard) leaves the same placeholders, with no warning beforehand.
    http.post.mockReturnValue(ok(suggestion({ suggestion: 'للتواصل: [بريد محذوف] أو [هاتف محذوف]' })))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    expect(await within(dialog).findByTestId('assist-masked-contact')).toHaveTextContent(MASKED_CONTACT_REASON)
    const use = within(dialog).getByRole('button', { name: 'استخدام الاقتراح' })
    expect(use).toBeDisabled()
    expect(use).toHaveAccessibleDescription(MASKED_CONTACT_REASON)
    expect(within(dialog).queryByTestId('assist-apply-blocked')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'نسخ الاقتراح' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('للتواصل: [بريد محذوف] أو [هاتف محذوف]'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'تعديل' }))
    expect(screen.getByLabelText('الكابشن')).toHaveValue('للتواصل: [بريد محذوف] أو [هاتف محذوف]')
    expect(http.patch).not.toHaveBeenCalled()
    expect(hasMaskedContact('نص عادي')).toBe(false)
  })

  it('no warning for a text without contact data', async () => {
    http.post.mockReturnValue(ok(suggestion()))
    mountCard(rawPiece(), 'content')
    const dialog = await openAssist('تحسين النص: الكابشن')
    await within(dialog).findByTestId('assist-diff')
    expect(within(dialog).queryByTestId('assist-contact-warning')).toBeNull()
  })
})

describe('M6: AI-assisted saves are marked in «سجل النشاط»', () => {
  it('shows «بمساعدة مساعد المحتوى» only on rows whose details.ai_assisted is true', async () => {
    http.get.mockImplementation((url: string) =>
      url.endsWith('/activity') ?
        ok(
          [
            { id: 1, action: 'marketing_piece.updated', user: { id: 2, name: 'سارة' }, details: { ai_assisted: true, fields: ['caption'] }, created_at: '2026-12-22T10:00:00Z' },
            { id: 2, action: 'marketing_piece.updated', user: { id: 2, name: 'سارة' }, details: { fields: ['audience'] }, created_at: '2026-12-22T09:00:00Z' },
            { id: 3, action: 'marketing_piece.updated', user: null, details: { ai_assisted: 'yes' }, created_at: '2026-12-22T08:00:00Z' },
          ],
          { current_page: 1, last_page: 1, total: 3 },
        )
      : url.endsWith('/comments') ? ok([], { current_page: 1, last_page: 1, total: 0, can_comment: false })
      : new Promise(() => {}),
    )
    const detail = { busy: null, run: vi.fn(), stale: null } as unknown as Parameters<typeof ReviewTab>[0]['detail']
    render(<ReviewTab piece={api.normalizePiece(rawPiece())} detail={detail} />)
    const marks = await screen.findAllByTestId('activity-ai-assisted')
    expect(marks).toHaveLength(1)
    expect(marks[0]).toHaveTextContent('بمساعدة مساعد المحتوى')
    expect(marks[0].closest('li')).toHaveTextContent('سارة')
  })
})
