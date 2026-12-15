import { useId } from 'react'
import { CheckCircle2, CircleAlert, ClipboardList, ExternalLink, Loader2, MapPin, MonitorSmartphone, Save } from 'lucide-react'
import type { DeliveryMode, FlowSchedule, OperationsSetup, OperationsSetupMissing } from '@/api/workshopRequestsApi'
import EmcTimePicker from '@/components/ui/EmcTimePicker'
import { cn } from '@/lib/utils'
import { formatFlowDate, formatFlowDateTime } from './flowFormat'
import { BTN_PRIMARY, FIELD, FLOW_CARD, FOCUS, HINT, LABEL, SECTION_TITLE } from './flowUi'
import {
  EQUIPMENT_FLAGS,
  MODE_LABELS,
  needsRemote,
  needsVenue,
  safeHttpUrl,
  type EquipmentFlag,
  type RemoteField,
  type SetupDraft,
  type TriState,
  type VenueTextField,
} from './operationsSetupLogic'

const EQUIPMENT_LABELS: Record<EquipmentFlag, string> = { screen: 'شاشة عرض', sound: 'نظام صوت', internet: 'اتصال إنترنت' }
const TRI_LABELS: Record<TriState, string> = { yes: 'نعم', no: 'لا', unknown: 'غير معروف' }
const MODES: DeliveryMode[] = ['in_person', 'remote', 'hybrid']

export const SETUP_EMPTY_TEXT = 'لم تُسجَّل متطلبات التجهيز بعد'

const modeLabel = (mode: DeliveryMode | null, serverLabel?: string | null) => (mode ? (serverLabel ?? MODE_LABELS[mode]) : null)

// ── small field helpers ──────────────────────────────────────────────────────

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  disabled,
  multiline,
  hint,
  type = 'text',
  dir,
  inputMode,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  disabled?: boolean
  multiline?: boolean
  hint?: string
  type?: 'text' | 'url' | 'number'
  dir?: 'ltr'
  inputMode?: 'numeric' | 'url'
}) {
  const errId = `${id}-err`
  const hintId = `${id}-hint`
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined
  const common = {
    id,
    value,
    disabled,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    className: cn(FIELD, 'bg-white', error && 'border-red-400 focus:border-red-500 focus:ring-red-200'),
  }
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL}>{label}</label>
      {multiline ?
        <textarea {...common} rows={3} className={cn(common.className, 'mt-1.5')} onChange={(e) => onChange(e.target.value)} />
      : <input
          {...common}
          type={type}
          dir={dir}
          inputMode={inputMode}
          min={type === 'number' ? 1 : undefined}
          className={cn(common.className, 'mt-1.5', dir === 'ltr' && 'text-left')}
          onChange={(e) => onChange(e.target.value)}
        />
      }
      {hint ? <p id={hintId} className={cn(HINT, 'mt-1')}>{hint}</p> : null}
      {error ? <p id={errId} className="mt-1 text-[12px] font-bold text-red-700" data-testid={`setup-error-${id.split('--').pop()}`}>{error}</p> : null}
    </div>
  )
}

// ── the editor (step 3, `can_edit_operations_setup`) ───────────────────────────

/**
 * «متطلبات التجهيز» at the operations step: the delivery mode, then the venue (in person), the remote setup (remote), or both (hybrid).
 * Controlled by CurrentStepPanel, which owns the draft so the approval can send the unsaved changes along and gate on what is missing.
 */
