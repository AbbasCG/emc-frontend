import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { axeCheck } from './axe'
import { useEffect, useState } from 'react'
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The card's text assistant: «تحسين النص» on the base fields and «تكييف النص للمنصة» per platform version. Shown only from
 * `can.assist`; «استخدام الاقتراح» saves through the field's / version's existing path (piece PATCH, version PATCH, revision);
 * «تعديل» puts the suggestion into the editor unsaved; «تجاهل» sends nothing.
 */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))
const toast = vi.hoisted(() => ({ successToast: vi.fn(), errorToast: vi.fn() }))
vi.mock('@/lib/toast', () => toast)

const api = await import('@/api/marketingContentApi')
const assistApi = await import('@/api/marketingAssistApi')
const { default: ContentTab } = await import('@/components/marketingContent/card/ContentTab')
const { default: VersionsTab } = await import('@/components/marketingContent/card/VersionsTab')

type Raw = Record<string, unknown>
type Detail = Parameters<typeof ContentTab>[0]['detail']

const ok = (data: unknown, meta: Raw = {}) => Promise.resolve({ data: { success: true, data, meta } })
const reject = (status: number, data: Raw) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

  return Promise.reject(new AxiosError('fail', 'ERR', config, {}, { status, statusText: '', headers: {}, config, data }))
}

const rawPiece = (over: Raw = {}): Raw => ({
  id: 7,
  campaign: { id: 3, title: 'حملة' },
  type: 'post',
  title: 'إعلان الورشة',
  stage: 'writing',
  caption: 'نص قديم',
  audience: 'الطلاب',
  lock_version: 4,
  versions: [
    { id: 70, platform: 'instagram', is_active: true, status: 'draft', text: 'نص إنستغرام', lock_version: 2 },
    { id: 71, platform: 'linkedin', is_active: true, status: 'published', text: 'نص منشور', lock_version: 3, revisions: [] },
  ],
  can: {
    editBase: true,
    editVersion: { instagram: true, linkedin: true },
    createRevision: { linkedin: true },
    assist: { base: true, design_text: false, versions: { instagram: true, linkedin: true } },
  },
  ...over,
})

const SUGGESTION = {
  target: 'caption',
  mode: 'improve',
  current: 'نص قديم',
  suggestion: 'نص محسّن بموعد الورشة',
  facts_used: {
    program_title: 'حوكمة الأسطول',
    date: { mecca: '2026-12-10', nl: '2026-12-10', label: 'الخميس 10 ديسمبر 2026' },
    time: { mecca: '18:00', nl: '16:00', label: '6:00 م بتوقيت مكة (4:00 م بتوقيت هولندا)' },
    price: { is_free: true, amount: null, currency: null, label: 'مجانًا' },
    link: 'https://edumc.nl/courses/x',
  },
  corrections: [{ type: 'price', found: '50 دولار', replaced_with: 'مجانًا' }],
  notes: ['رابط التسجيل الخاص بلينكدإن غير متاح؛ استُخدم رابط البرنامج العام.'],
  limits: null,
  mock: true,
}

/** The card's single write path, minus the shared hook: run the write, hand back the fresh piece (null on a refusal). */
function makeDetail(): Detail {
  return {
    piece: null,
    status: 'ready',
    loadError: null,
    busy: null,
    stale: null,
    reload: vi.fn(),
    accept: vi.fn(),
    markStale: vi.fn(),
    run: async (_key: string, write: () => Promise<unknown>) => {
      try {
        return (await write()) as never
      } catch {
        return null
      }
    },
  } as unknown as Detail
}

type Piece = ReturnType<typeof api.normalizePiece>
/** Replaces the harness's piece from a test (a colleague's change arriving). */
let setHarnessPiece: ((raw: Raw) => void) | null = null

