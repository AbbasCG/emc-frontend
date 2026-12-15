import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Info, Loader2, RefreshCw, Search } from 'lucide-react'
import {
  fetchDelegationMembers,
  grantMemberPermission,
  revokeMemberPermission,
  type DelegationDepartment,
  type DelegationFormerMember,
  type DelegationMember,
  type DelegationMemberPermission,
  type DelegationMembersPage,
} from '@/api/departmentDelegationApi'
import { getApiErrorMessage, getApiMessageOr } from '@/api/apiErrors'
import FormerMembersSection from '@/components/department/FormerMembersSection'
import MemberPermissionCard from '@/components/department/MemberPermissionCard'
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import { errorToast, successToast } from '@/lib/toast'

/**
 * Members of ONE department and the department's catalog permissions for each. Remounted (keyed by department id) when the
 * manager switches department, so search, page and messages never leak between departments.
 */

const DELEGATION_MEMBERS_PER_PAGE = 10
const SEARCH_DEBOUNCE_MS = 350

function without(map: Record<string, string>, key: string): Record<string, string> {
  if (!(key in map)) return map
  const copy = { ...map }
  delete copy[key]
  return copy
}

function serverMessage(e: unknown): string {
  return getApiMessageOr(e, getApiErrorMessage(e))
}

