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

describe('phase 3: program block, workshop plan, import, export', () => {
  const program = { title: 'عندما تخدعنا الرياضيات', starts_at: '2026-12-20T18:00:00Z', start_confirmed: 1, duration_minutes: '120', is_free: true, price: null, trainer: 'عاصم', link_available: true }

  it('campaign: program block, campaign can, module can import/export', async () => {
    const c = api.normalizeCampaign({ id: 3, title: 'ح', program, can: { createPieces: true, workshopPlan: 1 } })
    expect(c.program).toMatchObject({ starts_at: '2026-12-20T18:00:00Z', start_confirmed: true, duration_minutes: 120, is_free: true, trainer: 'عاصم', link_available: true })
    expect(c.can).toEqual({ createPieces: true, workshopPlan: true, viewResults: false, manageLinks: false, activateLinks: false })
    // links phase: the campaign's own results / links flags
    expect(api.normalizeCampaign({ id: 5, can: { viewResults: true, manageLinks: 1, activateLinks: false } }).can).toMatchObject({ viewResults: true, manageLinks: true, activateLinks: false })
    expect(api.normalizeModuleCan({ manageLinks: true, activateLinks: 1, viewResults: true })).toMatchObject({ manageLinks: true, activateLinks: true, viewResults: true })
    expect(api.normalizeModuleCan({})).toMatchObject({ manageLinks: false, activateLinks: false, viewResults: false })
    expect(api.normalizeCampaign({ id: 4 })).toMatchObject({ program: null, can: { createPieces: false, workshopPlan: false } })
    expect(api.normalizeProgram({ duration_minutes: 0 })?.duration_minutes).toBeNull()
    expect(api.normalizeProgram({ start_date: '2026-12-27', currency: 'EUR', price: '10' })).toMatchObject({ starts_at: null, start_date: '2026-12-27', currency: 'EUR' })
    expect(
      api.normalizePiece(
        rawPiece({
          slot: 'live_now',
          proposed_publish_at: '2026-12-20T18:00:00Z',
          import_notes: { session: 'الجلسة 2', designer: '', source: 'تحقق من الرابط', formats: { instagram: 'Reel 9:16', whatsapp: '', x: 'بطاقة' }, extra: 5 },
        }),
      ),
    ).toMatchObject({
      slot: 'live_now',
      proposed_publish_at: '2026-12-20T18:00:00Z',
      import_notes: [
        { key: 'session', label: 'الجلسة', value: 'الجلسة 2' },
        { key: 'source', label: 'المصدر/ملاحظات التحقق', value: 'تحقق من الرابط' },
        { key: 'formats', label: 'المقاسات المقترحة', value: 'إنستغرام: Reel 9:16، بطاقة' },
        { key: 'extra', label: 'extra', value: '5' },
      ],
    })
    // An older list of strings is still read; anything else is no notes.
    expect(api.normalizeImportNotes(['من الملف', ' ', 3])).toEqual([{ key: 'note-0', label: '', value: 'من الملف' }, { key: 'note-1', label: '', value: '3' }])
    expect(api.normalizeImportNotes('نص')).toEqual([])
    expect(api.normalizePiece(rawPiece({ slot: 'nope' })).slot).toBeNull()
    expect(api.normalizeModuleCan({ import: true, export: '1' })).toMatchObject({ import: true, export: true })
    expect(api.NO_MODULE_CAN).toMatchObject({ import: false, export: false })

    http.get.mockReturnValueOnce(ok({ id: 3, title: 'ح', program, can: { createPieces: true }, pieces: [] }, { can: { import: true } }))
    const res = await api.fetchCampaign(3)
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3', expect.objectContaining({ skipErrorToast: true }))
    expect(res.campaign.can.createPieces).toBe(true)
    expect(res.can.import).toBe(true)
  })

  it('createPiece sends the «إضافة محتوى» fields as given', async () => {
    http.post.mockReturnValueOnce(ok(rawPiece()))
    const input = { campaign_id: 3, title: 'ق', slot: 'announcement' as const, stage: 'writing' as const, planned_publish_at: '2026-12-15T16:00:00.000Z', caption: 'ك' }
    await api.createPiece(input)
    expect(http.post).toHaveBeenCalledWith('/marketing/content/pieces', input, expect.anything())
  })

  it('workshop plan: read (unknown slots dropped, platforms de-duplicated) and create', async () => {
    http.get.mockReturnValueOnce(
      ok({
        program,
        items: [
          { slot: 'announcement', type: 'announcement', platforms: ['instagram', 'instagram', 'x'], planned_publish_at: '2026-12-15T16:00:00Z', content_due_at: '2026-12-13T09:00:00Z', exists: 0 },
          { slot: 'live_now', label: 'بدأت الآن', title: 'بدأت', exists: true, existing_piece_id: '9' },
          { slot: 'nope' },
        ],
      }),
    )
    const plan = await api.fetchWorkshopPlan(3)
    expect(http.get).toHaveBeenCalledWith('/marketing/content/campaigns/3/workshop-plan', expect.anything())
    expect(plan.program?.title).toBe('عندما تخدعنا الرياضيات')
    expect(plan.items).toHaveLength(2)
    expect(plan.items[0]).toMatchObject({ slot: 'announcement', label: 'الإعلان الرئيسي', title: 'الإعلان الرئيسي', platforms: ['instagram'], exists: false })
    expect(plan.items[1]).toMatchObject({ exists: true, existing_piece_id: 9 })

    const items = [{ slot: 'announcement' as const, title: 'إ', platforms: ['instagram' as const], planned_publish_at: '2026-12-15T16:00:00.000Z' }]
    http.post.mockReturnValueOnce(ok({ created: [rawPiece()], skipped: [{ slot: 'carousel', message: 'موجودة', existing_piece_id: 9 }, { slot: '?', message: 'م' }] }))
    const res = await api.createWorkshopPlan(3, items)
    expect(http.post).toHaveBeenCalledWith('/marketing/content/campaigns/3/workshop-plan', { items }, expect.anything())
    expect(res.created[0].id).toBe(7)
    expect(res.skipped).toEqual([{ slot: 'carousel', message: 'موجودة', existing_piece_id: 9 }, { slot: null, message: 'م', existing_piece_id: null }])

    http.post.mockImplementationOnce(() => Promise.reject(axiosError(422, { message: 'لا يوجد موعد مؤكد للبرنامج.', code: 'PROGRAM_START_UNCONFIRMED' })))
    await expect(api.createWorkshopPlan(3, items)).rejects.toMatchObject({ code: 'PROGRAM_START_UNCONFIRMED', message: 'لا يوجد موعد مؤكد للبرنامج.' })
  })

  const rawBatch = {
    id: 12,
    status: 'preview',
    file_name: 'plan.xlsx',
    rows: [
      { row: 2, group: 'new', title: 'إعلان', platforms: ['instagram'], campaign: { id: 3, title: 'ح' }, workshop_name: 'ورشة', undated: 1 },
      { row: 3, group: 'update', piece_id: 7, piece_ref: 'MC-7', diffs: [{ field: 'caption', label: 'الكابشن', from: 'أ', to: 'ب', edited_in_app: true }, { field: 'cta' }, { field: 'platforms', from: ['instagram', 1], to: ['instagram', 'facebook'] }, { field: 'n', from: 2, to: false }], needs_confirmation: 1, piece_stage: 'published', published: true, notes: ['ملاحظة', '', 4] },
      { row: 4, conflict: { code: 'campaign_multiple', campaign_options: [{ id: 3, title: 'ح' }, { id: 0 }], can_create_campaign: true } },
      { row: 5, group: 'unchanged' },
    ],
    not_in_file: [{ piece_id: 20, title: 'قديمة', stage: 'idea' }, { piece_id: 0 }],
  }

  it('import batch: groups, diffs, conflicts, notes, derived summary and identical', () => {
    const b = api.normalizeImportBatch(rawBatch)
    expect(b.rows.map((r) => r.group)).toEqual(['new', 'update', 'conflict', 'unchanged'])
    expect(b.rows[0]).toMatchObject({ workshop_name: 'ورشة', undated: true })
    expect(b.rows[1].diffs).toEqual([
      { field: 'caption', label: 'الكابشن', from: 'أ', to: 'ب', edited_in_app: true },
      { field: 'cta', label: 'cta', from: null, to: null, edited_in_app: false },
      { field: 'platforms', label: 'platforms', from: ['instagram', '1'], to: ['instagram', 'facebook'], edited_in_app: false },
      { field: 'n', label: 'n', from: '2', to: 'false', edited_in_app: false },
    ])
    expect(b.rows[1]).toMatchObject({ needs_confirmation: true, piece_stage: 'published', published: true, notes: ['ملاحظة'] })
    expect(b.rows[2].conflict).toEqual({ code: 'campaign_multiple', message: 'تطابق أكثر من حملة', campaign_options: [{ id: 3, title: 'ح' }], can_create_campaign: true })
    expect(b.summary).toEqual({ rows: 4, new: 1, updates: 1, unchanged: 1, conflicts: 1, skipped: 0, not_in_file: 1 })
    expect(b.not_in_file).toEqual([{ piece_id: 20, public_ref: null, title: 'قديمة', campaign_title: null, stage: 'idea' }])
    expect(b.identical).toBe(false)
    expect(api.normalizeImportBatch({ rows: [{ row: 2, group: 'unchanged' }] }).identical).toBe(true)
    expect(api.normalizeImportBatch({ identical: true, status: 'weird', summary: { rows: 40 } })).toMatchObject({ identical: true, status: 'preview', summary: { rows: 40 } })
    expect(api.normalizeImportRow({ conflict: { code: 'mystery' } }).conflict?.message).toBe('يحتاج هذا الصف قرارًا.')
  })

  it('import endpoints: multipart upload with progress, read, confirm, discard', async () => {
    http.post.mockImplementationOnce((_url: string, _body: unknown, config: { onUploadProgress?: (e: { loaded: number; total?: number }) => void }) => {
      config.onUploadProgress?.({ loaded: 50, total: 200 })
      config.onUploadProgress?.({ loaded: 5 })

      return ok(rawBatch)
    })
    const progress = vi.fn()
    const file = new File(['x'], 'plan.xlsx')
    const b = await api.uploadImport(file, progress)
    const [url, form] = http.post.mock.calls[0]
    expect(url).toBe('/marketing/content/imports')
    expect((form as FormData).get('file')).toBe(file)
    expect(progress).toHaveBeenCalledWith(25)
    expect(progress).toHaveBeenCalledTimes(1)
    expect(b.id).toBe(12)

    http.post.mockReturnValueOnce(ok(rawBatch))
    await api.uploadImport(file)
    expect(http.post.mock.calls[1][2].onUploadProgress).toBeUndefined()

    http.get.mockReturnValueOnce(ok(rawBatch))
    expect((await api.fetchImport(12)).file_name).toBe('plan.xlsx')
    expect(http.get).toHaveBeenCalledWith('/marketing/content/imports/12', expect.anything())

    http.post.mockReturnValueOnce(ok({ created: 1, updated: '2', skipped: 0, revisions: 1, unchanged: 3, campaigns_created: 1, rows: [] }, { already_applied: false }))
    const decisions = [{ row: 2, action: 'apply' as const }, { row: 4, action: 'apply' as const, campaign_id: 3 }]
    expect(await api.confirmImport(12, decisions, [7])).toEqual({ created: 1, updated: 2, skipped: 0, revisions: 1, unchanged: 3, campaigns_created: 1, rows: [] })
    expect(http.post).toHaveBeenLastCalledWith('/marketing/content/imports/12/confirm', { decisions, confirm_pieces: [7] }, expect.anything())

    http.post.mockReturnValueOnce(ok(null))
    await api.discardImport(12)
    expect(http.post).toHaveBeenLastCalledWith('/marketing/content/imports/12/discard', {}, expect.anything())
  })

  it('export: query, blob download with the server file name, and the Arabic message of a refused blob', async () => {
    expect(api.exportQuery({ campaign_id: 3, from: '2026-12-01', to: '2026-12-31' })).toEqual({ campaign_id: 3, from: '2026-12-01', to: '2026-12-31' })
    expect(api.exportQuery({ campaign_id: null })).toEqual({})
    expect(api.dispositionFilename('attachment; filename="plan.xlsx"', 'f')).toBe('plan.xlsx')
    expect(api.dispositionFilename("attachment; filename*=UTF-8''%D8%AE%D8%B7%D8%A9.xlsx", 'f')).toBe('خطة.xlsx')
    expect(api.dispositionFilename("attachment; filename*=UTF-8''%E0%A4%A.xlsx; filename=\"b.xlsx\"", 'f')).toBe('b.xlsx')
    expect(api.dispositionFilename(undefined, 'f')).toBe('f')
    expect(api.dispositionFilename('inline', 'f')).toBe('f')

    const blob = new Blob(['x'])
    http.get.mockReturnValueOnce(Promise.resolve({ data: blob, headers: { 'content-disposition': 'attachment; filename="december.xlsx"' } }))
    const res = await api.exportPlan({ campaign_id: 3 })
    expect(http.get).toHaveBeenCalledWith('/marketing/content/export.xlsx', expect.objectContaining({ params: { campaign_id: 3 }, responseType: 'blob', skipErrorToast: true }))
    expect(res).toEqual({ blob, filename: 'december.xlsx' })

    http.get.mockReturnValueOnce(Promise.resolve({ data: blob, headers: {} }))
    expect((await api.exportPlan({})).filename).toMatch(/^content-plan-\d{4}-\d{2}-\d{2}\.xlsx$/)

    const refused = new Blob([JSON.stringify({ message: 'لا تملك صلاحية التصدير.', code: 'EXPORT_FORBIDDEN' })], { type: 'application/json' })
    http.get.mockImplementationOnce(() => Promise.reject(axiosError(403, refused)))
    await expect(api.exportPlan({})).rejects.toMatchObject({ message: 'لا تملك صلاحية التصدير.', code: 'EXPORT_FORBIDDEN' })

    http.get.mockImplementationOnce(() => Promise.reject(axiosError(500, new Blob(['<html>']))))
    await expect(api.exportPlan({})).rejects.toMatchObject({ status: 500, code: 'HTTP_500' })
  })
})

