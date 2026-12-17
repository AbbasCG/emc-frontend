import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { AlertTriangle, ChevronDown, Crown, Search, ShieldCheck, X } from 'lucide-react'
import {
  fetchOwnerGrantCatalog,
  fetchOwnerGrants,
  grantOwnerPage,
  isValidOwnerReason,
  OWNER_REASON_MAX,
  OWNER_REASON_MIN,
  ownerGrantErrorMessage,
  revokeOwnerPage,
  type OwnerCatalogPage,
  type OwnerGrant,
  type OwnerGrantAudience,
  type OwnerGrantState,
  type OwnerGrantSubjectType,
} from '@/api/ownerPageGrantsApi'
import { RiskBadge } from '@/components/access-control/AccessBadges'
import { CenteredDialog } from '@/components/ui/CenteredDialog'
import { errorToast, successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/utils/dateTime'

/**
 * PLATFORM OWNER ONLY — grant / withdraw pages the ordinary editor above cannot assign to this subject (protected and admin
 * pages included). The parent renders this panel only when its payload says `can_owner_grant: true`; every endpoint behind it
 * answers 403 to anybody else.
 *
 * The backend decides everything: which pages are never grantable, which need a server change first (no button here), and
 * which permission travels with a page. Every grant / withdrawal needs a reason and is written to the activity log.
 */

const AUDIENCE_LABEL: Record<OwnerGrantAudience, string> = { member: 'أعضاء الإدارة', leader: 'قائد الإدارة' }
const AUDIENCES: OwnerGrantAudience[] = ['member', 'leader']

const SERVER_CHANGE_HINT: Record<string, string> = {
  role_list: 'بياناتها محكومة بقائمة أدوار ثابتة في الخادم',
  server_rule: 'تُفتح بقاعدة خاصة في الخادم',
}

const ORDINARY_ROW_HINT = 'هذه الصفحة ممنوحة من المحرر العادي؛ احذفها هناك أولًا إن أردت منحها مع صلاحيتها'
const USER_ORDINARY_HINT = 'على هذا المستخدم قرار عادي لهذه الصفحة؛ غيّره من المحرر أولًا'

type DialogState =
  | { kind: 'grant'; page: OwnerCatalogPage; audience?: OwnerGrantAudience }
  | { kind: 'revoke'; page: OwnerCatalogPage; grant: OwnerGrant }
  | null

export function OwnerPageGrantsPanel({
  subjectType,
  subjectId,
  subjectLabelAr,
  assignableKeys,
  audienceAssignableKeys,
  savedKeys,
  audienceSavedKeys,
  onChanged,
}: {
  subjectType: OwnerGrantSubjectType
  subjectId: number | string
  /** Who the grant reaches, as a phrase: «دور «مدير المالية»», «إدارة «التسويق»», «المستخدم «سارة»». */
  subjectLabelAr: string
  /**
   * Role / user: pages the ordinary editor can assign. They are still offered here — an owner grant also CARRIES the page's
   * required permission, an ordinary one does not — and the grant dialog says so.
   */
  assignableKeys: string[]
  /** Department: the same, per audience. */
  audienceAssignableKeys?: Record<OwnerGrantAudience, string[]>
  /**
   * Role / user: pages that already have an ORDINARY row for this subject (the saved role defaults / the saved user overrides).
   * The server refuses an owner grant over an existing ordinary row, so those pages get a hint instead of «منح».
   */
  savedKeys?: string[]
  /** Department: the saved ordinary defaults per audience; only that audience is blocked. */
  audienceSavedKeys?: Record<OwnerGrantAudience, string[]>
  /** Told after every successful grant / withdrawal so the parent editor re-reads its locked rows. */
  onChanged?: () => void
}) {
  const [catalog, setCatalog] = useState<OwnerCatalogPage[]>([])
  const [grants, setGrants] = useState<OwnerGrant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  // categories folded by the owner; a search always shows its matches
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [dialog, setDialog] = useState<DialogState>(null)
  const searchId = useId()

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [pages, current] = await Promise.all([fetchOwnerGrantCatalog(), fetchOwnerGrants(subjectType, subjectId)])
      setCatalog(pages)
      setGrants(current)
    } catch (e) {
      setError(ownerGrantErrorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [subjectType, subjectId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the loading flag must flip before the request starts, whenever its inputs change
    void load()
  }, [load])

  const grantsByKey = useMemo(() => {
    const map = new Map<string, OwnerGrant[]>()
    for (const g of grants) map.set(g.pageKey, [...(map.get(g.pageKey) ?? []), g])
    return map
  }, [grants])

  /** Is the page ordinarily assignable to this subject (department: to that audience)? Drives the dialog's permission line. */
  const ordinaryAssignable = useMemo(() => {
    const flat = new Set(assignableKeys)
    const member = new Set(audienceAssignableKeys?.member ?? [])
    const leader = new Set(audienceAssignableKeys?.leader ?? [])
    return (key: string, audience?: OwnerGrantAudience) =>
      subjectType === 'department' ? (audience === 'leader' ? leader : member).has(key) : flat.has(key)
  }, [assignableKeys, audienceAssignableKeys, subjectType])

  /** Has the subject (department: that audience) already got an ORDINARY row for the page? */
  const hasOrdinaryRow = useMemo(() => {
    const flat = new Set(savedKeys ?? [])
    const member = new Set(audienceSavedKeys?.member ?? [])
    const leader = new Set(audienceSavedKeys?.leader ?? [])
    return (key: string, audience?: OwnerGrantAudience) =>
      subjectType === 'department' ? (audience === 'leader' ? leader : member).has(key) : flat.has(key)
  }, [savedKeys, audienceSavedKeys, subjectType])

  const savedAudiencesOf = useCallback(
    (key: string) => AUDIENCES.filter((a) => hasOrdinaryRow(key, a)),
    [hasOrdinaryRow],
  )
  const ownerAudiencesOf = useCallback(
    (key: string) => AUDIENCES.filter((a) => (grantsByKey.get(key) ?? []).some((g) => g.audience === a)),
    [grantsByKey],
  )

  /** Every catalog page: the grantable ones get «منح», the others keep their badge. Filtered by the search box only. */
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return catalog.filter(
      (p) =>
        !needle ||
        p.labelAr.toLowerCase().includes(needle) ||
        p.key.toLowerCase().includes(needle) ||
        p.categoryLabelAr.toLowerCase().includes(needle),
    )
  }, [catalog, q])

  const groups = useMemo(() => {
    const map = new Map<string, { labelAr: string; pages: OwnerCatalogPage[] }>()
    for (const p of rows) {
      const g = map.get(p.category)
      if (g) g.pages.push(p)
      else map.set(p.category, { labelAr: p.categoryLabelAr || p.category, pages: [p] })
    }
    return [...map.entries()]
  }, [rows])

  function applied(next: OwnerGrant[], message: string) {
    setGrants(next)
    setDialog(null)
    successToast(message)
    onChanged?.()
  }

  return (
    <section
      dir="rtl"
      data-testid="owner-page-grants-panel"
      aria-labelledby={`${searchId}-title`}
      className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/40 p-3 text-right sm:p-4"
    >
      <header className="flex items-start gap-2.5">
        <Crown className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
        <div className="min-w-0">
          <h3 id={`${searchId}-title`} className="text-[13px] font-black text-deepBlue">
            أدوات مالك المنصة — منح الصفحات المحمية
          </h3>
          <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-amber-900/90">
            منح المالك يفتح الصفحة لـ{subjectLabelAr} ويضيف معها صلاحيتها المطلوبة، حتى الصفحات المحمية. كل منح أو سحب يحتاج
            سببًا ويُسجَّل في سجل النشاط.
          </p>
        </div>
      </header>

      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          البحث في صفحات المالك
        </label>
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          id={searchId}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث بالاسم أو المعرّف أو القسم…"
          className="w-full rounded-xl border border-ink-100 bg-white py-2 ps-9 pe-9 text-[12px] font-bold text-deepBlue outline-none transition placeholder:font-semibold placeholder:text-slate-400 focus:border-customBlue/40 focus:ring-2 focus:ring-customBlue/15"
        />
        {q ?
          <button
            type="button"
            onClick={() => setQ('')}
            aria-label="مسح البحث"
            className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-deepBlue"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        : null}
      </div>

      {loading ?
        <p className="rounded-xl bg-white px-3 py-3 text-[11px] font-bold text-muted-600">جارٍ تحميل صفحات المالك…</p>
      : error ?
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5">
          <p className="text-[11px] font-bold text-rose-800">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[10px] font-black text-rose-700"
          >
            إعادة المحاولة
          </button>
        </div>
      : groups.length === 0 ?
        <p className="rounded-xl bg-white px-3 py-3 text-[11px] font-bold text-muted-600">
          {q ? 'لا توجد نتائج مطابقة.' : 'لا توجد صفحات.'}
        </p>
      : <div className="space-y-2">
          {groups.map(([category, group]) => {
            const folded = !q && collapsed[category] === true
            const listId = `${searchId}-cat-${category}`
            return (
              <div key={category} className="overflow-hidden rounded-2xl border border-ink-100 bg-white">
                <button
                  type="button"
                  onClick={() => setCollapsed((c) => ({ ...c, [category]: !folded }))}
                  aria-expanded={!folded}
                  aria-controls={listId}
                  className="flex w-full items-center gap-2 border-b border-ink-100 bg-slate-50/80 px-3 py-2 text-right text-[12px] font-black text-deepBlue"
                >
                  <ChevronDown
                    className={cn('h-4 w-4 shrink-0 text-slate-400 transition', folded && 'rotate-90 rtl:-rotate-90')}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">{group.labelAr}</span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-black tabular-nums text-muted-600 ring-1 ring-ink-100">
                    {group.pages.length}
                  </span>
                </button>
                {!folded ?
                  <ul id={listId} className="divide-y divide-ink-100/70">
                    {group.pages.map((page) => (
                      <OwnerPageRow
                        key={page.key}
                        page={page}
                        grants={grantsByKey.get(page.key) ?? []}
                        subjectType={subjectType}
                        savedAudiences={subjectType === 'department' ? savedAudiencesOf(page.key) : []}
                        ownerAudiences={subjectType === 'department' ? ownerAudiencesOf(page.key) : []}
                        hasOrdinaryRow={subjectType !== 'department' && hasOrdinaryRow(page.key)}
                        onGrant={(audience) => setDialog({ kind: 'grant', page, audience })}
                        onRevoke={(grant) => setDialog({ kind: 'revoke', page, grant })}
                      />
                    ))}
                  </ul>
                : null}
              </div>
            )
          })}
        </div>
      }

      {dialog?.kind === 'grant' ?
        <GrantDialog
          page={dialog.page}
          subjectType={subjectType}
          subjectLabelAr={subjectLabelAr}
          initialAudience={dialog.audience}
          savedAudiences={subjectType === 'department' ? savedAudiencesOf(dialog.page.key) : []}
          ownerAudiences={subjectType === 'department' ? ownerAudiencesOf(dialog.page.key) : []}
          ordinaryAssignable={(audience) => ordinaryAssignable(dialog.page.key, audience)}
          onClose={() => setDialog(null)}
          onSubmit={async (input) => {
            const next = await grantOwnerPage(subjectType, subjectId, { pageKey: dialog.page.key, ...input })
            applied(next, input.state === 'deny' ? 'تم منع الصفحة' : 'تم منح الصفحة')
          }}
        />
      : dialog?.kind === 'revoke' ?
        <RevokeDialog
          page={dialog.page}
          grant={dialog.grant}
          subjectLabelAr={subjectLabelAr}
          onClose={() => setDialog(null)}
          onSubmit={async (reason) => {
            const next = await revokeOwnerPage(subjectType, subjectId, {
              pageKey: dialog.page.key,
              reason,
              ...(dialog.grant.audience ? { audience: dialog.grant.audience } : {}),
            })
            applied(next, 'تم سحب الصفحة')
          }}
        />
      : null}
    </section>
  )
}

