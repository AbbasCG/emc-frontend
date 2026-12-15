import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Building2, RefreshCw } from 'lucide-react'
import { fetchDelegationDepartments, type DelegationDepartmentsResult } from '@/api/departmentDelegationApi'
import { getApiErrorMessage, getApiMessageOr } from '@/api/apiErrors'
import DepartmentMembersPanel from '@/components/department/DepartmentMembersPanel'
import { DashboardPageShell } from '@/components/ui'
import { useOptionalAuth } from '@/contexts/AuthContext'
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/pages/super-admin/crud/shared/States'
import { normalizeRole } from '@/utils/dashboardAccess'
import { cn } from '@/lib/utils'

/**
 * «صلاحيات أعضاء الإدارة» — /dashboard/department/permissions.
 *
 * A department manager (departments.leader_id of an ACTIVE department) grants or revokes the department's catalog permissions
 * to its active members. Which departments, which permissions and which actions are allowed all come from the server
 * (/api/department-delegation/*); this page only renders them.
 *
 * super_admin / tech_admin also keep the previous per-employee tree (/api/department/employees/*) in a second tab, since its
 * global scope is still served by the backend. A leader always lands on the members view.
 */

const LegacyPermissionTree = lazy(() => import('@/components/department/LegacyPermissionTree'))

type Tab = 'members' | 'legacy'

const TABS: { id: Tab; label: string }[] = [
  { id: 'members', label: 'أعضاء الإدارة' },
  { id: 'legacy', label: 'شجرة الصلاحيات (الإدارة المركزية)' },
]

type DepartmentsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: DelegationDepartmentsResult }

function departmentName(d: { name_ar: string; name: string }): string {
  return d.name_ar || d.name
}

export default function DepartmentPermissionTree() {
  const auth = useOptionalAuth()
  const role = normalizeRole(auth?.user?.role ?? null)
  const isRoot = role === 'super_admin' || role === 'tech_admin'

  const [state, setState] = useState<DepartmentsState>({ status: 'loading' })
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [chosenTab, setChosenTab] = useState<Tab | null>(null)
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ members: null, legacy: null })

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const data = await fetchDelegationDepartments()
      setState({ status: 'ready', data })
    } catch (e) {
      setState({ status: 'error', message: getApiMessageOr(e, getApiErrorMessage(e)) })
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the loading state must be set before the request starts
    void load()
  }, [load])

  const managesAny = state.status === 'ready' && state.data.manages_any_department && state.data.departments.length > 0
  // A root account that manages no department starts on the tree it can actually use; everyone else on the members view.
  const tab: Tab = !isRoot ? 'members' : (chosenTab ?? (state.status === 'ready' && !managesAny ? 'legacy' : 'members'))

  const departments = state.status === 'ready' ? state.data.departments : []
  const selected = departments.find((d) => d.id === selectedId) ?? departments[0] ?? null

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const index = TABS.findIndex((t) => t.id === tab)
    // RTL: the arrow pointing at the reading direction (left) moves forward.
    const next =
      e.key === 'Home' ? 0
      : e.key === 'End' ? TABS.length - 1
      : (index + (e.key === 'ArrowLeft' ? 1 : -1) + TABS.length) % TABS.length
    const id = TABS[next].id
    setChosenTab(id)
    tabRefs.current[id]?.focus()
  }

  const tabs =
    isRoot ?
      <div role="tablist" aria-label="طريقة العرض" className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el
              }}
              id={`dmp-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`dmp-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setChosenTab(t.id)}
              onKeyDown={onTabKeyDown}
              className={cn(
                'min-h-[38px] rounded-xl px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue focus-visible:ring-offset-2',
                active ? 'bg-deepBlue text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {t.label}
            </button>
          )
        })}
      </div>
    : undefined

  const membersView =
    state.status === 'loading' ? <LoadingPanel label="جارٍ تحميل إداراتك…" />
    : state.status === 'error' ?
      <div className="space-y-2">
        <ErrorPanel title="تعذّر تحميل الإدارات" hint={state.message} />
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          إعادة المحاولة
        </button>
      </div>
    : !managesAny || !selected ?
      <EmptyPanel
        title="لا تدير أي إدارة نشطة حاليًا"
        subtitle="هذه الصفحة لمدير الإدارة: يمنح أعضاء إدارته صلاحياتها أو يسحبها منهم. إن كنت مديرًا لإدارة ولا تظهر هنا، تواصل مع الإدارة المركزية."
      />
    : <div className="space-y-5">
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          {departments.length > 1 ?
            <div className="flex w-full flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <label htmlFor="dmp-department" className="flex items-center gap-2 text-xs font-bold text-slate-600">
                <Building2 className="h-4 w-4 text-slate-400" aria-hidden />
                الإدارة
              </label>
              <select
                id="dmp-department"
                value={selected.id}
                onChange={(e) => setSelectedId(Number(e.target.value))}
                className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-navy outline-none transition focus:border-customBlue focus:ring-2 focus:ring-customBlue/20 sm:max-w-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {departmentName(d)}
                  </option>
                ))}
              </select>
            </div>
          : <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-navy">
              <Building2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              <span className="text-xs text-slate-500">الإدارة:</span>
              <span className="min-w-0 break-words">{departmentName(selected)}</span>
            </p>
          }
          <span className="shrink-0 text-xs font-bold text-slate-500">
            صلاحيات قابلة للتفويض: {selected.catalog_count}
          </span>
        </div>

        <DepartmentMembersPanel key={selected.id} department={selected} />
      </div>

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-6 p-4 text-right font-readex sm:p-6">
      <DashboardPageShell
        title="صلاحيات أعضاء الإدارة"
        description="امنح أعضاء إدارتك صلاحياتها أو اسحبها منهم. ما يأتي من الإدارة المركزية أو من إدارة أخرى يظهر للعرض فقط."
        tabs={tabs}
      >
        {isRoot ?
          <div id={`dmp-panel-${tab}`} role="tabpanel" aria-labelledby={`dmp-tab-${tab}`}>
            {tab === 'members' ?
              membersView
            : <Suspense fallback={<LoadingPanel label="جارٍ تحميل شجرة الصلاحيات…" />}>
                <LegacyPermissionTree />
              </Suspense>
            }
          </div>
        : membersView}
      </DashboardPageShell>
    </div>
  )
}
