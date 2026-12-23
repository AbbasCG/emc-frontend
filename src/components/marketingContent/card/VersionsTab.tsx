import { useId, useState } from 'react'
import { Link } from 'react-router'
import { Copy, ExternalLink, Link2 } from 'lucide-react'
import EmcButton from '@/components/ui/EmcButton'
import { useModalGuard } from '@/components/ui/modalGuard'
import {
  createRevision,
  FORMAT_LABELS,
  revisionAction,
  submitVersion,
  updateRevision,
  updateVersion,
  VERSION_FORMATS,
  VERSION_STATUS_LABELS,
  type Piece,
  type Revision,
  type Version,
  type VersionFormat,
} from '@/api/marketingContentApi'
import { errorToast, successToast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import AssistAction from '../assist/AssistAction'
import { assistSave, revisionApply, versionApply, type AssistUseResult } from '../assist/applyRule'
import type { AssistApply } from '@/api/marketingAssistApi'
import { PlatformMark, PlatformName, RevisionStatusChip, VersionStatusChip } from '../ContentBits'
import { formatAt, PLATFORM_ORDER, VERSION_DOT } from '../contentDisplay'
import { PublishPanel, SchedulePanel } from './SchedulePublishPanels'
import type { PieceDetail } from './usePieceDetail'
import { usePlatformLinkStates, useWorkshopLinksHref, type PlatformLinkState, type ProgramLinks } from './workshopLinks'
import AutoGrowTextarea from '../AutoGrowTextarea'
import { EditorNote, InternalNoteWarning } from '../internalNotes'
import { platformReadyText, publicPageOf } from '../platformReadyText'
import ReadableText, { READING_LABEL } from '../ReadableText'

/**
 * «نسخ المنصات»: one text per platform. The platform picker shows every version with its status (dot + words). For the chosen
 * version: its editor when `can.editVersion[platform]` (save as draft / save and send for review), its status, the reviewer's
 * changes note, the «base text changed after your approval» flag, a copy button, (de)activation for the manager
 * (`can.toggleVersion`), revisions of a published text (the published text stays shown separately), and scheduling / publishing.
 */

const areaClass =
  'min-h-[160px] w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-[15px] font-medium leading-[1.8] text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

async function copyText(text: string, done = 'نُسخ النص.') {
  try {
    await navigator.clipboard.writeText(text)
    successToast(done)
  } catch {
    errorToast('تعذّر نسخ النص؛ حدّده وانسخه يدويًا.')
  }
}

/**
 * «نسخ النص» of one platform: the copy carries that platform's active registration link (`platformReadyText`); the stored text is
 * unchanged. Under it, which link the copy will carry, and, when the platform has no active link, that the copy will not count for
 * the platform, with «إدارة الروابط».
 */
function PlatformCopy({ version, links, states }: { version: Version; links: ProgramLinks | null; states: Record<string, PlatformLinkState> | null }) {
  if (!version.text) return null
  const platformUrl = version.link?.kind === 'platform' ? version.link.url : null
  const publicUrl = version.link?.kind === 'public' ? version.link.url : publicPageOf(version.link?.url)
  const ready = platformReadyText(version.text, { publicUrl, platformUrl })
  const state = platformUrl ? 'active' : (states?.[version.platform] ?? null)
  const label = version.platform_label
  const copy = () =>
    void copyText(ready.text, ready.used === 'platform' ? `تم النسخ مع رابط ${label}.` : ready.used === 'public' ? 'تم النسخ مع الرابط العام.' : 'نُسخ النص.')

  return (
    <div className="min-w-0 space-y-1.5" data-testid="platform-copy">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" onClick={copy} aria-label={`نسخ نص ${label}`} className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-black text-ink-500 ring-1 ring-ink-200 hover:bg-ink-50 hover:text-navy emc-focus-ring">
          <Copy size={14} aria-hidden="true" />
          نسخ النص
        </button>
        {ready.url && (
          <p className="flex min-w-0 flex-1 items-center gap-1 text-[12px] font-bold text-ink-500" data-testid="platform-copy-link">
            <span className="shrink-0">الرابط في النسخة:</span>
            <span dir="ltr" title={ready.url} className="min-w-0 truncate font-latin text-navy">{ready.url}</span>
          </p>
        )}
      </div>
      {ready.used !== 'platform' && ready.url && (
        <div className="flex flex-wrap items-center gap-1.5">
          <EditorNote className="flex-1">
            {`رابط ${label} ${state === 'paused' ? 'موقوف' : state === 'missing' ? 'غير منشأ' : 'غير مفعّل'} — النسخة لن تُنسب للمنصة، وتُحسب تسجيلاتها «الرابط العام».`}
          </EditorNote>
          {links && (
            <Link to={links.href} target="_blank" rel="noopener" className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[12px] font-black text-brand-700 hover:bg-brand-50 emc-focus-ring">
              <Link2 size={14} aria-hidden="true" />
              إدارة الروابط
              <span className="sr-only"> (تفتح في تبويب جديد)</span>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * «رابط التسجيل للمنصة» of this version (the platform's own `?via=` link, shared by every post of that platform for this program; its
 * registrations count for the platform), or the plain public page when the platform has no active link (counted as «الرابط العام»).
 * It is NOT «رابط المنشور» (the post's own address, logged after publishing below). «إدارة روابط الورشة» opens the same program in
 * «مواد النشر والروابط». Nothing when there is no public page.
 */
function VersionLinkBlock({ version, links }: { version: Version; links: ProgramLinks | null }) {
  const link = version.link
  if (!link) return null
  const platform = link.kind === 'platform'
  // A new tab: the card may hold unsaved text, and leaving it here would skip its «unsaved changes» guard.
  const manage =
    links ?
      <Link
        to={links.href}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[12px] font-black text-brand-700 hover:bg-white emc-focus-ring"
      >
        <Link2 size={14} aria-hidden="true" />
        {links.label}
        <ExternalLink size={12} aria-hidden="true" />
        <span className="sr-only"> (تفتح في تبويب جديد)</span>
      </Link>
    : null

  return (
    <div className="min-w-0 space-y-1.5 rounded-xl bg-ink-50 px-3 py-2 ring-1 ring-ink-100" data-testid="version-link">
      {/* Label and platform on one line, the address on its own line (never squeezed to a few letters), then the actions. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-black text-ink-500">{platform ? 'رابط التسجيل للمنصة' : 'رابط التسجيل'}</span>
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-black ring-1', platform ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-white text-ink-600 ring-ink-200')}>
          {platform ? <PlatformName platform={version.platform} label={version.platform_label} /> : 'الصفحة العامة'}
        </span>
      </div>
      <p className="min-w-0 break-all font-latin text-[12px] font-bold text-navy" data-testid="version-link-url">{link.url}</p>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => void copyText(link.url, 'نُسخ رابط التسجيل.')}
          aria-label={`نسخ رابط التسجيل لـ${version.platform_label}`}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[12px] font-black text-ink-500 hover:bg-white hover:text-navy emc-focus-ring"
        >
          <Copy size={14} aria-hidden="true" />
          نسخ الرابط
        </button>
        {manage}
      </div>
      <p className="text-[11px] font-bold text-ink-400">
        {platform ?
          `تشترك فيه كل منشورات ${version.platform_label} لهذا البرنامج، وتُحسب تسجيلاته لـ${version.platform_label}. لا تخلطه بـ«رابط المنشور» الذي تسجّله بعد النشر.`
        : `لا رابط تسجيل مفعّل لهذه المنصة، فتُحسب التسجيلات من هذا الرابط «الرابط العام». أنشئ رابط المنصة أو فعّله من «${links?.label ?? 'إدارة روابط الورشة'}».`}
      </p>
    </div>
  )
}

/**
 * «تكييف النص للمنصة» for one version, only with `can.assist` (the caller already checked the text is editable by the user).
 * `onUse` is the existing save path of the place it sits in (version draft, revision draft or a new revision); `apply` says whether
 * a suggestion may be saved there (drafts only: a pending / approved / scheduled version is preview-only).
 */
function AdaptAction({ piece, version, text, busy, apply, onUse, onEdit }: { piece: Piece; version: Version; text: string; busy: boolean; apply: AssistApply; onUse: (text: string) => Promise<AssistUseResult>; onEdit: (text: string) => void }) {
  if (piece.can.assist.versions[version.platform] !== true) return null

  return (
    <AssistAction
      label="تكييف النص للمنصة"
      subject={`نسخة ${version.platform_label}`}
      disabled={busy}
      apply={apply}
      request={() => ({ kind: 'adapt', versionId: version.id, text })}
      onUse={onUse}
      onEdit={onEdit}
    />
  )
}

function VersionEditor({ piece, version, detail }: { piece: Piece; version: Version; detail: PieceDetail }) {
  const uid = useId()
  const [text, setText] = useState(version.text ?? '')
  const [format, setFormat] = useState<VersionFormat | ''>(version.format ?? '')
  const [seen, setSeen] = useState(version)
  const textChanged = text !== (version.text ?? '')
  const formatChanged = format !== (version.format ?? '')
  const dirty = textChanged || formatChanged
  // A fresh version re-seeds each field the user has not touched; a field the user changed keeps the user's value.
  if (seen !== version) {
    setSeen(version)
    if (text === (seen.text ?? '')) setText(version.text ?? '')
    if (format === (seen.format ?? '')) setFormat(version.format ?? '')
  }
  const busy = detail.busy === `version-${version.id}`
  useModalGuard(`mkt-version-${version.id}`, { dirty, busy })
  const canSubmit = piece.can.submitVersion[version.platform] === true
  const submittable = version.status === 'draft' || version.status === 'changes'

  // The unsaved text came from «تعديل» (offered only on a draft / «changes» version): its next save carries `ai_assisted`.
  const [aiText, setAiText] = useState(false)
  const key = `version-${version.id}`
  const save = async (submit: boolean) => {
    // Only what the user changed is sent, so a colleague's newer text or format is never written back over.
    const fields = { ...(textChanged ? { text } : {}), ...(formatChanged && format !== '' ? { format } : {}) }
    const ai = aiText && textChanged
    if (ai && submit) {
      // An AI-assisted save is never a submit (409 ASSIST_APPLY_NO_SUBMIT): save it as a draft first, then send that draft with
      // the plain «إرسال للمراجعة» call on the fresh lock version (two writes, so a failed submit still leaves the draft saved).
      const fresh = await detail.run(key, () => updateVersion(version.id, { ...fields, ai_assisted: true }, version.lock_version), `حُفظ نص ${version.platform_label} كمسودة.`)
      if (!fresh) return
      setAiText(false)
      const saved = fresh.versions.find((v) => v.id === version.id)
      if (saved) await detail.run(key, () => submitVersion(version.id, saved.lock_version), `أُرسل نص ${version.platform_label} للمراجعة.`)

      return
    }
    const patch = { ...fields, ...(ai ? { ai_assisted: true } : {}), ...(submit ? { submit: true } : {}) }
    const fresh = await detail.run(key, () => updateVersion(version.id, patch, version.lock_version), submit ? `حُفظ نص ${version.platform_label} وأُرسل للمراجعة.` : `حُفظ نص ${version.platform_label} كمسودة.`)
    if (fresh) setAiText(false)
  }
  const editFromSuggestion = (suggestion: string) => {
    setText(suggestion)
    setAiText(true)
  }

  // «استخدام الاقتراح»: the same draft PATCH as «حفظ كمسودة», text only (an unsaved format change stays unsaved), never `submit`.
  // Only on a draft / «changes» version: a pending, approved or scheduled one is preview-only (the server refuses it with a 409).
  const useSuggestion = async (suggestion: string) => {
    const { fresh, result } = await assistSave(detail.run, `version-${version.id}`, () => updateVersion(version.id, { text: suggestion, ai_assisted: true }, version.lock_version), `حُفظ الاقتراح في نص ${version.platform_label} كمسودة.`)
    // The editor takes the SAVED text (the server may have normalized it), so it is clean against the fresh version.
    if (fresh) {
      setText(fresh.versions.find((v) => v.id === version.id)?.text ?? '')
      setAiText(false)
    }

    return result
  }

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(false) }}>
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className={READING_LABEL} htmlFor={`${uid}-t`}>نص {version.platform_label}</label>
          <AdaptAction piece={piece} version={version} text={text} busy={busy} apply={versionApply(piece, version)} onUse={useSuggestion} onEdit={editFromSuggestion} />
        </div>
        <AutoGrowTextarea id={`${uid}-t`} className={areaClass} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
        <InternalNoteWarning text={text} />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label className="grid gap-1 text-[12px] font-black text-ink-500" htmlFor={`${uid}-f`}>
          الصيغة
          <select id={`${uid}-f`} value={format} onChange={(e) => setFormat(e.target.value as VersionFormat)} className="min-h-[40px] rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy">
            {format === '' && <option value="">—</option>}
            {VERSION_FORMATS.map((f) => <option key={f} value={f}>{FORMAT_LABELS[f]}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <EmcButton type="submit" variant="secondary" disabled={!dirty} loading={busy}>حفظ كمسودة</EmcButton>
          {canSubmit && submittable && (dirty ?
            <EmcButton variant="dark" loading={busy} disabled={text.trim() === ''} onClick={() => void save(true)}>حفظ وإرسال للمراجعة</EmcButton>
          : <EmcButton variant="dark" loading={busy} disabled={!(version.text ?? '').trim()} onClick={() => void detail.run(`version-${version.id}`, () => submitVersion(version.id, version.lock_version), `أُرسل نص ${version.platform_label} للمراجعة.`)}>
              إرسال للمراجعة
            </EmcButton>)}
        </div>
      </div>
    </form>
  )
}

function RevisionEditor({ piece, version, revision, detail, seed }: { piece: Piece; version: Version; revision: Revision | null; detail: PieceDetail; seed?: string }) {
  const uid = useId()
  const initial = revision?.text ?? version.text ?? ''
  // A suggestion taken with «تعديل» starts the new revision's text (unsaved, so the guard holds it).
  const [text, setText] = useState(seed ?? initial)
  // The text came from «تعديل» (a seed from the new-revision button, or into this editor): its next save carries `ai_assisted`.
  const [aiText, setAiText] = useState(seed !== undefined)
  const key = revision ? `revision-${revision.id}` : `revision-new-${version.id}`
  const busy = detail.busy === key
  const dirty = text !== initial
  useModalGuard(`mkt-${key}`, { dirty, busy })

  const write = (submit: boolean, ai: boolean) =>
    revision ? updateRevision(revision.id, text, submit, revision.lock_version, ai) : createRevision(version.id, text, submit, version.lock_version, ai)
  const save = async (submit: boolean) => {
    const verb = submit ? 'وأُرسلت للاعتماد' : 'كمسودة'
    const done = revision ? `حُفظت مراجعة نص ${version.platform_label} ${verb}.` : `أُنشئت مراجعة نص ${version.platform_label} ${verb}.`
    const ai = aiText && (revision === null || dirty)
    if (ai && submit) {
      // Never `ai_assisted` with `submit` (409 ASSIST_APPLY_NO_SUBMIT): save the draft first, then send it for approval.
      const fresh = await detail.run(key, () => write(false, true), revision ? `حُفظت مراجعة نص ${version.platform_label} كمسودة.` : `أُنشئت مراجعة نص ${version.platform_label} كمسودة.`)
      if (!fresh) return
      setAiText(false)
      const v = fresh.versions.find((x) => x.id === version.id)
      const openId = revision?.id ?? v?.open_revision_id ?? null
      const open = v?.revisions.find((r) => r.id === openId)
      if (open) await detail.run(`rev-submit-${open.id}`, () => revisionAction(open.id, 'submit', open.lock_version), 'أُرسلت المراجعة للاعتماد.')

      return
    }
    const fresh = await detail.run(key, () => write(submit, ai), done)
    if (fresh) setAiText(false)
  }
  const editFromSuggestion = (suggestion: string) => {
    setText(suggestion)
    setAiText(true)
  }

  // «استخدام الاقتراح» on a published text: the revision path (save the open revision, or create one), as a draft; the published
  // text itself is never written.
  const useSuggestion = async (suggestion: string) => {
    const { fresh, result } = await assistSave(
      detail.run,
      key,
      () => (revision ? updateRevision(revision.id, suggestion, false, revision.lock_version, true) : createRevision(version.id, suggestion, false, version.lock_version, true)),
      revision ? `حُفظ الاقتراح في مراجعة نص ${version.platform_label} كمسودة.` : `أُنشئت مراجعة نص ${version.platform_label} من الاقتراح كمسودة.`,
    )
    // An existing revision: the editor takes its SAVED text. A new one: this editor goes away (the open revision's editor shows).
    const saved = revision && fresh ? fresh.versions.find((v) => v.id === version.id)?.revisions.find((r) => r.id === revision.id)?.text : undefined
    if (saved !== undefined) setText(saved)
    if (fresh) setAiText(false)

    return result
  }

  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void save(false) }}>
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className={READING_LABEL} htmlFor={`${uid}-r`}>النص المعدَّل</label>
          <AdaptAction piece={piece} version={version} text={text} busy={busy} apply={revisionApply(piece, version, revision)} onUse={useSuggestion} onEdit={editFromSuggestion} />
        </div>
        <AutoGrowTextarea id={`${uid}-r`} className={areaClass} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
        <InternalNoteWarning text={text} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <EmcButton type="submit" variant="secondary" loading={busy} disabled={text.trim() === '' || (revision !== null && !dirty)}>
          {revision ? 'حفظ المراجعة كمسودة' : 'إنشاء المراجعة كمسودة'}
        </EmcButton>
        {(revision === null || revision.can.submit) && (
          <EmcButton variant="dark" loading={busy} disabled={text.trim() === ''} onClick={() => void save(true)}>
            {revision ? 'حفظ وإرسال للاعتماد' : 'إنشاء وإرسال للاعتماد'}
          </EmcButton>
        )}
      </div>
    </form>
  )
}

function RevisionsSection({ piece, version, detail }: { piece: Piece; version: Version; detail: PieceDetail }) {
  const [creating, setCreating] = useState(false)
  const [seed, setSeed] = useState<string | undefined>(undefined)
  const open = version.revisions.find((r) => r.id === version.open_revision_id) ?? null
  // A new open revision (created here or elsewhere), or the open one gone (discarded / approved): the «new revision» editor and
  // a suggestion taken with «تعديل» are done, so neither comes back with the old text.
  const [seenOpen, setSeenOpen] = useState(open?.id ?? null)
  if ((open?.id ?? null) !== seenOpen) {
    setSeenOpen(open?.id ?? null)
    setCreating(false)
    setSeed(undefined)
  }
  const history = version.revisions.filter((r) => r.id !== open?.id)
  const canCreate = piece.can.createRevision[version.platform] === true && open === null

  return (
    <section aria-label="مراجعات النص المنشور" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <h4 className="text-[13px] font-black text-navy">مراجعات النص المنشور</h4>
      <p className="text-[12px] font-bold text-ink-400">النص المنشور لا يُعدَّل مباشرة: تُنشأ مراجعة، تُعتمد، ثم يُسجَّل نشرها من جديد.</p>
      {open && (
        <div className="space-y-2 rounded-xl bg-ink-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <RevisionStatusChip status={open.status} />
            <p className="text-[12px] text-ink-400">{open.author ? `كتبها ${open.author.name}` : ''}</p>
          </div>
          {open.changes_note && open.status === 'changes' && <p className="rounded-lg bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">مطلوب تعديل: {open.changes_note}</p>}
          {open.can.edit ? <RevisionEditor key={open.id} piece={piece} version={version} revision={open} detail={detail} /> : <ReadableText text={open.text} className="rounded-xl bg-white p-3 ring-1 ring-ink-100" />}
          <div className="flex flex-wrap justify-end gap-2">
            {open.can.submit && !open.can.edit && (
              <EmcButton size="sm" variant="dark" loading={detail.busy === `rev-submit-${open.id}`} onClick={() => void detail.run(`rev-submit-${open.id}`, () => revisionAction(open.id, 'submit', open.lock_version), 'أُرسلت المراجعة للاعتماد.')}>
                إرسال المراجعة للاعتماد
              </EmcButton>
            )}
            {open.can.discard && (
              <EmcButton size="sm" variant="ghost" loading={detail.busy === `rev-discard-${open.id}`} onClick={() => void detail.run(`rev-discard-${open.id}`, () => revisionAction(open.id, 'discard', open.lock_version), 'أُهملت المراجعة.')}>
                إهمال المراجعة
              </EmcButton>
            )}
          </div>
        </div>
      )}
      {canCreate && !creating && (
        <div className="flex flex-wrap items-center gap-2">
          <EmcButton size="sm" variant="secondary" onClick={() => setCreating(true)}>مراجعة النص المنشور</EmcButton>
          <AdaptAction
            piece={piece}
            version={version}
            text={version.text ?? ''}
            busy={detail.busy === `revision-new-${version.id}`}
            apply={revisionApply(piece, version, null)}
            onUse={async (suggestion) => {
              const { fresh, result } = await assistSave(
                detail.run,
                `revision-new-${version.id}`,
                () => createRevision(version.id, suggestion, false, version.lock_version, true),
                `أُنشئت مراجعة نص ${version.platform_label} من الاقتراح كمسودة.`,
              )
              if (fresh) {
                setSeed(undefined)
                setCreating(false)
              }

              return result
            }}
            onEdit={(suggestion) => {
              setSeed(suggestion)
              setCreating(true)
            }}
          />
        </div>
      )}
      {canCreate && creating && <RevisionEditor piece={piece} version={version} revision={null} detail={detail} seed={seed} />}
      {history.length > 0 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer font-black text-ink-500">المراجعات السابقة ({history.length})</summary>
          <ul className="mt-2 space-y-2">
            {history.map((r) => (
              <li key={r.id} className="rounded-xl bg-ink-50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <RevisionStatusChip status={r.status} />
                  {r.reviewed_at && <span className="text-[12px] text-ink-400">{formatAt(r.reviewed_at)}{r.reviewed_by ? ` · ${r.reviewed_by.name}` : ''}</span>}
                </div>
                <ReadableText text={r.text} className="mt-2" />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function VersionPanel({ piece, version, detail, links, states }: { piece: Piece; version: Version; detail: PieceDetail; links: ProgramLinks | null; states: Record<string, PlatformLinkState> | null }) {
  const canEdit = piece.can.editVersion[version.platform] === true && version.status !== 'published'
  const canToggle = piece.can.toggleVersion[version.platform] === true
  const toggleKey = `toggle-${version.id}`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-black text-navy">{version.platform_label}</h3>
          <VersionStatusChip status={version.status} />
          {!version.is_active && <span className="rounded-full bg-ink-50 px-2.5 py-0.5 text-[11px] font-black text-ink-500 ring-1 ring-ink-200">غير مفعّلة</span>}
          {version.platform_role && (
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-black text-brand-600 ring-1 ring-brand-200">
              {version.platform_role === 'owner' ? 'أنت مسؤول المنصة' : 'أنت البديل الآن'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {canToggle && (
            <EmcButton
              size="sm"
              variant="outline"
              loading={detail.busy === toggleKey}
              onClick={() =>
                void detail.run(
                  toggleKey,
                  () => updateVersion(version.id, { is_active: !version.is_active }, version.lock_version),
                  version.is_active ? `أُوقفت نسخة ${version.platform_label}.` : `فُعّلت نسخة ${version.platform_label}.`,
                )
              }
            >
              {version.is_active ? 'إيقاف النسخة' : 'تفعيل النسخة'}
            </EmcButton>
          )}
        </div>
      </div>

      <PlatformCopy version={version} links={links} states={states} />
      <VersionLinkBlock version={version} links={links} />

      {version.base_changed_since_approval && (
        <p role="note" className="rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900">
          النص الأساسي تغيّر بعد اعتماد هذه النسخة؛ راجع أن نص المنصة ما زال يطابقه.
        </p>
      )}
      {version.status === 'changes' && version.changes_note && (
        <p className="rounded-xl bg-danger/10 px-3 py-2 text-[13px] font-bold text-danger">مطلوب تعديل: {version.changes_note}</p>
      )}
      {version.approved_at && version.approved_by && (
        <p className="text-[12px] font-bold text-ink-400">اعتمدها {version.approved_by.name} · {formatAt(version.approved_at)}</p>
      )}

      {canEdit ?
        <VersionEditor key={version.id} piece={piece} version={version} detail={detail} />
      : <div className="space-y-1.5">
          <p className={READING_LABEL}>{version.status === 'published' ? 'النص المنشور' : 'النص'}</p>
          <div className="rounded-xl bg-white p-4 ring-1 ring-ink-100">
            <ReadableText text={version.text} empty={<p className="text-[15px] font-bold text-ink-500">لم يُكتب بعد.</p>} />
          </div>
          <InternalNoteWarning text={version.text} />
        </div>
      }

      {version.status === 'published' && <RevisionsSection piece={piece} version={version} detail={detail} />}
      <SchedulePanel key={`s-${version.id}`} piece={piece} version={version} detail={detail} />
      <PublishPanel key={`p-${version.id}`} piece={piece} version={version} detail={detail} />
    </div>
  )
}

export default function VersionsTab({ piece, detail }: { piece: Piece; detail: PieceDetail }) {
  const uid = useId()
  const links = useWorkshopLinksHref(piece.campaign)
  // Paused or never created: read once for the program, only when some platform has no active link.
  const states = usePlatformLinkStates(piece.campaign, piece.versions.some((v) => v.link?.kind === 'public'))
  const versions = [...piece.versions].sort((a, b) => PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform))
  const mine = versions.find((v) => v.platform_role !== null)
  const [chosen, setChosen] = useState<number | null>(mine?.id ?? versions[0]?.id ?? null)
  const current = versions.find((v) => v.id === chosen) ?? versions[0] ?? null
  // Every platform opened once stays mounted (hidden), so switching platform never drops text typed into another one.
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set(current ? [current.id] : []))
  if (current && !opened.has(current.id)) setOpened(new Set([...opened, current.id]))

  if (!current) {
    return <p className="rounded-xl border border-dashed border-ink-200 px-3 py-8 text-center text-sm font-bold text-ink-400">لا منصات لهذه القطعة بعد{piece.can.addPlatforms ? '؛ أضفها من تبويب «المحتوى».' : '.'}</p>
  }

  return (
    <div className="space-y-4">
      <div role="group" aria-label="اختر المنصة" className="flex flex-wrap gap-1.5">
        {versions.map((v) => {
          const on = v.id === current.id

          return (
            <button
              key={v.id}
              type="button"
              aria-pressed={on}
              id={`${uid}-${v.id}`}
              onClick={() => setChosen(v.id)}
              className={cn(
                'inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 text-[13px] font-black ring-1 transition emc-focus-ring',
                on ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-ink-200 hover:bg-ink-50',
                !v.is_active && !on && 'opacity-60',
              )}
            >
              <PlatformMark platform={v.platform} decorative />
              <span>{v.platform_label}</span>
              <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', VERSION_DOT[v.status])} />
              <span className="sr-only">: {v.is_active ? '' : 'غير مفعّلة، '}{VERSION_STATUS_LABELS[v.status]}</span>
            </button>
          )
        })}
      </div>
      {versions
        .filter((v) => opened.has(v.id))
        .map((v) => (
          <div key={v.id} hidden={v.id !== current.id}>
            <VersionPanel piece={piece} version={v} detail={detail} links={links} states={states} />
          </div>
        ))}
    </div>
  )
}
