import axios from 'axios'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, Lock, Mail, PauseCircle, RotateCcw } from 'lucide-react'
import {
  EMAIL_MODES,
  EMAIL_MODE_LABELS,
  emailPreferenceErrorMessage,
  fetchEmailPreferences,
  saveEmailPreferences,
  type EmailPreferenceChanges,
  type EmailPreferenceMode,
  type EmailPreferenceType,
} from '@/api/emailPreferencesApi'
import { EMAIL_CATEGORY_META, groupByEmailCategory } from '@/lib/emailCategories'
import { arTypesObject, arUnsavedChanges } from '@/lib/arabicCount'

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; at: Date } | { kind: 'error'; message: string }

/**
 * What the choice WOULD give once saved, with the same rule the server applies (the server stays the authority: after a save the real
 * state is read back). A pause beats everything, then the person's own choice, then the central default.
 */
function previewEnabled(mode: EmailPreferenceMode, central: EmailPreferenceType['central']): boolean {
  if (central.paused) return false
  if (mode === 'follow') return central.default_enabled
  return mode === 'enabled'
}

function StatusChip({ type, draftMode }: { type: EmailPreferenceType; draftMode: EmailPreferenceMode }) {
  const changed = draftMode !== type.preference
  if (type.central.paused) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-black text-amber-800 ring-1 ring-inset ring-amber-200" data-testid={`email-pref-status-${type.key}`}>
        <PauseCircle className="h-3 w-3" aria-hidden />
        موقوف مؤقتًا من الإدارة
      </span>
    )
  }
  const on = changed ? previewEnabled(draftMode, type.central) : type.effective.enabled
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-black ring-1 ring-inset ${on ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-slate-100 text-slate-600 ring-slate-200'}`}
      data-testid={`email-pref-status-${type.key}`}
    >
      {on ? 'يصلك' : 'لن يصلك'}
    </span>
  )
}

function sourceLine(type: EmailPreferenceType, draftMode: EmailPreferenceMode): string {
  if (draftMode !== type.preference) {
    if (type.central.paused) return 'سيُحفظ اختيارك ويُطبَّق عند رفع الإيقاف.'
    if (draftMode === 'follow') return `بعد الحفظ: يتبع الإعداد المركزي (${type.central.default_enabled ? 'مفعّل' : 'متوقف'})`
    return `بعد الحفظ: بحسب اختيارك (${draftMode === 'enabled' ? 'مفعّل' : 'متوقف'})`
  }
  if (type.central.paused) return 'اختيارك محفوظ ويُطبَّق عند رفع الإيقاف.'
  return type.effective.source_label
}

function ModeControl({
  type, value, disabled, onChange,
}: { type: EmailPreferenceType; value: EmailPreferenceMode; disabled: boolean; onChange: (m: EmailPreferenceMode) => void }) {
  const refs = useRef<Partial<Record<EmailPreferenceMode, HTMLButtonElement | null>>>({})

  // A radio group is ONE tab stop; the arrows move (and choose) along the reading direction: in RTL the next option is to the LEFT.
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const forwardKey = getComputedStyle(e.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    const backKey = forwardKey === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
    let step = 0
    if (e.key === forwardKey || e.key === 'ArrowDown') step = 1
    else if (e.key === backKey || e.key === 'ArrowUp') step = -1
    if (step === 0) return
    e.preventDefault()
    const next = EMAIL_MODES[(EMAIL_MODES.indexOf(value) + step + EMAIL_MODES.length) % EMAIL_MODES.length]
    onChange(next)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={`${type.label}: تفضيل البريد`}
      onKeyDown={onKeyDown}
      className="grid w-full grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 lg:w-auto lg:min-w-[19rem]"
    >
      {EMAIL_MODES.map((mode) => {
        const active = value === mode
        return (
          <button
            key={mode}
            ref={(el) => { refs.current[mode] = el }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(mode)}
            data-testid={`email-pref-${type.key}-${mode}`}
            className={[
              'flex min-h-[44px] items-center justify-center rounded-lg px-2 py-2 text-center text-[11px] font-black leading-tight transition',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/50',
              'disabled:cursor-not-allowed disabled:opacity-50',
              active ? 'bg-white text-navy shadow-sm' : 'text-slate-500 hover:text-navy',
            ].join(' ')}
          >
            {EMAIL_MODE_LABELS[mode]}
          </button>
        )
      })}
    </div>
  )
}

