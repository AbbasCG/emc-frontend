import { useId, useState } from 'react'
import EmcButton from '@/components/ui/EmcButton'
import { useModalGuard } from '@/components/ui/modalGuard'
import { assignPiece, type Member, type Person, type Piece } from '@/api/marketingContentApi'
import { PersonName } from '../ContentBits'
import { dualClock } from '../contentDisplay'
import { useMarketingMembers } from '../useMarketingMembers'
import type { PieceDetail } from './usePieceDetail'

/**
 * «التصميم والتسليم»: who writes the content (content owner) and who designs it, and the two due dates. Assigning is offered only
 * when the server's `can.assign` is true; the server still refuses an assignee who is not an active member, or yourself, with its
 * own Arabic reason (shown as is). File delivery is not part of this phase.
 */

function Due({ label, iso }: { label: string; iso: string | null }) {
  const c = dualClock(iso)

  return (
    <div className="rounded-xl bg-ink-50 p-3">
      <p className="text-[12px] font-black text-ink-400">{label}</p>
      {c.local ?
        <p className="mt-1 text-[13px] font-bold text-navy">
          {c.local} <span className="text-ink-400">(بتوقيت جهازك)</span>
          {c.mecca && <span className="block text-[12px] text-ink-500">{c.mecca} (بتوقيت مكة)</span>}
        </p>
      : <p className="mt-1 text-[13px] font-bold text-ink-300">لم يُحدَّد</p>}
    </div>
  )
}

function PersonSelect({ id, label, value, current, members, onChange, disabled }: { id: string; label: string; value: number | ''; current: Person | null; members: Member[]; onChange: (v: number | '') => void; disabled: boolean }) {
  const list = current && !members.some((m) => m.id === current.id) ? [...members, { ...current, is_manager: false }] : members

  return (
    <label className="grid gap-1.5 text-[13px] font-black text-navy" htmlFor={id}>
      {label}
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')} className="min-h-[44px] w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-bold text-navy disabled:bg-ink-50">
        <option value="">غير مُسنَد</option>
        {list.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  )
}

export default function DesignTab({ piece, detail }: { piece: Piece; detail: PieceDetail }) {
  const uid = useId()
  const canAssign = piece.can.assign
  const { members, loading, error } = useMarketingMembers(canAssign)
  const [owner, setOwner] = useState<number | ''>(piece.content_owner?.id ?? '')
  const [designer, setDesigner] = useState<number | ''>(piece.designer?.id ?? '')
  const [seen, setSeen] = useState(piece)
  // A fresh piece re-seeds a picker only when the user has not touched it; a pending choice is kept.
  if (seen !== piece) {
    setSeen(piece)
    if (owner === (seen.content_owner?.id ?? '')) setOwner(piece.content_owner?.id ?? '')
    if (designer === (seen.designer?.id ?? '')) setDesigner(piece.designer?.id ?? '')
  }
  const ownerChanged = owner !== (piece.content_owner?.id ?? '')
  const designerChanged = designer !== (piece.designer?.id ?? '')
  const busy = detail.busy === 'assign'
  useModalGuard('mkt-assign', { dirty: ownerChanged || designerChanged, busy })

  const save = () => {
    const people: { content_owner_id?: number | null; designer_id?: number | null } = {}
    if (ownerChanged) people.content_owner_id = owner === '' ? null : owner
    if (designerChanged) people.designer_id = designer === '' ? null : designer
    void detail.run('assign', () => assignPiece(piece.id, people, piece.lock_version), 'حُفظ الإسناد.')
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby={`${uid}-who`} className="space-y-3">
        <h3 id={`${uid}-who`} className="text-sm font-black text-navy">الإسناد</h3>
        {canAssign ?
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save() }}>
            {error && <p role="alert" className="rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900">تعذّر تحميل أعضاء الإدارة: {error}</p>}
            <div className="grid gap-3 md:grid-cols-2">
              <PersonSelect id={`${uid}-o`} label="مسؤول المحتوى" value={owner} current={piece.content_owner} members={members} onChange={setOwner} disabled={loading || busy} />
              {piece.requires_design && (
                <PersonSelect id={`${uid}-d`} label="المصمم" value={designer} current={piece.designer} members={members} onChange={setDesigner} disabled={loading || busy} />
              )}
            </div>
            <div className="flex justify-end">
              <EmcButton type="submit" variant="dark" disabled={!ownerChanged && !designerChanged} loading={busy}>حفظ الإسناد</EmcButton>
            </div>
          </form>
        : <dl className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl bg-ink-50 p-3"><dt className="text-[12px] font-black text-ink-400">مسؤول المحتوى</dt><dd className="mt-1 text-sm"><PersonName person={piece.content_owner} /></dd></div>
            {piece.requires_design && <div className="rounded-xl bg-ink-50 p-3"><dt className="text-[12px] font-black text-ink-400">المصمم</dt><dd className="mt-1 text-sm"><PersonName person={piece.designer} /></dd></div>}
          </dl>
        }
      </section>

      <section aria-labelledby={`${uid}-due`} className="space-y-3">
        <h3 id={`${uid}-due`} className="text-sm font-black text-navy">مواعيد التسليم</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <Due label="تسليم المحتوى" iso={piece.content_due_at} />
          {piece.requires_design ? <Due label="تسليم التصميم" iso={piece.design_due_at} /> : <p className="rounded-xl bg-ink-50 p-3 text-[13px] font-bold text-ink-400">قطعة نصية لا تحتاج تصميمًا.</p>}
        </div>
        {piece.can.editPlanning && <p className="text-[12px] font-bold text-ink-400">تُغيَّر المواعيد من تبويب «المحتوى» (التخطيط).</p>}
      </section>

      {piece.requires_design && (
        <section aria-labelledby={`${uid}-files`} className="space-y-2">
          <h3 id={`${uid}-files`} className="text-sm font-black text-navy">ملفات التصميم</h3>
          <p className="rounded-xl border border-dashed border-ink-200 px-3 py-4 text-[13px] font-bold text-ink-400">رفع ملفات التصميم يأتي في مرحلة لاحقة؛ نص التصميم في تبويب «المحتوى».</p>
        </section>
      )}
    </div>
  )
}
