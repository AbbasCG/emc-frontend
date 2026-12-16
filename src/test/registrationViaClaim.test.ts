import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  allViaClaims,
  allViaCandidates,
  clearViaClaims,
  DEFAULT_VIA_CLAIM_DAYS,
  dropViaCandidates,
  pruneExpiredViaClaims,
  rememberedViaClaim,
  rememberedViaCode,
  rememberViaCode,
  rememberViaFromVisit,
  rememberViaWindowFrom,
  setViaClaimWindowDays,
  viaCandidates,
  VIA_STORE_KEY,
  VIA_STORE_MAX_ENTRIES,
  viaClaimWindowDays,
  withViaSourceCode,
} from '@/utils/registrationSource'

/**
 * The platform link claim (`?via=CODE`) on the visitor side (contract §2): one localStorage object `emc.via.v1` keyed
 * `<item_type>:<item_id>` → `{code, seen_at}`; first-touch inside the window; expired entries dropped whenever the store is read; a plain
 * visit never erases one; nothing is cleared after a call; an older sessionStorage code is moved once.
 */

const DAY = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2027, 0, 10, 9, 0, 0)
const iso = (ms: number) => new Date(ms).toISOString()
const LEGACY_KEY = (kind: string, id: number) => `emc:registration-via:${kind}:${id}`
type Cand = { code: string; seen_at: string }
const raw = () => JSON.parse(localStorage.getItem(VIA_STORE_KEY) ?? 'null') as { v: number; window_days: number; entries: Record<string, Cand[]> } | null
/** The stored candidates per program. */
const store = () => raw()?.entries ?? null
const one = (code: string, at: number): Cand[] => [{ code, seen_at: iso(at) }]

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  setViaClaimWindowDays(DEFAULT_VIA_CLAIM_DAYS)
  vi.useFakeTimers()
  vi.setSystemTime(T0)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the store shape', () => {
  it('one object under emc.via.v1 ({v, window_days, entries}), keyed course:<id> / learning_path:<id>, candidates with ISO UTC times', () => {
    rememberViaFromVisit('course', 12, '?via=Insta123')
    rememberViaFromVisit('path', 4, '?via=path4444')

    expect(raw()).toEqual({
      v: 2,
      window_days: 30,
      entries: { 'course:12': one('insta123', T0), 'learning_path:4': one('path4444', T0) },
    })
    expect(rememberedViaClaim('path', 4)).toEqual({ itemType: 'learning_path', itemId: 4, code: 'path4444', seenAt: iso(T0) })
  })
})

describe('first-touch inside the window', () => {
  it('keeps the earliest valid claim: a later ?via for the same program does not overwrite it', () => {
    rememberViaFromVisit('course', 12, '?via=first111')
    vi.setSystemTime(T0 + 3 * DAY)
    rememberViaFromVisit('course', 12, '?via=second22')

    expect(rememberedViaClaim('course', 12)?.code).toBe('first111')
    expect(rememberedViaClaim('course', 12)?.seenAt).toBe(iso(T0))
  })

  it('later codes are kept as candidates (up to 3, no repeats) in case the first is rejected; the claim stays the first', () => {
    rememberViaFromVisit('course', 12, '?via=first111')
    vi.setSystemTime(T0 + DAY)
    rememberViaFromVisit('course', 12, '?via=second22')
    rememberViaFromVisit('course', 12, '?via=first111')
    vi.setSystemTime(T0 + 2 * DAY)
    rememberViaFromVisit('course', 12, '?via=third333')
    rememberViaFromVisit('course', 12, '?via=fourth44')

    expect(viaCandidates('course', 12).map((c) => c.code)).toEqual(['first111', 'second22', 'third333'])
    expect(allViaCandidates()).toHaveLength(3)
    expect(allViaClaims()).toEqual([{ itemType: 'course', itemId: 12, code: 'first111', seenAt: iso(T0) }])

    // the server rejected the first for good: the next earliest becomes the claim (and what register / checkout send)
    dropViaCandidates([{ itemType: 'course', itemId: 12, code: 'first111' }])
    expect(rememberedViaClaim('course', 12)).toMatchObject({ code: 'second22', seenAt: iso(T0 + DAY) })
    expect(withViaSourceCode('course', 12, {})).toEqual({ source_code: 'second22', source_seen_at: iso(T0 + DAY) })
    dropViaCandidates([{ itemType: 'course', itemId: 12, code: 'second22' }, { itemType: 'course', itemId: 12, code: 'third333' }, { itemType: 'course', itemId: 99, code: 'x1234567' }])
    expect(rememberedViaClaim('course', 12)).toBeNull()
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()
  })

  it('reports whether the code became the claim', () => {
    expect(rememberViaCode('course', 12, 'first111')).toBe(true)
    expect(rememberViaCode('course', 12, 'second22')).toBe(false)
    expect(rememberViaCode('course', 12, 'bad')).toBe(false)
    expect(rememberViaCode('course', 0, 'first111')).toBe(false)
  })

  it('claims are per program: another course, or a path with the same id, has its own', () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    rememberViaFromVisit('course', 13, '?via=course13')
    rememberViaFromVisit('path', 12, '?via=path12aa')

    expect(rememberedViaCode('course', 12)).toBe('course12')
    expect(rememberedViaCode('course', 13)).toBe('course13')
    expect(rememberedViaCode('path', 12)).toBe('path12aa')
  })

  it('an invalid ?via never becomes a claim and never removes one', () => {
    rememberViaFromVisit('course', 12, '?via=<x>')
    expect(rememberedViaCode('course', 12)).toBeNull()
    rememberViaFromVisit('course', 12, '?via=good1234')
    rememberViaFromVisit('course', 12, '?via=ab')
    expect(rememberedViaCode('course', 12)).toBe('good1234')
  })
})

