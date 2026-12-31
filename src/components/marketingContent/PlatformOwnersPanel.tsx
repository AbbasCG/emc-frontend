import { useEffect, useId, useRef, useState } from 'react'
import { RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import EmcDateTimePicker from '@/components/ui/EmcDateTimePicker'
import { useModalGuard } from '@/components/ui/modalGuard'
import {
  fetchPlatformOwners,
  localInputToUtcIso,
  toContentError,
  updatePlatformOwner,
  utcIsoToLocalInput,
  type Member,
  type PlatformOwnerRow,
} from '@/api/marketingContentApi'
import { successToast } from '@/lib/toast'
import { PlatformMark } from './ContentBits'
import { formatAt } from './contentDisplay'
import { useMarketingMembers } from './useMarketingMembers'

/**
 * «صلاحيات المنصات» (was the «مسؤولو المنصات» window): who writes, schedules and logs the publishing of each platform (owner), and who covers for them inside a
 * delegation window (backup). Writable by the marketing manager only (the server's `can_manage`); without owners the flow cannot
 * move past writing, so the planner header links here. The manager never appears in the pickers (they approve, they do not publish).
 *
 * A stopped appointment (`owner_lapsed` / `backup_lapsed`: the person's membership changed after they were appointed) is said beside
 * the name. Saving the same person again re-appoints them, so the manager gets one button for it, offered only when the server would
 * accept the row: it refuses the whole save when either person is not an active member or is a manager.
 */

const selectClass =
  'min-h-[40px] w-full rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-ink-50'

interface Draft {
  owner: number | ''
  backup: number | ''
  starts: string
  ends: string
  enabled: boolean
}

const draftOf = (r: PlatformOwnerRow): Draft => ({
  owner: r.owner?.id ?? '',
  backup: r.backup?.id ?? '',
  starts: utcIsoToLocalInput(r.delegation_starts_at),
  ends: utcIsoToLocalInput(r.delegation_ends_at),
  enabled: r.configured ? r.is_enabled : true,
})

const LAPSED_REASON = 'توقّف التعيين: تغيّرت عضويته بعد تعيينه.'

/** Whether a person already set may be saved again: a plain active member, someone to replace, or not known yet (members not loaded). */
type Standing = 'member' | 'manager' | 'gone' | 'unknown'

const REPLACE_TEXT: Partial<Record<Standing, string>> = {
  gone: 'ليس عضوًا نشطًا في الإدارة الآن؛ اختر شخصًا آخر.',
  manager: 'أصبح مديرًا في الإدارة، والمدير يعتمد ولا ينشر؛ اختر شخصًا آخر.',
}

function PersonNote({ id, lapsed, standing, canManage }: { id: string; lapsed: boolean; standing: Standing; canManage: boolean }) {
  const text = [lapsed ? LAPSED_REASON : null, canManage ? REPLACE_TEXT[standing] : null].filter(Boolean).join(' ')

  return (
    <p id={id} className="flex items-start gap-1.5 rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold leading-relaxed text-accent-900">
      <TriangleAlert size={15} aria-hidden="true" className="mt-1 shrink-0" />
      <span className="min-w-0">{text}</span>
    </p>
  )
}

function statusLabel(row: PlatformOwnerRow): string {
  if (!row.configured) return 'لم يُعيَّن بعد'
  if (!row.is_enabled) return 'موقوفة'
  if (row.backup_active_now && !row.backup_lapsed) return 'البديل يغطي الآن'

  return row.owner && row.owner_lapsed ? 'التعيين متوقّف' : 'مفعّلة'
}

function OwnerRow({ row, members, membersKnown, canManage, onSaved }: { row: PlatformOwnerRow; members: Member[]; membersKnown: boolean; canManage: boolean; onSaved: (rows: PlatformOwnerRow[]) => void }) {
  const uid = useId()
  const [draft, setDraft] = useState<Draft>(() => draftOf(row))
  const [seen, setSeen] = useState(row)
  // Saving one platform answers every row: a row re-seeds only when the user has not touched it (the saved row re-seeds itself).
  if (seen !== row) {
    setSeen(row)
    if (JSON.stringify(draft) === JSON.stringify(draftOf(seen))) setDraft(draftOf(row))
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const choices = members.filter((m) => !m.is_manager)
  const extra = (p: { id: number; name: string } | null) => (p && !choices.some((m) => m.id === p.id) ? [p] : [])
  const original = draftOf(row)
  const dirty = JSON.stringify(original) !== JSON.stringify(draft)
  useModalGuard(`mkt-owner-${row.platform}`, { dirty: canManage && dirty, busy })

  const standing = (id: number | ''): Standing => {
    if (!membersKnown) return 'unknown'
    const m = members.find((x) => x.id === id)

    return !m ? 'gone' : m.is_manager ? 'manager' : 'member'
  }
  // Another person picked in the select: the note about the previous one no longer applies.
  const ownerLapsed = row.owner_lapsed && row.owner !== null && draft.owner === row.owner.id
  const backupLapsed = row.backup_lapsed && row.backup !== null && draft.backup === row.backup.id
  const lapsedNames = [ownerLapsed ? row.owner?.name : null, backupLapsed ? row.backup?.name : null].filter(Boolean).join(' و')
  // One save covers both people, so re-appointing is offered only when the server accepts both; whoever blocks it is named as such.
  const canReappoint = lapsedNames !== '' && [draft.owner, draft.backup].every((id) => id === '' || standing(id) === 'member')
  const blocks = (id: number | '') => canManage && lapsedNames !== '' && id !== '' && REPLACE_TEXT[standing(id)] !== undefined
  const ownerNote = ownerLapsed || blocks(draft.owner)
  const backupNote = backupLapsed || blocks(draft.backup)

  // The pressed button is disabled while saving, and after a success it is gone (or has nothing left to save), so the focus would
  // fall out of the row: back to the button when it can be pressed again (a refusal), else to the owner field.
  const ownerRef = useRef<HTMLSelectElement>(null)
  const pressed = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const button = pressed.current
    if (busy || !button) return
    pressed.current = null
    const active = document.activeElement
    if (active && active !== document.body && active !== button) return
    if (button.isConnected && !button.disabled) button.focus()
    else ownerRef.current?.focus()
  }, [busy])

  const save = async (button: HTMLButtonElement, success: string) => {
    pressed.current = button
    setBusy(true)
    setError(null)
    try {
      const res = await updatePlatformOwner(row.platform, {
        owner_id: draft.owner === '' ? null : draft.owner,
        backup_id: draft.backup === '' ? null : draft.backup,
        delegation_starts_at: draft.starts ? localInputToUtcIso(draft.starts) : null,
        delegation_ends_at: draft.ends ? localInputToUtcIso(draft.ends) : null,
        is_enabled: draft.enabled,
      })
      successToast(success)
      const saved = res.data.find((r) => r.platform === row.platform)
      if (saved) {
        setSeen(saved)
        setDraft(draftOf(saved))
      }
      onSaved(res.data)
    } catch (e) {
      setError(toContentError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="min-w-0 rounded-2xl bg-white p-4 ring-1 ring-ink-100 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* h2: the page title is the only h1 above these rows (no skipped level). */}
        <h2 className="inline-flex items-center gap-2 text-[15px] font-black text-navy">
          <PlatformMark platform={row.platform} decorative />
          {row.platform_label}
        </h2>
        <p className="rounded-full bg-ink-50 px-2.5 py-0.5 text-[12px] font-black text-ink-700 ring-1 ring-ink-100">
          {statusLabel(row)}
        </p>
      </div>
      {error && <p role="alert" className="mt-2 rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">{error}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 content-start gap-1.5">
          <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-o`}>
            مسؤول المنصة
            <select ref={ownerRef} id={`${uid}-o`} aria-describedby={ownerNote ? `${uid}-ol` : undefined} className={selectClass} disabled={!canManage || busy} value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value ? Number(e.target.value) : '' })}>
              <option value="">بلا مسؤول</option>
              {[...choices, ...extra(row.owner)].map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          {ownerNote && <PersonNote id={`${uid}-ol`} lapsed={ownerLapsed} standing={standing(draft.owner)} canManage={canManage} />}
        </div>
        <div className="grid min-w-0 content-start gap-1.5">
          <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-b`}>
            البديل
            <select id={`${uid}-b`} aria-describedby={backupNote ? `${uid}-bl` : undefined} className={selectClass} disabled={!canManage || busy} value={draft.backup} onChange={(e) => setDraft({ ...draft, backup: e.target.value ? Number(e.target.value) : '' })}>
              <option value="">بلا بديل</option>
              {[...choices, ...extra(row.backup)].map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          {backupNote && <PersonNote id={`${uid}-bl`} lapsed={backupLapsed} standing={standing(draft.backup)} canManage={canManage} />}
        </div>
        {canManage && canReappoint && (
          <div className="sm:col-span-2">
            {dirty ?
              <p className="text-[13px] font-bold text-ink-700">حفظ تغييراتك يعيد تعيين {lapsedNames} أيضًا.</p>
            : <EmcButton size="sm" variant="secondary" loading={busy} leadingIcon={<RotateCcw size={15} aria-hidden="true" />} onClick={(e) => void save(e.currentTarget, `أُعيد تعيين ${lapsedNames} في منصة ${row.platform_label}.`)}>
                إعادة تعيين {lapsedNames}
              </EmcButton>
            }
          </div>
        )}
        {canManage ?
          <>
            <EmcDateTimePicker label="بداية نافذة التفويض (بتوقيت جهازك)" value={draft.starts} onChange={(v) => setDraft({ ...draft, starts: v })} showDatePresets={false} />
            <EmcDateTimePicker label="نهاية نافذة التفويض (بتوقيت جهازك)" value={draft.ends} onChange={(v) => setDraft({ ...draft, ends: v })} showDatePresets={false} />
          </>
        : <p className="text-[13px] font-bold leading-relaxed text-ink-700 sm:col-span-2">
            نافذة التفويض: {row.delegation_starts_at && row.delegation_ends_at ? `${formatAt(row.delegation_starts_at)} ← ${formatAt(row.delegation_ends_at)}` : 'غير محددة'}
          </p>
        }
      </div>
      {canManage && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-[14px] font-bold text-navy">
            <input type="checkbox" checked={draft.enabled} disabled={busy} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} className="h-4 w-4 accent-navy" />
            المنصة مفعّلة
          </label>
          <div className="flex gap-2">
            {(draft.starts || draft.ends) && (
              <EmcButton size="sm" variant="ghost" disabled={busy} onClick={() => setDraft({ ...draft, starts: '', ends: '' })}>مسح النافذة</EmcButton>
            )}
            <EmcButton size="sm" variant="dark" disabled={!dirty} loading={busy} leadingIcon={<ShieldCheck size={15} aria-hidden="true" />} onClick={(e) => void save(e.currentTarget, `حُفظ مسؤول منصة ${row.platform_label}.`)}>
              حفظ مسؤول {row.platform_label}
            </EmcButton>
          </div>
        </div>
      )}
    </li>
  )
}

/** The rows of «صلاحيات المنصات» (the page under the planner; the planner header no longer opens a window for it). */
export default function PlatformOwnersPanel() {
  const [rows, setRows] = useState<PlatformOwnerRow[]>([])
  const [canManage, setCanManage] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const { members, loading: membersLoading, error: membersError } = useMarketingMembers(true)

  useEffect(() => {
    const ctrl = new AbortController()
    fetchPlatformOwners(ctrl.signal).then(
      (res) => {
        setRows(res.data)
        setCanManage(res.canManage)
        setStatus('ready')
      },
      (e) => {
        if (ctrl.signal.aborted) return
        setError(toContentError(e).message)
        setStatus('error')
      },
    )

    return () => ctrl.abort()
  }, [attempt])

  return (
    <div data-testid="platform-owners-panel">
      {status === 'loading' && <p role="status" className="py-8 text-center text-sm font-bold text-ink-500">جارٍ تحميل مسؤولي المنصات…</p>}
      {status === 'error' && (
        <div role="alert" className="rounded-2xl bg-white p-6 text-center ring-1 ring-ink-100">
          <p className="text-sm font-black text-danger">{error}</p>
          <EmcButton
            className="mt-3"
            variant="secondary"
            onClick={() => {
              setStatus('loading')
              setAttempt((n) => n + 1)
            }}
          >
            إعادة المحاولة
          </EmcButton>
        </div>
      )}
      {status === 'ready' && (
        <>
          {!canManage && <p role="note" className="mb-4 rounded-xl bg-ink-50 px-3 py-2.5 text-[14px] font-bold text-ink-700 ring-1 ring-ink-100">للاطلاع فقط: يعيّن مدير الإعلام والتسويق مسؤولي المنصات.</p>}
          {membersError && canManage && <p role="alert" className="mb-4 rounded-xl bg-accent-50 px-3 py-2.5 text-[14px] font-bold text-accent-900">تعذّر تحميل أعضاء الإدارة: {membersError}</p>}
          <ul className="grid gap-4 lg:grid-cols-2">
            {rows.map((r) => (
              <OwnerRow key={r.platform} row={r} members={members} membersKnown={!membersLoading && !membersError} canManage={canManage} onSaved={setRows} />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
