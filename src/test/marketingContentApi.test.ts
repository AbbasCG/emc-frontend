import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Contract tests for the «الإعلام والتسويق» content client: normalizers, error mapping, query strings, every endpoint's verb/path/body. */

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }))
vi.mock('@/api/axios', () => ({ default: http }))

const api = await import('@/api/marketingContentApi')

const rawPiece = (over: Record<string, unknown> = {}) => ({
  id: 7,
  public_ref: 'MC-7',
  campaign: { id: 3, title: 'حملة الربيع', linked_to_program: true },
  type: 'post',
  title: 'إعلان الورشة',
  requires_design: true,
  stage: 'writing',
  stage_label: 'كتابة',
  content_owner: { id: 11, name: 'سارة' },
  designer: null,
  on_hold: '1',
  on_hold_reasons: [{ code: 'program_not_published', label: 'البرنامج غير منشور' }],
  late: false,
  late_reasons: [],
  lock_version: '4',
  versions: [
    { id: 70, platform: 'instagram', is_active: true, status: 'published', publications: [{ id: 1, post_url: null, migrated_without_link: true }], revisions: [{ id: 5, status: 'pending', can: { approve: true } }] },
    { id: 71, platform: 'x_unknown', is_active: true, status: 'draft' },
    { id: 72, platform: 'facebook', is_active: 0, status: 'bogus' },
  ],
  can: { editBase: true, changeRequiresDesign: 1, move: { review: true, approved: true, design: 0 }, schedule: { instagram: true, nope: true } },
  ...over,
})

const ok = (data: unknown, meta: Record<string, unknown> = {}) => Promise.resolve({ data: { success: true, data, meta } })

const axiosError = (status: number | null, data?: unknown) => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig
  const response = status === null ? undefined : { status, statusText: '', headers: {}, config, data }

  return new AxiosError('fail', 'ERR', config, {}, response)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('normalizers', () => {
  it('normalizes a piece defensively (unknown platforms dropped, flags coerced, progress derived)', () => {
    const p = api.normalizePiece(rawPiece())
    expect(p.id).toBe(7)
    expect(p.on_hold).toBe(true)
    expect(p.lock_version).toBe(4)
    expect(p.versions.map((v) => v.platform)).toEqual(['instagram', 'facebook'])
    expect(p.versions[1].status).toBe('draft')
    expect(p.versions[1].is_active).toBe(false)
    expect(p.versions[0].publications[0].migrated_without_link).toBe(true)
    expect(p.versions[0].revisions[0].can.approve).toBe(true)
    expect(p.can.move).toEqual({ review: true, design: false })
    expect(p.can.schedule).toEqual({ instagram: true })
    expect(p.can.approve).toBe(false)
    expect(p.can.changeRequiresDesign).toBe(true)
    expect(p.can.addPlatforms).toBe(false)
    expect(p.progress).toEqual({ published: 1, active: 1, label: 'منشور 1 من 1' })
    expect(p.detail).toBe(false)
    expect(api.normalizePiece({ ...rawPiece(), audience: 'الطلاب' }).detail).toBe(true)
  })

  it('falls back safely on garbage', () => {
    const p = api.normalizePiece(null)
    expect(p.stage).toBe('idea')
    expect(p.stage_label).toBe(api.STAGE_LABELS.idea)
    expect(p.versions).toEqual([])
    expect(p.campaign).toBeNull()
    expect(api.normalizeModuleCan(undefined).readOnly).toBe(true)
    expect(api.normalizeModuleCan({ createPiece: 1, readOnly: false })).toMatchObject({ createPiece: true, readOnly: false })
  })

  it('normalizes campaigns with progress, members and platform owners', () => {
    const c = api.normalizeCampaign({ id: 3, title: 'x', status: 'archived', progress: { published: 2, active: 5, label: 'منشور 2 من 5' }, pieces_count: '4' })
    expect(c).toMatchObject({ id: 3, status: 'archived', pieces_count: 4, progress: { published: 2, active: 5, label: 'منشور 2 من 5' } })
    expect(api.normalizeCampaign({ id: 1 }).progress).toBeNull()
    expect(api.normalizeMember({ id: 4, name: 'ليلى', is_manager: true })).toEqual({ id: 4, name: 'ليلى', is_manager: true })
    expect(api.normalizeMember({ name: 'x' })).toBeNull()
    expect(api.normalizePlatformOwner({ platform: 'nope' })).toBeNull()
  })
})

