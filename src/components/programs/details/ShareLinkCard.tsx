import { useRef } from 'react'
import { Copy, Link2 } from 'lucide-react'
import toast from '@/lib/toast'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { meetingShareUrl, type AdminProgramOverview } from '@/api/programAdminApi'
import { SaGlassCard } from '@/pages/super-admin/crud/shared/SuperAdminPrimitives'
import { formatInZone } from '@/utils/userTimezone'
import { Pill } from './detailsUi'
import { meetingName } from './detailsFormat'

/** Copies `url` and says so. When the browser refuses the clipboard, the address is selected in its own field so it can be copied by hand. */
async function copyWithFeedback(url: string, field: HTMLInputElement | null) {
  const ok = await copyText(url)
  if (ok) {
    toast.success('تم نسخ الرابط')

    return
  }
  field?.focus()
  field?.select()
  toast.error('تعذّر النسخ تلقائيًا. حُدِّد الرابط، انسخه بيدك (Ctrl+C).')
}

function LinkRow({ label, url, hint, buttonLabel }: { label: string; url: string; hint?: string; buttonLabel: string }) {
  const field = useRef<HTMLInputElement>(null)

  return (
    <div className="space-y-1.5">
      <p className="text-[12px] font-black text-deepBlue">
        {label}
        {hint ? <span className="mr-2 font-semibold text-deepBlue/50">{hint}</span> : null}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={field}
          readOnly
          dir="ltr"
          value={url}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
          className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-left font-mono text-[12px] font-semibold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100"
        />
        <button
          type="button"
          onClick={() => void copyWithFeedback(url, field.current)}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-customBlue px-5 text-[13px] font-black text-white shadow-sm transition hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
        >
          <Copy className="h-4 w-4" aria-hidden />
          {buttonLabel}
        </button>
      </div>
    </div>
  )
}

/**
 * «رابط التسجيل والمشاركة»: the one address to hand out. It opens the public EMC page of the program (registration, and joining for people
 * who are registered); it is never the external meeting link. For a course, every meeting also has its own address.
 */
export default function ShareLinkCard({ overview }: { overview: AdminProgramOverview }) {
  const { program, share, schedule } = overview
  const url = share.programUrl
  const registrationLabel = share.registrationStatusLabel ?? (share.registrationIsOpen ? 'التسجيل مفتوح' : 'التسجيل مغلق')
  const meetings = program.kind === 'course' ? schedule.occurrences : []

  return (
    <SaGlassCard className="mx-auto w-full max-w-3xl p-4 sm:p-6" glow="orange">
      <section aria-labelledby="share-card-title" className="relative space-y-4 text-right">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="share-card-title" className="flex items-center gap-2 text-[16px] font-black text-deepBlue">
            <Link2 className="h-5 w-5 text-customOrange" aria-hidden />
            رابط التسجيل والمشاركة
          </h2>
          <Pill tone={share.registrationIsOpen ? 'green' : 'rose'}>{registrationLabel}</Pill>
        </div>

        {url ? (
          <LinkRow label="رابط البرنامج" url={url} buttonLabel="نسخ الرابط" />
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-[12px] font-semibold text-deepBlue/60">
            لا يتوفر رابط للمشاركة بعد: يظهر الرابط حين يُنشَر البرنامج ويُعتمد ماليًا.
          </p>
        )}

        {meetings.length > 0 ? (
          <div className="space-y-3 border-t border-slate-200/70 pt-4" data-testid="meeting-links">
            <p className="text-[12px] font-black text-deepBlue/70">روابط اللقاءات (لكل لقاء رابطه)</p>
            {meetings.map((o) => {
              const link = meetingShareUrl(url, o.code)
              const m = formatInZone(o.startsAtUtc, 'Europe/Amsterdam', o.endsAtUtc)

              return link ? (
                <LinkRow key={o.id} label={meetingName(o)} hint={m ? `${m.dayName} ${m.dateLabel} · ${m.startLabel}` : undefined} url={link} buttonLabel="نسخ رابط اللقاء" />
              ) : null
            })}
          </div>
        ) : null}

        <p className="text-[11px] font-semibold leading-relaxed text-deepBlue/50">
          يفتح الرابط صفحة البرنامج: يسجّل فيها الزائر، ويدخل المسجَّل إلى اللقاء من زر الانضمام حين يحين وقته. رابط الاجتماع الخارجي لا يظهر لأحد قبل ذلك.
        </p>
      </section>
    </SaGlassCard>
  )
}
