import { useState } from 'react'
import { Clock, Loader2, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { saveProfileTimezone } from '@/api/profileApi'
import { getApiErrorMessage } from '@/api/apiErrors'
import { detectBrowserTimezone, isValidTimezone, SCHEDULE_TIMEZONE, timezoneLabelAr } from '@/utils/userTimezone'
import TimezoneSelect from './TimezoneSelect'

/** Dismissed for the rest of the browser session only: it returns next visit until a zone is confirmed. */
export const TIMEZONE_PROMPT_DISMISS_KEY = 'emc:timezone-prompt-dismissed'

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(TIMEZONE_PROMPT_DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

type Props = {
  /** A slimmer card (no explanatory sentence) for tight spots such as a registration step. */
  compact?: boolean
  /** Called with the saved IANA zone after the server accepted it. */
  onSaved?: (timezone: string) => void
  className?: string
}

/**
 * A small dismissible card (not a modal) for a signed-in person who has not confirmed a time zone yet: it suggests the browser's zone and
 * lets them confirm it or pick another. Program times are shown in the saved zone; until then they appear in Netherlands time.
 */
export default function TimezonePrompt({ compact = false, onSaved, className = '' }: Props) {
  const { user, refreshUser } = useAuth()
  const suggested = detectBrowserTimezone()
  const [choice, setChoice] = useState<string | null>(suggested)
  const [changing, setChanging] = useState(suggested === null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState(readDismissed)
  const [saved, setSaved] = useState<string | null>(null)

  if (saved) {
    return (
      <div role="status" data-testid="timezone-prompt-saved" dir="rtl" className={`rounded-2xl bg-emerald-50 px-4 py-3 text-right text-[13px] font-bold text-emerald-700 ring-1 ring-emerald-100 ${className}`}>
        حفظنا منطقتك الزمنية: {timezoneLabelAr(saved)}
      </div>
    )
  }
  if (!user || user.timezone || dismissed) return null

  const picked = choice && isValidTimezone(choice) ? choice : null

  async function save(zone: string) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const result = await saveProfileTimezone(zone)
      setSaved(result.timezone)
      onSaved?.(result.timezone)
      // refresh the signed-in user so every screen reads the new zone; a failed refresh must not undo a saved zone
      void refreshUser().catch(() => null)
    } catch (e) {
      setError(getApiErrorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  function dismiss() {
    try {
      sessionStorage.setItem(TIMEZONE_PROMPT_DISMISS_KEY, '1')
    } catch {
      /* private mode: dismissing then only lasts until the page is closed */
    }
    setDismissed(true)
  }

  return (
    <section
      dir="rtl"
      lang="ar"
      aria-label="تأكيد المنطقة الزمنية"
      data-testid="timezone-prompt"
      className={`relative rounded-2xl border border-sky-100 bg-sky-50/70 p-4 text-right ${compact ? '' : 'sm:p-5'} ${className}`}
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label="إخفاء الاقتراح"
        data-testid="timezone-prompt-dismiss"
        className="absolute left-3 top-3 rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-customBlue/40"
      >
        <X size={16} aria-hidden />
      </button>

      <div className="flex items-start gap-3 pe-6">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-customBlue ring-1 ring-sky-100">
          <Clock size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          {changing || !suggested ?
            <p className="text-sm font-black text-deepBlue">اختر منطقتك الزمنية</p>
          : <p className="text-sm font-black text-deepBlue" data-testid="timezone-prompt-suggestion">
              نقترح منطقتك الزمنية: <bdi>{timezoneLabelAr(suggested)}</bdi>
            </p>}
          {!compact ?
            <p className="mt-1 text-[12px] font-semibold leading-6 text-slate-600">
              نعرض لك مواعيد الورش والدورات بتوقيتك المحلي. إن لم تؤكّدها فنعرضها بتوقيت هولندا ({SCHEDULE_TIMEZONE}).
            </p>
          : null}

          {changing || !suggested ?
            <div className="mt-3 max-w-md">
              <TimezoneSelect value={picked} onChange={setChoice} compact instanceId="emc-timezone-prompt" ariaLabel="اختر منطقتك الزمنية" invalid={Boolean(error)} disabled={saving} />
            </div>
          : null}

          {error ?
            <p role="alert" className="mt-2 text-[12px] font-bold text-red-600" data-testid="timezone-prompt-error">{error}</p>
          : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => picked && void save(picked)}
              disabled={saving || !picked}
              aria-busy={saving}
              data-testid="timezone-prompt-confirm"
              className="inline-flex h-9 items-center gap-2 rounded-xl bg-customBlue px-4 text-[13px] font-black text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
              تأكيد
            </button>
            {!changing && suggested ?
              <button
                type="button"
                onClick={() => setChanging(true)}
                disabled={saving}
                data-testid="timezone-prompt-change"
                className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-black text-deepBlue transition hover:bg-slate-50 disabled:opacity-60"
              >
                تغيير
              </button>
            : null}
          </div>
        </div>
      </div>
    </section>
  )
}
