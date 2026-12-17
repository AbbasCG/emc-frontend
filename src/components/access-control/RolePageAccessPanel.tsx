import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, Save } from 'lucide-react'
import {
  fetchRolePageAccess,
  saveRolePageAccessSettings,
  type EligiblePageEntry,
} from '@/api/accessControlApi'
import { fetchPageAccessCatalog, type PageAccessCatalog } from '@/api/pageAccessCatalogApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { PageAccessScopeNotice } from '@/components/access-control/AccessBadges'
import { PageAccessSelector } from '@/components/access-control/PageAccessSelector'
import { OwnerWithdrawalEditor } from '@/components/access-control/OwnerWithdrawalEditor'
import { OwnerPageGrantsPanel } from '@/components/access-control/OwnerPageGrantsPanel'
import { applyOwnerGrantLocks, buildSelectorRows, rebaseKeyDraft, sameKeySet } from '@/components/access-control/selectorRows'
import type { OwnerGrant } from '@/api/ownerPageGrantsApi'
import { ErrorPanel } from '@/pages/super-admin/crud/shared/States'
import { errorToast, successToast } from '@/lib/toast'

/**
 * Phase 2B — ROLE DEFAULT PAGE ACCESS editor.
 *
 * PAGE ACCESS != BUSINESS AUTHORIZATION. This is deliberately a SEPARATE tab
 * from "الصلاحيات": that tab grants business permissions, this one only decides
 * which dashboard pages a role opens by default.
 *
 * Unchecking an ordinary page removes it from the submitted defaults (the backend deletes the row). The «available to every
 * signed-in user» pages are checked by default and can be switched off for the WHOLE role: unchecking one sends it in
 * `baseline_excluded` (e.g. «مهامي ومسؤولياتي» for the student role), instead of denying it user by user.
 *
 * On the super_admin / tech_admin role the platform owner gets the withdrawal editor instead (OwnerWithdrawalEditor).
 *
 * Pages the platform owner granted to the role show LOCKED here for every viewer and are never part of an ordinary save; the
 * owner alone also gets OwnerPageGrantsPanel below the editor (`can_owner_grant`).
 *
 * Saving is an ATOMIC FULL REPLACE in one request, so a category bulk action is
 * never a burst of per-page calls.
 */