describe('toContentError', () => {
  it('keeps the server Arabic message and code, and flags STALE_WRITE', () => {
    const e = api.toContentError(axiosError(409, { success: false, message: 'غيّر شخص آخر القطعة.', code: 'STALE_WRITE', current_lock_version: 9 }))
    expect(e).toBeInstanceOf(api.ContentApiError)
    expect(e.message).toBe('غيّر شخص آخر القطعة.')
    expect(e.isStale).toBe(true)
    expect(e.currentLockVersion).toBe(9)
  })

  it('uses the first field message for VALIDATION_FAILED, and keeps allowed hosts', () => {
    const e = api.toContentError(axiosError(422, { message: 'عام', code: 'VALIDATION_FAILED', errors: { reason: ['اكتب السبب.'] } }))
    expect(e.message).toBe('اكتب السبب.')
    expect(e.fieldErrors).toEqual({ reason: 'اكتب السبب.' })
    const h = api.toContentError(axiosError(422, { message: 'رابط منصة أخرى', code: 'POST_URL_PLATFORM_MISMATCH', allowed_hosts: ['instagram.com', 3] }))
    expect(h.allowedHosts).toEqual(['instagram.com'])
    expect(h.isStale).toBe(false)
  })

  it('maps network failures, bare statuses and non-axios throws', () => {
    expect(api.toContentError(axiosError(null)).code).toBe('NETWORK')
    const bare = api.toContentError(axiosError(403, {}))
    expect(bare.code).toBe('HTTP_403')
    expect(bare.message).not.toBe('')
    expect(api.toContentError(new Error('x')).code).toBe('UNKNOWN')
  })
})

describe('pieceQuery', () => {
  it('sends only what is set, booleans as 1/0', () => {
    expect(api.pieceQuery({})).toEqual({})
    expect(
      api.pieceQuery({ campaign: 3, stage: 'review', platform: 'tiktok', owner: 9, on_hold: false, late: true, include_cancelled: true, planned_from: 'a', planned_to: 'b', page: 2, per_page: 50 }),
    ).toEqual({ campaign: 3, stage: 'review', platform: 'tiktok', owner: 9, on_hold: 0, late: 1, include_cancelled: 1, planned_from: 'a', planned_to: 'b', page: 2, per_page: 50 })
    expect(api.pieceQuery({ page: 1, include_cancelled: false })).toEqual({})
  })
})

