import { useState, useEffect, useCallback, useMemo } from 'react'
import AssignmentNotificationAdminPanel from '@/components/settings/AssignmentNotificationAdminPanel'
import { Mail, Send, Save, RotateCcw, ChevronDown, PauseCircle, Lock } from 'lucide-react'
import {
  fetchEmailSettings,
  updateEmailSettings,
  sendTestEmail,
  type EmailControlChange,
  type EmailSettingsResponse,
} from '@/api/emailAdminApi'
import { EMAIL_CATEGORY_META, groupByEmailCategory } from '@/lib/emailCategories'
import SettingsToggle from '@/components/settings/SettingsToggle'
import { arTypes, arUnsavedChanges } from '@/lib/arabicCount'
import toast from '@/lib/toast'

/* ── Row ──────────────────────────────────────────────────────────────────── */

type Row = EmailSettingsResponse['settings'][string]
type Control = keyof EmailControlChange

/** One central control: its switch, its name, and what it does in plain Arabic (the sentence follows the switch's current state). */
function ControlBox({
  id, itemLabel, title, on, dirty, disabled, onToggle, effect, tone,
}: {
  id: string
  /** The email type the switch belongs to: part of its accessible name (otherwise every row's switch reads the same). */
  itemLabel: string
  title: string
  on: boolean
  dirty: boolean
  disabled: boolean
  onToggle: (v: boolean) => void
  effect: string
  tone: 'default' | 'pause'
}) {
  return (
    <div className={['flex flex-1 items-start gap-3 rounded-xl border p-3', dirty ? 'border-amber-300 bg-amber-50/60' : 'border-slate-100 bg-slate-50/60'].join(' ')}>
      <div className="pt-0.5"><SettingsToggle checked={on} onChange={() => onToggle(!on)} disabled={disabled} aria-label={`${itemLabel} — ${title}`} id={id} activeClass={tone === 'pause' ? 'bg-amber-500' : 'bg-[#0077B6]'} /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={id} className="text-[12px] font-black text-[#0C2A4B]">{title}</label>
          {tone === 'pause' && on && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800">
              <PauseCircle className="h-3 w-3" aria-hidden />موقوف الآن
            </span>
          )}
          {dirty && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-700">لم يُحفظ</span>}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{effect}</p>
      </div>
    </div>
  )
}

const DEFAULT_EFFECT_ON = 'يستقبلها المستخدمون المؤهلون الذين يتبعون الإعداد المركزي في الأحداث الجديدة، حتى لو كان الافتراضي السابق متوقفًا.'
const DEFAULT_EFFECT_OFF = 'تتوقف عمّن يتبع الإعداد المركزي. من اختار «مفعّل» بنفسه يظل يستقبلها، ومن اختار «متوقف» لا يتأثر.'
const DEFAULT_EFFECT_ALL_ON = 'تُرسل لكل مستلم، فلا يوجد تفضيل شخصي لهذا النوع.'
const DEFAULT_EFFECT_ALL_OFF = 'لا تُرسل لأحد، فلا يوجد تفضيل شخصي لهذا النوع.'
const PAUSE_EFFECT_ON = 'هذه الرسائل متوقفة للجميع الآن، حتى لمن اختار «مفعّل». تفضيلات المستخدمين محفوظة كما هي، ولا تُرسل الرسائل الفائتة عند رفع الإيقاف.'
const PAUSE_EFFECT_OFF = 'غير موقوفة. عند تفعيل الإيقاف تتوقف هذه الرسائل للجميع مؤقتًا؛ وعند رفعه يعود كل مستخدم إلى حالته وفق تفضيله والافتراضي الحالي.'

