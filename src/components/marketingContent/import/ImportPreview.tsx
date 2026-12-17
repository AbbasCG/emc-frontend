import { createContext, useContext, useId, useState, type ReactNode } from 'react'
import { AlertTriangle, Info, PenLine } from 'lucide-react'
import { IMPORT_GROUP_LABELS, PLATFORM_LABELS, type ImportBatch, type ImportRow } from '@/api/marketingContentApi'
import { cn } from '@/lib/utils'
import { PlatformMark, StageChip } from '../ContentBits'
import { CONFIRMATION_CHIPS, confirmationLabel, confirmationText, conflictOptions, diffText, isEditConflict, type Choices, type RowChoice } from './importModel'

/** The id of the row's title, so each per-row control is described by the row it acts on. */
const RowTitle = createContext<string | undefined>(undefined)

/** Step 2 of the import: totals, then the rows grouped (need a decision → updates → new → unchanged → not in the file). */
export default function ImportPreview({ batch, choices, onChoice }: { batch: ImportBatch; choices: Choices; onChoice: (row: number, choice: RowChoice) => void }) {
  const s = batch.summary
  const byGroup = (g: ImportRow['group']) => batch.rows.filter((r) => r.group === g)
  const conflicts = byGroup('conflict')
  const updates = byGroup('update')
  const fresh = byGroup('new')
  const unchanged = byGroup('unchanged')
  const skipped = byGroup('skipped')

  return (
    <div className="space-y-5" data-testid="import-preview">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="صفوف الملف" value={s.rows} />
        <Tile label="قطع جديدة" value={s.new} />
        <Tile label="ستُحدَّث" value={s.updates} />
        <Tile label="بلا تغيير" value={s.unchanged} />
        <Tile label="تحتاج قرارًا" value={s.conflicts} warn={s.conflicts > 0} />
        <Tile label="ليست في الملف" value={s.not_in_file} />
      </dl>
      {batch.rows.some((r) => r.platforms_not_removed.length > 0) && (
        <p className="flex items-start gap-2 rounded-xl bg-brand-50 px-3 py-2 text-[13px] font-bold text-brand-700 ring-1 ring-brand-200" data-testid="import-platforms-kept">
          <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          حذف منصة من ملف Excel لا يحذفها من البطاقة؛ المنصات المحذوفة من الملف تبقى كما هي، وتُزال من البطاقة نفسها إن لزم.
        </p>
      )}
      <p className="flex items-start gap-2 rounded-xl bg-accent-50 px-3 py-2 text-[13px] font-bold text-accent-900 ring-1 ring-accent-200">
        <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span><b>كل المواد ستُحفظ كمسودات.</b> لا يُعتمد أو يُجدول شيء تلقائيًا، والموعد والسعر ورابط البرنامج تُقرأ من سجل EMC.</span>
      </p>

      {conflicts.length > 0 && (
        <Group title={IMPORT_GROUP_LABELS.conflict} count={conflicts.length} tone="warn">
          {conflicts.map((r) => <ConflictRow key={r.row} row={r} choice={choices[r.row]} onChoice={onChoice} />)}
        </Group>
      )}
      {updates.length > 0 && (
        <Group title={IMPORT_GROUP_LABELS.update} count={updates.length}>
          {updates.map((r) => <UpdateRow key={r.row} row={r} choice={choices[r.row]} onChoice={onChoice} />)}
        </Group>
      )}
      {fresh.length > 0 && (
        <Group title={IMPORT_GROUP_LABELS.new} count={fresh.length}>
          {fresh.map((r) => (
            <RowShell key={r.row} row={r}>
              <ApplyBox row={r} checked={choices[r.row] === 'apply'} onChoice={onChoice} label="إنشاء هذه القطعة" />
            </RowShell>
          ))}
        </Group>
      )}
      {skipped.length > 0 && (
        <Group title={IMPORT_GROUP_LABELS.skipped} count={skipped.length}>
          {skipped.map((r) => (
            <RowShell key={r.row} row={r}>
              <p className="text-[12px] font-bold text-ink-500">{r.skip_message}</p>
            </RowShell>
          ))}
        </Group>
      )}
      {unchanged.length > 0 && (
        <details className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
          <summary className="cursor-pointer text-[14px] font-black text-navy emc-focus-ring">{IMPORT_GROUP_LABELS.unchanged} ({unchanged.length})</summary>
          <ul className="mt-2 space-y-1 text-[12px] font-bold text-ink-500">
            {unchanged.map((r) => (
              <li key={r.row} data-testid={`import-row-${r.row}`}>
                الصف {r.row} · {r.title}{r.piece_ref ? ` · ${r.piece_ref}` : ''}
                <KeptPlatforms row={r} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {batch.not_in_file.length > 0 && (
        <details className="rounded-2xl bg-white p-3 ring-1 ring-ink-100">
          <summary className="cursor-pointer text-[14px] font-black text-navy emc-focus-ring">قطع في المخطط ليست في الملف ({batch.not_in_file.length})</summary>
          <p className="mt-1 text-[12px] font-bold text-ink-400">للاطلاع فقط: لا يحذف الاستيراد أي قطعة.</p>
          <ul className="mt-2 space-y-1 text-[12px] font-bold text-ink-600">
            {batch.not_in_file.map((p) => (
              <li key={p.piece_id} className="flex flex-wrap items-center gap-2">
                {p.title}
                {p.public_ref && <span className="font-latin text-ink-400">{p.public_ref}</span>}
                {p.campaign_title && <span className="text-ink-400">· {p.campaign_title}</span>}
                {p.stage && <StageChip stage={p.stage} />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function Tile({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={cn('rounded-xl px-3 py-2 ring-1', warn ? 'bg-accent-50 ring-accent-200' : 'bg-white ring-ink-100')}>
      <dt className={cn('text-[11px] font-bold', warn ? 'text-accent-900' : 'text-ink-400')}>{label}</dt>
      <dd className="text-xl font-black text-navy">{value}</dd>
    </div>
  )
}

function Group({ title, count, tone, children }: { title: string; count: number; tone?: 'warn'; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className={cn('text-[15px] font-black', tone === 'warn' ? 'text-accent-900' : 'text-navy')}>{title} ({count})</h3>
      <ul className="space-y-2">{children}</ul>
    </section>
  )
}

function RowShell({ row, children }: { row: ImportRow; children?: ReactNode }) {
  const titleId = useId()

  return (
    <li className="space-y-2 rounded-2xl bg-white p-3 ring-1 ring-ink-100" data-testid={`import-row-${row.row}`}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span id={titleId} className="contents">
          <span className="rounded-md bg-ink-50 px-1.5 py-0.5 text-[11px] font-black text-ink-500">الصف {row.row}</span>
          <span className="font-black text-navy">{row.title || 'بلا عنوان'}</span>
        </span>
        {row.piece_ref && <span className="font-latin text-[11px] font-bold text-ink-400">{row.piece_ref}</span>}
        {row.campaign && <span className="text-[12px] font-bold text-ink-500">· {row.campaign.title}</span>}
        {!row.campaign && row.workshop_name && <span className="text-[12px] font-bold text-ink-500">· {row.workshop_name}</span>}
        {row.undated && <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-black text-accent-900 ring-1 ring-accent-200">تاريخ الورشة غير محدد</span>}
        {row.platforms.map((p) => <PlatformMark key={p} platform={p} />)}
      </div>
      <KeptPlatforms row={row} />
      {row.notes.length > 0 && (
        <ul className="space-y-0.5 text-[12px] font-bold text-ink-500">
          {row.notes.map((n) => (
            <li key={n} className="flex items-start gap-1.5">
              <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              {n}
            </li>
          ))}
        </ul>
      )}
      <RowTitle.Provider value={titleId}>{children}</RowTitle.Provider>
    </li>
  )
}

/** «حذف منصة من ملف Excel لا يحذفها من البطاقة — تبقى: …» (new, update and unchanged rows alike). */
function KeptPlatforms({ row }: { row: ImportRow }) {
  if (row.platforms_not_removed.length === 0) return null

  return (
    <p className="mt-1 flex items-start gap-1.5 text-[12px] font-bold text-brand-700" data-testid={`import-row-${row.row}-kept`}>
      <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      حذف منصة من ملف Excel لا يحذفها من البطاقة — تبقى: {row.platforms_not_removed.map((p) => PLATFORM_LABELS[p]).join('، ')}
    </p>
  )
}

function ApplyBox({ row, checked, onChoice, label }: { row: ImportRow; checked: boolean; onChoice: (row: number, c: RowChoice) => void; label: string }) {
  const id = useId()
  const titleId = useContext(RowTitle)

  return (
    <label htmlFor={id} className="inline-flex items-center gap-2 text-[13px] font-bold text-navy">
      <input id={id} type="checkbox" aria-describedby={titleId} checked={checked} onChange={(e) => onChoice(row.row, e.target.checked ? 'apply' : 'skip')} className="h-4 w-4 accent-navy" />
      {label}
    </label>
  )
}

function DiffTable({ row, before = 'الحالي', after = 'من الملف' }: { row: ImportRow; before?: string; after?: string }) {
  if (row.diffs.length === 0) return null

  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[28rem] text-right text-[12px]">
        <caption className="sr-only">تغييرات الصف {row.row}</caption>
        <thead>
          <tr className="text-ink-400">
            <th scope="col" className="px-2 py-1 font-bold">الحقل</th>
            <th scope="col" className="px-2 py-1 font-bold">{before}</th>
            <th scope="col" className="px-2 py-1 font-bold">{after}</th>
          </tr>
        </thead>
        <tbody>
          {row.diffs.map((d) => (
            <tr key={d.field} className={cn('border-t border-ink-100', d.edited_in_app && 'bg-accent-50')} data-edited={d.edited_in_app || undefined}>
              <th scope="row" className="px-2 py-1.5 font-black text-navy">
                {d.label}
                {d.edited_in_app && (
                  <span className="ms-1.5 inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-black text-accent-900 ring-1 ring-accent-200">
                    <PenLine size={11} aria-hidden="true" />
                    عُدّل في التطبيق
                  </span>
                )}
              </th>
              <td className="px-2 py-1.5 font-bold text-ink-500 line-through decoration-ink-300">{diffText(d.field, d.from)}</td>
              <td className="px-2 py-1.5 font-bold text-navy">{diffText(d.field, d.to)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** An approved / published / pending piece, or an edit made in both places: applied only when the user confirms it. */
function ConfirmBox({ row, choice, onChoice }: { row: ImportRow; choice: RowChoice | undefined; onChoice: (row: number, c: RowChoice) => void }) {
  return (
    <div className="space-y-1 rounded-xl bg-accent-50 px-3 py-2 ring-1 ring-accent-200">
      <p className="flex flex-wrap items-center gap-2 text-[12px] font-bold text-accent-900">
        {row.confirmation_reason && (
          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-black text-accent-900 ring-1 ring-accent-200">{CONFIRMATION_CHIPS[row.confirmation_reason]}</span>
        )}
        {confirmationText(row)}
      </p>
      <ApplyBox row={row} checked={choice === 'apply'} onChoice={onChoice} label={confirmationLabel(row)} />
    </div>
  )
}

function UpdateRow({ row, choice, onChoice }: { row: ImportRow; choice: RowChoice | undefined; onChoice: (row: number, c: RowChoice) => void }) {
  return (
    <RowShell row={row}>
      <DiffTable row={row} />
      {row.needs_confirmation ? <ConfirmBox row={row} choice={choice} onChoice={onChoice} /> : <ApplyBox row={row} checked={choice === 'apply'} onChoice={onChoice} label="تطبيق التحديث" />}
    </RowShell>
  )
}

function ConflictRow({ row, choice, onChoice }: { row: ImportRow; choice: RowChoice | undefined; onChoice: (row: number, c: RowChoice) => void }) {
  if (isEditConflict(row)) {
    return (
      <RowShell row={row}>
        <ConflictMessage row={row} />
        <DiffTable row={row} before="في التطبيق" after="في الملف" />
        <ConfirmBox row={row} choice={choice} onChoice={onChoice} />
      </RowShell>
    )
  }

  return (
    <RowShell row={row}>
      <ConflictMessage row={row} />
      <DecisionSelect row={row} choice={choice} onChoice={onChoice} />
    </RowShell>
  )
}

function ConflictMessage({ row }: { row: ImportRow }) {
  return (
    <p className="flex items-start gap-1.5 text-[12px] font-bold text-accent-900">
      <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      {row.conflict?.message}
    </p>
  )
}

function DecisionSelect({ row, choice, onChoice }: { row: ImportRow; choice: RowChoice | undefined; onChoice: (row: number, c: RowChoice) => void }) {
  const id = useId()
  const titleId = useContext(RowTitle)
  // Marked invalid only once the user has been to the control and left it undecided.
  const [touched, setTouched] = useState(false)

  return (
    <label htmlFor={id} className="grid gap-1 text-[12px] font-black text-ink-500 sm:max-w-sm">
      القرار
      <select
        id={id}
        value={choice ?? ''}
        onChange={(e) => e.target.value && onChoice(row.row, e.target.value as RowChoice)}
        onBlur={() => setTouched(true)}
        aria-invalid={touched && choice === undefined}
        aria-describedby={titleId}
        className="min-h-[40px] rounded-xl border border-ink-200 bg-white px-3 text-[13px] font-bold text-navy focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200"
      >
        <option value="">اختر قرارًا…</option>
        {conflictOptions(row).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}