export function OperationsSetupEditor({
  setup,
  draft,
  onChange,
  errors,
  disabled,
  saving,
  dirty,
  onSave,
  message,
}: {
  setup: OperationsSetup | null
  draft: SetupDraft
  onChange: (next: SetupDraft) => void
  /** Field errors keyed by the setup path without `setup.` (`venue.city`, `delivery_mode`, `remote.join_url`). */
  errors: Record<string, string>
  disabled: boolean
  saving: boolean
  dirty: boolean
  onSave: () => void
  /** The last save's own message (success or a refusal without field errors). */
  message: { tone: 'success' | 'error'; text: string } | null
}) {
  const base = useId()
  const fid = (key: string) => `${base}--${key.replace(/\./g, '-')}`
  const venueShown = needsVenue(draft.mode)
  const remoteShown = needsRemote(draft.mode)
  const hasVenueKey = (f: VenueTextField) => f !== 'coordinator_contact' || Boolean(setup && 'coordinator_contact' in setup.venue)
  const hasRemoteKey = (f: RemoteField) => f === 'platform' || Boolean(setup && f in setup.remote)

  const setVenue = (f: keyof SetupDraft['venue'], v: string) => onChange({ ...draft, venue: { ...draft.venue, [f]: v } })
  const setRemote = (f: RemoteField, v: string) => onChange({ ...draft, remote: { ...draft.remote, [f]: v } })
  const setEquipment = (f: EquipmentFlag, v: TriState) => onChange({ ...draft, equipment: { ...draft.equipment, [f]: v } })

  const venueText = (f: VenueTextField, label: string, extra: Partial<Parameters<typeof TextField>[0]> = {}) =>
    hasVenueKey(f) ?
      <TextField id={fid(`venue.${f}`)} label={label} value={draft.venue[f]} onChange={(v) => setVenue(f, v)} error={errors[`venue.${f}`]} disabled={disabled} {...extra} />
    : null

  const requested = setup?.requested_delivery_mode ? MODE_LABELS[setup.requested_delivery_mode] : null
  const requestedTypes = setup?.requested_location_types ?? []

  return (
    <section className="space-y-4 rounded-2xl bg-slate-50/70 p-4 ring-1 ring-slate-200" aria-labelledby={`${base}-title`} data-testid="operations-setup-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${base}-title`} className="flex items-center gap-2 text-[14px] font-black text-deepBlue">
          <ClipboardList className="h-4 w-4 text-customBlue" aria-hidden="true" />
          متطلبات التجهيز
        </h3>
        {setup && setup.status !== 'empty' ?
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black text-slate-600 ring-1 ring-slate-200" data-testid="setup-status">
            {setup.status_label ?? (setup.status === 'approved' ? 'معتمدة' : 'مسودة')}
          </span>
        : null}
      </div>

      {requested || requestedTypes.length > 0 ?
        <p className={HINT} data-testid="setup-requested">
          طلب مقدم الطلب: {requested ?? 'غير محدد'}
          {requestedTypes.length > 0 ? <> — {requestedTypes.join(' / ')}</> : null}
        </p>
      : null}

      <fieldset className="min-w-0" disabled={disabled} aria-describedby={errors.delivery_mode ? fid('delivery_mode-err') : undefined}>
        <legend className={LABEL}>طريقة التنفيذ</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {MODES.map((m) => (
            <label
              key={m}
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border px-3 text-[13px] font-black transition-colors motion-reduce:transition-none',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-customBlue/60',
                draft.mode === m ? 'border-customBlue bg-customBlue/[0.08] text-deepBlue' : 'border-slate-200 bg-white text-slate-600 hover:border-customBlue/40',
              )}
            >
              <input
                type="radio"
                name={`${base}-mode`}
                className="h-4 w-4 accent-customBlue"
                checked={draft.mode === m}
                onChange={() => onChange({ ...draft, mode: m })}
              />
              {MODE_LABELS[m]}
            </label>
          ))}
        </div>
        {errors.delivery_mode ? <p id={fid('delivery_mode-err')} className="mt-1 text-[12px] font-bold text-red-700">{errors.delivery_mode}</p> : null}
      </fieldset>

      {venueShown ?
        <fieldset className="min-w-0 space-y-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200" disabled={disabled} data-testid="setup-venue">
          <legend className="flex items-center gap-1.5 px-1 text-[13px] font-black text-deepBlue">
            <MapPin className="h-4 w-4 text-customBlue" aria-hidden="true" />
            المكان (حضوري)
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {venueText('city', 'المدينة (مطلوبة للاعتماد)')}
            {venueText('hall_name', 'اسم القاعة (مطلوب للاعتماد)')}
            <div className="sm:col-span-2">{venueText('address', 'العنوان (مطلوب للاعتماد)')}</div>
            {venueText('map_url', 'رابط الخريطة', { type: 'url', dir: 'ltr', inputMode: 'url', hint: 'يبدأ بـ https://' })}
            <TextField
              id={fid('venue.seat_capacity')}
              label="سعة المقاعد"
              type="number"
              dir="ltr"
              inputMode="numeric"
              value={draft.venue.seat_capacity}
              onChange={(v) => setVenue('seat_capacity', v)}
              error={errors['venue.seat_capacity']}
              disabled={disabled}
            />
          </div>

          <div className="space-y-2">
            <p className={LABEL}>التجهيزات</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {EQUIPMENT_FLAGS.map((f) => (
                <fieldset key={f} className="min-w-0 rounded-2xl border border-slate-200 p-2.5" data-testid={`setup-equipment-${f}`}>
                  <legend className="px-1 text-[12px] font-black text-slate-600">{EQUIPMENT_LABELS[f]}</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {(['yes', 'no', 'unknown'] as const).map((v) => (
                      <label
                        key={v}
                        className={cn(
                          'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-bold ring-1',
                          'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-customBlue/60',
                          draft.equipment[f] === v ? 'bg-customBlue/10 text-deepBlue ring-customBlue/40' : 'bg-white text-slate-600 ring-slate-200',
                        )}
                      >
                        <input
                          type="radio"
                          name={`${base}-eq-${f}`}
                          className="h-3.5 w-3.5 accent-customBlue"
                          checked={draft.equipment[f] === v}
                          onChange={() => setEquipment(f, v)}
                          aria-label={`${EQUIPMENT_LABELS[f]}: ${TRI_LABELS[v]}`}
                        />
                        {TRI_LABELS[v]}
                      </label>
                    ))}
                  </div>
                  {errors[`venue.equipment.${f}`] ? <p className="mt-1 text-[12px] font-bold text-red-700">{errors[`venue.equipment.${f}`]}</p> : null}
                </fieldset>
              ))}
            </div>
            <TextField
              id={fid('venue.equipment.hall_arrangement')}
              label="ترتيب القاعة"
              value={draft.venue.hall_arrangement}
              onChange={(v) => setVenue('hall_arrangement', v)}
              error={errors['venue.equipment.hall_arrangement']}
              disabled={disabled}
              hint="مثال: صفوف مسرحية، طاولات مجموعات"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <EmcTimePicker
                label="وقت فتح الأبواب (24 ساعة)"
                value={draft.venue.doors_open_time}
                onChange={(v) => setVenue('doors_open_time', v)}
                error={errors['venue.doors_open_time']}
              />
            </div>
            {venueText('check_in_method', 'طريقة تسجيل الحضور')}
            <div className="sm:col-span-2">{venueText('accessibility', 'إمكانية الوصول', { multiline: true })}</div>
            {venueText('coordinator_name', 'اسم المنسق')}
            {venueText('coordinator_contact', 'تواصل المنسق (داخلي)', { dir: 'ltr', hint: 'لا يظهر إلا لمن يحق له' })}
            <div className="sm:col-span-2">{venueText('notes', 'ملاحظات التجهيز', { multiline: true })}</div>
          </div>
        </fieldset>
      : null}

      {remoteShown ?
        <fieldset className="min-w-0 space-y-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200" disabled={disabled} data-testid="setup-remote">
          <legend className="flex items-center gap-1.5 px-1 text-[13px] font-black text-deepBlue">
            <MonitorSmartphone className="h-4 w-4 text-customBlue" aria-hidden="true" />
            التنفيذ عن بُعد
          </legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField id={fid('remote.platform')} label="المنصة" value={draft.remote.platform} onChange={(v) => setRemote('platform', v)} error={errors['remote.platform']} disabled={disabled} hint="مثال: Zoom أو Google Meet" />
            {hasRemoteKey('join_url') ?
              <TextField id={fid('remote.join_url')} label="رابط الانضمام (داخلي)" type="url" dir="ltr" inputMode="url" value={draft.remote.join_url} onChange={(v) => setRemote('join_url', v)} error={errors['remote.join_url']} disabled={disabled} />
            : null}
            {hasRemoteKey('join_details') ?
              <div className="sm:col-span-2">
                <TextField id={fid('remote.join_details')} label="بيانات الانضمام (داخلي)" multiline value={draft.remote.join_details} onChange={(v) => setRemote('join_details', v)} error={errors['remote.join_details']} disabled={disabled} />
              </div>
            : null}
            {hasRemoteKey('instructions') ?
              <div className="sm:col-span-2">
                <TextField id={fid('remote.instructions')} label="تعليمات تشغيلية (داخلي)" multiline value={draft.remote.instructions} onChange={(v) => setRemote('instructions', v)} error={errors['remote.instructions']} disabled={disabled} />
              </div>
            : null}
          </div>
        </fieldset>
      : null}

      {draft.mode === '' ? <p className={HINT}>اختر طريقة التنفيذ لتظهر حقول المكان أو التنفيذ عن بُعد.</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_PRIMARY} disabled={disabled || saving || !dirty} onClick={onSave} data-testid="save-operations-setup">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          حفظ متطلبات التجهيز
        </button>
        {dirty ? <span className="text-[12px] font-bold text-amber-700">تغييرات غير محفوظة</span> : null}
        {setup?.updated_by ?
          <span className={HINT}>
            آخر حفظ: {setup.updated_by.name}
            {setup.updated_at ? <> — <time dateTime={setup.updated_at} className="tabular-nums">{formatFlowDateTime(setup.updated_at)}</time></> : null}
          </span>
        : null}
      </div>
      <div aria-live="polite">
        {message ?
          <p className={cn('text-[12px] font-bold', message.tone === 'success' ? 'text-emerald-700' : 'text-red-700')} role={message.tone === 'error' ? 'alert' : undefined} data-testid="setup-message">
            {message.text}
          </p>
        : null}
      </div>
    </section>
  )
}