describe('endpoints', () => {
  it('reads pieces with meta.can and filters', async () => {
    http.get.mockReturnValueOnce(ok([rawPiece()], { current_page: 1, last_page: 2, total: 51, per_page: 50, can: { createPiece: true }, stages: [{ key: 'idea', label: 'فكرة' }] }))
    const res = await api.fetchPieces({ stage: 'idea', include_cancelled: true })
    expect(http.get).toHaveBeenCalledWith('/marketing/content/pieces', expect.objectContaining({ params: { stage: 'idea', include_cancelled: 1 }, skipErrorToast: true }))
    expect(res.data[0].id).toBe(7)
    expect(res.meta).toMatchObject({ total: 51, last_page: 2, can: { createPiece: true } })
  })

  it('reads a piece, campaigns, comments, activity, owners and members', async () => {
    http.get.mockReturnValueOnce(ok(rawPiece({ audience: 'x' })))
    expect((await api.fetchPiece(7)).detail).toBe(true)
    http.get.mockReturnValueOnce(ok([{ id: 3, title: 'ح' }], { can: { createCampaign: true } }))
    const camps = await api.fetchCampaigns({ status: 'active', per_page: 50, search: '  ' })
    expect(http.get).toHaveBeenLastCalledWith('/marketing/content/campaigns', expect.objectContaining({ params: { status: 'active', per_page: 50 } }))
    expect(camps.meta.can.createCampaign).toBe(true)
    http.get.mockReturnValueOnce(ok([{ id: 1, body: 'مرحبا', user: { id: 2, name: 'م' } }], { can_comment: true }))
    expect((await api.fetchComments(7)).meta.can_comment).toBe(true)
    expect(http.get).toHaveBeenLastCalledWith('/marketing/content/pieces/7/comments', expect.objectContaining({ params: { order: 'desc' } }))
    http.get.mockReturnValueOnce(ok([], { can_comment: false }))
    await api.fetchComments(7, 3)
    expect(http.get).toHaveBeenLastCalledWith('/marketing/content/pieces/7/comments', expect.objectContaining({ params: { order: 'desc', page: 3 } }))
    http.get.mockReturnValueOnce(ok([{ id: 1, action: 'marketing_piece.moved' }]))
    expect((await api.fetchActivity(7, 2)).data[0].action).toBe('marketing_piece.moved')
    expect(http.get).toHaveBeenLastCalledWith('/marketing/content/pieces/7/activity', expect.objectContaining({ params: { page: 2 } }))
    http.get.mockReturnValueOnce(ok([{ platform: 'instagram', owner: { id: 1, name: 'أ' } }], { can_manage: true }))
    expect((await api.fetchPlatformOwners()).canManage).toBe(true)
    http.get.mockReturnValueOnce(ok([{ id: 4, name: 'ليلى' }, { bad: 1 }]))
    expect(await api.fetchMembers(' لي ')).toEqual([{ id: 4, name: 'ليلى', is_manager: false }])
    expect(http.get).toHaveBeenLastCalledWith('/marketing/content/members', expect.objectContaining({ params: { search: 'لي' } }))
  })

  it.each([
    ['createCampaign', () => api.createCampaign({ title: 'ح' }), 'post', '/marketing/content/campaigns', { title: 'ح' }],
    ['createPiece', () => api.createPiece({ campaign_id: 3, title: 'ق', platforms: ['instagram'] }), 'post', '/marketing/content/pieces', { campaign_id: 3, title: 'ق', platforms: ['instagram'] }],
    ['updatePiece', () => api.updatePiece(7, { caption: null }, 4), 'patch', '/marketing/content/pieces/7', { caption: null, lock_version: 4 }],
    ['transitionPiece', () => api.transitionPiece(7, 'review', 4), 'post', '/marketing/content/pieces/7/transition', { to: 'review', lock_version: 4 }],
    ['cancelPiece', () => api.cancelPiece(7, 'ألغيت', 4), 'post', '/marketing/content/pieces/7/cancel', { reason: 'ألغيت', lock_version: 4 }],
    ['assignPiece', () => api.assignPiece(7, { designer_id: 9 }, 4), 'patch', '/marketing/content/pieces/7/assignees', { designer_id: 9, lock_version: 4 }],
    ['updateVersion', () => api.updateVersion(70, { text: 'ن', submit: true }, 2), 'patch', '/marketing/content/versions/70', { text: 'ن', submit: true, lock_version: 2 }],
    ['submitVersion', () => api.submitVersion(70, 2), 'post', '/marketing/content/versions/70/submit', { lock_version: 2 }],
    ['scheduleVersion', () => api.scheduleVersion(70, '2026-12-20T09:00:00.000Z', 2), 'post', '/marketing/content/versions/70/schedule', { planned_publish_at: '2026-12-20T09:00:00.000Z', lock_version: 2 }],
    ['logPublication', () => api.logPublication(70, { post_url: 'https://instagram.com/p/1', published_at: '2026-12-20T09:00:00.000Z' }, 2), 'post', '/marketing/content/versions/70/publications', { post_url: 'https://instagram.com/p/1', published_at: '2026-12-20T09:00:00.000Z', lock_version: 2 }],
    ['requestVersionChanges', () => api.requestVersionChanges(70, 'قصّر', 2), 'post', '/marketing/content/versions/70/request-changes', { note: 'قصّر', lock_version: 2 }],
    ['createRevision', () => api.createRevision(70, 'ن', false, 2), 'post', '/marketing/content/versions/70/revisions', { text: 'ن', submit: false, lock_version: 2 }],
    ['updateRevision', () => api.updateRevision(5, 'ن', true, 1), 'patch', '/marketing/content/revisions/5', { text: 'ن', submit: true, lock_version: 1 }],
    ['revisionAction approve', () => api.revisionAction(5, 'approve', 1), 'post', '/marketing/content/revisions/5/approve', { lock_version: 1 }],
    ['revisionAction request-changes', () => api.revisionAction(5, 'request-changes', 1, 'أعد'), 'post', '/marketing/content/revisions/5/request-changes', { lock_version: 1, note: 'أعد' }],
  ] as const)('%s → %s %s', async (_name, run, verb, path, body) => {
    http[verb].mockReturnValueOnce(ok(rawPiece()))
    await run()
    expect(http[verb]).toHaveBeenCalledWith(path, body, expect.objectContaining({ skipErrorToast: true }))
  })

  it('approve-ready returns the piece and the summary', async () => {
    http.post.mockReturnValueOnce(ok(rawPiece({ stage: 'approved' }), { approved_count: 2, remaining_count: 1, skipped_own_count: 1 }))
    const res = await api.approveReady(7, 4)
    expect(http.post).toHaveBeenCalledWith('/marketing/content/pieces/7/approve-ready', { lock_version: 4 }, expect.anything())
    expect(res.piece.stage).toBe('approved')
    expect(res.summary).toEqual({ approved_count: 2, remaining_count: 1, skipped_own_count: 1 })
  })

  it('comments and platform owners', async () => {
    http.post.mockReturnValueOnce(ok({ id: 2, body: 'ت' }))
    expect((await api.addComment(7, 'ت')).body).toBe('ت')
    expect(http.post).toHaveBeenCalledWith('/marketing/content/pieces/7/comments', { body: 'ت' }, expect.anything())
    http.put.mockReturnValueOnce(ok([], { can_manage: true }))
    const input = { owner_id: 1, backup_id: null, delegation_starts_at: null, delegation_ends_at: null, is_enabled: true }
    await api.updatePlatformOwner('tiktok', input)
    expect(http.put).toHaveBeenCalledWith('/marketing/content/platform-owners/tiktok', input, expect.anything())
  })

  it('throws ContentApiError with the server message', async () => {
    http.post.mockReturnValueOnce(Promise.reject(axiosError(403, { message: 'لا يمكنك نقل هذه القطعة.', code: 'FORBIDDEN' })))
    await expect(api.transitionPiece(7, 'review', 4)).rejects.toMatchObject({ message: 'لا يمكنك نقل هذه القطعة.', code: 'FORBIDDEN', status: 403 })
  })
})