/**
 * «رسائل البريد الإلكتروني» — only the email types THIS account can receive (the server filters by role, permission and targeting rule,
 * de-duplicated across several roles, and validates every save). Per type: follow the central setting / enabled / disabled, the effective
 * state and where it comes from. While the administrator has a type paused, the personal choice stays visible and can still be saved: it
 * applies when the pause is lifted. Saved on its own endpoint; security messages (password reset, verification, credentials) are always sent.
 */
export default function EmailPreferencesSection() {
  const [types, setTypes] = useState<EmailPreferenceType[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, EmailPreferenceMode>>({})
  const [save, setSave] = useState<SaveState>({ kind: 'idle' })

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setTypes(await fetchEmailPreferences())
      setDraft({})
    } catch (err) {
      setLoadError(emailPreferenceErrorMessage(err, 'تعذّر تحميل تفضيلات البريد الإلكتروني.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const data = await fetchEmailPreferences()
        if (alive) setTypes(data)
      } catch (err) {
        if (alive) setLoadError(emailPreferenceErrorMessage(err, 'تعذّر تحميل تفضيلات البريد الإلكتروني.'))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [])

  const modeOf = (t: EmailPreferenceType): EmailPreferenceMode => draft[t.key] ?? t.preference

  const changes = useMemo<EmailPreferenceChanges>(() => {
    const out: EmailPreferenceChanges = {}
    for (const t of types) {
      const d = draft[t.key]
      if (d !== undefined && d !== t.preference) out[t.key] = d
    }
    return out
  }, [draft, types])
  const dirtyCount = Object.keys(changes).length
  const saving = save.kind === 'saving'
  const groups = useMemo(() => groupByEmailCategory(types), [types])
  const pausedCount = types.filter((t) => t.central.paused).length

  function choose(t: EmailPreferenceType, mode: EmailPreferenceMode) {
    setDraft((prev) => {
      const next = { ...prev, [t.key]: mode }
      if (mode === t.preference) delete next[t.key]
      return next
    })
    if (save.kind !== 'saving') setSave({ kind: 'idle' })
  }

  async function onSave() {
    if (dirtyCount === 0 || saving) return
    setSave({ kind: 'saving' })
    try {
      const fresh = await saveEmailPreferences(changes)
      setTypes(fresh)
      setDraft({})
      setSave({ kind: 'saved', at: new Date() })
    } catch (err) {
      setSave({ kind: 'error', message: emailPreferenceErrorMessage(err, 'تعذّر حفظ التفضيلات. حاول مرة أخرى.') })
      // A refusal (422) means the server now sees a different list than this page (a type stopped being available to this account
      // while the page was open): re-read it, or the same draft would be refused again on every retry.
      if (axios.isAxiosError(err) && err.response?.status === 422) {
        try {
          setTypes(await fetchEmailPreferences())
          setDraft({})
        } catch {
          // keep the draft and the message; the person can retry
        }
      }
    }
  }

  return (
    <section
      aria-labelledby="email-preferences-heading"
      className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_1px_4px_0_rgba(15,23,42,0.04)]"
      data-testid="email-preferences"
    >
      <div className="border-b border-slate-100 bg-gradient-to-bl from-slate-50/80 to-white px-4 py-4 sm:px-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy/[0.08]">
            <Mail className="h-5 w-5 text-navy" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="email-preferences-heading" className="text-[15px] font-black text-navy">رسائل البريد الإلكتروني</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
              تظهر هنا أنواع الرسائل التي يمكن أن تصل إلى حسابك فقط. «اتباع الإعداد المركزي» يعني أن تقرّر الإدارة الحالة الافتراضية، و«مفعّل» أو «متوقف» اختيارك أنت.
            </p>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <Lock className="mt-0.5 h-3 w-3 shrink-0 text-amber-500" aria-hidden />
              رسائل أمان الحساب (استعادة كلمة المرور وتوثيق البريد وبيانات الدخول المؤقتة) إلزامية وتصلك دائمًا، ولا تظهر في هذه القائمة.
            </p>
          </div>
        </div>
      </div>

      {pausedCount > 0 && !loading && !loadError && (
        <p className="flex items-start gap-2 border-b border-amber-100 bg-amber-50/60 px-4 py-2.5 text-[12px] leading-relaxed text-amber-900 sm:px-5" data-testid="email-pref-paused-note">
          <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          أوقفت الإدارة مؤقتًا {arTypesObject(pausedCount)} من الرسائل للجميع. اختيارك محفوظ ويظهر هنا كما هو، وسيُطبَّق تلقائيًا عند رفع الإيقاف دون إرسال ما فات.
        </p>
      )}

      {loading ? (
        <div className="space-y-3 px-4 py-5 sm:px-5" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-5">
          <p className="flex items-center gap-2 text-[13px] font-bold text-rose-700"><AlertCircle className="h-4 w-4 shrink-0" aria-hidden />{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[12px] font-bold text-slate-600 transition hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            إعادة المحاولة
          </button>
        </div>
      ) : types.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] font-semibold text-slate-500 sm:px-5" data-testid="email-pref-empty">
          لا توجد رسائل بريد قابلة للتخصيص لحسابك حاليًا.
        </p>
      ) : (
        <>
          {groups.map(({ category, items }) => {
            const meta = EMAIL_CATEGORY_META[category] ?? { label: category, accent: 'bg-slate-400' }
            return (
              <div key={category} data-testid={`email-pref-category-${category}`}>
                <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2 sm:px-5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${meta.accent}`} aria-hidden />
                  <h3 className="text-[12px] font-black text-navy">{meta.label}</h3>
                </div>
                <ul className="divide-y divide-slate-100">
                  {items.map((t) => {
                    const mode = modeOf(t)
                    const changed = mode !== t.preference
                    return (
                      <li key={t.key} className="flex flex-col gap-3 px-4 py-4 lg:flex-row lg:items-center lg:justify-between sm:px-5" data-testid={`email-pref-row-${t.key}`}>
                        <div className="min-w-0 text-start">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[13px] font-bold text-navy">{t.label}</p>
                            <StatusChip type={t} draftMode={mode} />
                            {changed && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-700">لم يُحفظ</span>}
                            {t.legacy && !changed && (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500" data-testid={`email-pref-legacy-${t.key}`}>اختيار محفوظ سابقًا</span>
                            )}
                          </div>
                          <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{t.description}</p>
                          <p className="mt-1 text-[11px] font-semibold text-slate-400" data-testid={`email-pref-source-${t.key}`}><bdi>{sourceLine(t, mode)}</bdi></p>
                        </div>
                        <ModeControl type={t} value={mode} disabled={saving} onChange={(m) => choose(t, m)} />
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/40 px-4 py-3 sm:px-5">
            <div aria-live="polite" className="min-h-[1.25rem] text-[12px] font-bold">
              {save.kind === 'saving' && (
                <span className="inline-flex items-center gap-1.5 text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />جارٍ الحفظ...</span>
              )}
              {save.kind === 'saved' && (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                  تم حفظ تفضيلات البريد — <bdi>{save.at.toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</bdi>
                </span>
              )}
              {save.kind === 'error' && (
                <span role="alert" className="inline-flex items-center gap-1.5 text-rose-700"><AlertCircle className="h-3.5 w-3.5" aria-hidden />{save.message}</span>
              )}
              {save.kind === 'idle' && dirtyCount > 0 && <span className="text-amber-700">لديك {arUnsavedChanges(dirtyCount)} في رسائل البريد</span>}
            </div>
            <div className="flex items-center gap-2">
              {dirtyCount > 0 && (
                <button
                  type="button"
                  onClick={() => { setDraft({}); setSave({ kind: 'idle' }) }}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  إلغاء
                </button>
              )}
              <button
                type="button"
                onClick={() => void onSave()}
                disabled={dirtyCount === 0 || saving}
                className="rounded-xl bg-customBlue px-5 py-2 text-[12px] font-black text-white shadow-md shadow-customBlue/25 transition hover:bg-customBlue/90 disabled:cursor-not-allowed disabled:opacity-50"
                data-testid="email-pref-save"
              >
                {saving ? 'جارٍ الحفظ...' : save.kind === 'error' ? 'إعادة المحاولة' : 'حفظ تفضيلات البريد'}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