function permissionLine(page: Pick<OwnerCatalogPage, 'requiredPermission' | 'permissionHolder'>): string | null {
  if (!page.requiredPermission) return page.permissionHolder ? 'تُفتح بالصلاحية فقط' : null
  return page.permissionHolder ?
      `الصلاحية المطلوبة: ${page.requiredPermission} — تُفتح بالصلاحية فقط`
    : `الصلاحية المطلوبة: ${page.requiredPermission} — تُمنح مع الصفحة`
}

function OwnerPageRow({
  page,
  grants,
  subjectType,
  savedAudiences,
  ownerAudiences,
  hasOrdinaryRow,
  onGrant,
  onRevoke,
}: {
  page: OwnerCatalogPage
  grants: OwnerGrant[]
  subjectType: OwnerGrantSubjectType
  /** Department audiences with a saved ORDINARY row for the page: the server refuses an owner grant there. */
  savedAudiences: OwnerGrantAudience[]
  /** Department audiences that already have an owner grant for the page. */
  ownerAudiences: OwnerGrantAudience[]
  /** Role / user: an ordinary row (role default / user override) already exists for the page. */
  hasOrdinaryRow: boolean
  onGrant: (audience?: OwnerGrantAudience) => void
  onRevoke: (grant: OwnerGrant) => void
}) {
  const perm = permissionLine(page)
  const openAudience =
    subjectType === 'department' ?
      AUDIENCES.find((a) => !savedAudiences.includes(a) && !ownerAudiences.includes(a))
    : undefined
  // the server must allow the page at all; a department grants per open audience, a role / user once and only without an
  // ordinary row
  const canGrantMore =
    page.grantable &&
    (subjectType === 'department' ? openAudience != null : grants.length === 0 && !hasOrdinaryRow)
  const blocked = grants.length === 0 && (page.neverGrantable || page.needsServerChange || !page.grantable)

  return (
    <li data-testid={`owner-row-${page.key}`} className="space-y-1.5 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] font-black text-deepBlue">{page.labelAr || page.key}</span>
            <RiskBadge riskLevel={page.riskLevel} />
            {page.permissionIsWrite ?
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black text-rose-800 ring-1 ring-rose-200">
                صلاحية كتابة
              </span>
            : null}
          </div>
          <p className="mt-0.5 truncate text-[10px] font-semibold text-slate-400">
            {page.categoryLabelAr ? `${page.categoryLabelAr} · ` : ''}
            <span dir="ltr">{page.key}</span>
          </p>
          {perm ? <p className="mt-0.5 text-[10px] font-bold text-muted-600">{perm}</p> : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {grants.length === 0 && page.neverGrantable ?
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-700">
              مغلقة دائمًا بقرار النظام
            </span>
          : grants.length === 0 && page.needsServerChange ?
            <span
              title={SERVER_CHANGE_HINT[page.serverChangeReason ?? ''] ?? 'تحتاج تعديلًا في الخادم قبل منحها'}
              className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800 ring-1 ring-amber-200"
            >
              يحتاج تعديل في الخادم
            </span>
          : blocked ?
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-700">
              غير قابلة للمنح
            </span>
          : canGrantMore ?
            <button
              type="button"
              onClick={() => onGrant(openAudience)}
              className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-[11px] font-black text-white transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-customBlue/40"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              منح
            </button>
          : null}
        </div>
      </div>

      {grants.length === 0 && page.needsServerChange ?
        <p className="text-[10px] font-bold text-amber-800">
          {SERVER_CHANGE_HINT[page.serverChangeReason ?? ''] ?? 'تحتاج تعديلًا في الخادم قبل منحها'}
        </p>
      : null}

      {page.grantable && grants.length === 0 && hasOrdinaryRow ?
        <p className="text-[10px] font-bold text-amber-800">
          {subjectType === 'user' ? USER_ORDINARY_HINT : ORDINARY_ROW_HINT}
        </p>
      : null}

      {page.grantable && subjectType === 'department' ?
        savedAudiences.map((a) => (
          <p key={a} className="text-[10px] font-bold text-amber-800">
            {AUDIENCE_LABEL[a]}: {ORDINARY_ROW_HINT}
          </p>
        ))
      : null}

      {grants.map((g) => (
        <div
          key={`${g.pageKey}-${g.audience ?? 'all'}`}
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-xl px-2.5 py-2',
            g.state === 'deny' ? 'bg-rose-50 ring-1 ring-rose-100' : 'bg-emerald-50 ring-1 ring-emerald-100',
          )}
        >
          <div className="min-w-0 flex-1 text-[10px] font-bold leading-relaxed">
            <p className={g.state === 'deny' ? 'text-rose-800' : 'text-emerald-800'}>
              {g.state === 'deny' ? 'ممنوعة بقرار المالك' : 'ممنوحة من المالك'}
              {g.audience ? ` — ${AUDIENCE_LABEL[g.audience]}` : ''}
              {!g.effective ? <span className="ms-1 text-amber-700">(غير سارية حاليًا)</span> : null}
            </p>
            {g.reason ? <p className="text-muted-600">السبب: {g.reason}</p> : null}
            {g.grantedAt ? <p className="text-slate-400">{formatDateTime(g.grantedAt)}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => onRevoke(g)}
            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-black text-rose-700 transition hover:bg-rose-50 focus-visible:ring-2 focus-visible:ring-rose-300"
          >
            سحب
          </button>
        </div>
      ))}
    </li>
  )
}