/** Like the card: the piece lives in state and every successful write replaces it with the server's fresh piece. */
function Harness({ initial, tab }: { initial: Raw; tab: 'content' | 'versions' }) {
  const [piece, setPiece] = useState<Piece>(() => api.normalizePiece(initial))
  useEffect(() => {
    setHarnessPiece = (raw) => setPiece(api.normalizePiece(raw))

    return () => {
      setHarnessPiece = null
    }
  }, [])
  const detail = {
    ...makeDetail(),
    run: async (_key: string, write: () => Promise<Piece>) => {
      try {
        const fresh = await write()
        setPiece(fresh)

        return fresh
      } catch {
        return null
      }
    },
  } as unknown as Detail

  return tab === 'content' ? <ContentTab piece={piece} detail={detail} /> : <VersionsTab piece={piece} detail={detail} />
}

async function acceptSuggestion(buttonName: string) {
  fireEvent.click(screen.getByRole('button', { name: buttonName }))
  const dialog = await screen.findByTestId('mkt-assist-dialog')
  fireEvent.click(await within(dialog).findByRole('button', { name: 'استخدام الاقتراح' }))
  await waitFor(() => expect(screen.queryByTestId('mkt-assist-dialog')).toBeNull())
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open') }
})

beforeEach(() => {
  vi.clearAllMocks()
  assistApi.resetAssistState()
})

describe('assist API', () => {
  it('normalizes facts (Mecca | NL), corrections as warnings, notes and limits', () => {
    const s = assistApi.normalizeAssistSuggestion({ ...SUGGESTION, limits: { max_chars: 2200, hashtags: 5 }, platform: 'linkedin' })
    expect(s.facts.map((f) => f.key)).toEqual(['program', 'date', 'time', 'price', 'link'])
    expect(s.facts.find((f) => f.key === 'time')?.value).toContain('بتوقيت هولندا')
    expect(s.notes[0]).toEqual({ message: 'صُحّح السعر من سجل EMC.', tone: 'warn' })
    expect(s.notes[1].tone).toBe('warn')
    expect(s.limits).toEqual({ maxChars: 2200, hashtags: 5 })
    expect(s.platform).toBe('linkedin')
    expect(s.mock).toBe(true)
    // Bare / missing values never invent facts.
    const empty = assistApi.normalizeAssistSuggestion({ facts_used: null, corrections: [{ type: 'link', replaced_with: null }], notes: [' '] }, 'ق')
    expect(empty).toMatchObject({ suggestion: '', current: 'ق', facts: [], limits: null, mock: false })
    expect(empty.notes).toEqual([{ message: 'حُذف الرابط: لا يطابق سجل EMC.', tone: 'warn' }])
    const timeOnly = assistApi.normalizeAssistSuggestion({ facts_used: { time: { mecca: '18:00', nl: '16:00' } } })
    expect(timeOnly.facts[0].value).toBe('18:00 بتوقيت مكة | 16:00 بتوقيت هولندا')
  })

  it('posts to the piece or the version endpoint; an empty editor sends no `current`', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    await assistApi.requestAssist({ kind: 'improve', pieceId: 7, field: 'caption', text: 'نص' })
    expect(http.post).toHaveBeenLastCalledWith('/marketing/content/pieces/7/assist', { target: 'caption', mode: 'improve', current: 'نص' }, expect.anything())
    await assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: '  ' })
    expect(http.post).toHaveBeenLastCalledWith('/marketing/content/versions/70/assist', { mode: 'adapt' }, expect.anything())
    http.post.mockReturnValueOnce(reject(429, { success: false, code: 'ai_draft_throttled', message: 'تجاوزت الحد؛ حاول بعد قليل.' }))
    await expect(assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: 'x' })).rejects.toMatchObject({ message: 'تجاوزت الحد؛ حاول بعد قليل.' })
  })

  it('reads can.assist as places (object), a bare boolean, or nothing', () => {
    expect(api.normalizeAssistCan({ base: 1, design_text: false, versions: { tiktok: true, nope: true } })).toEqual({ base: true, designText: false, versions: { tiktok: true }, apply: { base: null, designText: null, versions: {} } })
    expect(api.normalizeAssistCan(undefined)).toEqual({ base: false, designText: false, versions: {}, apply: { base: null, designText: null, versions: {} } })
    expect(api.normalizeAssistCan(true).versions.instagram).toBe(true)
    expect(api.normalizeModuleCan({ assist: true, overview: 1 })).toMatchObject({ assist: true, overview: true })
  })
})

