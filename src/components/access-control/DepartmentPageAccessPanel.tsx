import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Crown, RotateCcw, Save, Users } from 'lucide-react'
import {
  fetchDepartmentPageAccess,
  saveDepartmentPageAccess,
  type EligiblePageEntry,
} from '@/api/accessControlApi'
import { fetchPageAccessCatalog, type PageAccessCatalog } from '@/api/pageAccessCatalogApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { PageAccessScopeNotice } from '@/components/access-control/AccessBadges'
import { PageAccessSelector } from '@/components/access-control/PageAccessSelector'
import { OwnerPageGrantsPanel } from '@/components/access-control/OwnerPageGrantsPanel'
import { applyOwnerGrantLocks, buildSelectorRows, rebaseKeyDraft, sameKeySet } from '@/components/access-control/selectorRows'
import type { OwnerGrant } from '@/api/ownerPageGrantsApi'
import { ErrorPanel } from '@/pages/super-admin/crud/shared/States'
import { errorToast, successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'

type Audience = 'member' | 'leader'

/**
 * Phase 2A — DEPARTMENT DEFAULT PAGE ACCESS editor (member + leader).
 *
 * PAGE ACCESS != BUSINESS AUTHORIZATION: a department default decides which
 * pages the department exposes, never what may be done on them.
 *
 * THE KEY SEMANTIC THIS UI MUST NOT BLUR:
 *   leader effective department defaults = MEMBER defaults + LEADER defaults
 * Leader defaults are ADDITIONS, not a replacement set. The leader tab therefore
 * shows the inherited member pages as a read-only summary above its own editor,
 * so the additive relationship is visible rather than implied.
 *
 * Eligibility per audience comes entirely from the backend (`eligible.member` /
 * `eligible.leader`). Nothing like "finance pages forbidden" is hardcoded here —
 * a page is locked purely because the backend omitted it for that audience.
 *
 * Both audiences save in ONE atomic request.
 *
 * Pages the platform owner granted to an audience show LOCKED in that audience for every viewer and are never part of an
 * ordinary save; the owner alone also gets OwnerPageGrantsPanel below the editor (`can_owner_grant`).
 */
export function DepartmentPageAccessPanel({
  departmentId,
  departmentName,
}: {
  departmentId: number | string
  departmentName: string
}) {
  const [catalog, setCatalog] = useState<PageAccessCatalog | null>(null)
  const [eligible, setEligible] = useState<{ member: EligiblePageEntry[]; leader: EligiblePageEntry[] }>({
    member: [],
    leader: [],
  })
  const [savedMember, setSavedMember] = useState<string[]>([])
  const [savedLeader, setSavedLeader] = useState<string[]>([])
  const [draftMember, setDraftMember] = useState<string[]>([])
  const [draftLeader, setDraftLeader] = useState<string[]>([])
  const [audience, setAudience] = useState<Audience>('member')
  const [status, setStatus] = useState('')
  const [ownerGrants, setOwnerGrants] = useState<OwnerGrant[]>([])
  const [canOwnerGrant, setCanOwnerGrant] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // the saved sets as of the last render, for re-basing the drafts after an owner grant / withdrawal
  const savedRef = useRef<{ member: string[]; leader: string[] }>({ member: [], leader: [] })
  useEffect(() => {
    savedRef.current = { member: savedMember, leader: savedLeader }
  }, [savedMember, savedLeader])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [access, cat] = await Promise.all([
        fetchDepartmentPageAccess(departmentId),
        fetchPageAccessCatalog().catch(() => null),
      ])
      setEligible(access.eligible)
      setSavedMember(access.memberDefaults)
      setSavedLeader(access.leaderDefaults)
      setDraftMember(access.memberDefaults)
      setDraftLeader(access.leaderDefaults)
      setStatus(access.department.status)
      setOwnerGrants(access.ownerGrants ?? [])
      setCanOwnerGrant(access.canOwnerGrant === true)
      setCatalog(cat)
    } catch (e) {
      setError(getApiErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [departmentId])

  /**
   * After an owner grant / withdrawal: re-read the department and re-sync both audiences' saved + draft sets from the server,
   * keeping an unsaved ordinary edit only for a key the server still reports as ordinary for that audience.
   */
  const refreshOwnerGrants = useCallback(async () => {
    try {
      const access = await fetchDepartmentPageAccess(departmentId)
      const grants = access.ownerGrants ?? []
      const owned = (a: Audience) => grants.filter((g) => g.audience === a).map((g) => g.pageKey)
      const old = savedRef.current
      setEligible(access.eligible)
      setSavedMember(access.memberDefaults)
      setSavedLeader(access.leaderDefaults)
      setDraftMember((d) =>
        rebaseKeyDraft(old.member, d, access.memberDefaults, access.eligible.member.map((e) => e.key), owned('member')),
      )
      setDraftLeader((d) =>
        rebaseKeyDraft(old.leader, d, access.leaderDefaults, access.eligible.leader.map((e) => e.key), owned('leader')),
      )
      setOwnerGrants(grants)
      setCanOwnerGrant(access.canOwnerGrant === true)
    } catch (e) {
      errorToast(getApiErrorMessage(e))
    }
  }, [departmentId])

  const memberOwnerGrants = useMemo(() => ownerGrants.filter((g) => g.audience === 'member'), [ownerGrants])
  const leaderOwnerGrants = useMemo(() => ownerGrants.filter((g) => g.audience === 'leader'), [ownerGrants])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the loading flag must flip before the request starts, whenever its inputs change
    void load()
  }, [load])

  const memberRows = useMemo(
    () =>
      applyOwnerGrantLocks(
        buildSelectorRows(
          catalog,
          eligible.member,
          'غير قابلة للإسناد كافتراضي لأعضاء الإدارة — بحسب تصنيف الخادم.',
          'متاح لجميع المستخدمين المسجلين — يُغلق لدور كامل من تبويب «الأدوار».',
        ),
        memberOwnerGrants,
      ),
    [catalog, eligible.member, memberOwnerGrants],
  )

  const leaderRows = useMemo(
    () =>
      applyOwnerGrantLocks(
        buildSelectorRows(
          catalog,
          eligible.leader,
          'غير قابلة للإسناد كإضافة للقائد — بحسب تصنيف الخادم.',
          'متاح لجميع المستخدمين المسجلين — يُغلق لدور كامل من تبويب «الأدوار».',
        ),
        leaderOwnerGrants,
      ),
    [catalog, eligible.leader, leaderOwnerGrants],
  )

  const dirty = !sameKeySet(savedMember, draftMember) || !sameKeySet(savedLeader, draftLeader)

  /** Member pages the leader inherits: the ordinary member defaults plus the owner's (effective) member grants. */
  const inheritedKeys = useMemo(
    () => [...new Set([...draftMember, ...memberOwnerGrants.filter((g) => g.effective).map((g) => g.pageKey)])],
    [draftMember, memberOwnerGrants],
  )

  /** What a canonical leader actually ends up with: member ∪ leader, owner grants included. */
  const leaderEffectiveCount = useMemo(
    () =>
      new Set([...inheritedKeys, ...draftLeader, ...leaderOwnerGrants.filter((g) => g.effective).map((g) => g.pageKey)])
        .size,
    [inheritedKeys, draftLeader, leaderOwnerGrants],
  )

  const inheritedLabels = useMemo(() => {
    const byKey = new Map(memberRows.map((r) => [r.key, r.labelAr || r.key]))
    return inheritedKeys.map((k) => byKey.get(k) ?? k)
  }, [inheritedKeys, memberRows])

  async function onSave() {
    setSaving(true)
    try {
      // an owner-granted page is never part of an ordinary save
      const memberOwned = new Set(memberOwnerGrants.map((g) => g.pageKey))
      const leaderOwned = new Set(leaderOwnerGrants.map((g) => g.pageKey))
      const res = await saveDepartmentPageAccess(
        departmentId,
        draftMember.filter((k) => !memberOwned.has(k)),
        draftLeader.filter((k) => !leaderOwned.has(k)),
      )
      setSavedMember(res.memberDefaults)
      setSavedLeader(res.leaderDefaults)
      setDraftMember(res.memberDefaults)
      setDraftLeader(res.leaderDefaults)
      successToast('تم حفظ الوصول الافتراضي لصفحات الإدارة')
    } catch (e) {
      errorToast(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  if (error) {
    return <ErrorPanel title="تعذر تحميل الوصول الافتراضي للإدارة" hint={error} />
  }

  const isArchived = status !== '' && status !== 'active'

  return (
    <div dir="rtl" className="space-y-3 text-right rtl:text-right">
      <PageAccessScopeNotice />

      {isArchived ?
        <p className="rounded-2xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[11px] font-bold leading-relaxed text-amber-900">
          هذه الإدارة غير نشطة (<span dir="ltr">{status}</span>). تبقى الإعدادات محفوظة، لكن الخادم لا يمنح وصولاً
          فعلياً جديداً من إدارة غير نشطة.
        </p>
      : null}

      {/* Audience switch */}
      <div className="grid gap-2 sm:grid-cols-2">
        <AudienceCard
          active={audience === 'member'}
          onClick={() => setAudience('member')}
          Icon={Users}
          titleAr="افتراضي للأعضاء"
          countLabel={`${draftMember.length} صفحة`}
          hintAr="تُمنح لكل عضو في الإدارة."
        />
        <AudienceCard
          active={audience === 'leader'}
          onClick={() => setAudience('leader')}
          Icon={Crown}
          titleAr="إضافي للقائد"
          countLabel={`+${draftLeader.length} صفحة`}
          hintAr={`القائد يحصل على ${leaderEffectiveCount} صفحة (الأعضاء + الإضافات).`}
        />
      </div>

      {audience === 'leader' ?
        <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 px-3 py-2.5">
          <p className="text-[11px] font-black text-teal-900">
            القائد يرث أولاً كل صفحات الأعضاء ({inheritedKeys.length})، ثم تُضاف إليها الصفحات أدناه.
          </p>
          {inheritedLabels.length > 0 ?
            <p className="mt-1.5 text-[10px] font-semibold leading-relaxed text-teal-800/90">
              موروث: {inheritedLabels.slice(0, 8).join('، ')}
              {inheritedLabels.length > 8 ? ` …و${inheritedLabels.length - 8} أخرى` : ''}
            </p>
          : <p className="mt-1.5 text-[10px] font-semibold text-teal-800/90">
              لا توجد صفحات افتراضية للأعضاء بعد.
            </p>
          }
        </div>
      : null}

      {audience === 'member' ?
        <PageAccessSelector
          key="member"
          mode="toggle"
          rows={memberRows}
          value={draftMember}
          onChange={setDraftMember}
          loading={loading}
          disabled={saving}
          emptyTitle="لا توجد صفحات قابلة للإسناد للأعضاء"
          emptySubtitle={`لم يُرجع الخادم أي صفحة يمكن جعلها افتراضية لأعضاء «${departmentName}».`}
        />
      : <PageAccessSelector
          key="leader"
          mode="toggle"
          rows={leaderRows}
          value={draftLeader}
          onChange={setDraftLeader}
          loading={loading}
          disabled={saving}
          emptyTitle="لا توجد صفحات إضافية قابلة للإسناد للقائد"
          emptySubtitle={`لم يُرجع الخادم أي صفحة يمكن إضافتها لقائد «${departmentName}».`}
        />
      }

      {!loading ?
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-100 bg-white/95 px-3 py-2.5 backdrop-blur">
          <p className="text-[11px] font-bold text-muted-600">
            {dirty ?
              <span className="text-amber-700">لديك تغييرات غير محفوظة</span>
            : <span className="text-slate-400">لا توجد تغييرات</span>}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftMember(savedMember)
                setDraftLeader(savedLeader)
              }}
              disabled={!dirty || saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-ink-100 px-3 py-2 text-[11px] font-black text-muted-600 transition hover:border-customBlue/35 hover:text-customBlue disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              تراجع
            </button>
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={!dirty || saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-[11px] font-black text-white shadow transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" aria-hidden />
              {saving ? 'جارٍ الحفظ…' : 'حفظ الاثنين معاً'}
            </button>
          </div>
        </div>
      : null}

      {canOwnerGrant ?
        <OwnerPageGrantsPanel
          subjectType="department"
          subjectId={departmentId}
          subjectLabelAr={`إدارة «${departmentName}»`}
          assignableKeys={[]}
          audienceAssignableKeys={{
            member: eligible.member.map((e) => e.key),
            leader: eligible.leader.map((e) => e.key),
          }}
          audienceSavedKeys={{ member: savedMember, leader: savedLeader }}
          onChanged={() => void refreshOwnerGrants()}
        />
      : null}
    </div>
  )
}

function AudienceCard({
  active,
  onClick,
  Icon,
  titleAr,
  countLabel,
  hintAr,
}: {
  active: boolean
  onClick: () => void
  Icon: React.ElementType
  titleAr: string
  countLabel: string
  hintAr: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'rounded-2xl border px-3 py-2.5 text-right transition rtl:text-right',
        active ?
          'border-customBlue/40 bg-brand-50/70 ring-2 ring-customBlue/20'
        : 'border-ink-100 bg-white hover:border-customBlue/25 hover:bg-brand-50/30',
      )}
    >
      <span className="flex items-center gap-2">
        <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-customBlue' : 'text-slate-400')} aria-hidden />
        <span className="text-[12px] font-black text-deepBlue">{titleAr}</span>
        <span className="ms-auto rounded-full bg-white px-2 py-0.5 text-[10px] font-black tabular-nums text-muted-600 ring-1 ring-ink-100">
          {countLabel}
        </span>
      </span>
      <span className="mt-1 block text-[10px] font-semibold leading-relaxed text-muted-600">{hintAr}</span>
    </button>
  )
}