describe('a plain visit never erases a claim', () => {
  it('visits without ?via (the sign-in detour, the Stripe return, a later browse) keep it', () => {
    rememberViaFromVisit('path', 4, '?via=ig44code')
    vi.setSystemTime(T0 + 5 * DAY)
    rememberViaFromVisit('path', 4, '')
    rememberViaFromVisit('path', 4, '?payment=cancelled')
    rememberViaFromVisit('path', 4, '?src=wa')

    expect(rememberedViaClaim('path', 4)?.code).toBe('ig44code')
  })

  it('sending it with a call does not clear it (the server keeps the earliest valid one)', () => {
    rememberViaFromVisit('course', 7, '?via=li77code')
    withViaSourceCode('course', 7, {})
    withViaSourceCode('course', 7, {})
    expect(rememberedViaCode('course', 7)).toBe('li77code')
  })
})

describe('expiry', () => {
  it('a claim is valid through the last moment of the window and dropped after it (also from the store)', () => {
    rememberViaFromVisit('course', 12, '?via=first111')

    vi.setSystemTime(T0 + 30 * DAY)
    expect(rememberedViaCode('course', 12)).toBe('first111')

    vi.setSystemTime(T0 + 30 * DAY + 1)
    expect(rememberedViaCode('course', 12)).toBeNull()
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()
  })

  it('after expiry the next link opened becomes the claim, with its own time', () => {
    rememberViaFromVisit('course', 12, '?via=first111')
    vi.setSystemTime(T0 + 31 * DAY)
    rememberViaFromVisit('course', 12, '?via=second22')

    expect(rememberedViaClaim('course', 12)).toMatchObject({ code: 'second22', seenAt: iso(T0 + 31 * DAY) })
  })

  it('the window follows the server setting (stored with the claims, so every tab and visit uses it); nonsense keeps the current one', () => {
    setViaClaimWindowDays(7)
    expect(viaClaimWindowDays()).toBe(7)
    expect(raw()).toMatchObject({ window_days: 7 })
    setViaClaimWindowDays('abc')
    setViaClaimWindowDays(0)
    setViaClaimWindowDays(2.5)
    setViaClaimWindowDays(4000)
    setViaClaimWindowDays(null)
    expect(viaClaimWindowDays()).toBe(7)
    rememberViaWindowFrom({ data: {}, attribution_window_days: '14' })
    expect(viaClaimWindowDays()).toBe(14)
    rememberViaWindowFrom(null)
    rememberViaWindowFrom([])
    expect(viaClaimWindowDays()).toBe(14)

    rememberViaFromVisit('course', 12, '?via=first111')
    vi.setSystemTime(T0 + 15 * DAY)
    expect(rememberedViaCode('course', 12)).toBeNull()
  })

  it('reading drops every expired entry and keeps the valid ones', () => {
    rememberViaFromVisit('course', 1, '?via=old11111')
    vi.setSystemTime(T0 + 20 * DAY)
    rememberViaFromVisit('course', 2, '?via=new22222')

    vi.setSystemTime(T0 + 31 * DAY)
    pruneExpiredViaClaims()

    expect(Object.keys(store() ?? {})).toEqual(['course:2'])
  })

  it('unreadable stored values are dropped: bad JSON, an array, a bad key, a bad code, a bad date', () => {
    localStorage.setItem(VIA_STORE_KEY, '{not json')
    expect(rememberedViaCode('course', 12)).toBeNull()
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()

    localStorage.setItem(VIA_STORE_KEY, '[]')
    expect(allViaClaims()).toEqual([])
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()

    localStorage.setItem(
      VIA_STORE_KEY,
      JSON.stringify({
        'course:12': { code: 'ok123456', seen_at: iso(T0) },
        'path:3': { code: 'ok123456', seen_at: iso(T0) },
        'course:0': { code: 'ok123456', seen_at: iso(T0) },
        'course:5': { code: '<bad>', seen_at: iso(T0) },
        'course:6': { code: 'ok123456', seen_at: 'yesterday' },
        'course:8': 'ok123456',
      }),
    )
    expect(allViaClaims().map((c) => `${c.itemType}:${c.itemId}`)).toEqual(['course:12'])
    expect(Object.keys(store() ?? {})).toEqual(['course:12'])
  })

  it('a claim seen in the future (clock moved back) is kept, stored as now, and so ages normally', () => {
    localStorage.setItem(VIA_STORE_KEY, JSON.stringify({ 'course:12': { code: 'future12', seen_at: iso(T0 + 2 * DAY) } }))
    expect(rememberedViaClaim('course', 12)).toMatchObject({ code: 'future12', seenAt: iso(T0) })
    expect(store()).toEqual({ 'course:12': one('future12', T0) })
    vi.setSystemTime(T0 + DEFAULT_VIA_CLAIM_DAYS * DAY + 1)
    expect(rememberedViaCode('course', 12)).toBeNull()
  })

  it(`at most ${VIA_STORE_MAX_ENTRIES} programs are kept: the oldest claim goes first`, () => {
    for (let id = 1; id <= VIA_STORE_MAX_ENTRIES; id++) {
      vi.setSystemTime(T0 + id * 1000)
      rememberViaFromVisit('course', id, `?via=code${String(id).padStart(4, '0')}`)
    }
    vi.setSystemTime(T0 + 100_000)
    expect(rememberViaCode('path', 9, 'newpath9')).toBe(true)
    expect(Object.keys(store() ?? {})).toHaveLength(VIA_STORE_MAX_ENTRIES)
    expect(rememberedViaCode('course', 1)).toBeNull()
    expect(rememberedViaCode('course', 2)).toBe('code0002')
    expect(rememberedViaCode('path', 9)).toBe('newpath9')
  })

  it('signing out clears every claim on this device (the store and any older copies)', () => {
    rememberViaFromVisit('course', 12, '?via=course12')
    sessionStorage.setItem(LEGACY_KEY('path', 4), 'legacy44')
    clearViaClaims()
    expect(localStorage.getItem(VIA_STORE_KEY)).toBeNull()
    expect(sessionStorage.length).toBe(0)
    expect(allViaClaims()).toEqual([])
  })
})