describe('«تحسين النص» on the base fields', () => {
  it('shows the buttons only where can.assist allows it', () => {
    const { unmount } = render(<ContentTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    expect(screen.getByRole('button', { name: 'تحسين النص: الكابشن' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'تحسين النص: الجمهور المستهدف' })).toBeInTheDocument()
    // design_text: false in can.assist → no button there.
    expect(screen.queryByRole('button', { name: 'تحسين النص: نص التصميم' })).toBeNull()
    unmount()
    render(<ContentTab piece={api.normalizePiece(rawPiece({ can: { editBase: true } }))} detail={makeDetail()} />)
    expect(screen.queryByRole('button', { name: /تحسين النص/ })).toBeNull()
  })

  it('no button on a read-only field even with can.assist', () => {
    render(<ContentTab piece={api.normalizePiece(rawPiece({ can: { editBase: false, assist: { base: true } } }))} detail={makeDetail()} />)
    expect(screen.queryByRole('button', { name: /تحسين النص/ })).toBeNull()
  })

  it('shows current text vs suggestion, the facts and the notes; «استخدام الاقتراح» saves that field through the piece PATCH', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    http.patch.mockReturnValue(ok(rawPiece({ caption: SUGGESTION.suggestion, lock_version: 5 })))
    render(<ContentTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.change(screen.getByLabelText('الجمهور المستهدف'), { target: { value: 'تعديل غير محفوظ' } })
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    // The difference first («نص» kept, «قديم» deleted, the rest inserted), then both texts in full on request.
    const diff = await within(dialog).findByTestId('assist-diff')
    expect(diff.querySelector('del')).toHaveTextContent('قديم')
    expect(diff.querySelector('ins')).toHaveTextContent('محسّن بموعد الورشة')
    expect(http.post).toHaveBeenCalledWith('/marketing/content/pieces/7/assist', { target: 'caption', mode: 'improve', current: 'نص قديم' }, expect.anything())
    fireEvent.click(within(dialog).getByRole('button', { name: 'النص الكامل' }))
    expect(within(dialog).getByRole('region', { name: 'النص الحالي' })).toHaveTextContent('نص قديم')
    expect(within(dialog).getByRole('region', { name: 'الاقتراح' })).toHaveTextContent(SUGGESTION.suggestion)
    expect(within(dialog).getByText('6:00 م بتوقيت مكة (4:00 م بتوقيت هولندا)')).toBeInTheDocument()
    expect(within(dialog).getByText('مجانًا')).toBeInTheDocument()
    expect(within(dialog).getByText('https://edumc.nl/courses/x')).toBeInTheDocument()
    expect(within(dialog).getByText('صُحّح السعر من سجل EMC.')).toBeInTheDocument()
    expect(within(dialog).getByText(SUGGESTION.notes[0])).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(1))
    // Only that field (the unsaved audience edit is not sent), with the piece's lock version.
    expect(http.patch).toHaveBeenCalledWith('/marketing/content/pieces/7', { caption: SUGGESTION.suggestion, ai_assisted: true, lock_version: 4 }, expect.anything())
    await waitFor(() => expect(screen.queryByTestId('mkt-assist-dialog')).toBeNull())
  })

  it('the assistant window has no WCAG A/AA violations', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    render(<ContentTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    await within(dialog).findByTestId('assist-diff')
    expect(await axeCheck(dialog)).toHaveNoViolations()
    fireEvent.click(within(dialog).getByRole('button', { name: 'النص الكامل' }))
    expect(await axeCheck(dialog)).toHaveNoViolations()
  })

  it('«تعديل» puts the suggestion into the field, unsaved (the form becomes dirty); nothing is sent', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    render(<ContentTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    expect(screen.queryByRole('button', { name: 'تجاهل التعديلات' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تعديل' }))
    expect(screen.getByLabelText('الكابشن')).toHaveValue(SUGGESTION.suggestion)
    expect(screen.getByRole('button', { name: 'تجاهل التعديلات' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'حفظ المحتوى' })).toBeEnabled()
    expect(http.patch).not.toHaveBeenCalled()
  })

  it('«تجاهل» closes and sends nothing; a refused request shows the server message', async () => {
    http.post.mockReturnValueOnce(ok(SUGGESTION))
    render(<ContentTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    let dialog = await screen.findByTestId('mkt-assist-dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'تجاهل' }))
    await waitFor(() => expect(screen.queryByTestId('mkt-assist-dialog')).toBeNull())
    expect(http.patch).not.toHaveBeenCalled()
    expect(screen.getByLabelText('الكابشن')).toHaveValue('نص قديم')

    http.post.mockReturnValueOnce(reject(403, { success: false, code: 'ASSIST_FORBIDDEN', message: 'لا يمكنك طلب اقتراح لهذا الحقل.' }))
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    dialog = await screen.findByTestId('mkt-assist-dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('لا يمكنك طلب اقتراح لهذا الحقل.')
    expect(within(dialog).queryByRole('button', { name: 'استخدام الاقتراح' })).toBeNull()
  })
})

describe('«تكييف النص للمنصة» in the versions', () => {
  it('a draft version: «استخدام الاقتراح» goes through the version PATCH', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, target: 'version', mode: 'adapt', current: 'نص إنستغرام', suggestion: 'نص إنستغرام مكيّف', platform: 'instagram', limits: { max_chars: 2200, hashtags: 5 } }))
    http.patch.mockReturnValue(ok(rawPiece()))
    render(<VersionsTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تكييف النص للمنصة: نسخة إنستغرام' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    expect((await within(dialog).findByTestId('assist-diff')).querySelector('ins')).toHaveTextContent('مكيّف')
    expect(http.post).toHaveBeenCalledWith('/marketing/content/versions/70/assist', { mode: 'adapt', current: 'نص إنستغرام' }, expect.anything())
    expect(within(dialog).getByText(/الأحرف: 17 من 2200/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'استخدام الاقتراح' }))
    await waitFor(() => expect(http.patch).toHaveBeenCalledWith('/marketing/content/versions/70', { text: 'نص إنستغرام مكيّف', ai_assisted: true, lock_version: 2 }, expect.anything()))
  })

  it('«تعديل» fills the version editor unsaved (save as draft becomes possible)', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, current: 'نص إنستغرام', suggestion: 'نص جديد' }))
    render(<VersionsTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    expect(screen.getByRole('button', { name: 'حفظ كمسودة' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'تكييف النص للمنصة: نسخة إنستغرام' }))
    fireEvent.click(await within(await screen.findByTestId('mkt-assist-dialog')).findByRole('button', { name: 'تعديل' }))
    expect(screen.getByLabelText('نص إنستغرام')).toHaveValue('نص جديد')
    expect(screen.getByRole('button', { name: 'حفظ كمسودة' })).toBeEnabled()
    expect(http.patch).not.toHaveBeenCalled()
  })

  it('a published version: «حفظ كمراجعة مسودة» creates a draft revision (never a version PATCH)', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, current: 'نص منشور', suggestion: 'نص منشور مكيّف' }))
    http.post.mockImplementation((url: string) => (url.endsWith('/assist') ? ok({ ...SUGGESTION, current: 'نص منشور', suggestion: 'نص منشور مكيّف' }) : ok(rawPiece())))
    render(<VersionsTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: /لينكدإن/ }))
    fireEvent.click(screen.getByRole('button', { name: 'تكييف النص للمنصة: نسخة لينكدإن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'حفظ كمراجعة مسودة' }))
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith('/marketing/content/versions/71/revisions', { text: 'نص منشور مكيّف', submit: false, lock_version: 3, ai_assisted: true }, expect.anything()),
    )
    expect(http.patch).not.toHaveBeenCalled()
  })

  it('no adapt button without can.assist for that platform', () => {
    render(<VersionsTab piece={api.normalizePiece(rawPiece({ can: { editVersion: { instagram: true }, assist: { base: true, versions: { linkedin: true } } } }))} detail={makeDetail()} />)
    expect(screen.queryByRole('button', { name: /تكييف النص للمنصة/ })).toBeNull()
  })
})

