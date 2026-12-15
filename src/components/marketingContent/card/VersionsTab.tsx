import { useId, useState } from 'react'
import { Copy } from 'lucide-react'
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
import { PlatformMark, RevisionStatusChip, VersionStatusChip } from '../ContentBits'
import { formatAt, PLATFORM_ORDER, VERSION_DOT } from '../contentDisplay'
import { PublishPanel, SchedulePanel } from './SchedulePublishPanels'
import type { PieceDetail } from './usePieceDetail'

/**
 * «نسخ المنصات»: one text per platform. The platform picker shows every version with its status (dot + words). For the chosen
 * version: its editor when `can.editVersion[platform]` (save as draft / save and send for review), its status, the reviewer's
 * changes note, the «base text changed after your approval» flag, a copy button, (de)activation for the manager
 * (`can.toggleVersion`), revisions of a published text (the published text stays shown separately), and scheduling / publishing.
 */

const areaClass =
  'min-h-[160px] w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm font-semibold leading-relaxed text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200'

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    successToast('نُسخ النص.')
  } catch {
    errorToast('تعذّر نسخ النص؛ حدّده وانسخه يدويًا.')
  }
}

function CopyButton({ text, label }: { text: string | null; label: string }) {
  if (!text) return null

  return (
    <button type="button" onClick={() => void copyText(text)} aria-label={label} className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[12px] font-black text-ink-500 hover:bg-ink-50 hover:text-navy emc-focus-ring">
      <Copy size={14} aria-hidden="true" />
      نسخ النص
    </button>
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

  const save = (submit: boolean) => {
    // Only what the user changed is sent, so a colleague's newer text or format is never written back over.
    const patch = { ...(textChanged ? { text } : {}), ...(formatChanged && format !== '' ? { format } : {}), ...(submit ? { submit: true } : {}) }
    void detail.run(`version-${version.id}`, () => updateVersion(version.id, patch, version.lock_version), submit ? `حُفظ نص ${version.platform_label} وأُرسل للمراجعة.` : `حُفظ نص ${version.platform_label} كمسودة.`)
  }

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(false) }}>
      <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-t`}>
        نص {version.platform_label}
        <textarea id={`${uid}-t`} className={areaClass} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
      </label>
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
            <EmcButton variant="dark" loading={busy} disabled={text.trim() === ''} onClick={() => save(true)}>حفظ وإرسال للمراجعة</EmcButton>
          : <EmcButton variant="dark" loading={busy} disabled={!(version.text ?? '').trim()} onClick={() => void detail.run(`version-${version.id}`, () => submitVersion(version.id, version.lock_version), `أُرسل نص ${version.platform_label} للمراجعة.`)}>
              إرسال للمراجعة
            </EmcButton>)}
        </div>
      </div>
    </form>
  )
}

function RevisionEditor({ version, revision, detail }: { version: Version; revision: Revision | null; detail: PieceDetail }) {
  const uid = useId()
  const initial = revision?.text ?? version.text ?? ''
  const [text, setText] = useState(initial)
  const key = revision ? `revision-${revision.id}` : `revision-new-${version.id}`
  const busy = detail.busy === key
  const dirty = text !== initial
  useModalGuard(`mkt-${key}`, { dirty, busy })

  const save = (submit: boolean) => {
    const verb = submit ? 'وأُرسلت للاعتماد' : 'كمسودة'
    if (revision) {
      void detail.run(key, () => updateRevision(revision.id, text, submit, revision.lock_version), `حُفظت مراجعة نص ${version.platform_label} ${verb}.`)
    } else {
      void detail.run(key, () => createRevision(version.id, text, submit, version.lock_version), `أُنشئت مراجعة نص ${version.platform_label} ${verb}.`)
    }
  }

  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save(false) }}>
      <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={`${uid}-r`}>
        النص المعدَّل
        <textarea id={`${uid}-r`} className={areaClass} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <EmcButton type="submit" variant="secondary" loading={busy} disabled={text.trim() === '' || (revision !== null && !dirty)}>
          {revision ? 'حفظ المراجعة كمسودة' : 'إنشاء المراجعة كمسودة'}
        </EmcButton>
        {(revision === null || revision.can.submit) && (
          <EmcButton variant="dark" loading={busy} disabled={text.trim() === ''} onClick={() => save(true)}>
            {revision ? 'حفظ وإرسال للاعتماد' : 'إنشاء وإرسال للاعتماد'}
          </EmcButton>
        )}
      </div>
    </form>
  )
}

function RevisionsSection({ piece, version, detail }: { piece: Piece; version: Version; detail: PieceDetail }) {
  const [creating, setCreating] = useState(false)
  const open = version.revisions.find((r) => r.id === version.open_revision_id) ?? null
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
          {open.can.edit ? <RevisionEditor key={open.id} version={version} revision={open} detail={detail} /> : <p className="whitespace-pre-wrap text-sm text-navy">{open.text}</p>}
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
        <EmcButton size="sm" variant="secondary" onClick={() => setCreating(true)}>مراجعة النص المنشور</EmcButton>
      )}
      {canCreate && creating && <RevisionEditor version={version} revision={null} detail={detail} />}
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
                <p className="mt-1 whitespace-pre-wrap text-navy">{r.text}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function VersionPanel({ piece, version, detail }: { piece: Piece; version: Version; detail: PieceDetail }) {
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
          <CopyButton text={version.text} label={`نسخ نص ${version.platform_label}`} />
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
      : <div>
          <p className="text-[12px] font-black text-ink-400">{version.status === 'published' ? 'النص المنشور' : 'النص'}</p>
          <p className="mt-1 whitespace-pre-wrap rounded-xl bg-ink-50 p-3 text-sm leading-relaxed text-navy">{version.text || <span className="text-ink-300">لم يُكتب بعد.</span>}</p>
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
              <PlatformMark platform={v.platform} className={on ? 'bg-white' : undefined} />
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
            <VersionPanel piece={piece} version={v} detail={detail} />
          </div>
        ))}
    </div>
  )
}