function ReasonField({
  value,
  onChange,
  labelAr,
  disabled,
}: {
  value: string
  onChange: (next: string) => void
  labelAr: string
  disabled?: boolean
}) {
  const id = useId()
  const n = value.trim().length
  const tooShort = n < OWNER_REASON_MIN
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[12px] font-black text-deepBlue">
        {labelAr} <span className="text-rose-600">(مطلوب)</span>
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={OWNER_REASON_MAX}
        rows={3}
        required
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        className="w-full rounded-xl border border-ink-100 bg-white px-3 py-2 text-[12px] font-semibold text-deepBlue outline-none transition focus:border-customBlue/40 focus:ring-2 focus:ring-customBlue/15 disabled:opacity-60"
      />
      <p id={`${id}-hint`} className="flex justify-between gap-2 text-[10px] font-bold">
        <span className={tooShort ? 'text-amber-700' : 'text-slate-400'}>
          من {OWNER_REASON_MIN} إلى {OWNER_REASON_MAX} حرف.
        </span>
        <span className="tabular-nums text-slate-400">
          {n}/{OWNER_REASON_MAX}
        </span>
      </p>
    </div>
  )
}

function ChoiceGroup<T extends string>({
  legendAr,
  options,
  value,
  onChange,
  disabled,
}: {
  legendAr: string
  options: { id: T; labelAr: string; disabled?: boolean; hintAr?: string }[]
  value: T
  onChange: (next: T) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="text-[12px] font-black text-deepBlue">{legendAr}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((opt) => (
          <label
            key={opt.id}
            className={cn(
              'flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-[12px] font-bold',
              value === opt.id ? 'border-customBlue/40 bg-brand-50/70' : 'border-ink-100 bg-white',
              opt.disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            <input
              type="radio"
              name={name}
              checked={value === opt.id}
              disabled={opt.disabled}
              onChange={() => onChange(opt.id)}
              className="mt-0.5"
            />
            <span>
              {opt.labelAr}
              {opt.hintAr ? <span className="block text-[10px] font-semibold text-slate-500">{opt.hintAr}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function DialogFooter({
  onCancel,
  onConfirm,
  confirmLabelAr,
  canConfirm,
  busy,
}: {
  onCancel: () => void
  onConfirm: () => void
  confirmLabelAr: string
  canConfirm: boolean
  busy: boolean
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="rounded-xl border border-ink-100 px-3 py-2 text-[12px] font-black text-muted-600 transition hover:text-deepBlue disabled:opacity-40"
      >
        إلغاء
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={!canConfirm || busy}
        className="rounded-xl bg-rose-600 px-4 py-2 text-[12px] font-black text-white shadow transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? 'جارٍ التنفيذ…' : confirmLabelAr}
      </button>
    </div>
  )
}

function GrantDialog({
  page,
  subjectType,
  subjectLabelAr,
  initialAudience,
  savedAudiences,
  ownerAudiences,
  ordinaryAssignable,
  onClose,
  onSubmit,
}: {
  page: OwnerCatalogPage
  subjectType: OwnerGrantSubjectType
  subjectLabelAr: string
  initialAudience?: OwnerGrantAudience
  /** Department audiences with a saved ordinary row for the page. */
  savedAudiences: OwnerGrantAudience[]
  /** Department audiences already holding an owner grant for the page. */
  ownerAudiences: OwnerGrantAudience[]
  /** Could the ordinary editor assign the page to this subject (department: to that audience)? */
  ordinaryAssignable: (audience?: OwnerGrantAudience) => boolean
  onClose: () => void
  onSubmit: (input: {
    reason: string
    audience?: OwnerGrantAudience
    state?: OwnerGrantState
    confirmWritePermission?: boolean
  }) => Promise<void>
}) {
  const blockedAudiences = [...savedAudiences, ...ownerAudiences]
  const [reason, setReason] = useState('')
  const [audience, setAudience] = useState<OwnerGrantAudience>(
    initialAudience ?? AUDIENCES.find((a) => !blockedAudiences.includes(a)) ?? 'member',
  )
  const [state, setState] = useState<OwnerGrantState>('allow')
  const [writeAck, setWriteAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const warningId = useId()
  const writeAckId = useId()

  const label = page.labelAr || page.key
  const deny = subjectType === 'user' && state === 'deny'
  // an allow on a write-permission page carries a platform-wide write key: a second, explicit confirmation is required
  const needsWriteAck = page.permissionIsWrite && !deny
  const audienceOk = subjectType !== 'department' || !blockedAudiences.includes(audience)
  const valid = isValidOwnerReason(reason) && (!needsWriteAck || writeAck) && audienceOk

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        reason: reason.trim(),
        ...(subjectType === 'department' ? { audience } : {}),
        ...(subjectType === 'user' ? { state } : {}),
        ...(needsWriteAck ? { confirmWritePermission: true } : {}),
      })
    } catch (e) {
      const message = ownerGrantErrorMessage(e)
      setError(message)
      errorToast(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <CenteredDialog
      open
      onClose={onClose}
      size="md"
      busy={busy}
      eyebrow="أداة مالك المنصة"
      title={deny ? `منع صفحة «${label}»` : `منح صفحة «${label}»`}
      describedBy={warningId}
      testId="owner-grant-dialog"
      footer={(requestClose) => (
        <DialogFooter
          onCancel={requestClose}
          onConfirm={() => void submit()}
          confirmLabelAr={deny ? 'تأكيد المنع' : 'تأكيد المنح'}
          canConfirm={valid}
          busy={busy}
        />
      )}
    >
      <div className="space-y-4 text-right">
        <div
          id={warningId}
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-3 text-[12px] font-bold leading-relaxed text-rose-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
          <p>
            {deny ?
              <>تحذير: ستُغلق صفحة «{label}» عن {subjectLabelAr} حتى لو فتحتها له طبقة أخرى.</>
            : <>
                تحذير: ستفتح صفحة {page.protected ? 'محمية' : 'إدارية'} «{label}» لـ{subjectLabelAr}.
                {page.requiredPermission ? <> وتُمنح معها صلاحية «<span dir="ltr">{page.requiredPermission}</span>».</> : null}
              </>
            }{' '}
            يُسجَّل هذا الإجراء في سجل النشاط باسمك مع السبب.
          </p>
        </div>

        {subjectType === 'department' ?
          <ChoiceGroup<OwnerGrantAudience>
            legendAr="لمن تُمنح داخل الإدارة؟"
            value={audience}
            onChange={setAudience}
            disabled={busy}
            options={AUDIENCES.map((a) => ({
              id: a,
              labelAr: AUDIENCE_LABEL[a],
              disabled: blockedAudiences.includes(a),
              hintAr:
                savedAudiences.includes(a) ? 'ممنوحة لهم من المحرر العادي'
                : ownerAudiences.includes(a) ? 'ممنوحة لهم من المالك'
                : undefined,
            }))}
          />
        : null}

        {subjectType === 'user' ?
          <ChoiceGroup<OwnerGrantState>
            legendAr="القرار"
            value={state}
            onChange={setState}
            disabled={busy}
            options={[
              { id: 'allow', labelAr: 'إتاحة' },
              {
                id: 'deny',
                labelAr: 'منع',
                disabled: page.permissionHolder,
                hintAr: page.permissionHolder ? 'لا يُمنع هنا: الصفحة تُفتح بالصلاحية فقط' : undefined,
              },
            ]}
          />
        : null}

        {!deny && page.requiredPermission && ordinaryAssignable(subjectType === 'department' ? audience : undefined) ?
          <p className="rounded-xl bg-white px-3 py-2 text-[12px] font-bold leading-relaxed text-deepBlue ring-1 ring-ink-100">
            منح المالك يضيف الصلاحية «<span dir="ltr">{page.requiredPermission}</span>» مع الصفحة، فتُفتح بياناتها أيضًا.
          </p>
        : null}

        {needsWriteAck ?
          <div className="space-y-2 rounded-2xl border border-rose-300 bg-white px-3 py-3">
            <p className="text-[12px] font-black leading-relaxed text-rose-800">
              انتبه: صلاحية «<span dir="ltr">{page.requiredPermission}</span>» صلاحية كتابة، تعمل على مستوى المنصة كلها لا في
              هذه الصفحة وحدها.
            </p>
            <label htmlFor={writeAckId} className="flex cursor-pointer items-start gap-2 text-[12px] font-bold text-deepBlue">
              <input
                id={writeAckId}
                type="checkbox"
                checked={writeAck}
                disabled={busy}
                onChange={(e) => setWriteAck(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                أفهم أن هذه الصفحة تمنح صلاحية العمل «<span dir="ltr">{page.requiredPermission}</span>» على مستوى المنصة كلها،
                لا في هذه الصفحة وحدها
              </span>
            </label>
          </div>
        : null}

        <ReasonField
          value={reason}
          onChange={setReason}
          labelAr={deny ? 'سبب المنع' : 'سبب المنح'}
          disabled={busy}
        />

        {error ?
          <p role="alert" className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-[11px] font-bold text-rose-700">
            {error}
          </p>
        : null}
      </div>
    </CenteredDialog>
  )
}

function RevokeDialog({
  page,
  grant,
  subjectLabelAr,
  onClose,
  onSubmit,
}: {
  page: OwnerCatalogPage
  grant: OwnerGrant
  subjectLabelAr: string
  onClose: () => void
  onSubmit: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const warningId = useId()
  const label = page.labelAr || grant.labelAr || page.key
  const valid = isValidOwnerReason(reason)

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(reason.trim())
    } catch (e) {
      const message = ownerGrantErrorMessage(e)
      setError(message)
      errorToast(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <CenteredDialog
      open
      onClose={onClose}
      size="md"
      busy={busy}
      eyebrow="أداة مالك المنصة"
      title={`سحب قرار المالك على «${label}»`}
      describedBy={warningId}
      testId="owner-revoke-dialog"
      footer={(requestClose) => (
        <DialogFooter
          onCancel={requestClose}
          onConfirm={() => void submit()}
          confirmLabelAr="تأكيد السحب"
          canConfirm={valid}
          busy={busy}
        />
      )}
    >
      <div className="space-y-4 text-right">
        <div
          id={warningId}
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-[12px] font-bold leading-relaxed text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          <p>
            {grant.state === 'deny' ?
              <>سيُرفع منع المالك عن صفحة «{label}» لـ{subjectLabelAr}، وتعود الصفحة لما تقرره بقية الطبقات.</>
            : <>
                ستُسحب صفحة «{label}» من {subjectLabelAr}
                {grant.audience ? ` (${AUDIENCE_LABEL[grant.audience]})` : ''}
                {grant.requiredPermission ? <>، ومعها صلاحية «<span dir="ltr">{grant.requiredPermission}</span>» التي مُنحت معها</> : null}.
              </>
            }{' '}
            يُسجَّل هذا الإجراء في سجل النشاط باسمك مع السبب.
          </p>
        </div>

        <ReasonField value={reason} onChange={setReason} labelAr="سبب السحب" disabled={busy} />

        {error ?
          <p role="alert" className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-[11px] font-bold text-rose-700">
            {error}
          </p>
        : null}
      </div>
    </CenteredDialog>
  )
}