function SettingRow({
  item, getValue, isDirty, disabled, onChange,
}: {
  item: Row
  getValue: (key: string, field: Control) => boolean
  isDirty: (key: string, field: Control) => boolean
  disabled: boolean
  onChange: (key: string, field: Control, v: boolean) => void
}) {
  const paused = getValue(item.key, 'paused')
  const defaultOn = getValue(item.key, 'default_enabled')
  const anyDirty = isDirty(item.key, 'paused') || isDirty(item.key, 'default_enabled')

  return (
    <div
      data-testid={`email-setting-${item.key}`}
      className={['rounded-2xl border p-4 transition-colors', anyDirty ? 'border-amber-300 bg-amber-50/40' : paused ? 'border-amber-200 bg-amber-50/30' : 'border-slate-200 bg-white'].join(' ')}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] font-bold text-[#0C2A4B]">{item.label}</p>
          {item.mandatory && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-black text-rose-700 ring-1 ring-inset ring-rose-200">
              <Lock className="h-3 w-3" aria-hidden />إلزامية
            </span>
          )}
          {!item.mandatory && !item.user_configurable && (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">بلا تفضيل شخصي</span>
          )}
          {paused && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800">
              <PauseCircle className="h-3 w-3" aria-hidden />موقوف مؤقتًا
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{item.description}</p>
        <p className="mt-1 text-[11px] font-semibold text-slate-400">يستقبله: <bdi>{item.audience}</bdi></p>
        {item.updated_at && (
          <p className="mt-1 text-[10px] font-semibold text-slate-300">
            آخر تعديل: {new Date(item.updated_at).toLocaleString('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-col gap-2.5 md:flex-row">
        {item.mandatory ? (
          <div className="flex-1 rounded-xl border border-rose-100 bg-rose-50/50 p-3 text-[11px] leading-relaxed text-rose-900">
            رسالة إلزامية (أمان الحساب): لا تخضع للتفعيل الافتراضي ولا لتفضيلات المستخدمين. إيقافها المؤقت يمنع المستخدمين من استلامها، فاستخدمه بحذر.
          </div>
        ) : (
          <ControlBox
            id={`default-${item.key}`}
            itemLabel={item.label}
            title="التفعيل افتراضيًا"
            on={defaultOn}
            dirty={isDirty(item.key, 'default_enabled')}
            disabled={disabled}
            onToggle={(v) => onChange(item.key, 'default_enabled', v)}
            tone="default"
            effect={item.user_configurable ? (defaultOn ? DEFAULT_EFFECT_ON : DEFAULT_EFFECT_OFF) : (defaultOn ? DEFAULT_EFFECT_ALL_ON : DEFAULT_EFFECT_ALL_OFF)}
          />
        )}
        <ControlBox
          id={`pause-${item.key}`}
          itemLabel={item.label}
          title="إيقاف الإرسال للجميع مؤقتًا"
          on={paused}
          dirty={isDirty(item.key, 'paused')}
          disabled={disabled}
          onToggle={(v) => onChange(item.key, 'paused', v)}
          tone="pause"
          effect={paused ? PAUSE_EFFECT_ON : PAUSE_EFFECT_OFF}
        />
      </div>
    </div>
  )
}

/* ── Category card ────────────────────────────────────────────────────────── */

function CategoryCard({
  categoryKey, items, getValue, isDirty, disabled, onChange,
}: {
  categoryKey: string
  items: Row[]
  getValue: (key: string, field: Control) => boolean
  isDirty: (key: string, field: Control) => boolean
  disabled: boolean
  onChange: (key: string, field: Control, v: boolean) => void
}) {
  const [open, setOpen] = useState(true)
  const meta = EMAIL_CATEGORY_META[categoryKey] ?? { label: categoryKey, accent: 'bg-slate-400' }
  const dirtyCount = items.filter((i) => isDirty(i.key, 'paused') || isDirty(i.key, 'default_enabled')).length
  const pausedCount = items.filter((i) => getValue(i.key, 'paused')).length

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start transition hover:bg-slate-50/60"
        aria-expanded={open}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.accent}`} />
          <span className="text-[14px] font-black text-[#0C2A4B]">{meta.label}</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-500">{arTypes(items.length)}</span>
          {pausedCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">موقوف مؤقتًا: {pausedCount}</span>
          )}
          {dirtyCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-700">{arUnsavedChanges(dirtyCount)}</span>
          )}
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="space-y-2.5 border-t border-slate-100 p-3 sm:p-4">
          {items.map((item) => (
            <SettingRow key={item.key} item={item} getValue={getValue} isDirty={isDirty} disabled={disabled} onChange={onChange} />
          ))}
        </div>
      )}
    </div>
  )
}

/* ── Page ─────────────────────────────────────────────────────────────────── */

export default function EmailSettingsPage() {
  const [settings, setSettings]     = useState<EmailSettingsResponse | null>(null)
  // Only what the administrator changed, per type: { default_enabled?, paused? }. A value equal to the saved one is dropped again.
  const [overrides, setOverrides]   = useState<Record<string, EmailControlChange>>({})
  const [senderName, setSenderName]   = useState('')
  const [senderEmail, setSenderEmail] = useState('')
  const [loading, setLoading]       = useState(true)
  const [saving, setSaving]         = useState(false)
  const [testing, setTesting]       = useState(false)
  const [loadError, setLoadError]   = useState(false)

  /** Re-read after a save — called from a handler, so the synchronous loading flip
   *  is allowed here. */
  const load = useCallback(async () => {
    try {
      setLoading(true)
      setLoadError(false)
      const data = await fetchEmailSettings()
      setSettings(data)
      setSenderName(data.sender_name ?? '')
      setSenderEmail(data.sender_email ?? '')
      setOverrides({})
    } catch {
      setLoadError(true)
      toast.error('فشل تحميل إعدادات البريد الإلكتروني')
    } finally {
      setLoading(false)
    }
  }, [])

  // Initial load — inlined so no state is set on the effect's synchronous path
  // (`loading` already starts as `true`).
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const data = await fetchEmailSettings()
        if (!alive) return
        setSettings(data)
        setSenderName(data.sender_name ?? '')
        setSenderEmail(data.sender_email ?? '')
      } catch {
        if (alive) {
          setLoadError(true)
          toast.error('فشل تحميل إعدادات البريد الإلكتروني')
        }
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const savedValue = useCallback((key: string, field: Control): boolean => {
    const item = settings?.settings[key]
    if (!item) return field === 'default_enabled'
    return field === 'paused' ? item.paused : item.default_enabled
  }, [settings])

  const getValue = useCallback((key: string, field: Control): boolean => {
    const o = overrides[key]?.[field]
    return o !== undefined ? o : savedValue(key, field)
  }, [overrides, savedValue])

  const isDirty = useCallback((key: string, field: Control): boolean => {
    const o = overrides[key]?.[field]
    return o !== undefined && o !== savedValue(key, field)
  }, [overrides, savedValue])

  const handleChange = (key: string, field: Control, val: boolean) => {
    setOverrides((prev) => {
      const entry: EmailControlChange = { ...prev[key], [field]: val }
      // Drop the override entirely once it matches the server value again — keeps the dirty set exact.
      if (val === savedValue(key, field)) delete entry[field]
      const next = { ...prev }
      if (Object.keys(entry).length === 0) delete next[key]
      else next[key] = entry
      return next
    })
  }

  const senderDirty = settings != null && (
    senderName !== (settings.sender_name ?? '') || senderEmail !== (settings.sender_email ?? '')
  )

  const dirtyKeys = useMemo(
    () => Object.keys(overrides).filter((k) => isDirty(k, 'paused') || isDirty(k, 'default_enabled')),
    [overrides, isDirty],
  )
  const dirtyCount = dirtyKeys.length + (senderDirty ? 1 : 0)

  const grouped = useMemo(
    () => (settings ? groupByEmailCategory(Object.values(settings.settings)) : []),
    [settings],
  )
  const pausedTotal = settings ? Object.keys(settings.settings).filter((k) => getValue(k, 'paused')).length : 0

  const handleSave = async () => {
    if (saving || dirtyCount === 0) return
    setSaving(true)
    try {
      // Only the controls that changed are sent — never the full settings map.
      const settingsPayload: Record<string, EmailControlChange> = {}
      for (const key of dirtyKeys) {
        const change: EmailControlChange = {}
        if (isDirty(key, 'default_enabled')) change.default_enabled = overrides[key].default_enabled
        if (isDirty(key, 'paused')) change.paused = overrides[key].paused
        settingsPayload[key] = change
      }

      const payload: Parameters<typeof updateEmailSettings>[0] = {}
      if (Object.keys(settingsPayload).length > 0) payload.settings = settingsPayload
      if (senderName !== (settings?.sender_name ?? '')) payload.sender_name = senderName || null
      if (senderEmail !== (settings?.sender_email ?? '')) payload.sender_email = senderEmail || null

      await updateEmailSettings(payload)
      toast.success('تم حفظ الإعدادات بنجاح')
      await load()
    } catch {
      toast.error('فشل حفظ الإعدادات حاول مرة أخرى')
    } finally {
      setSaving(false)
    }
  }

  const handleDiscard = () => {
    setOverrides({})
    setSenderName(settings?.sender_name ?? '')
    setSenderEmail(settings?.sender_email ?? '')
  }

  const handleTest = async () => {
    if (testing) return
    setTesting(true)
    try {
      const msg = await sendTestEmail()
      toast.success(msg)
    } catch {
      toast.error('فشل إرسال البريد التجريبي')
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] p-4 pb-32 sm:p-6 sm:pb-28" dir="rtl">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0C2A4B]">
            <Mail className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-black text-[#0C2A4B]">مركز أتمتة البريد الإلكتروني</h1>
            <p className="mt-0.5 text-xs text-slate-500">لكل رسالة إعدادان مستقلان: الحالة الافتراضية لمن يتبع الإعداد المركزي، وإيقاف مؤقت للجميع. الرسائل الإلزامية لا تخضع لتفضيلات المستخدمين.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testing}
          className="flex items-center gap-1.5 rounded-lg border border-[#0077B6] px-4 py-2 text-sm font-bold text-[#0077B6] transition hover:bg-[#EFF6FF] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {testing ? 'جاري الإرسال...' : 'إرسال بريد تجريبي'}
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/60" />
          ))}
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-red-100 bg-red-50 py-16 text-center">
          <p className="font-black text-[#0C2A4B]">تعذّر تحميل الإعدادات</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0C2A4B] px-5 py-2.5 text-[12px] font-black text-white transition hover:brightness-110"
          >
            <RotateCcw className="h-3.5 w-3.5" /> إعادة المحاولة
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {pausedTotal > 0 && (
            <p data-testid="email-paused-summary" className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900">
              <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              الأنواع الموقوفة مؤقتًا للجميع: {pausedTotal}. لا تصل إلى أحد حتى يُرفع الإيقاف، وعند رفعه يعود كل مستخدم إلى حالته دون إرسال الرسائل الفائتة.
            </p>
          )}

          <AssignmentNotificationAdminPanel />

          {grouped.map(({ category, items }) => (
            <CategoryCard
              key={category}
              categoryKey={category}
              items={items}
              getValue={getValue}
              isDirty={isDirty}
              disabled={saving}
              onChange={handleChange}
            />
          ))}

          {/* Global sender */}
          <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-sm font-black text-[#0C2A4B]">معلومات المُرسِل</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-500">اسم المُرسِل</span>
                <input
                  type="text"
                  value={senderName}
                  disabled={saving}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="EMC Platform"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0C2A4B] outline-none transition focus:ring-2 focus:ring-[#0077B6]/40 disabled:opacity-60"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-500">بريد المُرسِل</span>
                <input
                  type="email"
                  value={senderEmail}
                  disabled={saving}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  placeholder="no-reply@emc.test"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0C2A4B] outline-none transition focus:ring-2 focus:ring-[#0077B6]/40 disabled:opacity-60"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Sticky save bar only appears once something is dirty */}
      {dirtyCount > 0 && !loading && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xl shadow-slate-900/10 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-[12px] font-bold text-[#0C2A4B]">
              {arUnsavedChanges(dirtyCount)}
            </p>
            <div className="flex gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={handleDiscard}
                disabled={saving}
                className="rounded-xl border border-slate-200 px-4 py-2 text-[12px] font-black text-slate-500 transition hover:bg-slate-50 disabled:opacity-50"
              >
                تجاهل
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="flex items-center gap-1.5 rounded-xl bg-[#0C2A4B] px-5 py-2 text-[12px] font-black text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    جاري الحفظ...
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    حفظ التغييرات
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