export default function DepartmentMembersPanel({ department }: { department: DelegationDepartment }) {
  const departmentId = department.id
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<DelegationMembersPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [announcement, setAnnouncement] = useState('')
  const requestRef = useRef(0)

  // Debounced search: the request goes out once typing pauses, from the first page.
  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return
    const t = window.setTimeout(() => {
      setSearch(next)
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(t)
  }, [searchInput, search])

  const load = useCallback(async () => {
    const id = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const next = await fetchDelegationMembers(departmentId, { search, page, perPage: DELEGATION_MEMBERS_PER_PAGE })
      if (id !== requestRef.current) return
      setData(next)
    } catch (e) {
      if (id !== requestRef.current) return
      setError(serverMessage(e))
    } finally {
      if (id === requestRef.current) setLoading(false)
    }
  }, [departmentId, search, page])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the loading flag must flip before the request starts, whenever department, search or page change
    void load()
  }, [load])

  const replaceMember = (next: DelegationMember) => {
    setData((d) => (d ? { ...d, members: d.members.map((m) => (m.id === next.id ? next : m)) } : d))
  }

  const onGrant = async (member: DelegationMember, p: DelegationMemberPermission, reason: string): Promise<boolean> => {
    const k = `${member.id}:${p.key}`
    setBusyKey(k)
    setErrors((m) => without(m, k))
    try {
      const res = await grantMemberPermission(departmentId, member.id, p.key, reason)
      if (res.member) replaceMember(res.member)
      else await load()
      const message = res.message || `تم منح «${p.label_ar}» لـ ${member.name}.`
      setAnnouncement(message)
      successToast(message)
      return true
    } catch (e) {
      const message = serverMessage(e)
      setErrors((m) => ({ ...m, [k]: message }))
      setAnnouncement(message)
      errorToast(message)
      return false
    } finally {
      setBusyKey(null)
    }
  }

  const onRevoke = async (member: DelegationMember, p: DelegationMemberPermission): Promise<boolean> => {
    const k = `${member.id}:${p.key}`
    setBusyKey(k)
    setErrors((m) => without(m, k))
    try {
      const res = await revokeMemberPermission(departmentId, member.id, p.key)
      if (res.member) replaceMember(res.member)
      else await load()
      const message = res.message || `تم سحب «${p.label_ar}» من ${member.name}.`
      setAnnouncement(message)
      successToast(message)
      return true
    } catch (e) {
      const message = serverMessage(e)
      setErrors((m) => ({ ...m, [k]: message }))
      setAnnouncement(message)
      errorToast(message)
      return false
    } finally {
      setBusyKey(null)
    }
  }

  const onRevokeFormer = async (member: DelegationFormerMember, permissionKey: string, labelAr: string): Promise<boolean> => {
    const k = `former:${member.id}:${permissionKey}`
    setBusyKey(k)
    setErrors((m) => without(m, k))
    try {
      const res = await revokeMemberPermission(departmentId, member.id, permissionKey)
      setData((d) => {
        if (!d) return d
        const former = d.former_members_with_grants
          .map((f) => (f.id === member.id ? { ...f, permissions: f.permissions.filter((x) => x.key !== permissionKey) } : f))
          .filter((f) => f.permissions.length > 0)
        return { ...d, former_members_with_grants: former }
      })
      const message = res.message || `تم سحب «${labelAr}» من ${member.name}.`
      setAnnouncement(message)
      successToast(message)
      return true
    } catch (e) {
      const message = serverMessage(e)
      setErrors((m) => ({ ...m, [k]: message }))
      setAnnouncement(message)
      errorToast(message)
      return false
    } finally {
      setBusyKey(null)
    }
  }

  const catalogEmpty = data !== null && data.catalog.length === 0
  const meta = data?.meta
  const searching = search !== ''

  return (
    <div className="space-y-5">
      <p className="sr-only" aria-live="polite" role="status">
        {announcement}
      </p>

      {data && (data.catalog_note_ar || catalogEmpty) ?
        <div
          data-testid="catalog-note"
          className={
            catalogEmpty ?
              'flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold leading-relaxed text-amber-900'
            : 'flex items-start gap-2 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-xs font-semibold leading-relaxed text-brand-800'
          }
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{data.catalog_note_ar || 'لا توجد صلاحيات قابلة للتفويض في هذه الإدارة بعد.'}</span>
        </div>
      : null}

      {!catalogEmpty ?
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              aria-label="البحث عن عضو بالاسم أو البريد"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث بالاسم أو البريد…"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pe-10 ps-3 text-sm text-slate-800 outline-none transition focus:border-customBlue focus:ring-2 focus:ring-customBlue/20"
            />
          </div>
          {meta ?
            <p className="flex items-center gap-2 text-xs font-bold text-slate-500">
              {loading && data ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              عدد الأعضاء: {meta.total}
            </p>
          : null}
        </div>
      : null}

      {loading && !data ?
        <LoadingPanel label="جارٍ تحميل أعضاء الإدارة…" />
      : error && !data ?
        <div className="space-y-2">
          <ErrorPanel title="تعذّر تحميل أعضاء الإدارة" hint={error} />
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            إعادة المحاولة
          </button>
        </div>
      : data && !catalogEmpty ?
        <>
          {error ?
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
              {error}
            </p>
          : null}

          {data.members.length === 0 ?
            searching ?
              <EmptyPanel title="لا يوجد أعضاء مطابقون" subtitle="جرّب اسمًا آخر أو جزءًا من البريد الإلكتروني." />
            : <div className="space-y-2">
                <EmptyPanel
                  title="لا يوجد أعضاء نشطون في هذه الإدارة بعد"
                  subtitle="عندما يُسكَّن أعضاء في الإدارة يظهرون هنا، وتستطيع منحهم صلاحياتها."
                />
                <Link
                  to="/dashboard/department/structure"
                  className="inline-flex items-center gap-1 rounded-lg px-1 text-xs font-bold text-customBlue underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
                >
                  الانتقال إلى الهيكلة والتسكين الإداري
                </Link>
              </div>
          : <div className="space-y-4" aria-busy={loading || undefined}>
              {data.members.map((m) => (
                <MemberPermissionCard key={m.id} member={m} busyKey={busyKey} errors={errors} onGrant={onGrant} onRevoke={onRevoke} />
              ))}
            </div>
          }

          {meta && meta.last_page > 1 ?
            <nav aria-label="تصفح صفحات الأعضاء" className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue disabled:opacity-50"
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
                السابق
              </button>
              <span className="text-xs font-bold text-slate-500">
                صفحة {meta.current_page} من {meta.last_page}
              </span>
              <button
                type="button"
                disabled={page >= meta.last_page || loading}
                onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue disabled:opacity-50"
              >
                التالي
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
            </nav>
          : null}
        </>
      : null}

      {data ?
        <FormerMembersSection
          members={data.former_members_with_grants}
          busyKey={busyKey}
          errors={errors}
          onRevoke={onRevokeFormer}
        />
      : null}
    </div>
  )
}