describe('after «استخدام الاقتراح» the editor holds the SAVED text', () => {
  it('base field: other unsaved fields survive, the field takes the saved value, the next accept sends the new lock_version', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    // The server stores a normalized text (not the client's suggestion as typed).
    http.patch.mockReturnValueOnce(ok(rawPiece({ caption: 'نص محفوظ من الخادم', lock_version: 5 })))
    render(<Harness initial={rawPiece()} tab="content" />)
    fireEvent.change(screen.getByLabelText('الجمهور المستهدف'), { target: { value: 'تعديل غير محفوظ' } })
    await acceptSuggestion('تحسين النص: الكابشن')
    expect(screen.getByLabelText('الكابشن')).toHaveValue('نص محفوظ من الخادم')
    expect(screen.getByLabelText('الجمهور المستهدف')).toHaveValue('تعديل غير محفوظ')

    http.patch.mockReturnValueOnce(ok(rawPiece({ caption: 'نص ثانٍ', lock_version: 6 })))
    await acceptSuggestion('تحسين النص: الكابشن')
    expect(http.patch).toHaveBeenLastCalledWith('/marketing/content/pieces/7', { caption: SUGGESTION.suggestion, ai_assisted: true, lock_version: 5 }, expect.anything())
  })

  it('base field without other edits: nothing left unsaved', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    http.patch.mockReturnValueOnce(ok(rawPiece({ caption: 'نص محفوظ من الخادم', lock_version: 5 })))
    render(<Harness initial={rawPiece()} tab="content" />)
    await acceptSuggestion('تحسين النص: الكابشن')
    expect(screen.getByLabelText('الكابشن')).toHaveValue('نص محفوظ من الخادم')
    expect(screen.queryByRole('button', { name: 'تجاهل التعديلات' })).toBeNull()
    expect(screen.getByRole('button', { name: 'حفظ المحتوى' })).toBeDisabled()
  })

  it('version: the editor takes the saved text, «حفظ كمسودة» is disabled again, the next accept sends the new lock_version', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, current: 'نص إنستغرام', suggestion: 'اقتراح' }))
    const saved = (text: string, lock: number) =>
      rawPiece({ versions: [{ id: 70, platform: 'instagram', is_active: true, status: 'draft', text, lock_version: lock }, (rawPiece().versions as Raw[])[1]] })
    http.patch.mockReturnValueOnce(ok(saved('نص محفوظ', 3)))
    render(<Harness initial={rawPiece()} tab="versions" />)
    await acceptSuggestion('تكييف النص للمنصة: نسخة إنستغرام')
    expect(screen.getByLabelText('نص إنستغرام')).toHaveValue('نص محفوظ')
    expect(screen.getByRole('button', { name: 'حفظ كمسودة' })).toBeDisabled()

    http.patch.mockReturnValueOnce(ok(saved('نص محفوظ ثانٍ', 4)))
    await acceptSuggestion('تكييف النص للمنصة: نسخة إنستغرام')
    expect(http.patch).toHaveBeenLastCalledWith('/marketing/content/versions/70', { text: 'اقتراح', ai_assisted: true, lock_version: 3 }, expect.anything())
  })

  it('a double click on «استخدام الاقتراح» writes once', async () => {
    http.post.mockReturnValue(ok(SUGGESTION))
    let finish: (v: unknown) => void = () => {}
    http.patch.mockReturnValueOnce(new Promise((r) => { finish = r }))
    render(<Harness initial={rawPiece()} tab="content" />)
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    const use = await within(dialog).findByRole('button', { name: 'استخدام الاقتراح' })
    fireEvent.click(use)
    fireEvent.click(use)
    await act(async () => finish({ data: { success: true, data: rawPiece({ caption: 'x', lock_version: 5 }), meta: {} } }))
    expect(http.patch).toHaveBeenCalledTimes(1)
  })

  it('a suggestion taken with «تعديل» into a new revision does not come back after that revision is gone', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, current: 'نص منشور', suggestion: 'اقتراح للمراجعة' }))
    const linkedin = (over: Raw = {}) => ({ id: 71, platform: 'linkedin', is_active: true, status: 'published', text: 'نص منشور', lock_version: 3, revisions: [], ...over })
    const withLinkedin = (v: Raw) => rawPiece({ versions: [(rawPiece().versions as Raw[])[0], v] })
    render(<Harness initial={rawPiece()} tab="versions" />)
    fireEvent.click(screen.getByRole('button', { name: /لينكدإن/ }))
    fireEvent.click(screen.getByRole('button', { name: 'تكييف النص للمنصة: نسخة لينكدإن' }))
    fireEvent.click(await within(await screen.findByTestId('mkt-assist-dialog')).findByRole('button', { name: 'تعديل' }))
    expect(screen.getByLabelText('النص المعدَّل')).toHaveValue('اقتراح للمراجعة')

    // The revision is created (here or by a colleague), then discarded: back to the plain «مراجعة النص المنشور» button.
    act(() => setHarnessPiece?.(withLinkedin(linkedin({ open_revision_id: 9, revisions: [{ id: 9, status: 'draft', text: 'اقتراح للمراجعة', lock_version: 1, can: { edit: true } }] }))))
    act(() => setHarnessPiece?.(withLinkedin(linkedin({ open_revision_id: null, revisions: [{ id: 9, status: 'discarded', text: 'اقتراح للمراجعة' }] }))))
    expect(screen.queryByLabelText('النص المعدَّل')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'مراجعة النص المنشور' }))
    expect(screen.getByLabelText('النص المعدَّل')).toHaveValue('نص منشور')
  })
})