describe('remaining branches', () => {
  it('error pass-through, campaign query, owners write answer, stage and time edges', async () => {
    const err = new api.ContentApiError({ status: 409, code: 'STALE_WRITE', message: 'م' })
    expect(api.toContentError(err)).toBe(err)
    http.get.mockReturnValueOnce(ok([], {}))
    await api.fetchCampaigns({ search: ' ر ', page: 2 })
    expect(http.get).toHaveBeenLastCalledWith('/marketing/content/campaigns', expect.objectContaining({ params: { search: 'ر', page: 2 } }))
    http.put.mockReturnValueOnce(ok([{ platform: 'tiktok' }, { platform: 'nope' }], { can_manage: false }))
    const owners = await api.updatePlatformOwner('tiktok', { owner_id: null, backup_id: null, delegation_starts_at: null, delegation_ends_at: null, is_enabled: false })
    expect(owners.data.map((o) => o.platform)).toEqual(['tiktok'])
    expect(api.nextManualStage({ stage: 'idea', requires_design: true })).toBe('writing')
    expect(api.nextManualStage({ stage: 'design', requires_design: true })).toBe('review')
    expect(api.utcIsoToLocalInput(null)).toBe('')
    expect(api.nowUtcIso()).toMatch(/Z$/)
  })
})