/** «قبل الاعتماد»: what approval still needs, as a checklist (the approve button stays disabled while it is not empty). */
export function SetupMissingChecklist({ missing }: { missing: OperationsSetupMissing[] }) {
  if (missing.length === 0) return null
  return (
    <div className="rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200" data-testid="setup-missing" role="status">
      <p className="flex items-center gap-1.5 text-[13px] font-black text-amber-900">
        <CircleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        قبل الاعتماد أكمل متطلبات التجهيز:
      </p>
      <ul className="mt-2 space-y-1">
        {missing.map((m) => (
          <li key={m.field} className="flex items-start gap-2 text-[12px] font-bold text-amber-800">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
            {m.message}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── the read-only summary (later stages and every authorised viewer) ──────────────────

function Row({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-slate-100 py-2 last:border-0" data-testid={testId}>
      <dt className="text-[12px] font-black text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-[13px] font-semibold text-deepBlue">{value}</dd>
    </div>
  )
}

const triText = (v: boolean | null) => (v === true ? 'نعم' : v === false ? 'لا' : 'غير معروف')

/**
 * What operations prepared, read-only: mode, approved date, place (with the map link), equipment, remote platform. The internal fields
 * (coordinator contact, join link / details, instructions) are shown only when the server sent them to this viewer.
 */
export function OperationsSetupSummary({ setup, schedule }: { setup: OperationsSetup | null; schedule: FlowSchedule | null }) {
  const empty = !setup || setup.status === 'empty'
  const v = setup?.venue
  const r = setup?.remote
  const map = safeHttpUrl(v?.map_url)
  const join = safeHttpUrl(r?.join_url)
  const mode = setup?.delivery_mode ?? null

  return (
    <section className={FLOW_CARD} aria-labelledby="operations-setup-title" data-testid="operations-setup-summary">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="operations-setup-title" className={SECTION_TITLE}>متطلبات التجهيز</h2>
        {!empty && setup ?
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1',
              setup.status === 'approved' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200',
            )}
          >
            {setup.status === 'approved' ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : null}
            {setup.status_label ?? (setup.status === 'approved' ? 'معتمدة' : 'مسودة')}
          </span>
        : null}
      </div>

      {empty ?
        <p className="mt-3 text-[13px] font-semibold text-slate-500" data-testid="setup-empty">
          {SETUP_EMPTY_TEXT}
          {mode ? <span className="block text-[12px]">طريقة التنفيذ وفق الطلب: {modeLabel(mode, setup?.delivery_mode_label)}</span> : null}
        </p>
      : <dl className="mt-3">
          <Row label="طريقة التنفيذ" value={modeLabel(mode, setup?.delivery_mode_label)} testId="summary-mode" />
          <Row
            label="الموعد المعتمد"
            value={schedule?.approved_date ? <span className="tabular-nums">{formatFlowDate(schedule.approved_date)}{schedule.approved_time ? ` · ${schedule.approved_time}` : ''}</span> : null}
          />
          {setup?.needs_venue || v?.city || v?.hall_name ?
            <>
              <Row label="المدينة" value={v?.city} />
              <Row label="العنوان" value={v?.address} />
              <Row label="القاعة" value={v?.hall_name} />
              <Row
                label="الخريطة"
                value={
                  map ?
                    <a href={map} target="_blank" rel="noopener noreferrer" className={cn('inline-flex items-center gap-1 font-black text-customBlue underline-offset-2 hover:underline', FOCUS)} data-testid="summary-map">
                      فتح الموقع على الخريطة
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  : v?.map_url
                }
              />
              <Row label="سعة المقاعد" value={v?.seat_capacity != null ? <span className="tabular-nums">{v.seat_capacity}</span> : null} />
              <Row
                label="التجهيزات"
                value={
                  v ?
                    <span data-testid="summary-equipment">
                      {EQUIPMENT_FLAGS.map((f) => `${EQUIPMENT_LABELS[f]}: ${triText(v.equipment[f])}`).join(' · ')}
                    </span>
                  : null
                }
              />
              <Row label="ترتيب القاعة" value={v?.equipment.hall_arrangement} />
              <Row label="فتح الأبواب" value={v?.doors_open_time ? <span className="tabular-nums" dir="ltr">{v.doors_open_time}</span> : null} />
              <Row label="تسجيل الحضور" value={v?.check_in_method} />
              <Row label="إمكانية الوصول" value={v?.accessibility} />
              <Row label="المنسق" value={v?.coordinator_name} />
              {v && 'coordinator_contact' in v ? <Row label="تواصل المنسق" value={v.coordinator_contact} testId="summary-coordinator-contact" /> : null}
              <Row label="ملاحظات" value={v?.notes} />
            </>
          : null}
          {setup?.needs_remote || r?.platform ?
            <>
              <Row label="المنصة" value={r?.platform} testId="summary-platform" />
              {r && 'join_url' in r ?
                <Row
                  label="رابط الانضمام"
                  testId="summary-join-url"
                  value={
                    join ?
                      <a href={join} target="_blank" rel="noopener noreferrer" className={cn('break-all font-black text-customBlue', FOCUS)} dir="ltr">{join}</a>
                    : r.join_url
                  }
                />
              : null}
              {r && 'join_details' in r ? <Row label="بيانات الانضمام" value={r.join_details} testId="summary-join-details" /> : null}
              {r && 'instructions' in r ? <Row label="تعليمات تشغيلية" value={r.instructions} testId="summary-instructions" /> : null}
            </>
          : null}
        </dl>
      }
    </section>
  )
}