describe('contract v3: corrections, too-long text, assistant switched off', () => {
  it('words each correction by its action and type (flagged = «تحقّق من …», shown first)', () => {
    const s = assistApi.normalizeAssistSuggestion({
      suggestion: 'x',
      corrections: [
        { type: 'price', action: 'replaced', found: '50 دولار', replaced_with: 'مجانًا' },
        { type: 'contact', action: 'removed', found: '0555', replaced_with: null },
        { type: 'link', action: 'removed', found: '[رابط غير معتمد]', replaced_with: null },
        { type: 'discount', action: 'flagged', found: '20%', replaced_with: null },
        { type: 'relative_date', action: 'flagged', found: 'غدًا', replaced_with: null },
        { type: 'link', action: 'flagged', found: '[رابط غير معتمد]', replaced_with: null },
      ],
    })
    expect(s.notes).toEqual([
      { message: 'تحقّق من الخصم «20%» قبل الحفظ؛ تُرك في النص كما هو.', tone: 'check' },
      { message: 'تحقّق من التاريخ النسبي (مثل «غدًا») «غدًا» قبل الحفظ؛ تُرك في النص كما هو.', tone: 'check' },
      { message: 'تحقّق من الرابط قبل الحفظ؛ تُرك في النص كما هو.', tone: 'check' },
      { message: 'صُحّح السعر من سجل EMC.', tone: 'warn' },
      { message: 'حُذفت بيانات التواصل من الاقتراح.', tone: 'warn' },
      { message: 'حُذف الرابط: لا يطابق سجل EMC.', tone: 'warn' },
    ])
    expect(assistApi.correctionNote({ type: 'contact', action: 'replaced', found: null }).message).toBe('صُحّحت بيانات التواصل من سجل EMC.')
  })

  it('a text over the known cap is not sent; a server 422 ASSIST_TEXT_TOO_LONG shows the limit and lowers the cap', async () => {
    await expect(assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: 'ن'.repeat(6001) })).rejects.toMatchObject({
      code: 'ASSIST_TEXT_TOO_LONG',
      message: 'النص أطول مما يقبله المساعد (الحد الأقصى للأحرف: 6000؛ نصك: 6001). اختصره ثم أعد المحاولة.',
    })
    expect(http.post).not.toHaveBeenCalled()

    http.post.mockReturnValueOnce(reject(422, { success: false, code: 'ASSIST_TEXT_TOO_LONG', message: 'too long', max_chars: 50 }))
    await expect(assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: 'ن'.repeat(60) })).rejects.toMatchObject({ message: expect.stringContaining('الحد الأقصى للأحرف: 50') })
    expect(assistApi.assistMaxInput()).toBe(50)
    await expect(assistApi.requestAssist({ kind: 'adapt', versionId: 70, text: 'ن'.repeat(55) })).rejects.toMatchObject({ code: 'ASSIST_TEXT_TOO_LONG' })
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('in the window: a too-long text shows the limit, no request and no retry', async () => {
    render(<ContentTab piece={api.normalizePiece(rawPiece({ caption: 'ك'.repeat(6100) }))} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('الحد الأقصى للأحرف: 6000')
    expect(within(dialog).queryByRole('button', { name: 'إعادة المحاولة' })).toBeNull()
    expect(http.post).not.toHaveBeenCalled()
  })

  it('feature_disabled: a quiet message, then every assistant button goes quiet and nothing more is sent', async () => {
    http.post.mockReturnValueOnce(reject(404, { success: false, code: 'feature_disabled', message: 'Not found' }))
    render(<ContentTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تحسين النص: الكابشن' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    expect(await within(dialog).findByRole('status')).toHaveTextContent('مساعد المحتوى غير مفعّل حاليًا.')
    expect(within(dialog).queryByRole('alert')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(screen.queryByTestId('mkt-assist-dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: /تحسين النص/ })).toBeNull()
    expect(screen.getAllByText('المساعد غير مفعّل').length).toBeGreaterThan(0)
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('a suggestion longer than the platform limit says so', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, current: 'نص إنستغرام', suggestion: 'طويل جدًا', limits: { max_chars: 5, hashtags: null }, notes: ['الاقتراح أطول من حد المنصة (5).'] }))
    render(<VersionsTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تكييف النص للمنصة: نسخة إنستغرام' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    expect(await within(dialog).findByText(/الاقتراح أطول من حد المنصة؛ اختصره قبل النشر/)).toBeInTheDocument()
    expect(within(dialog).getByText('الاقتراح أطول من حد المنصة (5).')).toBeInTheDocument()
  })
})

describe('correction notes are shown once', () => {
  it('drops a server note that repeats a correction already listed; other notes stay', () => {
    const s = assistApi.normalizeAssistSuggestion({
      suggestion: 'x',
      corrections: [{ type: 'price', action: 'replaced', found: '50', replaced_with: 'مجانًا' }, { type: 'relative_date', action: 'flagged', found: 'غدًا', replaced_with: null }],
      notes: ['صُحّح السعر إلى «مجانًا» من سجل EMC.', 'تحقّق من كلمة «غدًا» في النص.', 'رابط التسجيل الخاص بلينكدإن غير متاح؛ استُخدم رابط البرنامج العام.'],
    })
    expect(s.notes.map((n) => n.message)).toEqual([
      'تحقّق من التاريخ النسبي (مثل «غدًا») «غدًا» قبل الحفظ؛ تُرك في النص كما هو.',
      'صُحّح السعر من سجل EMC.',
      'رابط التسجيل الخاص بلينكدإن غير متاح؛ استُخدم رابط البرنامج العام.',
    ])
    // Without a matching correction a note is kept.
    expect(assistApi.duplicatesCorrection('صُحّح السعر من سجل EMC.', ['link'])).toBe(false)
    expect(assistApi.duplicatesCorrection('السعر 99 دولارًا', ['price'])).toBe(false)
  })
})

describe('contract §5: the link a version is published with', () => {
  it('reads the version link defensively', () => {
    expect(api.normalizeVersionLink({ url: 'https://emc.test/workshops/t?via=ig12code', kind: 'platform', code: 'ig12code' })).toEqual({ url: 'https://emc.test/workshops/t?via=ig12code', kind: 'platform', code: 'ig12code' })
    expect(api.normalizeVersionLink({ url: 'https://emc.test/workshops/t', kind: 'public', code: 'zz' })).toEqual({ url: 'https://emc.test/workshops/t', kind: 'public', code: null })
    expect(api.normalizeVersionLink({ url: null, kind: null, code: null })).toBeNull()
    expect(api.normalizeVersionLink({ url: 'javascript:alert(1)', kind: 'platform' })).toBeNull()
    expect(api.normalizeVersion({ id: 1, platform: 'instagram' })?.link).toBeNull()
  })

  it('the version tab shows «رابط التسجيل للمنصة» (or the plain page, said so) with a copy button; never «رابط النشر» or (?via=)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const withLink = (link: Raw | null) =>
      rawPiece({ versions: [{ id: 70, platform: 'instagram', is_active: true, status: 'draft', text: 'نص إنستغرام', lock_version: 2, link }] })

    const { unmount } = render(<VersionsTab piece={api.normalizePiece(withLink({ url: 'https://emc.test/workshops/t?via=ig12code', kind: 'platform', code: 'ig12code' }))} detail={makeDetail()} />)
    const block = screen.getByTestId('version-link')
    expect(block).toHaveTextContent('رابط التسجيل للمنصة')
    expect(block).toHaveTextContent('لا تخلطه بـ«رابط المنشور»')
    expect(block.textContent).not.toContain('(?via=)')
    expect(block.textContent).not.toContain('رابط النشر')
    expect(block).toHaveTextContent('https://emc.test/workshops/t?via=ig12code')
    fireEvent.click(within(block).getByRole('button', { name: 'نسخ رابط التسجيل لـإنستغرام' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://emc.test/workshops/t?via=ig12code'))
    expect(toast.successToast).toHaveBeenCalledWith('نُسخ رابط التسجيل.')
    unmount()

    const second = render(<VersionsTab piece={api.normalizePiece(withLink({ url: 'https://emc.test/workshops/t', kind: 'public', code: null }))} detail={makeDetail()} />)
    expect(screen.getByTestId('version-link')).toHaveTextContent('الصفحة العامة')
    expect(screen.getByTestId('version-link')).toHaveTextContent('«الرابط العام»')
    second.unmount()

    render(<VersionsTab piece={api.normalizePiece(withLink(null))} detail={makeDetail()} />)
    expect(screen.queryByTestId('version-link')).toBeNull()
  })

  it('the assistant window says which link it used (link_kind)', async () => {
    http.post.mockReturnValue(ok({ ...SUGGESTION, target: 'version', mode: 'adapt', current: 'نص إنستغرام', suggestion: 'نص مكيّف', platform: 'instagram', facts_used: { ...SUGGESTION.facts_used, link: 'https://emc.test/workshops/t?via=ig12code', link_kind: 'platform' } }))
    render(<VersionsTab piece={api.normalizePiece(rawPiece())} detail={makeDetail()} />)
    fireEvent.click(screen.getByRole('button', { name: 'تكييف النص للمنصة: نسخة إنستغرام' }))
    const dialog = await screen.findByTestId('mkt-assist-dialog')
    expect(await within(dialog).findByTestId('assist-link-kind')).toHaveTextContent('رابط التسجيل للمنصة')
    expect(assistApi.normalizeAssistSuggestion({ facts_used: { link: 'https://emc.test/p', link_kind: 'public' } }).facts[0]).toMatchObject({ key: 'link', linkKind: 'public' })
    expect(assistApi.normalizeAssistSuggestion({ facts_used: { link: 'https://emc.test/p', link_kind: 'odd' } }).facts[0]).toMatchObject({ linkKind: null })
  })
})