describe('phase 3 follow-ups', () => {
  it('import error codes: Arabic fallback per code, cells listed, 410 fallback', () => {
    const e = api.toContentError(axiosError(422, { code: 'IMPORT_FORMULAS', cells: ['C7', 'D9', 3] }))
    expect(e.message).toBe('الملف يحتوي صيغًا؛ احفظ القيم فقط ثم أعد الرفع.')
    expect(e.cells).toEqual(['C7', 'D9'])
    expect(api.toContentError(axiosError(422, { code: 'IMPORT_CELL_TOO_LONG', message: 'الخلية E4 أطول من 5000 حرف.' })).message).toBe('الخلية E4 أطول من 5000 حرف.')
    expect(api.toContentError(axiosError(410, {})).message).toContain('انتهت صلاحية')
    expect(api.toContentError(axiosError(409, { code: 'IMPORT_DISCARDED' })).message).toBe('أُلغيت هذه المعاينة؛ ارفع الملف مرة أخرى.')
    expect(api.toContentError(axiosError(403, { code: 'SOMETHING_ELSE' })).message).toBe('لا تملك صلاحية تنفيذ هذا الإجراء.')
  })

  it('planPieces: explicit flag wins, else the manager-only import flag', () => {
    expect(api.normalizeModuleCan({ import: true }).planPieces).toBe(true)
    expect(api.normalizeModuleCan({ import: true, planPieces: false }).planPieces).toBe(false)
    expect(api.normalizeModuleCan({ planPieces: 1 }).planPieces).toBe(true)
  })

  it('plan item: a cancelled slot carries the note', () => {
    expect(api.normalizePlanItem({ slot: 'live_now', cancelled: true })).toMatchObject({ cancelled: true, note: 'القطعة ملغاة — لن تُعاد' })
    expect(api.normalizePlanItem({ slot: 'live_now', note: 'ن' })).toMatchObject({ cancelled: false, note: 'ن' })
  })

  it('import rows: cancelled → informational skip; edited_in_app → confirmation; reasons; result rows', () => {
    const b = api.normalizeImportBatch({
      rows: [
        { row: 2, conflict: { code: 'piece_cancelled', message: 'القطعة ملغاة — لن تُعاد' } },
        { row: 3, group: 'skipped' },
        { row: 4, group: 'conflict', piece_id: 7, conflict: { code: 'edited_in_app' } },
        { row: 5, group: 'update', needs_confirmation: true, published: true },
        { row: 6, group: 'update', needs_confirmation: true, piece_stage: 'scheduled' },
        { row: 7, group: 'update', needs_confirmation: true, piece_stage: 'review' },
        { row: 8, group: 'update', needs_confirmation: true, confirmation_reason: 'approved' },
        { row: 9, group: 'update' },
      ],
    })
    expect(b.rows[0]).toMatchObject({ group: 'skipped', conflict: null, skip_message: 'القطعة ملغاة — لن تُعاد' })
    expect(b.rows[1].skip_message).toBe('القطعة ملغاة — لن تُعاد')
    expect(b.rows[2]).toMatchObject({ needs_confirmation: true, confirmation_reason: 'edited_in_app' })
    expect(b.rows.slice(3).map((r) => r.confirmation_reason)).toEqual(['published', 'approved', 'pending', 'approved', null])
    expect(b.summary.skipped).toBe(2)
  })

  it('confirm result rows (stale / failed)', async () => {
    http.post.mockReturnValueOnce(ok({ created: 0, rows: [{ row: 3, piece_id: 7, result: 'stale', message: 'تغيّرت' }, { bad: 1 }] }))
    const res = await api.confirmImport(1, [], [])
    expect(res.rows).toEqual([{ row: 3, piece_id: 7, result: 'stale', message: 'تغيّرت' }, { row: 0, piece_id: null, result: '', message: null }])
  })

  it('piece-level confirmation for an app/file edit: the piece id goes in confirm_pieces', () => {
    // covered in the UI suite; here only the reason default for a row without stage
    expect(api.normalizeImportRow({ group: 'update', needs_confirmation: true }).confirmation_reason).toBe('pending')
  })
})