describe('two tabs (one localStorage)', () => {
  it('the tab that opened a link first keeps the claim; a second tab opened later on another link does not replace it', () => {
    rememberViaFromVisit('course', 12, '?via=insta123') // tab A
    vi.setSystemTime(T0 + 60 * 60 * 1000)
    rememberViaFromVisit('course', 12, '?via=whats123') // tab B, an hour later

    expect(rememberedViaCode('course', 12)).toBe('insta123') // what both tabs send
  })

  it('an entry written by another tab after this one loaded is respected (the store is re-read before writing)', () => {
    rememberViaFromVisit('course', 1, '?via=mine1111')
    // the other tab writes its own program and a claim for program 12
    const other = { v: 2, window_days: 30, entries: { ...(store() ?? {}), 'course:12': one('othertab', T0 - 1000) } }
    localStorage.setItem(VIA_STORE_KEY, JSON.stringify(other))

    expect(rememberViaCode('course', 12, 'thistab1')).toBe(false)
    rememberViaFromVisit('course', 13, '?via=thirteen')
    expect(Object.keys(store() ?? {}).sort()).toEqual(['course:1', 'course:12', 'course:13'])
    expect(rememberedViaCode('course', 12)).toBe('othertab')
  })
})

describe('migrating codes an older build kept in sessionStorage', () => {
  it('moves them once into the store with the current time, then removes the sessionStorage copies', () => {
    sessionStorage.setItem(LEGACY_KEY('course', 12), 'legacy12')
    sessionStorage.setItem(LEGACY_KEY('path', 4), 'legacy44')
    sessionStorage.setItem('emc:registration-source:12', 'whatsapp')

    expect(rememberedViaClaim('course', 12)).toMatchObject({ code: 'legacy12', seenAt: iso(T0) })
    expect(store()).toEqual({ 'course:12': one('legacy12', T0), 'learning_path:4': one('legacy44', T0) })
    expect(sessionStorage.getItem(LEGACY_KEY('course', 12))).toBeNull()
    expect(sessionStorage.getItem(LEGACY_KEY('path', 4))).toBeNull()
    // the other session value (acquisition source) is not ours
    expect(sessionStorage.getItem('emc:registration-source:12')).toBe('whatsapp')
  })

  it('an existing stored claim wins over the legacy code (which is still removed)', () => {
    rememberViaFromVisit('path', 4, '?via=newclaim')
    sessionStorage.setItem(LEGACY_KEY('path', 4), 'legacy44')

    expect(rememberedViaCode('path', 4)).toBe('newclaim')
    expect(sessionStorage.getItem(LEGACY_KEY('path', 4))).toBeNull()
  })

  it('a legacy code counts as first: a ?via opened afterwards does not replace it', () => {
    sessionStorage.setItem(LEGACY_KEY('course', 7), 'legacy77')
    rememberViaFromVisit('course', 7, '?via=later777')
    expect(rememberedViaCode('course', 7)).toBe('legacy77')
  })

  it('a refused write keeps the legacy copies, so no code is lost (moved on a later read)', () => {
    sessionStorage.setItem(LEGACY_KEY('course', 12), 'legacy12')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(rememberedViaCode('course', 12)).toBe('legacy12')
    expect(sessionStorage.getItem(LEGACY_KEY('course', 12))).toBe('legacy12')
    setItem.mockRestore()
    expect(rememberedViaCode('course', 12)).toBe('legacy12')
    expect(store()).toEqual({ 'course:12': one('legacy12', T0) })
    expect(sessionStorage.length).toBe(0)
  })

  it('invalid legacy values or keys are dropped without becoming claims', () => {
    sessionStorage.setItem(LEGACY_KEY('course', 7), '<bad>')
    sessionStorage.setItem('emc:registration-via:other:7', 'good1234')
    expect(allViaClaims()).toEqual([])
    expect(sessionStorage.length).toBe(0)
  })
})

describe('the claim attached to a request body', () => {
  it('adds source_code and source_seen_at for THIS program only, and keeps an explicit code', () => {
    rememberViaFromVisit('course', 7, '?via=li77code')
    vi.setSystemTime(T0 + DAY)

    expect(withViaSourceCode('course', 7, { a: 1 })).toEqual({ a: 1, source_code: 'li77code', source_seen_at: iso(T0) })
    expect(withViaSourceCode('course', 8, { a: 1 })).toEqual({ a: 1 })
    expect(withViaSourceCode('path', 7, { a: 1 })).toEqual({ a: 1 })
    expect(withViaSourceCode('course', 7, { source_code: 'mine1234' })).toEqual({ source_code: 'mine1234' })
    expect(withViaSourceCode('course', undefined, {})).toEqual({})
  })

  it('an expired claim is not sent', () => {
    rememberViaFromVisit('course', 7, '?via=li77code')
    vi.setSystemTime(T0 + 31 * DAY)
    expect(withViaSourceCode('course', 7, {})).toEqual({})
  })
})