describe('helpers', () => {
  const can = (move: Partial<Record<'idea' | 'writing' | 'design' | 'review', boolean>>) => ({ ...api.normalizePieceCan({}), move })

  it('next / back / droppable stages follow can.move only', () => {
    expect(api.nextManualStage({ stage: 'writing', requires_design: false })).toBe('review')
    expect(api.nextManualStage({ stage: 'writing', requires_design: true })).toBe('design')
    expect(api.nextManualStage({ stage: 'approved', requires_design: true })).toBeNull()
    expect(api.backTargets({ stage: 'review', can: can({ idea: true, writing: true, design: false }) })).toEqual(['idea', 'writing'])
    expect(api.backTargets({ stage: 'cancelled', can: can({ idea: true }) })).toEqual([])
    expect(api.droppableStages({ stage: 'writing', can: can({ writing: true, review: true }) })).toEqual(['review'])
    expect(api.flowFor({ requires_design: false })).not.toContain('design')
  })

  it('post URL hint per platform', () => {
    expect(api.postUrlHint('', 'instagram')).toBe('empty')
    expect(api.postUrlHint('http://instagram.com/p/1', 'instagram')).toBe('not_https')
    expect(api.postUrlHint('instagram.com/p/1', 'instagram')).toBe('not_https')
    expect(api.postUrlHint('https://user:pw@instagram.com/p/1', 'instagram')).toBe('invalid')
    expect(api.postUrlHint('https://www.instagram.com/p/1', 'instagram')).toBe('ok')
    expect(api.postUrlHint('https://facebook.com/x', 'instagram')).toBe('wrong_platform')
  })

  it('a picker value is read in the viewer zone and sent as UTC (pinned: Asia/Riyadh, UTC+3)', () => {
    const prev = process.env.TZ
    process.env.TZ = 'Asia/Riyadh'
    try {
      expect(api.localInputToUtcIso('2026-12-20T09:30')).toBe('2026-12-20T06:30:00.000Z')
      expect(api.utcIsoToLocalInput('2026-12-20T06:30:00.000Z')).toBe('2026-12-20T09:30')
    } finally {
      if (prev === undefined) delete process.env.TZ
      else process.env.TZ = prev
    }
  })

  it('local picker values ↔ ISO UTC, and «الآن» is an ISO UTC instant', () => {
    const iso = api.localInputToUtcIso('2026-12-20T09:30')
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    expect(api.utcIsoToLocalInput(iso)).toBe('2026-12-20T09:30')
    expect(api.localInputToUtcIso('2026-02-31T09:30')).toBeNull()
    expect(api.localInputToUtcIso('soon')).toBeNull()
    expect(api.utcIsoToLocalInput('nope')).toBe('')
    expect(api.nowUtcIso(() => new Date(Date.UTC(2026, 11, 15, 7, 5, 0)))).toBe('2026-12-15T07:05:00.000Z')
  })
})