export function RolePageAccessPanel({
  roleId,
  roleLabelAr,
}: {
  /** Role id OR slug — Role::resolveRouteBinding() accepts both, and the rest of the app passes the slug. */
  roleId: number | string
  roleLabelAr: string
}) {
  const [catalog, setCatalog] = useState<PageAccessCatalog | null>(null)
  const [eligible, setEligible] = useState<EligiblePageEntry[]>([])
  // the CHECKED set: stored defaults + baseline pages not excluded
  const [saved, setSaved] = useState<string[]>([])
  const [draft, setDraft] = useState<string[]>([])
  const [storedDefaults, setStoredDefaults] = useState<string[]>([])
  const [baselineKeys, setBaselineKeys] = useState<string[]>([])
  const [withdrawal, setWithdrawal] = useState<{ withdrawn: string[] } | null>(null)
  const [ownerGrants, setOwnerGrants] = useState<OwnerGrant[]>([])
  const [canOwnerGrant, setCanOwnerGrant] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // the saved set as of the last render, for re-basing the draft after an owner grant / withdrawal
  const savedRef = useRef<string[]>([])
  useEffect(() => {
    savedRef.current = saved
  }, [saved])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      // The catalog is fetched alongside so protected pages can be shown LOCKED
      // rather than silently missing. It is optional: if the viewer cannot read
      // it, the endpoint's own eligible set still drives the editor.
      const [access, cat] = await Promise.all([
        fetchRolePageAccess(roleId),
        fetchPageAccessCatalog().catch(() => null),
      ])
      const checked = checkedSet(access.pageDefaults, access.baselineKeys, access.baselineExcluded)
      setEligible(access.eligible)
      setStoredDefaults(access.pageDefaults)
      setBaselineKeys(access.baselineKeys)
      setSaved(checked)
      setDraft(checked)
      setWithdrawal(access.canWithdraw ? { withdrawn: access.withdrawn } : null)
      setOwnerGrants(access.ownerGrants ?? [])
      setCanOwnerGrant(access.canOwnerGrant === true)
      setCatalog(cat)
    } catch (e) {
      setError(getApiErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [roleId])

  /**
   * After an owner grant / withdrawal: re-read the role and re-sync saved + draft from the server, keeping an unsaved ordinary
   * edit only for a key the server still reports as ordinary.
   */
  const refreshOwnerGrants = useCallback(async () => {
    try {
      const access = await fetchRolePageAccess(roleId)
      const grants = access.ownerGrants ?? []
      const checked = checkedSet(access.pageDefaults, access.baselineKeys, access.baselineExcluded)
      const ordinary = [...access.eligible.map((e) => e.key), ...access.baselineKeys]
      const oldSaved = savedRef.current
      setEligible(access.eligible)
      setStoredDefaults(access.pageDefaults)
      setBaselineKeys(access.baselineKeys)
      setSaved(checked)
      setDraft((oldDraft) =>
        rebaseKeyDraft(oldSaved, oldDraft, checked, ordinary, grants.map((g) => g.pageKey)),
      )
      setOwnerGrants(grants)
      setCanOwnerGrant(access.canOwnerGrant === true)
    } catch (e) {
      errorToast(getApiErrorMessage(e))
    }
  }, [roleId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the loading flag must flip before the request starts, whenever its inputs change
    void load()
  }, [load])

  const rows = useMemo(
    () =>
      applyOwnerGrantLocks(
        buildSelectorRows(
          catalog,
          eligible,
          'محمية من النظام — لا يمكن إسنادها كوصول افتراضي لأي دور.',
          // a root role reports no baseline keys: it opens every page with full system authority,
          // so its baseline rows are not something this editor can switch off
          !loading && baselineKeys.length === 0 ? 'هذا الدور يفتح كل الصفحات بصلاحية النظام الكاملة.' : undefined,
        ),
        ownerGrants,
      ),
    [catalog, eligible, loading, baselineKeys, ownerGrants],
  )

  const dirty = !sameKeySet(saved, draft)

  async function onSave() {
    setSaving(true)
    try {
      const ownerKeys = new Set(ownerGrants.map((g) => g.pageKey))
      const result = await saveRolePageAccessSettings(roleId, {
        // a baseline page is never re-stored as a default; one stored earlier is kept only while it stays checked.
        // An owner-granted page is never part of an ordinary save.
        pageDefaults: draft.filter(
          (k) => !ownerKeys.has(k) && (!baselineKeys.includes(k) || storedDefaults.includes(k)),
        ),
        baselineExcluded: baselineKeys.filter((k) => !draft.includes(k)),
      })
      const checked = checkedSet(result.pageDefaults, baselineKeys, result.baselineExcluded)
      setStoredDefaults(result.pageDefaults)
      setSaved(checked)
      setDraft(checked)
      successToast('تم حفظ الوصول الافتراضي للصفحات لهذا الدور')
    } catch (e) {
      errorToast(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  if (error) {
    return (
      <ErrorPanel
        title="تعذر تحميل الوصول الافتراضي للصفحات"
        hint={error}
      />
    )
  }

  if (withdrawal && !loading) {
    return (
      <div dir="rtl" className="space-y-3 text-right rtl:text-right">
        <OwnerWithdrawalEditor
          key={String(roleId)}
          catalog={catalog}
          withdrawn={withdrawal.withdrawn}
          subjectAr={`كل حسابات دور «${roleLabelAr}» عدا حسابك`}
          onSave={async (keys) => {
            const result = await saveRolePageAccessSettings(roleId, { pageDefaults: storedDefaults, withdrawn: keys })
            return result.withdrawn ?? keys
          }}
        />
      </div>
    )
  }

  return (
    <div dir="rtl" className="space-y-3 text-right rtl:text-right">
      <PageAccessScopeNotice />

      {baselineKeys.length ?
        <p className="rounded-2xl border border-ink-100 bg-slate-50 px-4 py-2.5 text-[11px] font-semibold text-muted-600">
          الصفحات المتاحة لجميع المستخدمين المسجلين مفعّلة لهذا الدور افتراضيًا. ألغِ تحديد أي منها لإغلاقها عن كل
          مستخدمي الدور دفعة واحدة.
        </p>
      : null}

      <PageAccessSelector
        mode="toggle"
        rows={rows}
        value={draft}
        onChange={setDraft}
        loading={loading}
        disabled={saving}
        emptyTitle="لا توجد صفحات قابلة للإسناد"
        emptySubtitle={`لم يُرجع الخادم أي صفحة يمكن جعلها افتراضية للدور «${roleLabelAr}».`}
      />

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
              onClick={() => setDraft(saved)}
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
              {saving ? 'جارٍ الحفظ…' : 'حفظ'}
            </button>
          </div>
        </div>
      : null}

      {canOwnerGrant ?
        <OwnerPageGrantsPanel
          subjectType="role"
          subjectId={roleId}
          subjectLabelAr={`دور «${roleLabelAr}»`}
          assignableKeys={eligible.map((e) => e.key)}
          savedKeys={storedDefaults}
          onChanged={() => void refreshOwnerGrants()}
        />
      : null}
    </div>
  )
}

/** The checked set the editor shows: stored role defaults plus every baseline page the role has not switched off. */
function checkedSet(pageDefaults: string[], baselineKeys: string[], baselineExcluded: string[]): string[] {
  const out = new Set(pageDefaults)
  for (const k of baselineKeys) {
    if (!baselineExcluded.includes(k)) out.add(k)
  }
  return [...out]
}
